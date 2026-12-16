// Phase B session token storage. Tokens are issued by /api/auth/* after
// server-side password/PIN verification and sent as Authorization: Bearer
// on gateway + SMS calls. Dual-mode: if no token exists (AUTH_SECRET not
// set yet, legacy session, offline), requests simply go without one and
// keep working as before until AUTH_ENFORCE=1.
//
// One slot per role so doctor + assistant + admin on the same device do not
// overwrite each other; the most recently used role is the active one.

const TOKEN_KEY = 'amar_rx_auth_tokens';
const ACTIVE_KEY = 'amar_rx_auth_active_role';

function readTokens() {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function setAuthToken(role, token) {
  if (!role || !token || typeof window === 'undefined') return;
  try {
    const tokens = readTokens();
    tokens[role] = token;
    localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
    localStorage.setItem(ACTIVE_KEY, role);
  } catch {}
}

export function setActiveAuthRole(role) {
  try {
    if (role) localStorage.setItem(ACTIVE_KEY, role);
  } catch {}
}

export function getAuthToken() {
  if (typeof window === 'undefined') return null;
  try {
    const tokens = readTokens();
    const active = localStorage.getItem(ACTIVE_KEY);
    return tokens[active] || tokens.doctor || tokens.admin || tokens.team || tokens.assistant || null;
  } catch {
    return null;
  }
}

export function getActiveAuthRole() {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function clearAuthToken(role) {
  if (typeof window === 'undefined') return;
  try {
    if (!role) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(ACTIVE_KEY);
      return;
    }
    const tokens = readTokens();
    delete tokens[role];
    localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
  } catch {}
}

export function authHeaders() {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
