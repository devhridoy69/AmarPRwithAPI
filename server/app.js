import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';
import { registerSmsRoutes } from './sms.js';

const app = express();

// Allowed origins (comma-separated in ALLOWED_ORIGINS env, or allow same-origin/all if unset)
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true
  })
);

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

// Health check endpoint
app.get('/api/health', (req, res) => {
  const configured = Boolean(
    process.env.SUPABASE_URL &&
    (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY)
  );
  res.json({
    ok: true,
    service: 'Amar Prescription Secure API',
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-express',
    databaseConfigured: configured,
    timestamp: new Date().toISOString()
  });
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
