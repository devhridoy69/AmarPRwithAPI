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
import { createTtlCache } from './cache.js';

// Granular per-action permissions (AmarDokan360-style matrix). Each key is
// one individual action, e.g. doctors.view vs doctors.delete.
// manage_team is deliberately NOT assignable: main admin only.
export const TEAM_PERMISSION_GROUPS = [
  { group: 'Dashboard', permissions: [
    ['dashboard.view', 'View Dashboard / Stats'],
  ] },
  { group: 'Doctors', permissions: [
    ['doctors.view', 'View Doctor List & Details'],
    ['doctors.create', 'Add New Doctor'],
    ['doctors.edit', 'Edit Doctor Profile'],
    ['doctors.delete', 'Delete Doctor'],
    ['doctors.approve', 'Approve Doctor'],
    ['doctors.reject', 'Reject Doctor Application'],
    ['doctors.suspend', 'Suspend / Reactivate Doctor'],
    ['doctors.reset_password', 'Reset Doctor Password'],
    ['doctors.view_prescriptions', 'View Doctor Prescriptions'],
    ['doctors.view_all', 'View All Doctors (Full List)'],
    ['doctors.edit_all', 'Edit All Doctors'],
  ] },
  { group: 'Doctor Plans / Subscriptions', permissions: [
    ['doctor_plans.view', 'View Doctor Plans'],
    ['doctor_plans.assign', 'Assign / Change Doctor Plan'],
    ['doctor_plans.extend_validity', 'Extend Validity Date'],
    ['doctor_plans.edit_features', 'Toggle Watermark / Footer / QR / Chamber'],
    ['doctor_plans.edit_rx_limit', 'Edit Prescription Limit'],
    ['doctor_plans.reset_usage', 'Reset Prescription Usage'],
    ['doctor_plans.edit_plan_config', 'Edit Plan Packages & Pricing Config'],
  ] },
  { group: 'Landing Doctors (Website)', permissions: [
    ['landing_doctors.view', 'View Landing Doctors'],
    ['landing_doctors.create', 'Add Landing Doctor'],
    ['landing_doctors.edit', 'Edit Landing Doctor'],
    ['landing_doctors.delete', 'Remove Landing Doctor'],
    ['landing_doctors.edit_appointment_link', 'Edit Appointment Link Only'],
  ] },
  { group: 'Doctor Categories', permissions: [
    ['categories.view', 'View Categories'],
    ['categories.create', 'Add Category'],
    ['categories.delete', 'Delete Category'],
  ] },
  { group: 'Pricing Plans (Website)', permissions: [
    ['pricing.view', 'View Pricing Plans'],
    ['pricing.create', 'Add Pricing Plan'],
    ['pricing.edit', 'Edit Pricing Plan / Price'],
    ['pricing.delete', 'Remove Pricing Plan'],
  ] },
  { group: 'Update Alerts', permissions: [
    ['updates.view', 'View Update Alerts'],
    ['updates.publish', 'Publish Update Alert'],
    ['updates.delete', 'Delete Update Alert'],
  ] },
  { group: 'SMS', permissions: [
    ['sms.view_settings', 'View SMS Settings'],
    ['sms.edit_settings', 'Edit SMS Settings / Gateway'],
    ['sms.send', 'Send SMS / Bulk Follow-up'],
  ] },
  { group: 'Reports', permissions: [
    ['reports.view', 'View Reports / Prescription Stats'],
  ] },
  { group: 'System', permissions: [
    ['system.export_database', 'Export / Backup Database'],
    ['system.import_database', 'Import / Restore Database'],
    ['system.edit_catalog', 'Edit Medicine / Investigation Catalog'],
  ] },
];

export const TEAM_PERMISSIONS = TEAM_PERMISSION_GROUPS.flatMap((g) =>
  g.permissions.map(([key]) => key)
);

// Pre-granular coarse permissions (first Team release). Existing members
// keep equivalent access: old keys expand to the granular set below on
// every read, so nobody is locked out and nobody gains new scope.
export const LEGACY_PERMISSION_MAP = {
  view_dashboard: ['dashboard.view', 'doctors.view', 'doctor_plans.view', 'reports.view', 'landing_doctors.view', 'categories.view', 'pricing.view', 'updates.view'],
  manage_doctors: ['doctors.view', 'doctors.create', 'doctors.edit', 'doctors.delete', 'doctors.approve', 'doctors.reject', 'doctors.suspend', 'doctors.reset_password', 'doctors.view_prescriptions'],
  landing_doctors: ['landing_doctors.view', 'landing_doctors.create', 'landing_doctors.edit', 'landing_doctors.delete', 'landing_doctors.edit_appointment_link', 'categories.view', 'categories.create'],
  categories: ['categories.view', 'categories.create', 'categories.delete', 'landing_doctors.view'],
  pricing_plans: ['pricing.view', 'pricing.create', 'pricing.edit', 'pricing.delete'],
  update_alerts: ['updates.view', 'updates.publish', 'updates.delete'],
  sms_settings: ['sms.view_settings', 'sms.edit_settings', 'sms.send'],
  doctor_plans: ['doctor_plans.view', 'doctor_plans.assign', 'doctor_plans.extend_validity', 'doctor_plans.edit_features', 'doctor_plans.edit_rx_limit', 'doctor_plans.reset_usage', 'doctor_plans.edit_plan_config'],
  system_settings: ['system.export_database', 'system.import_database', 'system.edit_catalog'],
  view_reports: ['reports.view', 'doctors.view', 'doctors.view_prescriptions'],
};

export function expandPermissions(list) {
  if (!Array.isArray(list)) return [];
  const out = new Set();
  for (const p of list) {
    if (TEAM_PERMISSIONS.includes(p)) out.add(p);
    else if (LEGACY_PERMISSION_MAP[p]) LEGACY_PERMISSION_MAP[p].forEach((g) => out.add(g));
  }
  // Scope-override implications: viewing/editing ALL doctors is useless
  // without the basic view/edit actions, and edit-all implies view-all.
  // These two are never in role presets or legacy maps (default OFF);
  // only the main admin can grant them per team member.
  if (out.has('doctors.view_all')) {
    out.add('doctors.view');
    out.add('landing_doctors.view');
  }
  if (out.has('doctors.edit_all')) {
    out.add('doctors.view_all');
    out.add('doctors.view');
    out.add('doctors.edit');
    out.add('landing_doctors.view');
    out.add('landing_doctors.edit');
  }
  return TEAM_PERMISSIONS.filter((p) => out.has(p));
}

export const TEAM_ROLE_PRESETS = {
  // Near-all: everything except System (database export/import, catalog)
  // and team management (never delegable).
  sub_admin: [
  'dashboard.view',
  'doctors.view',
  'doctors.create',
  'doctors.edit',
  'doctors.delete',
  'doctors.approve',
  'doctors.reject',
  'doctors.suspend',
  'doctors.reset_password',
  'doctors.view_prescriptions',
  'doctor_plans.view',
  'doctor_plans.assign',
  'doctor_plans.extend_validity',
  'doctor_plans.edit_features',
  'doctor_plans.edit_rx_limit',
  'doctor_plans.reset_usage',
  'doctor_plans.edit_plan_config',
  'landing_doctors.view',
  'landing_doctors.create',
  'landing_doctors.edit',
  'landing_doctors.delete',
  'landing_doctors.edit_appointment_link',
  'categories.view',
  'categories.create',
  'categories.delete',
  'pricing.view',
  'pricing.create',
  'pricing.edit',
  'pricing.delete',
  'updates.view',
  'updates.publish',
  'updates.delete',
  'sms.view_settings',
  'sms.edit_settings',
  'sms.send',
  'reports.view'
],
  // Marketing: website doctors/categories, publish updates, view pricing,
  // dashboard and reports. No doctor account changes, no deletes, no SMS,
  // no pricing edits, no system.
  marketing_officer: [
  'dashboard.view',
  'doctors.view',
  'landing_doctors.view',
  'landing_doctors.create',
  'landing_doctors.edit',
  'landing_doctors.edit_appointment_link',
  'categories.view',
  'categories.create',
  'pricing.view',
  'updates.view',
  'updates.publish',
  'reports.view'
]
};

export const TEAM_ROLES = Object.keys(TEAM_ROLE_PRESETS);
export const TEAM_ACCOUNTS_ROW = 'sys_team_accounts';
export const TEAM_ACTIVITY_ROW = 'sys_team_activity';
export const ACTIVITY_CAP = 500;

export function sanitizePermissions(list) {
  // Expands legacy coarse keys to granular; drops unknown/manage_team.
  return expandPermissions(list);
}

export function hasPermission(claims, permission) {
  if (claims?.role === 'admin') return true;
  if (claims?.role !== 'team') return false;
  return expandPermissions(claims.permissions).includes(permission);
}

export function publicMember(member) {
  if (!member) return member;
  const { password_hash: _ph, ...rest } = member;
  // Show migrated granular permissions even before the row is re-saved.
  rest.permissions = expandPermissions(member.permissions);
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

// 30s in-memory cache: every team-token gateway/SMS request re-checks the
// member, which used to cost a database round-trip each time. Writes
// through saveTeamMembers prime the cache immediately (permission change
// / disable applies at once on this instance); other instances converge
// within 30s. Callers mutate the returned array, so hand out clones.
const teamMembersCache = createTtlCache(30 * 1000);

export function invalidateTeamMembersCache() {
  teamMembersCache.invalidate();
}

export async function loadTeamMembers(db) {
  const cached = teamMembersCache.get();
  if (cached !== undefined) return structuredClone(cached);
  const data = await loadRow(db, TEAM_ACCOUNTS_ROW);
  const members = Array.isArray(data?.members) ? data.members : [];
  teamMembersCache.set(structuredClone(members));
  return members;
}

export async function saveTeamMembers(db, members) {
  await saveRow(db, TEAM_ACCOUNTS_ROW, { members, updated_at: new Date().toISOString() });
  teamMembersCache.set(structuredClone(members));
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
// requiredPermissions (granular actions detected by diff) name the action.
export function describeGatewayMutation(table, operations, requiredPermissions) {
  if (Array.isArray(requiredPermissions) && requiredPermissions.length) {
    const idEq0 = (operations || []).find((o) => o?.method === 'eq' && o.args?.[0] === 'id')?.args?.[1];
    const payloadId0 = (operations || [])
      .flatMap((o) => (['insert', 'upsert', 'update'].includes(o?.method) ? [o.args?.[0]] : []))
      .flatMap((a) => (Array.isArray(a) ? a : [a]))
      .find((r) => r && typeof r === 'object' && (r.id || r.phone));
    return {
      action: requiredPermissions.join(' + '),
      target: String(payloadId0?.phone || payloadId0?.id || idEq0 || table)
    };
  }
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
        password_hash: await hashPassword(v.password),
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
      member.password_hash = await hashPassword(password);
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

// ---------------------------------------------------------------------------
// Granular action detection for gateway writes.
//
// Admin data lives in whole-blob sys_* rows (landing doctors list, pricing
// list, update alerts...) and doctor_users rows updated field-by-field.
// To enforce per-action permissions (create vs edit vs delete), the gateway
// loads the current row and diffs it against the incoming payload; only
// the actions that actually changed require permission. Saving an edit
// form with unchanged fields therefore needs no extra permission.
// ---------------------------------------------------------------------------

const PLAN_FEATURE_FIELDS = ['has_watermark', 'show_footer', 'show_qr', 'can_switch_chambers'];
const DOCTOR_PROFILE_FIELDS = [
  'full_name', 'phone', 'degrees', 'specialty', 'bmdc_reg', 'workplace',
  'chamber_name', 'chamber_address', 'visiting_hours', 'appointment_phone',
  'full_data'
];

// Permissions required for a doctor_users update, given changed field names
// and the new values. Accompanying fields set by the same UI action are
// covered by that action's permission (approve also sets validity +
// watermark; plan assign also sets feature toggles).
export function requiredDoctorUpdatePermissions(changedFields, newValues = {}) {
  const changed = new Set(changedFields);
  const required = new Set();
  if (changed.has('status')) {
    const status = newValues.status;
    if (status === 'approved') required.add('doctors.approve');
    else if (status === 'rejected') required.add('doctors.reject');
    else if (status === 'suspended') required.add('doctors.suspend');
    else required.add('doctors.edit');
    // Approve/reactivate bundle: validity + toggles ride along.
    changed.delete('valid_until');
    PLAN_FEATURE_FIELDS.forEach((f) => changed.delete(f));
  }
  if (changed.has('plan')) {
    required.add('doctor_plans.assign');
    PLAN_FEATURE_FIELDS.forEach((f) => changed.delete(f));
  }
  if (changed.has('valid_until')) required.add('doctor_plans.extend_validity');
  if (PLAN_FEATURE_FIELDS.some((f) => changed.has(f))) required.add('doctor_plans.edit_features');
  if (changed.has('custom_rx_limit')) required.add('doctor_plans.edit_rx_limit');
  if (changed.has('password') || changed.has('password_hash')) required.add('doctors.reset_password');
  if (DOCTOR_PROFILE_FIELDS.some((f) => changed.has(f))) required.add('doctors.edit');
  const known = new Set([
    'status', 'plan', 'valid_until', 'custom_rx_limit', 'password', 'password_hash',
    ...PLAN_FEATURE_FIELDS, ...DOCTOR_PROFILE_FIELDS, 'id', 'created_at', 'updated_at'
  ]);
  if ([...changed].some((f) => !known.has(f))) required.add('doctors.edit');
  return [...required];
}

function listDiff(oldList, newList) {
  const oldById = new Map((Array.isArray(oldList) ? oldList : []).map((x) => [String(x?.id), x]));
  const newById = new Map((Array.isArray(newList) ? newList : []).map((x) => [String(x?.id), x]));
  const added = [...newById.keys()].filter((id) => !oldById.has(id));
  const removed = [...oldById.keys()].filter((id) => !newById.has(id));
  const changed = [...newById.keys()].filter(
    (id) => oldById.has(id) && JSON.stringify(oldById.get(id)) !== JSON.stringify(newById.get(id))
  );
  return { added, removed, changed, oldById, newById };
}

// Permissions required to replace a sys_* blob row (oldData -> newData).
export function requiredSysWritePermissions(rowId, oldData, newData) {
  const required = new Set();
  if (rowId === 'sys_landing_doctors') {
    const docs = listDiff(oldData?.doctors, newData?.doctors);
    if (docs.added.length) required.add('landing_doctors.create');
    if (docs.removed.length) required.add('landing_doctors.delete');
    for (const id of docs.changed) {
      const before = { ...docs.oldById.get(id) };
      const after = { ...docs.newById.get(id) };
      delete before.appointmentLink;
      delete after.appointmentLink;
      const linkOnly = JSON.stringify(before) === JSON.stringify(after);
      required.add(linkOnly ? 'landing_doctors.edit_appointment_link' : 'landing_doctors.edit');
    }
    const cats = listDiff(oldData?.categories, newData?.categories);
    if (cats.added.length || cats.changed.length) required.add('categories.create');
    if (cats.removed.length) required.add('categories.delete');
    return [...required];
  }
  if (rowId === 'sys_landing_pricing') {
    const plans = listDiff(oldData, newData);
    if (plans.added.length) required.add('pricing.create');
    if (plans.removed.length) required.add('pricing.delete');
    if (plans.changed.length) required.add('pricing.edit');
    return [...required];
  }
  if (rowId === 'sys_app_updates') {
    const updates = listDiff(oldData, newData);
    if (updates.added.length || updates.changed.length) required.add('updates.publish');
    if (updates.removed.length) required.add('updates.delete');
    return [...required];
  }
  if (rowId === 'sys_doctor_profiles' || rowId === 'sys_doctor_chambers') {
    return JSON.stringify(oldData ?? null) === JSON.stringify(newData ?? null) ? [] : ['doctors.edit'];
  }
  if (rowId === 'sys_plans_config') return ['doctor_plans.edit_plan_config'];
  if (rowId === 'sys_doctor_usage') return ['doctor_plans.reset_usage'];
  if (rowId === 'sys_doctor_plans') {
    const oldMap = oldData && typeof oldData === 'object' ? oldData : {};
    const newMap = newData && typeof newData === 'object' ? newData : {};
    for (const phone of new Set([...Object.keys(oldMap), ...Object.keys(newMap)])) {
      const before = oldMap[phone] || {};
      const after = newMap[phone] || {};
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
        (f) => JSON.stringify(before[f]) !== JSON.stringify(after[f])
      );
      requiredDoctorUpdatePermissions(fields, after).forEach((p) => required.add(p));
      if (fields.length && required.size === 0) required.add('doctor_plans.assign');
    }
    return [...required];
  }
  // Any other sys_* write is a system-level change.
  return ['system.import_database'];
}
