// Phase B authentication: server-side login, scrypt password hashing with
// transparent migration, HMAC session tokens, and gateway row-scoping.
//
// DUAL-MODE by design: until AUTH_ENFORCE=1 is set in Vercel, requests
// without a token still work exactly as before (logged as legacy), so live
// doctors / assistants / the APK can never be locked out by this deploy.
// Enforcement is a later env flip (see security-fix-plan.md).
//
// HARD RULE (Hridoy, 2026-12-12): existing users keep their ID/password/PIN.
// Nobody is ever forced to change. Legacy plaintext values verify as before
// and are transparently upgraded to scrypt hashes on successful login.
//
// Token secret comes from env AUTH_SECRET. If unset, auth endpoints fail
// safe (503 auth_not_configured) and the client falls back to legacy login.

import crypto from 'node:crypto';
import { createRateLimiter, FailureLockout } from './security.js';
import {
  findTeamMember,
  loadTeamMembers,
  saveTeamMembers,
  appendTeamActivity,
  hasPermission,
  expandPermissions,
  TEAM_ACCOUNTS_ROW,
  TEAM_ACTIVITY_ROW
} from './team.js';

// ---------------------------------------------------------------------------
// Password hashing (scrypt, Node built-in — no new dependency)
// Stored format: scrypt$N$r$p$saltB64$hashB64
// ---------------------------------------------------------------------------

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64, saltBytes: 16 };

const scryptAsync = (password, salt, keylen, opts) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, opts, (err, derived) =>
      err ? reject(err) : resolve(derived)
    );
  });

// Async variants used by every request path: scryptSync blocks the whole
// event loop for ~50-100ms per login, async runs on the libuv threadpool.
// Hash format is identical, so old stored hashes verify unchanged.
export async function hashPasswordAsync(password) {
  const salt = crypto.randomBytes(SCRYPT.saltBytes);
  const hash = await scryptAsync(String(password), salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p
  });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPasswordAsync(candidate, stored) {
  if (stored === null || stored === undefined || stored === '') {
    return { ok: false, needsUpgrade: false };
  }
  if (isHashedPassword(stored)) {
    try {
      const [, n, r, p, saltB64, hashB64] = String(stored).split('$');
      const expected = Buffer.from(hashB64, 'base64');
      const actual = await scryptAsync(String(candidate), Buffer.from(saltB64, 'base64'), expected.length, {
        N: Number(n),
        r: Number(r),
        p: Number(p)
      });
      return { ok: crypto.timingSafeEqual(actual, expected), needsUpgrade: false };
    } catch {
      return { ok: false, needsUpgrade: false };
    }
  }
  const ok =
    timingSafeStringEqual(candidate, stored) ||
    timingSafeStringEqual(String(candidate).trim(), String(stored).trim());
  return { ok, needsUpgrade: ok };
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(SCRYPT.saltBytes);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p
  });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export function isHashedPassword(stored) {
  return typeof stored === 'string' && stored.startsWith('scrypt$');
}

function timingSafeStringEqual(a, b) {
  const ba = Buffer.from(String(a ?? ''));
  const bb = Buffer.from(String(b ?? ''));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Verify a candidate against a stored value that may be a scrypt hash or a
// legacy plaintext password/PIN. Returns { ok, needsUpgrade } — needsUpgrade
// means "matched a legacy plaintext value; re-store hashPassword(candidate)".
export function verifyPassword(candidate, stored) {
  if (stored === null || stored === undefined || stored === '') {
    return { ok: false, needsUpgrade: false };
  }
  if (isHashedPassword(stored)) {
    try {
      const [, n, r, p, saltB64, hashB64] = String(stored).split('$');
      const expected = Buffer.from(hashB64, 'base64');
      const actual = crypto.scryptSync(String(candidate), Buffer.from(saltB64, 'base64'), expected.length, {
        N: Number(n),
        r: Number(r),
        p: Number(p)
      });
      return { ok: crypto.timingSafeEqual(actual, expected), needsUpgrade: false };
    } catch {
      return { ok: false, needsUpgrade: false };
    }
  }
  // Legacy plaintext (pre-Phase-B). Exact match, or trimmed match when the
  // stored value was trimmed at creation (admin-created accounts).
  const ok =
    timingSafeStringEqual(candidate, stored) ||
    timingSafeStringEqual(String(candidate).trim(), String(stored).trim());
  return { ok, needsUpgrade: ok };
}

// ---------------------------------------------------------------------------
// Session tokens: base64url(payload).base64url(HMAC-SHA256)
// Claims: { sub, phone, role: doctor|assistant|admin, iat, exp }
// ---------------------------------------------------------------------------

export function getAuthSecret(env = process.env) {
  const secret = String(env.AUTH_SECRET || '');
  return secret.length >= 16 ? secret : null;
}

export function isEnforceMode(env = process.env) {
  return String(env.AUTH_ENFORCE || '') === '1';
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function signToken(claims, secret, ttlSeconds, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payload = { ...claims, iat: nowSeconds, exp: nowSeconds + ttlSeconds };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(body).digest();
  return `${body}.${b64url(sig)}`;
}

export function verifyToken(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!token || !secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(body).digest();
  let given;
  try {
    given = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!claims || typeof claims !== 'object') return null;
  if (!['doctor', 'assistant', 'admin', 'team'].includes(claims.role)) return null;
  if (!claims.exp || nowSeconds >= claims.exp) return null;
  return claims;
}

export function getTokenClaims(req, env = process.env) {
  const secret = getAuthSecret(env);
  if (!secret) return null;
  const header = String(req?.headers?.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  return verifyToken(match[1].trim(), secret);
}

// ---------------------------------------------------------------------------
// Gateway authorization (pure predicate — unit-tested)
//
// authorizeGateway({ table, operations, claims, enforce })
//   -> { allowed, public: bool, reason }
// - claims present: row scoping enforced for that role (even in dual-mode;
//   a client that sends a token must stay in its lane).
// - no claims + dual-mode: allowed (legacy), public=false so caller logs it.
// - no claims + enforce: only the public allowlist below.
// ---------------------------------------------------------------------------

const cleanPhone = (p) => String(p || '').trim().replace(/\s+/g, '');

// sys_* rows in `prescriptions` that anyone may read (landing + booking).
export const PUBLIC_SYS_ROWS = new Set([
  'sys_landing_doctors',
  'sys_landing_pricing',
  'sys_doctor_profiles',
  'sys_doctor_chambers',
  'sys_doctor_appointment_settings'
]);

// Shared per-doctor config maps (templates/defaults/usage/...). NOTE: each
// is ONE row holding every doctor's map, so a doctor token can read/write
// the whole row. Splitting these per-doctor is a later migration; until
// then this is a documented residual risk, still far better than open.
const DOCTOR_SHARED_SYS_ROWS = new Set([
  'sys_doctor_plans',
  'sys_doctor_profiles',
  'sys_doctor_chambers',
  'sys_doctor_med_defaults',
  'sys_doctor_custom_drugs',
  'sys_doctor_presets',
  'sys_doctor_print_settings',
  'sys_doctor_usage',
  'sys_doctor_templates',
  'sys_doctor_appointment_settings'
]);

const DOCTOR_READ_SYS_ROWS = new Set([
  ...PUBLIC_SYS_ROWS,
  ...DOCTOR_SHARED_SYS_ROWS,
  'sys_plans_config',
  'sys_app_updates'
]);

const CATALOG_TABLES = new Set(['Medicine_Database', 'investigationchart']);
const MUTATIONS = new Set(['insert', 'upsert', 'update', 'delete']);

function opsOf(operations, method) {
  return (operations || []).filter((op) => op?.method === method);
}
function eqValue(operations, column) {
  const op = opsOf(operations, 'eq').find((o) => o.args?.[0] === column);
  return op ? op.args[1] : undefined;
}
function inValues(operations, column) {
  const op = opsOf(operations, 'in').find((o) => o.args?.[0] === column);
  return op && Array.isArray(op.args?.[1]) ? op.args[1].map(String) : undefined;
}
function likePattern(operations, column) {
  const op = (operations || []).find(
    (o) => (o?.method === 'like' || o?.method === 'ilike') && o.args?.[0] === column
  );
  return op ? String(op.args[1] ?? '') : undefined;
}
function payloadRows(operations) {
  const rows = [];
  for (const method of ['insert', 'upsert', 'update']) {
    for (const op of opsOf(operations, method)) {
      const arg = op.args?.[0];
      if (Array.isArray(arg)) rows.push(...arg);
      else if (arg && typeof arg === 'object') rows.push(arg);
    }
  }
  return rows;
}
function isMutation(operations) {
  return (operations || []).some((op) => MUTATIONS.has(op?.method));
}
function selectColumns(operations) {
  const op = opsOf(operations, 'select')[0];
  return op ? String(op.args?.[0] ?? '*') : null;
}

const deny = (reason) => ({ allowed: false, public: false, reason });
const allow = (isPublic = false) => ({ allowed: true, public: isPublic, reason: '' });

// Operations that must keep working with no token, even in enforce mode:
// landing reads, public Rx view, online booking, catalog search,
// registration existence-check + insert.
export function isPublicGatewayOperation(table, operations) {
  const mutation = isMutation(operations);

  if (CATALOG_TABLES.has(table)) return !mutation;

  if (table === 'prescriptions') {
    if (!mutation) {
      const idEq = eqValue(operations, 'id');
      const idIn = inValues(operations, 'id');
      if (idIn !== undefined) {
        return idIn.length > 0 && idIn.every((id) => PUBLIC_SYS_ROWS.has(id));
      }
      if (idEq !== undefined) {
        const id = String(idEq);
        if (PUBLIC_SYS_ROWS.has(id)) return true;
        // Public prescription view by exact record id. sys_*/appt_ rows are
        // never public by id (sys_admin_auth must not leak this way).
        if (!id.startsWith('sys_') && !id.startsWith('appt_')) return true;
        return false;
      }
      const rxPattern = likePattern(operations, 'rx_id');
      if (rxPattern !== undefined && /^[A-Za-z0-9-]+$/.test(rxPattern)) return true; // exact Rx ID only, no _/% wildcards
      // Booking serial lookup: appt_<phone>_<date>_% but serial numbers only.
      // Exact-match the select: an includes('serial') check let callers add
      // extra columns (full_data, phone:full_data->phone, ...) and pull
      // patient name/phone for a whole day's bookings with no token.
      const idPattern = likePattern(operations, 'id');
      if (idPattern && /^appt_[^_%]+_[^_%]+_%$/.test(idPattern)) {
        const cols = selectColumns(operations) || '';
        return (
          opsOf(operations, 'select').length === 1 &&
          cols.replace(/\s/g, '') === 'serial:full_data->serialNo'
        );
      }
      return false;
    }
    // Booking fallback dual-write: upsert/insert of an appt_ row whose
    // payload doctor matches the id's phone segment.
    const rows = payloadRows(operations);
    if (
      rows.length > 0 &&
      opsOf(operations, 'delete').length === 0 &&
      opsOf(operations, 'update').length === 0 &&
      rows.every((row) => {
        const id = String(row?.id || '');
        const m = id.match(/^appt_([^_]+)_/);
        return m && cleanPhone(row?.full_data?.doctorPhone) === cleanPhone(m[1]);
      })
    ) {
      return true;
    }
    return false;
  }

  if (table === 'chamber_appointments') {
    if (!mutation) {
      // Serial-number lookup for public booking: serial_no only, scoped to
      // one doctor + date.
      const cols = selectColumns(operations) || '';
      return (
        opsOf(operations, 'select').length === 1 &&
        cols.replace(/\s/g, '') === 'serial_no' &&
        eqValue(operations, 'doctor_phone') !== undefined &&
        eqValue(operations, 'appointment_date') !== undefined
      );
    }
    // Booking create.
    const rows = payloadRows(operations);
    return (
      rows.length > 0 &&
      opsOf(operations, 'delete').length === 0 &&
      opsOf(operations, 'update').length === 0 &&
      rows.every((row) => cleanPhone(row?.doctor_phone))
    );
  }

  if (table === 'doctor_users') {
    if (!mutation) {
      // Single-doctor lookup (registration check, booking doctor info).
      // Response is sanitized (no password_hash / assistant_pin) by
      // sanitizeGatewayResult whenever claims/enforce apply.
      return eqValue(operations, 'phone') !== undefined;
    }
    // Self-registration insert: must start pending, never self-approved.
    const rows = payloadRows(operations);
    return (
      opsOf(operations, 'insert').length > 0 &&
      opsOf(operations, 'update').length === 0 &&
      opsOf(operations, 'delete').length === 0 &&
      opsOf(operations, 'upsert').length === 0 &&
      rows.length > 0 &&
      rows.every((row) => !row?.status || row.status === 'pending')
    );
  }

  return false;
}

// Fields a doctor may never set on their own doctor_users row via gateway
// (plan/status/validity are admin-controlled; password via auth endpoint).
const DOCTOR_FORBIDDEN_USER_FIELDS = [
  'status',
  'valid_until',
  'plan',
  'has_watermark',
  'show_qr',
  'password_hash',
  'password'
];

function authorizeDoctorLike(table, operations, claims) {
  const phone = cleanPhone(claims.phone);
  const isAssistant = claims.role === 'assistant';
  const mutation = isMutation(operations);

  if (CATALOG_TABLES.has(table)) return mutation ? deny('catalog_write_admin_only') : allow();

  if (table === 'app_settings') return deny('admin_only');

  if (table === 'doctor_users') {
    if (eqValue(operations, 'phone') === undefined || cleanPhone(eqValue(operations, 'phone')) !== phone) {
      return deny('doctor_users_not_own');
    }
    if (mutation) {
      if (isAssistant) return deny('assistant_read_only_doctor');
      if (opsOf(operations, 'delete').length || opsOf(operations, 'insert').length || opsOf(operations, 'upsert').length) {
        return deny('doctor_users_mutation');
      }
      for (const row of payloadRows(operations)) {
        for (const field of DOCTOR_FORBIDDEN_USER_FIELDS) {
          if (field in (row || {})) return deny(`doctor_users_field_${field}`);
        }
      }
    }
    return allow();
  }

  if (table === 'chamber_appointments') {
    const scoped = cleanPhone(eqValue(operations, 'doctor_phone')) === phone;
    if (!mutation) return scoped ? allow() : deny('appointments_not_own');
    const rows = payloadRows(operations);
    if (rows.length > 0 && rows.every((row) => cleanPhone(row?.doctor_phone) === phone || !row?.doctor_phone)) {
      // update by id (status change) carries no doctor_phone; ownership of
      // the id is verified against the DB by the gateway when needed.
      if (scoped || eqValue(operations, 'id') !== undefined) return allow();
    }
    if (opsOf(operations, 'delete').length && eqValue(operations, 'id') !== undefined) return allow();
    return deny('appointments_not_own');
  }

  if (table === 'prescriptions') {
    const idEq = eqValue(operations, 'id');
    const idPattern = likePattern(operations, 'id');
    const doctorEq = eqValue(operations, 'full_data->>doctorPhone');

    if (!mutation) {
      if (doctorEq !== undefined) {
        return !isAssistant && cleanPhone(doctorEq) === phone ? allow() : deny('prescriptions_not_own');
      }
      if (idEq !== undefined) {
        const id = String(idEq);
        if (id === 'sys_admin_auth') return deny('admin_only');
        if (DOCTOR_READ_SYS_ROWS.has(id)) return allow();
        if (id.startsWith(`appt_${phone}_`)) return allow();
        if (id.startsWith('sys_') || id.startsWith('appt_')) return deny('prescriptions_not_own');
        // Own prescription by id (ownership verified by gateway DB check
        // for mutations; reads by exact id are the public Rx view anyway).
        return allow();
      }
      const idIn = inValues(operations, 'id');
      if (idIn !== undefined) {
        return idIn.length > 0 && idIn.every((id) => DOCTOR_READ_SYS_ROWS.has(id))
          ? allow()
          : deny('prescriptions_not_own');
      }
      if (idPattern && idPattern.startsWith(`appt_${phone}_`)) return allow();
      const rxPattern = likePattern(operations, 'rx_id');
      if (rxPattern !== undefined && /^[A-Za-z0-9-]+$/.test(rxPattern)) return allow(); // exact Rx ID only, no _/% wildcards
      return deny('prescriptions_unscoped');
    }

    // Mutations
    if (opsOf(operations, 'delete').length) {
      // Delete by exact id; gateway verifies ownership in DB before running.
      return idEq !== undefined && !String(idEq).startsWith('sys_') ? allow() : deny('prescriptions_delete');
    }
    const rows = payloadRows(operations);
    if (rows.length === 0) return deny('prescriptions_mutation');
    for (const row of rows) {
      const id = String(row?.id || idEq || '');
      if (id === 'sys_admin_auth') return deny('admin_only');
      if (DOCTOR_SHARED_SYS_ROWS.has(id)) {
        if (isAssistant) return deny('assistant_sys_write');
        continue;
      }
      if (id.startsWith('sys_')) return deny('sys_write_admin_only');
      if (id.startsWith('appt_')) {
        if (!id.startsWith(`appt_${phone}_`)) return deny('appointments_not_own');
        continue;
      }
      if (isAssistant) return deny('assistant_prescription_write');
      if (cleanPhone(row?.full_data?.doctorPhone) !== phone) return deny('prescriptions_not_own');
    }
    // Update-by-id of an appt fallback row (assistant status change) has no
    // payload id; eq id carries it.
    if (idEq !== undefined && String(idEq).startsWith(`appt_${phone}_`)) return allow();
    return allow();
  }

  return deny('unknown_table');
}


// Team member (sub admin / marketing officer): granular permission lane.
// Permissions in claims are refreshed from the account row by the gateway
// handler on every request, so disabling / permission changes apply at once.
// This predicate checks the coarse lane; the gateway handler then diffs
// doctor_users updates and sys_* blob writes against the current row and
// enforces the exact per-action permission (create vs edit vs delete).
function authorizeTeam(table, operations, claims) {
  const mutation = isMutation(operations);
  const can = (perm) => hasPermission(claims, perm);
  const canAny = (...perms) => perms.some(can);

  if (CATALOG_TABLES.has(table)) {
    return mutation
      ? (canAny('system.edit_catalog', 'system.import_database') ? allow() : deny('permission_system.edit_catalog'))
      : allow();
  }
  if (table === 'app_settings') {
    return mutation
      ? (can('system.import_database') ? allow() : deny('permission_system.import_database'))
      : (canAny('system.export_database', 'system.import_database') ? allow() : deny('permission_system.export_database'));
  }

  if (table === 'doctor_users') {
    if (!mutation) {
      return canAny('doctors.view', 'dashboard.view', 'reports.view', 'system.export_database')
        ? allow()
        : deny('permission_doctors.view');
    }
    if (opsOf(operations, 'delete').length) {
      return canAny('doctors.delete', 'system.import_database') ? allow() : deny('permission_doctors.delete');
    }
    if (opsOf(operations, 'insert').length && !opsOf(operations, 'update').length && !opsOf(operations, 'upsert').length) {
      return canAny('doctors.create', 'system.import_database') ? allow() : deny('permission_doctors.create');
    }
    // Update/upsert: exact field-level check happens in the gateway diff.
    return canAny(
      'doctors.edit', 'doctors.approve', 'doctors.reject', 'doctors.suspend',
      'doctors.reset_password', 'doctors.create', 'doctor_plans.assign',
      'doctor_plans.extend_validity', 'doctor_plans.edit_features',
      'doctor_plans.edit_rx_limit', 'system.import_database'
    )
      ? allow()
      : deny('permission_doctors.edit');
  }

  if (table === 'chamber_appointments') {
    if (!mutation) {
      return canAny('reports.view', 'dashboard.view', 'system.export_database')
        ? allow()
        : deny('permission_reports.view');
    }
    return can('system.import_database') ? allow() : deny('permission_system.import_database');
  }

  if (table === 'prescriptions') {
    const idEq = eqValue(operations, 'id');
    const rows = payloadRows(operations);
    const rowIds = rows.map((r) => String(r?.id || '')).filter(Boolean);
    const targetIds = [...(idEq !== undefined ? [String(idEq)] : []), ...(inValues(operations, 'id') || []), ...rowIds];
    // Team accounts / audit / main-admin credentials: never via gateway.
    if (targetIds.some((id) => [TEAM_ACCOUNTS_ROW, TEAM_ACTIVITY_ROW, 'sys_admin_auth', 'sys_doctor_owners', 'sys_landing_doctor_owners'].includes(id))) {
      return deny('team_admin_only');
    }
    const sysReadPerm = (id) => {
      if (id === 'sys_landing_doctors') return canAny('landing_doctors.view', 'categories.view', 'dashboard.view');
      if (id === 'sys_landing_pricing') return canAny('pricing.view', 'dashboard.view');
      if (id === 'sys_app_updates') return canAny('updates.view', 'dashboard.view');
      if (id === 'sys_plans_config' || id === 'sys_doctor_plans' || id === 'sys_doctor_usage') {
        return canAny('doctor_plans.view', 'dashboard.view', 'reports.view', 'doctors.view');
      }
      if (PUBLIC_SYS_ROWS.has(id) || DOCTOR_READ_SYS_ROWS.has(id)) return true;
      return canAny('system.export_database', 'system.import_database');
    };
    const sysWriteLane = (id) => {
      if (id === 'sys_landing_doctors') {
        return canAny('landing_doctors.create', 'landing_doctors.edit', 'landing_doctors.delete',
          'landing_doctors.edit_appointment_link', 'categories.create', 'categories.delete');
      }
      if (id === 'sys_landing_pricing') return canAny('pricing.create', 'pricing.edit', 'pricing.delete');
      if (id === 'sys_app_updates') return canAny('updates.publish', 'updates.delete');
      if (id === 'sys_plans_config') return can('doctor_plans.edit_plan_config');
      if (id === 'sys_doctor_usage') return can('doctor_plans.reset_usage');
      // Admin doctor-edit sync mirrors profile/chamber fields here;
      // scope merge in the gateway still limits a member to own doctors.
      if (id === 'sys_doctor_profiles' || id === 'sys_doctor_chambers') return can('doctors.edit');
      if (id === 'sys_doctor_plans') {
        return canAny('doctor_plans.assign', 'doctor_plans.extend_validity',
          'doctor_plans.edit_features', 'doctor_plans.edit_rx_limit');
      }
      return can('system.import_database');
    };
    if (!mutation) {
      if (targetIds.length && targetIds.every((id) => id.startsWith('sys_'))) {
        return targetIds.every(sysReadPerm) ? allow() : deny('permission_sys_read');
      }
      // Prescription stats / reports / doctor prescription ledger.
      return canAny('reports.view', 'dashboard.view', 'doctors.view_prescriptions', 'system.export_database')
        ? allow()
        : deny('permission_reports.view');
    }
    if (targetIds.length && targetIds.every((id) => id.startsWith('sys_'))) {
      return targetIds.every(sysWriteLane) ? allow() : deny('permission_sys_write');
    }
    // Deleting a doctor also deletes their prescriptions (one UI action).
    if (opsOf(operations, 'delete').length && !rows.length) {
      return canAny('doctors.delete', 'system.import_database') ? allow() : deny('permission_doctors.delete');
    }
    // Team never edits patient prescriptions directly (restore/import only).
    return can('system.import_database') ? allow() : deny('team_prescription_write');
  }

  return deny('unknown_table');
}

export function authorizeGateway({ table, operations, claims, enforce }) {
  if (claims?.role === 'admin') return allow();
  if (claims?.role === 'team') {
    if (isPublicGatewayOperation(table, operations)) return allow(true);
    return authorizeTeam(table, operations, claims);
  }
  if (claims?.role === 'doctor' || claims?.role === 'assistant') {
    // Public operations stay allowed for logged-in users too (e.g. doctor
    // opening a patient booking link in the same browser).
    if (isPublicGatewayOperation(table, operations)) return allow(true);
    return authorizeDoctorLike(table, operations, claims);
  }
  if (isPublicGatewayOperation(table, operations)) return allow(true);
  if (enforce) return deny('auth_required');
  return { allowed: true, public: false, reason: 'legacy_dual_mode' };
}

// Strip credential material from doctor_users results for non-admin callers.
// In legacy dual-mode (no claims, not enforcing) the result is untouched so
// the existing admin panel keeps working until admin logs in via token.
export function sanitizeGatewayResult(table, data, claims, enforce) {
  if (table !== 'doctor_users' || !data) return data;
  if (claims?.role === 'admin') return data;
  if (!claims && !enforce) return data;
  const strip = (row) => {
    if (!row || typeof row !== 'object') return row;
    const { password_hash: _ph, password: _pw, ...rest } = row;
    if (rest.full_data && typeof rest.full_data === 'object') {
      const { assistant_pin: _pin, ...fd } = rest.full_data;
      rest.full_data = fd;
    }
    return rest;
  };
  return Array.isArray(data) ? data.map(strip) : strip(data);
}

// ---------------------------------------------------------------------------
// Auth routes
// ---------------------------------------------------------------------------

const ADMIN_PHONES = new Set(['01780960370', 'admin']);
const DEFAULT_ADMIN_PASSWORD = 'admin'; // only until a custom one is set
const DEFAULT_ASSISTANT_PIN = '1234'; // only until the doctor sets their own

function stripDoctorSecrets(row) {
  if (!row) return row;
  const { password_hash: _ph, password: _pw, ...rest } = row;
  if (rest.full_data && typeof rest.full_data === 'object') {
    const { assistant_pin: _pin, ...fd } = rest.full_data;
    rest.full_data = fd;
  }
  return rest;
}

export function registerAuthRoutes(app, getDb) {
  const rateLimited = createRateLimiter();
  const loginLockout = new FailureLockout({ maxFailures: 5, lockMs: 15 * 60 * 1000 });

  function guard(req, res, keyPhone) {
    if (rateLimited(`auth:${req.ip}`, 30, 15 * 60 * 1000)) {
      res.status(429).json({ success: false, error: 'Too many attempts. Please retry shortly.' });
      return null;
    }
    const secret = getAuthSecret();
    if (!secret) {
      // Fail safe: client falls back to legacy login; nobody is locked out
      // before Hridoy sets AUTH_SECRET in Vercel.
      res.status(503).json({ success: false, error: 'auth_not_configured', fallback: true });
      return null;
    }
    const key = `${keyPhone}:${req.ip}`;
    if (loginLockout.isLocked(key)) {
      res.status(429).json({ success: false, error: 'locked', fallback: false });
      return null;
    }
    return { secret, key };
  }

  // POST /api/auth/login { phone, password, remember }
  app.post('/api/auth/login', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.phone);
      const password = String(req.body?.password ?? '');
      if (!phone || !password) return res.status(400).json({ success: false, error: 'phone_password_required' });
      if (ADMIN_PHONES.has(phone)) {
        return res.status(400).json({ success: false, error: 'use_admin_login' });
      }
      const g = guard(req, res, phone);
      if (!g) return;

      const db = getDb();

      // Team member (sub admin / marketing officer) login with own ID.
      const member = await findTeamMember(db, phone).catch(() => null);
      if (member) {
        if (!(await verifyPasswordAsync(password, member.password_hash)).ok) {
          loginLockout.recordFailure(g.key);
          return res.status(401).json({ success: false, error: 'invalid_credentials' });
        }
        if (member.active === false) {
          return res.json({ success: false, isDisabled: true, error: 'account_disabled' });
        }
        loginLockout.recordSuccess(g.key);
        const members = await loadTeamMembers(db);
        const stored = members.find((m) => m.id === member.id);
        if (stored) {
          stored.last_login_at = new Date().toISOString();
          await saveTeamMembers(db, members).catch(() => {});
        }
        await appendTeamActivity(db, {
          actor_id: member.id,
          actor_name: member.name,
          actor_role: member.role,
          action: 'login',
          target: member.login_id
        });
        const ttl = req.body?.remember ? 7 * 24 * 3600 : 12 * 3600;
        const token = signToken(
          {
            sub: member.id,
            phone: member.login_id,
            role: 'team',
            teamRole: member.role,
            name: member.name,
            permissions: expandPermissions(member.permissions)
          },
          g.secret,
          ttl
        );
        return res.json({
          success: true,
          isTeam: true,
          token,
          doctor: {
            id: member.id,
            full_name: member.name,
            phone: member.login_id,
            role: 'team',
            teamRole: member.role,
            permissions: expandPermissions(member.permissions),
            specialty: member.role === 'sub_admin' ? 'Sub Admin' : 'Marketing Officer'
          }
        });
      }

      const { data, error } = await db.from('doctor_users').select('*').eq('phone', phone).maybeSingle();
      if (error || !data) {
        loginLockout.recordFailure(g.key);
        return res.status(401).json({ success: false, error: 'invalid_credentials' });
      }
      const check = await verifyPasswordAsync(password, data.password_hash ?? data.password);
      if (!check.ok) {
        loginLockout.recordFailure(g.key);
        return res.status(401).json({ success: false, error: 'invalid_credentials' });
      }
      loginLockout.recordSuccess(g.key);

      // Transparent migration: same password, stored value becomes a hash.
      if (check.needsUpgrade) {
        await db
          .from('doctor_users')
          .update({ password_hash: await hashPasswordAsync(password) })
          .eq('phone', phone);
      }

      if (data.status === 'pending') return res.json({ success: false, isPending: true, doctor: stripDoctorSecrets(data) });
      if (data.status === 'rejected') return res.json({ success: false, isRejected: true });
      if (data.status === 'suspended') return res.json({ success: false, isSuspended: true });
      if (data.valid_until && data.valid_until < new Date().toISOString().split('T')[0]) {
        return res.json({ success: false, isExpired: true, validUntil: data.valid_until });
      }

      const ttl = req.body?.remember ? 30 * 24 * 3600 : 24 * 3600;
      const token = signToken({ sub: data.id || phone, phone, role: 'doctor' }, g.secret, ttl);
      return res.json({ success: true, token, doctor: stripDoctorSecrets(data) });
    } catch (err) {
      console.error('[API /api/auth/login error]:', err?.message || err);
      return res.status(500).json({ success: false, error: 'server_error', fallback: true });
    }
  });

  // POST /api/auth/admin-login { phone, password, remember }
  app.post('/api/auth/admin-login', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.phone);
      const password = String(req.body?.password ?? '').trim();
      if (!ADMIN_PHONES.has(phone) || !password) {
        return res.status(401).json({ success: false, error: 'invalid_credentials' });
      }
      const g = guard(req, res, 'admin');
      if (!g) return;

      const db = getDb();
      const { data } = await db
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_admin_auth')
        .maybeSingle();
      const stored = data?.full_data?.password_hash;

      let ok = false;
      if (stored) {
        const check = await verifyPasswordAsync(password, stored);
        ok = check.ok;
        if (ok && check.needsUpgrade) {
          await db
            .from('prescriptions')
            .upsert(
              {
                id: 'sys_admin_auth',
                date: new Date().toISOString().split('T')[0],
                full_data: { ...data.full_data, password_hash: await hashPasswordAsync(password), updated_at: new Date().toISOString() }
              },
              { onConflict: 'id' }
            );
        }
      } else {
        // No custom password ever set: default still works (no forced
        // change). It is NOT written to the DB, so setting a custom
        // password later still permanently replaces it.
        ok = timingSafeStringEqual(password, DEFAULT_ADMIN_PASSWORD);
      }
      if (!ok) {
        loginLockout.recordFailure(g.key);
        return res.status(401).json({ success: false, error: 'invalid_credentials' });
      }
      loginLockout.recordSuccess(g.key);
      const ttl = req.body?.remember ? 7 * 24 * 3600 : 12 * 3600;
      const token = signToken({ sub: 'admin_master', phone: '01780960370', role: 'admin' }, g.secret, ttl);
      return res.json({
        success: true,
        isAdmin: true,
        token,
        doctor: {
          id: 'admin_master',
          full_name: 'System Super Admin',
          phone: '01780960370',
          role: 'admin',
          specialty: 'System Administrator'
        }
      });
    } catch (err) {
      console.error('[API /api/auth/admin-login error]:', err?.message || err);
      return res.status(500).json({ success: false, error: 'server_error', fallback: true });
    }
  });

  // POST /api/auth/assistant-login { phone (doctor), pin }
  app.post('/api/auth/assistant-login', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.phone);
      const pin = String(req.body?.pin ?? '').trim();
      if (!phone || !pin) return res.status(400).json({ success: false, error: 'phone_pin_required' });
      const g = guard(req, res, `assistant:${phone}`);
      if (!g) return;

      const db = getDb();
      const { data, error } = await db.from('doctor_users').select('*').eq('phone', phone).maybeSingle();
      if (error || !data) {
        loginLockout.recordFailure(g.key);
        return res.status(401).json({ success: false, error: 'doctor_not_found' });
      }
      const storedPin = data.full_data?.assistant_pin;
      let ok = false;
      if (storedPin) {
        const check = await verifyPasswordAsync(pin, storedPin);
        ok = check.ok;
        if (ok && check.needsUpgrade) {
          await db
            .from('doctor_users')
            .update({ full_data: { ...(data.full_data || {}), assistant_pin: await hashPasswordAsync(pin) } })
            .eq('phone', phone);
        }
      } else {
        ok = timingSafeStringEqual(pin, DEFAULT_ASSISTANT_PIN);
      }
      if (!ok) {
        loginLockout.recordFailure(g.key);
        return res.status(401).json({ success: false, error: 'invalid_pin' });
      }
      loginLockout.recordSuccess(g.key);
      const token = signToken({ sub: `assistant:${phone}`, phone, role: 'assistant' }, g.secret, 30 * 24 * 3600);
      return res.json({ success: true, token, doctor: stripDoctorSecrets(data) });
    } catch (err) {
      console.error('[API /api/auth/assistant-login error]:', err?.message || err);
      return res.status(500).json({ success: false, error: 'server_error', fallback: true });
    }
  });

  // POST /api/auth/change-password { phone, currentPassword, newPassword }
  // Voluntary change only; new password stored hashed.
  app.post('/api/auth/change-password', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.phone);
      const current = String(req.body?.currentPassword ?? '');
      const next = String(req.body?.newPassword ?? '');
      if (!phone || !current || next.length < 8) {
        return res.status(400).json({ success: false, error: 'invalid_request' });
      }
      const g = guard(req, res, phone);
      if (!g) return;
      const db = getDb();
      const { data, error } = await db.from('doctor_users').select('*').eq('phone', phone).maybeSingle();
      if (error || !data || !(await verifyPasswordAsync(current, data.password_hash ?? data.password)).ok) {
        loginLockout.recordFailure(g.key);
        return res.status(401).json({ success: false, error: 'invalid_credentials' });
      }
      loginLockout.recordSuccess(g.key);
      const { error: upErr } = await db
        .from('doctor_users')
        .update({ password_hash: await hashPasswordAsync(next) })
        .eq('phone', phone);
      if (upErr) return res.status(500).json({ success: false, error: 'server_error', fallback: true });
      return res.json({ success: true });
    } catch (err) {
      console.error('[API /api/auth/change-password error]:', err?.message || err);
      return res.status(500).json({ success: false, error: 'server_error', fallback: true });
    }
  });

  // POST /api/auth/admin-change-password { currentPassword, newPassword }
  app.post('/api/auth/admin-change-password', async (req, res) => {
    try {
      const current = String(req.body?.currentPassword ?? '').trim();
      const next = String(req.body?.newPassword ?? '').trim();
      if (!current || next.length < 8 || next === DEFAULT_ADMIN_PASSWORD) {
        return res.status(400).json({ success: false, error: 'invalid_request' });
      }
      const g = guard(req, res, 'admin');
      if (!g) return;
      const db = getDb();
      const { data } = await db
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_admin_auth')
        .maybeSingle();
      const stored = data?.full_data?.password_hash;
      const ok = stored
        ? (await verifyPasswordAsync(current, stored)).ok
        : timingSafeStringEqual(current, DEFAULT_ADMIN_PASSWORD);
      if (!ok) {
        loginLockout.recordFailure(g.key);
        return res.status(401).json({ success: false, error: 'invalid_credentials' });
      }
      loginLockout.recordSuccess(g.key);
      const { error: upErr } = await db.from('prescriptions').upsert(
        {
          id: 'sys_admin_auth',
          date: new Date().toISOString().split('T')[0],
          full_data: {
            ...(data?.full_data || {}),
            password_hash: await hashPasswordAsync(next),
            admin_phone: '01780960370',
            updated_at: new Date().toISOString()
          }
        },
        { onConflict: 'id' }
      );
      if (upErr) return res.status(500).json({ success: false, error: 'server_error', fallback: true });
      return res.json({ success: true });
    } catch (err) {
      console.error('[API /api/auth/admin-change-password error]:', err?.message || err);
      return res.status(500).json({ success: false, error: 'server_error', fallback: true });
    }
  });

  // POST /api/auth/assistant-pin { pin } with doctor token: set own PIN (hashed).
  app.post('/api/auth/assistant-pin', async (req, res) => {
    try {
      const claims = getTokenClaims(req);
      if (!claims || claims.role !== 'doctor') {
        return res.status(401).json({ success: false, error: 'auth_required', fallback: true });
      }
      const pin = String(req.body?.pin ?? '').trim();
      if (pin.length < 4) return res.status(400).json({ success: false, error: 'invalid_request' });
      const db = getDb();
      const { data, error } = await db
        .from('doctor_users')
        .select('full_data')
        .eq('phone', claims.phone)
        .maybeSingle();
      if (error || !data) return res.status(404).json({ success: false, error: 'doctor_not_found' });
      const { error: upErr } = await db
        .from('doctor_users')
        .update({ full_data: { ...(data.full_data || {}), assistant_pin: await hashPasswordAsync(pin) } })
        .eq('phone', claims.phone);
      if (upErr) return res.status(500).json({ success: false, error: 'server_error', fallback: true });
      return res.json({ success: true });
    } catch (err) {
      console.error('[API /api/auth/assistant-pin error]:', err?.message || err);
      return res.status(500).json({ success: false, error: 'server_error', fallback: true });
    }
  });
}
