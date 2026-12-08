const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const cleanPhone = (p = '') => String(p || '').trim().replace(/\s+/g, '');
const codeKey = (phone) => `amar_rx_booking_code_${cleanPhone(phone)}`;

async function post(path, body) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Request failed');
  return json;
}

/** Permanent, non-phone public code for a doctor (cached locally). */
export async function getBookingCode(phone) {
  const p = cleanPhone(phone);
  if (!p) return null;
  try {
    const cached = localStorage.getItem(codeKey(p));
    if (cached) return cached;
  } catch {}
  try {
    const { code } = await post('/api/public/booking-code', { phone: p });
    if (code) {
      try { localStorage.setItem(codeKey(p), code); } catch {}
      return code;
    }
  } catch {}
  return null;
}

export function buildBookingUrl(code, origin) {
  const base = origin || (typeof window !== 'undefined' ? window.location.origin : 'https://www.amarprescription.top');
  return code ? `${base}/?book=${encodeURIComponent(code)}` : '';
}

/** Turn a ?book= value (new code OR legacy phone) into the doctor's phone. */
export async function resolveBookingParam(value) {
  const v = String(value || '').trim();
  if (!v) return null;
  if (/^\+?\d{6,}$/.test(v)) return v; // legacy links that still contain the phone
  try {
    const res = await fetch(`${API_BASE_URL}/api/public/resolve-code?code=${encodeURIComponent(v)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.phone || null;
  } catch {
    return null;
  }
}

export const getSmsSettings = (phone, password) =>
  post('/api/sms/settings/get', { phone: cleanPhone(phone), password });

export const saveSmsSettings = (phone, password, settings) =>
  post('/api/sms/settings/save', { phone: cleanPhone(phone), password, settings });

/** Fire-and-forget SMS (never throws, never blocks the UI). */
export function sendSmsNotification({ doctorPhone, type, to, vars }) {
  try {
    if (!doctorPhone || !to) return;
    fetch(`${API_BASE_URL}/api/sms/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctorPhone: cleanPhone(doctorPhone), type, to, vars })
    }).catch(() => {});
  } catch {}
}
