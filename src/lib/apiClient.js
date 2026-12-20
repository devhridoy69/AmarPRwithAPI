import { authHeaders, clearAuthToken, getActiveAuthRole } from './authToken';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const CHAINABLE_METHODS = [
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
];

function isAdminSessionActive() {
  try {
    return typeof window !== 'undefined' && Boolean(localStorage.getItem('amar_rx_admin_session'));
  } catch {
    return false;
  }
}

// Queue-poll hash memory: query key -> { hash, data }. A poll sends
// its known hash; the server replies { unchanged: true } (tiny) when
// the queue has not changed, and we hand back the remembered data.
// Any mutation through this client drops the memory so the next read
// is full and fresh.
const pollHashMemory = new Map();

class ApiQueryBuilder {
  constructor(table) {
    this._table = table;
    this._operations = [];
    this._promise = null;
    this._poll = false;

    for (const method of CHAINABLE_METHODS) {
      this[method] = (...args) => {
        this._operations.push({ method, args });
        return this;
      };
    }
  }

  // Mark a read as a background queue poll (15s): enables the server
  // short cache + hash/unchanged fast path. Never use for reads that
  // must be fresh (collect/save re-checks).
  poll() {
    this._poll = true;
    return this;
  }

  _execute() {
    if (!this._promise) {
      const pollKey = this._poll
        ? `${this._table}|${JSON.stringify(this._operations)}`
        : null;
      const isMutation = this._operations.some((op) =>
        ['insert', 'upsert', 'update', 'delete'].includes(op.method)
      );
      const doFetch = (withToken) => {
        const headers = { 'Content-Type': 'application/json' };
        if (isAdminSessionActive()) {
          headers['x-admin-request'] = 'true';
        }
        if (this._poll) {
          headers['x-queue-poll'] = '1';
          const known = pollHashMemory.get(pollKey);
          if (known?.hash) headers['x-known-hash'] = known.hash;
        }
        if (withToken) Object.assign(headers, authHeaders());
        return fetch(`${API_BASE_URL}/api/db/query`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            table: this._table,
            operations: this._operations
          })
        });
      };

      this._promise = doFetch(true)
        .then(async (res) => {
          // Expired/invalid token: drop it and retry once tokenless.
          // Dual-mode legacy path then succeeds; never kick the doctor out
          // mid-chamber over a stale token.
          if ((res.status === 401 || res.status === 403) && authHeaders().Authorization) {
            clearAuthToken(getActiveAuthRole() || undefined);
            return doFetch(false);
          }
          return res;
        })
        .then(async (res) => {
          const json = await res.json().catch(() => null);
          if (!res.ok) {
            return {
              data: null,
              error: json?.error || { message: `API request failed (${res.status})` },
              count: null
            };
          }
          if (isMutation && !json?.error) pollHashMemory.clear();
          if (this._poll && json?.unchanged) {
            const known = pollHashMemory.get(pollKey);
            if (known) return { data: known.data, error: null, count: null, unchanged: true };
            // Hash matched but we hold no copy (should not happen):
            // drop the hash and refetch full once.
            pollHashMemory.delete(pollKey);
            this._poll = false;
            this._promise = null;
            return this._execute();
          }
          if (this._poll && json?.hash) {
            pollHashMemory.set(pollKey, { hash: json.hash, data: json?.data ?? null });
          }
          return {
            data: json?.data ?? null,
            error: json?.error ?? null,
            count: json?.count ?? null
          };
        })
        .catch((err) => ({
          data: null,
          error: { message: err?.message || 'Network error contacting API server' },
          count: null
        }));
    }
    return this._promise;
  }

  then(resolve, reject) {
    return this._execute().then(resolve, reject);
  }

  catch(reject) {
    return this._execute().catch(reject);
  }

  finally(onFinally) {
    return this._execute().finally(onFinally);
  }
}

export function createApiClient() {
  return {
    from(table) {
      return new ApiQueryBuilder(table);
    }
  };
}
