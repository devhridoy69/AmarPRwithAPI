// Team accounts (Sub Admin / Marketing Officer) managed by the main admin.
//
// Storage follows the existing sys_* pattern: one row in `prescriptions`
// (id sys_team_accounts) holding members with scrypt password hashes, and
// sys_team_activity holding the audit log (capped). These rows are never
// readable/writable through the generic gateway — only through the
// /api/team/* endpoints below (main-admin token) and server-side login.
//
// manage_team is deliberately NOT an assignable permission: only the main
// admin (role 'admin' token) can create/edit/disable team members.

import crypto from 'node:crypto';

export const TEAM_PERMISSIONS = [
  'view_dashboard',
  'manage_doctors',
  'landing_doctors',
  'categories',
  'pricing_plans',
  'update_alerts',
  'sms_settings',
  'doctor_plans',
  'system_settings',
  'view_reports'
];

export const TEAM_ROLE_PRESETS = {
  sub_admin: [
    'view_dashboard',
    'manage_doctors',
    'landing_doctors',
    'categories',
    'pricing_plans',
    'update_alerts',
    'sms_settings',
    'doctor_plans',
    'view_reports'
  ],
  marketing_officer: ['view_dashboard', 'landing_doctors', 'update_alerts', 'view_reports']
};

export const TEAM_ROLES = Object.keys(TEAM_ROLE_PRESETS);
export const TEAM_ACCOUNTS_ROW = 'sys_team_accounts';
export const TEAM_ACTIVITY_ROW = 'sys_team_activity';
export const ACTIVITY_CAP = 500;

export function sanitizePermissions(list) {
  if (!Array.isArray(list)) return [];
  return TEAM_PERMISSIONS.filter((p) => list.includes(p));
}

export function hasPermission(claims, permission) {
  if (claims?.role === 'admin') return true;
  if (claims?.role !== 'team') return false;
  return Array.isArray(claims.permissions) && claims.permissions.includes(permission);
}

export function publicMember(member) {
  if (!member) return member;
  const { password_hash: _ph, ...rest } = member;
  return rest;
}

export function validateMemberInput(body, { requirePassword = false } = {}) {
  const name = String(body?.name || '').trim();
  const loginId = String(body?.loginId || '').trim().replace(/\s+/g, '');
  const role = String(body?.role || '');
  const password = String(body?.password || '');
  if (name.length < 2) return { error: 'name_required' };
  if (!/^[A-Za-z0-9@._+-]{3,40}$/.test(loginId)) return { error: 'invalid_login_id' };
  if (loginId === '01780960370' || loginId.toLowerCase() === 'admin') return { error: 'login_id_reserved' };
  if (!TEAM_ROLES.includes(role)) return { error: 'invalid_role' };
  if ((requirePassword || password) && password.length < 8) return { error: 'password_too_short' };
  const permissions =
    body?.permissions === undefined ? [...TEAM_ROLE_PRESETS[role]] : sanitizePermissions(body.permissions);
  return { name, loginId, role, password, permissions, active: body?.active !== false };
}

async function loadRow(db, id) {
  const { data } = await db.from('prescriptions').select('full_data').eq('id', id).maybeSingle();
  return data?.full_data || null;
}

async function saveRow(db, id, fullData) {
  const { error } = await db.from('prescriptions').upsert(
    { id, date: new Date().toISOString().split('T')[0], full_data: fullData },
    { onConflict: 'id' }
  );
  if (error) throw new Error(error.message || 'save_failed');
}

export async function loadTeamMembers(db) {
  const data = await loadRow(db, TEAM_ACCOUNTS_ROW);
  return Array.isArray(data?.members) ? data.members : [];
}

export async function saveTeamMembers(db, members) {
  await saveRow(db, TEAM_ACCOUNTS_ROW, { members, updated_at: new Date().toISOString() });
}

export async function findTeamMember(db, loginId) {
  const id = String(loginId || '').trim().replace(/\s+/g, '');
  const members = await loadTeamMembers(db);
  return members.find((m) => m.login_id === id) || null;
}

// Audit log: newest first, capped. Entry: {id, at, actor_id, actor_name,
// actor_role, action, target}
export async function appendTeamActivity(db, entry) {
  try {
    const data = await loadRow(db, TEAM_ACTIVITY_ROW);
    const entries = Array.isArray(data?.entries) ? data.entries : [];
    entries.unshift({
      id: `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      at: new Date().toISOString(),
      actor_id: entry.actor_id || '',
      actor_name: entry.actor_name || '',
      actor_role: entry.actor_role || '',
      action: entry.action || '',
      target: String(entry.target || '').slice(0, 200)
    });
    await saveRow(db, TEAM_ACTIVITY_ROW, {
      entries: entries.slice(0, ACTIVITY_CAP),
      updated_at: new Date().toISOString()
    });
  } catch (err) {
    // Audit failure must never break the operation itself.
    console.error('[team activity]', err?.message || err);
  }
}

export async function loadTeamActivity(db) {
  const data = await loadRow(db, TEAM_ACTIVITY_ROW);
  return Array.isArray(data?.entries) ? data.entries : [];
}

// Human label for a gateway mutation by a team member (audit target).
export function describeGatewayMutation(table, operations) {
  const methods = (operations || []).map((o) => o?.method).filter(Boolean);
  const verb = methods.includes('delete') ? 'delete' : methods.includes('insert') ? 'create' : 'update';
  const idEq = (operations || []).find((o) => o?.method === 'eq' && o.args?.[0] === 'id')?.args?.[1];
  const payloadId = (operations || [])
    .flatMap((o) => (['insert', 'upsert', 'update'].includes(o?.method) ? [o.args?.[0]] : []))
    .flatMap((a) => (Array.isArray(a) ? a : [a]))
    .find((r) => r && typeof r === 'object' && r.id)?.id;
  const rowId = String(payloadId || idEq || '');
  const labels = {
    sys_landing_doctors: 'Landing Doctors / Categories',
    sys_landing_pricing: 'Pricing Plans',
    sys_app_updates: 'Update Alerts',
    sys_plans_config: 'Doctor Plans',
    sys_doctor_plans: 'Doctor Plans'
  };
  if (table === 'doctor_users') return { action: `${verb}_doctor`, target: rowId || 'doctor account' };
  if (labels[rowId]) return { action: `${verb}_${rowId.replace('sys_', '')}`, target: labels[rowId] };
  return { action: `${verb}_${table}`, target: rowId || table };
}

// /api/team/* — main admin only. deps: { getTokenClaims, hashPassword }
export function registerTeamRoutes(app, getDb, deps) {
  const { getTokenClaims, hashPassword } = deps;

  function requireMainAdmin(req, res) {
    const claims = getTokenClaims(req);
    if (!claims || claims.role !== 'admin') {
      res.status(401).json({
        success: false,
        error: 'main_admin_required',
        message: 'Please log in again with the main admin ID to manage the team.'
      });
      return null;
    }
    return claims;
  }

  const actor = { actor_id: 'admin_master', actor_name: 'Main Admin', actor_role: 'admin' };

  app.get('/api/team/members', async (req, res) => {
    if (!requireMainAdmin(req, res)) return;
    try {
      const members = await loadTeamMembers(getDb());
      res.json({ success: true, members: members.map(publicMember) });
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'server_error' });
    }
  });

  app.post('/api/team/members', async (req, res) => {
    if (!requireMainAdmin(req, res)) return;
    try {
      const v = validateMemberInput(req.body, { requirePassword: true });
      if (v.error) return res.status(400).json({ success: false, error: v.error });
      const db = getDb();
      const members = await loadTeamMembers(db);
      if (members.some((m) => m.login_id === v.loginId)) {
        return res.status(409).json({ success: false, error: 'login_id_taken' });
      }
      const { data: doctor } = await db
        .from('doctor_users')
        .select('phone')
        .eq('phone', v.loginId)
        .maybeSingle();
      if (doctor) return res.status(409).json({ success: false, error: 'login_id_is_doctor' });
      const member = {
        id: `team_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        name: v.name,
        login_id: v.loginId,
        role: v.role,
        permissions: v.permissions,
        active: v.active,
        password_hash: hashPassword(v.password),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_login_at: null
      };
      members.push(member);
      await saveTeamMembers(db, members);
      await appendTeamActivity(db, {
        ...actor,
        action: 'create_team_member',
        target: `${member.name} (${member.role}, ID ${member.login_id})`
      });
      res.json({ success: true, member: publicMember(member) });
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'server_error' });
    }
  });

  app.patch('/api/team/members/:id', async (req, res) => {
    if (!requireMainAdmin(req, res)) return;
    try {
      const db = getDb();
      const members = await loadTeamMembers(db);
      const member = members.find((m) => m.id === req.params.id);
      if (!member) return res.status(404).json({ success: false, error: 'not_found' });
      const changes = [];
      if (req.body?.name !== undefined && String(req.body.name).trim().length >= 2) {
        member.name = String(req.body.name).trim();
        changes.push('name');
      }
      if (req.body?.role !== undefined && TEAM_ROLES.includes(req.body.role)) {
        member.role = req.body.role;
        changes.push('role');
      }
      if (req.body?.permissions !== undefined) {
        member.permissions = sanitizePermissions(req.body.permissions);
        changes.push('permissions');
      }
      if (req.body?.active !== undefined) {
        member.active = req.body.active !== false;
        changes.push(member.active ? 'enabled' : 'disabled');
      }
      member.updated_at = new Date().toISOString();
      await saveTeamMembers(db, members);
      await appendTeamActivity(db, {
        ...actor,
        action: 'update_team_member',
        target: `${member.name} (${member.login_id}): ${changes.join(', ') || 'no change'}`
      });
      res.json({ success: true, member: publicMember(member) });
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'server_error' });
    }
  });

  app.post('/api/team/members/:id/reset-password', async (req, res) => {
    if (!requireMainAdmin(req, res)) return;
    try {
      const password = String(req.body?.password || '');
      if (password.length < 8) return res.status(400).json({ success: false, error: 'password_too_short' });
      const db = getDb();
      const members = await loadTeamMembers(db);
      const member = members.find((m) => m.id === req.params.id);
      if (!member) return res.status(404).json({ success: false, error: 'not_found' });
      member.password_hash = hashPassword(password);
      member.updated_at = new Date().toISOString();
      await saveTeamMembers(db, members);
      await appendTeamActivity(db, {
        ...actor,
        action: 'reset_team_password',
        target: `${member.name} (${member.login_id})`
      });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'server_error' });
    }
  });

  app.delete('/api/team/members/:id', async (req, res) => {
    if (!requireMainAdmin(req, res)) return;
    try {
      const db = getDb();
      const members = await loadTeamMembers(db);
      const member = members.find((m) => m.id === req.params.id);
      if (!member) return res.status(404).json({ success: false, error: 'not_found' });
      await saveTeamMembers(db, members.filter((m) => m.id !== member.id));
      await appendTeamActivity(db, {
        ...actor,
        action: 'delete_team_member',
        target: `${member.name} (${member.login_id})`
      });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'server_error' });
    }
  });

  app.get('/api/team/activity', async (req, res) => {
    if (!requireMainAdmin(req, res)) return;
    try {
      const entries = await loadTeamActivity(getDb());
      res.json({ success: true, entries });
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'server_error' });
    }
  });
}
