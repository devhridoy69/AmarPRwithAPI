import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';
import { registerSmsRoutes } from './sms.js';
import {
  checkOnlineBookingAllowed,
  detectOnlineBookingWrite,
  invalidateAppointmentSettingsCache,
  APPOINTMENT_SETTINGS_ROW
} from './appointmentSettings.js';
import { gzipApiResponses } from './compression.js';
import { createQueueCache, isQueuePollQuery, queueCacheKey } from './queueCache.js';
import { registerSitemapRoute } from './sitemap.js';
import { registerPublicLandingRoute } from './publicLanding.js';
import {
  resolveAllowedOrigins,
  isOriginAllowed,
  createRateLimiter,
  validateGatewayOperations
} from './security.js';
import {
  registerAuthRoutes,
  getTokenClaims,
  isEnforceMode,
  authorizeGateway,
  sanitizeGatewayResult,
  hashPasswordAsync
} from './auth.js';
import {
  registerTeamRoutes,
  loadTeamMembers,
  invalidateTeamMembersCache,
  TEAM_ACCOUNTS_ROW,
  appendTeamActivity,
  describeGatewayMutation,
  expandPermissions,
  hasPermission,
  requiredDoctorUpdatePermissions,
  requiredSysWritePermissions
} from './team.js';
import {
  DOCTOR_OWNERS_ROW,
  LANDING_DOCTOR_OWNERS_ROW,
  loadOwnerMaps,
  saveOwnerMap,
  stampOwners,
  removeOwners,
  canEditKey,
  scopeDoctorUserRows,
  scopePrescriptionRows,
  scopeAppointmentRows,
  scopeSysRowData,
  mergeTeamSysWrite,
  landingWriteDiff
} from './doctorScope.js';

const app = express();
app.disable('x-powered-by');
// Behind Vercel's proxy: trust exactly one hop so req.ip is the client IP
// Vercel appended to X-Forwarded-For. Client-supplied XFF entries sit to
// the left of that hop and are ignored, so the rate-limit key cannot be
// spoofed by sending a fake X-Forwarded-For header. Do not raise this.
app.set('trust proxy', 1);

// Gzip API JSON (static files are already brotli via Vercel CDN).
app.use('/api', gzipApiResponses);

// Allowed origins: ALLOWED_ORIGINS env (comma-separated) overrides; when
// unset, only our own domains (+ localhost dev) are allowed. Previously an
// unset env reflected ANY origin with credentials — do not restore that.
const allowedOrigins = resolveAllowedOrigins(process.env.ALLOWED_ORIGINS);

app.use(
  cors({
    origin: (origin, callback) => callback(null, isOriginAllowed(origin, allowedOrigins)),
    credentials: true
  })
);

const gatewayRateLimited = createRateLimiter();

// Queue polling support: short per-instance cache + content hash so
// unchanged polls cost no database query and almost no bytes. Only
// requests explicitly marked x-queue-poll use it; every other read
// (collect/save re-checks, history, public lookup) stays fresh.
const queueCache = createQueueCache();

// Dual-mode visibility: count legacy (tokenless, non-public) gateway calls.
const legacyGatewayHits = { count: 0, lastLogAt: 0 };

// Body limit: 1 MB by default. Only the admin Full Database restore
// path (gateway writes carrying the admin-session header, batches of
// restored rows) keeps the old 15 MB allowance. The header alone grants
// nothing — gateway authorization still applies to the write itself.
const jsonSmall = express.json({ limit: '1mb' });
const jsonRestore = express.json({ limit: '15mb' });
app.use((req, res, next) => {
  const isRestoreBatch =
    req.path === '/api/db/query' && req.headers['x-admin-request'] === 'true';
  return (isRestoreBatch ? jsonRestore : jsonSmall)(req, res, next);
});

// Clean JSON for oversized/malformed bodies instead of Express HTML.
app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ data: null, error: { message: 'Request too large.' } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ data: null, error: { message: 'Invalid JSON.' } });
  }
  return next(err);
});

// Lazy server-side Supabase client (uses secret env vars, never exposed to browser)
let cachedSupabase = null;
export function getServerSupabase() {
  if (cachedSupabase) return cachedSupabase;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  if (!url || !key) {
    throw new Error('Server database credentials (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) are not configured.');
  }
  cachedSupabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return cachedSupabase;
}

// Strict table allowlist — prevents probing or touching unauthorized tables
const ALLOWED_TABLES = new Set([
  'doctor_users',
  'prescriptions',
  'chamber_appointments',
  'Medicine_Database',
  'investigationchart',
  'app_settings'
]);

// Tables where public write/delete is blocked unless explicitly marked as admin restore
const READ_ONLY_CATALOG_TABLES = new Set([
  'Medicine_Database',
  'investigationchart'
]);

// Allowed PostgREST query builder methods
const ALLOWED_METHODS = new Set([
  'select',
  'insert',
  'upsert',
  'update',
  'delete',
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'like',
  'ilike',
  'in',
  'or',
  'is',
  'not',
  'order',
  'limit',
  'range',
  'single',
  'maybeSingle'
]);

// Health check endpoint (minimal on purpose: no runtime/config details)
app.get('/api/health', (req, res) => {
  // CDN-cacheable: health checks mostly hit the edge, not the function.
  res.set('Cache-Control', 'public, max-age=30, s-maxage=30');
  res.json({ ok: true });
});

// Secure database gateway endpoint
app.post('/api/db/query', async (req, res) => {
  try {
    const { table, operations } = req.body || {};

    if (!table || !ALLOWED_TABLES.has(table)) {
      return res.status(403).json({
        data: null,
        error: { message: 'Access to requested resource is not allowed.' }
      });
    }

    if (!Array.isArray(operations) || operations.length === 0 || operations.length > 25) {
      return res.status(400).json({
        data: null,
        error: { message: 'Invalid query operations.' }
      });
    }

    // Phase A guardrails (real auth is Phase B): per-IP rate limits and
    // wildcard/limit caps so the gateway cannot be bulk-scraped or used
    // for substring enumeration of patient/doctor data. Limits are
    // generous — the app polls the queue every ~15s per device.
    const isMutation = operations.some((op) =>
      ['insert', 'upsert', 'update', 'delete'].includes(op?.method)
    );
    if (
      gatewayRateLimited(`gw:${req.ip}`, 600, 60 * 1000) ||
      (isMutation && gatewayRateLimited(`gw-mut:${req.ip}`, 200, 60 * 1000))
    ) {
      return res.status(429).json({
        data: null,
        error: { message: 'Too many requests. Please retry shortly.' }
      });
    }
    const opsCheck = validateGatewayOperations(table, operations);
    if (!opsCheck.ok) {
      return res.status(400).json({
        data: null,
        error: { message: opsCheck.message }
      });
    }

    // Phase B auth (dual-mode): a valid token scopes the caller to its own
    // rows; no token still works as legacy until AUTH_ENFORCE=1, but is
    // counted/logged so we can see when every live flow sends a token.
    let claims = getTokenClaims(req);
    const enforce = isEnforceMode();
    // Team token: re-check the account on every request so disabling a
    // member or changing permissions takes effect immediately.
    if (claims?.role === 'team') {
      try {
        const members = await loadTeamMembers(getServerSupabase());
        const member = members.find((m) => m.id === claims.sub);
        if (!member || member.active === false) {
          return res.status(403).json({
            data: null,
            error: { message: 'Team account is disabled.', code: 'team_disabled' }
          });
        }
        claims = { ...claims, teamRole: member.role, name: member.name, permissions: expandPermissions(member.permissions) };
      } catch {
        return res.status(503).json({ data: null, error: { message: 'Team account check failed.' } });
      }
    }
    const authz = authorizeGateway({ table, operations, claims, enforce });
    if (!authz.allowed) {
      return res.status(403).json({
        data: null,
        error: { message: 'Not authorized for this data.', code: authz.reason }
      });
    }
    if (!claims && !authz.public) {
      legacyGatewayHits.count += 1;
      const now = Date.now();
      if (now - legacyGatewayHits.lastLogAt > 60 * 1000) {
        legacyGatewayHits.lastLogAt = now;
        // Table + method only — never patient data or payloads.
        console.warn(
          `[gateway] legacy unauthenticated calls (dual-mode): total=${legacyGatewayHits.count} last=${table}:${operations.map((o) => o?.method).join(',')}`
        );
      }
    }

    // Protect catalog tables from unauthorized public deletes/updates.
    // Admin token is the real credential; the legacy header only counts in
    // dual-mode.
    if (READ_ONLY_CATALOG_TABLES.has(table) && isMutation) {
      const okAdmin =
        claims?.role === 'admin' || (!enforce && req.headers['x-admin-request'] === 'true');
      if (!okAdmin) {
        return res.status(403).json({
          data: null,
          error: { message: 'Write access to catalog table requires admin privileges.' }
        });
      }
    }

    const db = getServerSupabase();

    // Public online booking spam guard: a patient booking create from a
    // tokenless caller is limited per IP (a real patient books once or
    // twice; staff manual serials carry a token and are exempt).
    if (isMutation && !claims && detectOnlineBookingWrite(table, operations)) {
      if (gatewayRateLimited(`gw-book:${req.ip}`, 20, 60 * 60 * 1000)) {
        return res.status(429).json({
          data: null,
          error: { message: 'Too many appointment requests. Please retry later.' }
        });
      }
    }

    // Online appointment on/off: a doctor who turned it off must not
    // receive new patient bookings, even if the booking page is bypassed
    // and the gateway is called directly. Staff tokens (doctor/assistant
    // manual serials) and edits of existing bookings are unaffected.
    if (isMutation) {
      const bookingCheck = await checkOnlineBookingAllowed({ table, operations, claims, db });
      if (!bookingCheck.allowed) {
        return res.status(403).json({
          data: null,
          error: { message: bookingCheck.notice, code: 'online_appointment_closed' }
        });
      }
    }

    // Ownership check for by-id mutations the pure predicate cannot scope:
    // doctor/assistant deleting a prescription or changing an appointment
    // by id must own that row.
    if (claims && claims.role !== 'admin' && isMutation) {
      const idEq = operations.find((op) => op?.method === 'eq' && op.args?.[0] === 'id')?.args?.[1];
      const phone = String(claims.phone || '').trim().replace(/\s+/g, '');
      if (table === 'prescriptions' && idEq !== undefined && !String(idEq).startsWith('sys_') && !String(idEq).startsWith('appt_')) {
        const { data: row } = await db
          .from('prescriptions')
          .select('full_data')
          .eq('id', String(idEq))
          .maybeSingle();
        if (row && String(row.full_data?.doctorPhone || '').trim().replace(/\s+/g, '') !== phone) {
          return res.status(403).json({
            data: null,
            error: { message: 'Not authorized for this data.', code: 'prescriptions_not_own' }
          });
        }
      }
      if (table === 'chamber_appointments' && idEq !== undefined) {
        const { data: row } = await db
          .from('chamber_appointments')
          .select('doctor_phone')
          .eq('id', String(idEq))
          .maybeSingle();
        if (row && String(row.doctor_phone || '').trim().replace(/\s+/g, '') !== phone) {
          return res.status(403).json({
            data: null,
            error: { message: 'Not authorized for this data.', code: 'appointments_not_own' }
          });
        }
      }
    }
    // Granular team enforcement: diff the incoming write against the
    // current row so each individual action (create/edit/delete/approve/
    // plan change...) needs its own permission. Unchanged fields in an
    // edit-form save require nothing extra.
    let teamRequiredPermissions = null;
    if (claims?.role === 'team' && isMutation && !hasPermission(claims, 'system.import_database')) {
      const payloadRows = operations
        .filter((op) => ['insert', 'upsert', 'update'].includes(op?.method))
        .flatMap((op) => (Array.isArray(op.args?.[0]) ? op.args[0] : [op.args?.[0]]))
        .filter((r) => r && typeof r === 'object');
      const idEq = operations.find((op) => op?.method === 'eq' && op.args?.[0] === 'id')?.args?.[1];
      if (table === 'prescriptions' && payloadRows.length &&
          payloadRows.every((r) => String(r.id || '').startsWith('sys_'))) {
        teamRequiredPermissions = [];
        for (const row of payloadRows) {
          const { data: current } = await db
            .from('prescriptions').select('full_data').eq('id', String(row.id)).maybeSingle();
          teamRequiredPermissions.push(
            ...requiredSysWritePermissions(String(row.id), current?.full_data, row.full_data)
          );
        }
      } else if (table === 'doctor_users' && payloadRows.length &&
                 operations.some((op) => op?.method === 'update' || op?.method === 'upsert')) {
        const phoneEq = operations.find((op) => op?.method === 'eq' && op.args?.[0] === 'phone')?.args?.[1];
        const phone = String(phoneEq || payloadRows[0]?.phone || '').trim().replace(/\s+/g, '');
        let current = null;
        if (phone) {
          const { data } = await db.from('doctor_users').select('*').eq('phone', phone).maybeSingle();
          current = data;
        }
        if (!current && idEq !== undefined) {
          const { data } = await db.from('doctor_users').select('*').eq('id', idEq).maybeSingle();
          current = data;
        }
        if (current) {
          const payload = payloadRows[0];
          const changedFields = Object.keys(payload).filter(
            (f) => JSON.stringify(current[f] ?? null) !== JSON.stringify(payload[f] ?? null)
          );
          teamRequiredPermissions = requiredDoctorUpdatePermissions(changedFields, payload);
        } else {
          // No existing row: upsert would create the doctor.
          teamRequiredPermissions = ['doctors.create'];
        }
      } else if (table === 'doctor_users' && operations.some((op) => op?.method === 'insert')) {
        teamRequiredPermissions = ['doctors.create'];
      } else if (operations.some((op) => op?.method === 'delete')) {
        teamRequiredPermissions = ['doctors.delete'];
      }
      if (teamRequiredPermissions) {
        teamRequiredPermissions = [...new Set(teamRequiredPermissions)];
        const missing = teamRequiredPermissions.filter((perm) => !hasPermission(claims, perm));
        if (missing.length) {
          return res.status(403).json({
            data: null,
            error: { message: `Not authorized: missing permission ${missing.join(', ')}`, code: `permission_${missing[0]}` }
          });
        }
      }
    }

    // Admin-panel data scoping: a team member only sees/touches doctors
    // they added (main admin sees all; legacy unowned doctors are main-
    // admin only). Ownership maps are loaded once for admin/team calls
    // on the scoped tables; writes are merged/checked here, reads are
    // filtered on the result below.
    let ownerMaps = null;
    const pendingOwnerChanges = {
      doctorStamp: [], doctorRemove: [], landingStamp: [], landingRemove: []
    };
    if ((claims?.role === 'admin' || claims?.role === 'team') &&
        ['doctor_users', 'prescriptions', 'chamber_appointments'].includes(table)) {
      try {
        ownerMaps = await loadOwnerMaps(db);
      } catch {
        if (claims.role === 'team') {
          return res.status(503).json({ data: null, error: { message: 'Scope check failed.' } });
        }
      }
    }
    if (ownerMaps && isMutation) {
      const payloadRows = operations
        .filter((op) => ['insert', 'upsert', 'update'].includes(op?.method))
        .flatMap((op) => (Array.isArray(op.args?.[0]) ? op.args[0] : [op.args?.[0]]))
        .filter((r) => r && typeof r === 'object');
      const notOwn = () => res.status(403).json({
        data: null,
        error: { message: 'This doctor was added by someone else.', code: 'not_own_doctor' }
      });

      if (table === 'doctor_users') {
        const eqPhone = operations.find((op) => op?.method === 'eq' && op.args?.[0] === 'phone')?.args?.[1];
        const eqId = operations.find((op) => op?.method === 'eq' && op.args?.[0] === 'id')?.args?.[1];
        const orArg = operations.find((op) => op?.method === 'or')?.args?.[0] || '';
        const orPhone = String(orArg).match(/phone\.eq\.([^,]+)/)?.[1];
        const orId = String(orArg).match(/id\.eq\.([^,]+)/)?.[1];
        const targetPhones = [...new Set(
          [...payloadRows.map((r) => r.phone), eqPhone, orPhone]
            .map((p) => String(p || '').trim().replace(/\s+/g, ''))
            .filter(Boolean)
        )];
        const targetIds = [...new Set([eqId, orId].filter(Boolean).map(String))];
        let existing = [];
        if (targetPhones.length) {
          const { data } = await db.from('doctor_users').select('id, phone').in('phone', targetPhones);
          existing = data || [];
        }
        if (targetIds.length) {
          const { data } = await db.from('doctor_users').select('id, phone').in('id', targetIds);
          existing = [...existing, ...(data || [])];
        }
        const isDelete = operations.some((op) => op?.method === 'delete');
        if (claims.role === 'team' && existing.some((row) => !canEditKey(ownerMaps.doctorOwners, row.phone, claims))) {
          return notOwn();
        }
        if (isDelete) {
          pendingOwnerChanges.doctorRemove.push(...existing.map((row) => row.phone));
        } else {
          // Stamp only genuinely new doctors; first creator wins.
          const existingPhones = new Set(existing.map((row) => String(row.phone || '').trim().replace(/\s+/g, '')));
          pendingOwnerChanges.doctorStamp.push(
            ...targetPhones.filter((phone) => !existingPhones.has(phone))
          );
        }
      }

      if (table === 'prescriptions') {
        // Deleting a doctor's prescriptions: own doctors only for team.
        const doctorPhoneEq = operations.find(
          (op) => op?.method === 'eq' && op.args?.[0] === 'full_data->>doctorPhone'
        )?.args?.[1];
        if (claims.role === 'team' && operations.some((op) => op?.method === 'delete') &&
            doctorPhoneEq !== undefined &&
            !canEditKey(ownerMaps.doctorOwners, doctorPhoneEq, claims)) {
          return notOwn();
        }
        // Shared sys_* blob writes: merge a team member's slice into the
        // stored blob so other doctors/entries are never wiped, and
        // track landing-doctor creators.
        for (const row of payloadRows) {
          const rowId = String(row.id || '');
          if (!rowId.startsWith('sys_')) continue;
          if (rowId === DOCTOR_OWNERS_ROW || rowId === LANDING_DOCTOR_OWNERS_ROW) {
            return res.status(403).json({
              data: null,
              error: { message: 'Not authorized for this data.', code: 'owner_rows_admin_only' }
            });
          }
          const { data: current } = await db
            .from('prescriptions').select('full_data').eq('id', rowId).maybeSingle();
          if (claims.role === 'team') {
            const merged = mergeTeamSysWrite(rowId, current?.full_data, row.full_data, ownerMaps, claims);
            if (merged.error) return notOwn();
            row.full_data = merged.data;
            if (rowId === 'sys_landing_doctors') {
              pendingOwnerChanges.landingStamp.push(...merged.addedKeys);
              pendingOwnerChanges.landingRemove.push(...merged.removedKeys);
            }
          } else if (rowId === 'sys_landing_doctors') {
            const diff = landingWriteDiff(current?.full_data, row.full_data);
            pendingOwnerChanges.landingStamp.push(...diff.addedKeys);
            pendingOwnerChanges.landingRemove.push(...diff.removedKeys);
            // Creator fields are gateway annotation only, never stored in
            // the public blob.
            if (Array.isArray(row.full_data?.doctors)) {
              row.full_data = {
                ...row.full_data,
                doctors: row.full_data.doctors.map(({ createdBy: _cb, createdByName: _cbn, ...doc }) => doc)
              };
            }
          }
        }
      }
    }

    // Queue poll fast path (after auth above, so scope is enforced):
    // serve the 3s cache, or a tiny unchanged reply when the client's
    // known hash still matches. Cache key includes caller scope so a
    // result is never shared across different authorizations.
    const isQueuePoll =
      claims?.role !== 'team' &&
      req.headers['x-queue-poll'] === '1' && isQueuePollQuery(table, operations);
    const queueKey = isQueuePoll
      ? queueCacheKey(table, operations, claims ? `${claims.role}:${claims.phone || ''}` : 'legacy')
      : null;
    if (isQueuePoll) {
      const cached = queueCache.get(queueKey);
      if (cached) {
        if (req.headers['x-known-hash'] && req.headers['x-known-hash'] === cached.hash) {
          return res.status(200).json({ data: null, error: null, count: null, unchanged: true, hash: cached.hash });
        }
        return res.status(200).json({ data: cached.data, error: null, count: null, hash: cached.hash });
      }
    }

    let query = db.from(table);

    for (const op of operations) {
      const method = op?.method;
      const args = Array.isArray(op?.args) ? op.args : [];

      if (!ALLOWED_METHODS.has(method) || typeof query[method] !== 'function') {
        return res.status(400).json({
          data: null,
          error: { message: `Unsupported operation: ${String(method)}` }
        });
      }

      query = query[method](...args);
    }

    const result = await query;
    // Any queue-affecting write drops the poll cache on this instance,
    // so the next poll re-reads and the new/changed patient shows.
    if (isMutation && !result.error && (table === 'chamber_appointments' || table === 'prescriptions')) {
      queueCache.invalidateAll();
    }
    if (isQueuePoll && !result.error) {
      const entry = queueCache.set(queueKey, result.data ?? null);
      if (req.headers['x-known-hash'] && req.headers['x-known-hash'] === entry.hash) {
        return res.status(200).json({ data: null, error: null, count: null, unchanged: true, hash: entry.hash });
      }
      return res.status(200).json({ data: entry.data, error: null, count: result.count ?? null, hash: entry.hash });
    }
    if (isMutation && !result.error && table === 'prescriptions') {
      // Keep the 30s settings/team caches honest: a write to either
      // shared row through this instance invalidates immediately.
      const writtenIds = operations
        .filter((op) => ['insert', 'upsert', 'update'].includes(op?.method))
        .flatMap((op) => (Array.isArray(op.args?.[0]) ? op.args[0] : [op.args?.[0]]))
        .map((r) => String(r?.id || ''));
      const eqId = operations.find((op) => op?.method === 'eq' && op.args?.[0] === 'id')?.args?.[1];
      if (eqId !== undefined) writtenIds.push(String(eqId));
      if (writtenIds.includes(APPOINTMENT_SETTINGS_ROW)) invalidateAppointmentSettingsCache();
      if (writtenIds.includes(TEAM_ACCOUNTS_ROW)) invalidateTeamMembersCache();
    }
    // Persist creator stamps / removals after a successful write. A stamp
    // failure never fails the doctor creation itself, but is logged: the
    // doctor would stay main-admin-only until re-added/assigned.
    if (ownerMaps && isMutation && !result.error &&
        (pendingOwnerChanges.doctorStamp.length || pendingOwnerChanges.doctorRemove.length ||
         pendingOwnerChanges.landingStamp.length || pendingOwnerChanges.landingRemove.length)) {
      try {
        if (pendingOwnerChanges.doctorStamp.length || pendingOwnerChanges.doctorRemove.length) {
          ownerMaps.doctorOwners = removeOwners(
            stampOwners(ownerMaps.doctorOwners, pendingOwnerChanges.doctorStamp, claims),
            pendingOwnerChanges.doctorRemove
          );
          await saveOwnerMap(db, DOCTOR_OWNERS_ROW, ownerMaps.doctorOwners);
        }
        if (pendingOwnerChanges.landingStamp.length || pendingOwnerChanges.landingRemove.length) {
          ownerMaps.landingOwners = removeOwners(
            stampOwners(ownerMaps.landingOwners, pendingOwnerChanges.landingStamp, claims),
            pendingOwnerChanges.landingRemove
          );
          await saveOwnerMap(db, LANDING_DOCTOR_OWNERS_ROW, ownerMaps.landingOwners);
        }
      } catch (err) {
        console.error('[doctor scope] owner stamp failed:', err?.message || err);
      }
    }
    if (claims?.role === 'team' && isMutation && !result.error) {
      const { action, target } = describeGatewayMutation(table, operations, teamRequiredPermissions);
      await appendTeamActivity(getServerSupabase(), {
        actor_id: claims.sub,
        actor_name: claims.name || claims.phone,
        actor_role: claims.teamRole || 'team',
        action,
        target
      });
    }
    // Scope admin/team reads (and mutation echoes) to the caller's doctors.
    let scopedData = result.data ?? null;
    if (ownerMaps && scopedData && !result.error) {
      if (table === 'doctor_users') {
        scopedData = scopeDoctorUserRows(scopedData, ownerMaps.doctorOwners, claims);
      } else if (table === 'chamber_appointments') {
        scopedData = scopeAppointmentRows(scopedData, ownerMaps.doctorOwners, claims);
      } else if (table === 'prescriptions') {
        const scopeRow = (row) => {
          if (!row || typeof row !== 'object') return row;
          if (String(row.id || '').startsWith('sys_')) {
            return { ...row, full_data: scopeSysRowData(String(row.id), row.full_data, ownerMaps, claims) };
          }
          return row;
        };
        const rows = Array.isArray(scopedData) ? scopedData.map(scopeRow) : scopeRow(scopedData);
        const patientRows = (Array.isArray(rows) ? rows : [rows])
          .filter((row) => row && !String(row.id || '').startsWith('sys_'));
        if (claims.role === 'team' && patientRows.length) {
          const kept = new Set(scopePrescriptionRows(patientRows, ownerMaps.doctorOwners, claims));
          scopedData = Array.isArray(rows)
            ? rows.filter((row) => String(row?.id || '').startsWith('sys_') || kept.has(row))
            : kept.has(rows) ? rows : null;
        } else {
          scopedData = rows;
        }
      }
    }
    return res.status(200).json({
      data: sanitizeGatewayResult(table, scopedData, claims, enforce),
      error: result.error ? { message: result.error.message, code: result.error.code } : null,
      count: result.count ?? null
    });
  } catch (err) {
    console.error('[API /api/db/query error]:', err?.message || err);
    return res.status(500).json({
      data: null,
      error: { message: err?.message || 'Internal server error' }
    });
  }
});

registerSitemapRoute(app, getServerSupabase);
registerPublicLandingRoute(app, getServerSupabase);
registerAuthRoutes(app, getServerSupabase);
registerTeamRoutes(app, getServerSupabase, { getTokenClaims, hashPassword: hashPasswordAsync });
registerSmsRoutes(app, getServerSupabase);

export default app;
