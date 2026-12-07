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

class ApiQueryBuilder {
  constructor(table) {
    this._table = table;
    this._operations = [];
    this._promise = null;

    for (const method of CHAINABLE_METHODS) {
      this[method] = (...args) => {
        this._operations.push({ method, args });
        return this;
      };
    }
  }

  _execute() {
    if (!this._promise) {
      const headers = { 'Content-Type': 'application/json' };
      if (isAdminSessionActive()) {
        headers['x-admin-request'] = 'true';
      }

      this._promise = fetch(`${API_BASE_URL}/api/db/query`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          table: this._table,
          operations: this._operations
        })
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
