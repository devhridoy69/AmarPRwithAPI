import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';
import { registerSmsRoutes } from './sms.js';
import {
  resolveAllowedOrigins,
  isOriginAllowed,
  createRateLimiter,
  validateGatewayOperations
} from './security.js';

const app = express();
app.disable('x-powered-by');
// Behind Vercel's proxy: trust one hop so req.ip is the real client IP
// (rate limits below key on it).
app.set('trust proxy', 1);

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

// Support large JSON payloads (e.g. Full Database ZIP restore batches)
app.use(express.json({ limit: '15mb' }));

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
    // generous — the app polls the queue every ~7s per device.
    const isMutation = operations.some((op) =>
      ['insert', 'upsert', 'update', 'delete'].includes(op?.method)
    );
    if (
      gatewayRateLimited(`gw:${req.ip}`, 900, 60 * 1000) ||
      (isMutation && gatewayRateLimited(`gw-mut:${req.ip}`, 300, 60 * 1000))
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

    // Protect catalog tables from unauthorized public deletes/updates
    if (READ_ONLY_CATALOG_TABLES.has(table)) {
      const hasMutation = operations.some((op) =>
        ['insert', 'upsert', 'update', 'delete'].includes(op?.method)
      );
      if (hasMutation) {
        const adminHeader = req.headers['x-admin-request'];
        if (adminHeader !== 'true') {
          return res.status(403).json({
            data: null,
            error: { message: 'Write access to catalog table requires admin privileges.' }
          });
        }
      }
    }

    const db = getServerSupabase();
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
    return res.status(200).json({
      data: result.data ?? null,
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

registerSmsRoutes(app, getServerSupabase);

export default app;
