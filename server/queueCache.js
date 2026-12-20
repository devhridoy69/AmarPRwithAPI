// Smart queue polling cache.
//
// The doctor workspace and assistant portal poll the serial queue every
// 15s. To keep that cheap, queue-shaped SELECTs
// through the gateway are cached per server instance for a few seconds
// and answered with a content hash: when the client's known hash still
// matches, the response is a tiny { unchanged: true } instead of the
// full patient list (no re-render, almost no bytes).
//
// Freshness: any gateway mutation to chamber_appointments/prescriptions
// invalidates the cache on the instance that handled the write, so the
// next poll (<=15s, or instantly via the Refresh button) sees it. Other instances converge
// within the TTL. Non-poll reads never use this cache (collect/save
// re-checks always read fresh).

import { createHash } from 'node:crypto';

export const QUEUE_CACHE_TTL_MS = 3000;

const QUEUE_TABLES = new Set(['chamber_appointments', 'prescriptions']);
const MUTATIONS = new Set(['insert', 'upsert', 'update', 'delete']);

// Only the exact read shapes the queue poll uses are cacheable:
// - chamber_appointments by doctor (+ date / upcoming range)
// - prescriptions appointment-fallback rows (id prefix appt_<phone>_...)
// Anything else (prescription history, sys rows, public Rx lookup)
// bypasses the cache completely.
export function isQueuePollQuery(table, operations) {
  if (!QUEUE_TABLES.has(table) || !Array.isArray(operations)) return false;
  if (operations.some((op) => MUTATIONS.has(op?.method))) return false;
  if (!operations.some((op) => op?.method === 'select')) return false;
  if (table === 'chamber_appointments') {
    return operations.some(
      (op) => op?.method === 'eq' && op.args?.[0] === 'doctor_phone' && op.args?.[1]
    );
  }
  // prescriptions: only the appt_ fallback prefix scan.
  return operations.some(
    (op) =>
      (op?.method === 'ilike' || op?.method === 'like') &&
      op.args?.[0] === 'id' &&
      String(op.args?.[1] || '').startsWith('appt_')
  );
}

export function queueCacheKey(table, operations, scope = '') {
  return `${scope}|${table}|${JSON.stringify(operations)}`;
}

export function hashQueueData(data) {
  return createHash('sha256').update(JSON.stringify(data ?? null)).digest('hex').slice(0, 24);
}

export function createQueueCache(ttlMs = QUEUE_CACHE_TTL_MS) {
  const entries = new Map(); // key -> { data, hash, expiresAt }
  return {
    get(key, now = Date.now()) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (now >= entry.expiresAt) {
        entries.delete(key);
        return undefined;
      }
      return entry;
    },
    set(key, data, now = Date.now()) {
      const entry = { data, hash: hashQueueData(data), expiresAt: now + ttlMs };
      // Bound memory: queue patterns per doctor are few; drop oldest.
      if (entries.size >= 500 && !entries.has(key)) {
        entries.delete(entries.keys().next().value);
      }
      entries.set(key, entry);
      return entry;
    },
    invalidateAll() {
      entries.clear();
    },
    get size() {
      return entries.size;
    }
  };
}
