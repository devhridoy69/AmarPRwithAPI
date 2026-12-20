// Phase A security helpers: CORS allowlist, rate limiting, failed-login
// lockout, and database-gateway operation guards. Pure functions/classes so
// they can be unit-tested without a database (see tests/security.test.mjs).
//
// These are guardrails, NOT authentication. Real session-token auth for
// /api/db/query is Phase B (see security-fix-plan.md).

export const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.amarprescription.top',
  'https://amarprescription.top',
  'https://www.hridoyislam.me',
  'https://hridoyislam.me',
  'https://amarprwithapi.vercel.app'
];

// ALLOWED_ORIGINS env (comma-separated) overrides the defaults when set.
// When unset we fall back to our own domains instead of allowing everyone.
export function resolveAllowedOrigins(envValue) {
  const fromEnv = String(envValue || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return fromEnv.length > 0 ? fromEnv : [...DEFAULT_ALLOWED_ORIGINS];
}

const LOCALHOST_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function isOriginAllowed(origin, allowedOrigins) {
  // Same-origin / non-browser requests send no Origin header.
  if (!origin) return true;
  const clean = String(origin).trim().replace(/\/+$/, '');
  if (LOCALHOST_ORIGIN.test(clean)) return true;
  return allowedOrigins.includes(clean);
}

// Sliding-window rate limiter. In-memory, so limits are per serverless
// instance — a speed bump against abuse, not a hard quota.
const RATE_LIMIT_MAX_KEYS = 10000;

export function createRateLimiter() {
  const hits = new Map(); // key -> { times: number[], windowMs }
  return function rateLimited(key, max, windowMs, now = Date.now()) {
    const entry = hits.get(key);
    const arr = (entry?.times || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) {
      hits.set(key, { times: arr, windowMs });
      return true;
    }
    arr.push(now);
    hits.set(key, { times: arr, windowMs });
    // Cleanup so the map cannot grow without bound. Each key expires on
    // its OWN window (the old sweep wrongly used the current call's
    // window for every key). Hard cap evicts oldest-inserted keys.
    if (hits.size > RATE_LIMIT_MAX_KEYS) {
      for (const [k, v] of hits) {
        if (v.times.every((t) => now - t >= v.windowMs)) hits.delete(k);
      }
      while (hits.size > RATE_LIMIT_MAX_KEYS) {
        hits.delete(hits.keys().next().value);
      }
    }
    return false;
  };
}

// Failed-login lockout: after `maxFailures` failures for a key, the key is
// locked for `lockMs`. Success clears the counter. In-memory per instance.
export class FailureLockout {
  constructor({ maxFailures = 5, lockMs = 15 * 60 * 1000 } = {}) {
    this.maxFailures = maxFailures;
    this.lockMs = lockMs;
    this.state = new Map(); // key -> { failures, lockedUntil }
  }

  isLocked(key, now = Date.now()) {
    const entry = this.state.get(key);
    if (!entry) return false;
    if (entry.lockedUntil && now < entry.lockedUntil) return true;
    if (entry.lockedUntil && now >= entry.lockedUntil) this.state.delete(key);
    return false;
  }

  recordFailure(key, now = Date.now()) {
    const entry = this.state.get(key) || { failures: 0, lockedUntil: 0 };
    entry.failures += 1;
    if (entry.failures >= this.maxFailures) {
      entry.lockedUntil = now + this.lockMs;
      entry.failures = 0;
    }
    this.state.set(key, entry);
    return this.isLocked(key, now);
  }

  recordSuccess(key) {
    this.state.delete(key);
  }
}

// Tables holding patient/doctor/config data. Wildcard substring searches on
// these are an enumeration vector (e.g. ilike '%123%' over prescriptions).
export const SENSITIVE_TABLES = new Set([
  'doctor_users',
  'prescriptions',
  'chamber_appointments',
  'app_settings'
]);

const MAX_LIMIT = 1000;
const MAX_IN_LIST = 500;

// Validate gateway operations before they reach PostgREST. Returns
// { ok: true } or { ok: false, message }.
export function validateGatewayOperations(table, operations) {
  const sensitive = SENSITIVE_TABLES.has(table);
  for (const op of operations || []) {
    const method = op?.method;
    const args = Array.isArray(op?.args) ? op.args : [];

    if (method === 'limit') {
      const n = Number(args[0]);
      if (!Number.isFinite(n) || n < 0 || n > MAX_LIMIT) {
        return { ok: false, message: 'Limit too large.' };
      }
    }
    if (method === 'range') {
      const from = Number(args[0]);
      const to = Number(args[1]);
      if (!Number.isFinite(from) || !Number.isFinite(to) || to - from > MAX_LIMIT) {
        return { ok: false, message: 'Range too large.' };
      }
    }
    if (method === 'in' && Array.isArray(args[1]) && args[1].length > MAX_IN_LIST) {
      return { ok: false, message: 'List too large.' };
    }
    if (sensitive && (method === 'like' || method === 'ilike')) {
      const pattern = String(args[1] ?? '');
      // rx_id lookup must be exact: '_' matches any single character and
      // '%' any run, so '___________________' or 'RX-%' would surface a
      // stranger's prescription without knowing its ID. Legit Rx IDs are
      // only letters/digits/hyphens (RX-XXXX-... or legacy RX-####).
      if (args[0] === 'rx_id' && /[%_\\]/.test(pattern)) {
        return { ok: false, message: 'Wildcard search not allowed on this table.' };
      }
      // Leading-wildcard = substring search over patient/doctor data.
      // Prefix search (e.g. appt_<phone>_<date>_%) stays allowed: the
      // assistant queue fallback depends on it.
      if (pattern.startsWith('%')) {
        return { ok: false, message: 'Wildcard search not allowed on this table.' };
      }
    }
    if (sensitive && method === 'or') {
      const expr = String(args[0] ?? '');
      if (expr.length > 2000 || /\.i?like\.%/i.test(expr) || /rx_id\.i?like\.[^,]*[%_\\]/i.test(expr)) {
        return { ok: false, message: 'Wildcard search not allowed on this table.' };
      }
    }
  }
  return { ok: true };
}
