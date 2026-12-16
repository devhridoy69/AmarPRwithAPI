import { createApiClient } from './apiClient';
import { authHeaders } from './authToken';
import { appendChamberParam } from './chamberSchedule';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const supabase = createApiClient();

const cleanPhone = (p = '') => String(p || '').trim().replace(/\s+/g, '');
const codeKey = (phone) => `amar_rx_booking_code_${cleanPhone(phone)}`;

async function post(path, body) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Request failed');
  return json;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export function bnDigitsToEn(str = '') {
  return String(str || '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

export function addDaysIso(isoDateStr, days) {
  const m = String(isoDateStr || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + Number(days || 0));
  return d.toISOString().slice(0, 10);
}

export function formatDateDdMmYyyy(isoDateStr) {
  const m = String(isoDateStr || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDateStr || '');
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Compute follow-up due date (YYYY-MM-DD) from prescription date and nextVisit text.
 * Supports explicit YYYY-MM-DD, DD/MM/YYYY, and relative durations in English or Bangla
 * such as "৭ দিন পর (১ সপ্তাহ)", "14 Days", "2 Weeks", "১ মাস পর", "1 Year".
 * Returns null when nextVisit has no parseable date or numeric duration.
 */
export function computeFollowUpDueDate(baseDateStr, nextVisitText) {
  const nvRaw = String(nextVisitText || '').trim();
  if (!nvRaw) return null;

  const nv = bnDigitsToEn(nvRaw);

  // 1. Explicit YYYY-MM-DD
  const isoMatch = nv.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const mo = Number(isoMatch[2]);
    const da = Number(isoMatch[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }
  }

  // 2. Explicit DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = nv.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const da = Number(dmyMatch[1]);
    const mo = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }
  }

  // 3. Relative duration: match first "<number> <unit>" pair
  const relMatch = nv
    .toLowerCase()
    .match(/(\d+)\s*(day|days|দিন|রোয|week|weeks|সপ্তাহ|month|months|মাস|year|years|বছর)/);
  if (!relMatch) return null;

  const amount = parseInt(relMatch[1], 10);
  const unit = relMatch[2];
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const baseMatch = String(baseDateStr || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!baseMatch) return null;

  const d = new Date(Date.UTC(Number(baseMatch[1]), Number(baseMatch[2]) - 1, Number(baseMatch[3])));
  if (Number.isNaN(d.getTime())) return null;

  if (/^(year|years|বছর)$/.test(unit)) {
    d.setUTCFullYear(d.getUTCFullYear() + amount);
  } else if (/^(month|months|মাস)$/.test(unit)) {
    d.setUTCMonth(d.getUTCMonth() + amount);
  } else if (/^(week|weeks|সপ্তাহ)$/.test(unit)) {
    d.setUTCDate(d.getUTCDate() + amount * 7);
  } else {
    d.setUTCDate(d.getUTCDate() + amount);
  }

  return d.toISOString().slice(0, 10);
}

/**
 * Resolve follow-up due date for a prescription record.
 * Ignores legacy records where followUpDate was mistakenly saved equal to baseDate.
 */
export function resolveRecordFollowUpDueDate(rec) {
  const baseDate = String(rec?.patient?.date || rec?.date || '').slice(0, 10);
  const nv = rec?.nextVisit || rec?.next_visit;
  const computed = computeFollowUpDueDate(baseDate, nv);
  if (computed) return computed;

  const stored = String(rec?.followUpDate || '').slice(0, 10);
  if (stored && stored !== baseDate && /^\d{4}-\d{2}-\d{2}$/.test(stored)) {
    return stored;
  }
  return null;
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

export function buildBookingUrl(code, origin, chamberId) {
  const base = origin || (typeof window !== 'undefined' ? window.location.origin : 'https://www.amarprescription.top');
  if (!code) return '';
  const url = `${base}/?book=${encodeURIComponent(code)}`;
  // Per-chamber QR/link: &chamber=<id> auto-selects that chamber on the
  // booking page. Omitted for the main booking link (unchanged).
  return chamberId ? appendChamberParam(url, chamberId) : url;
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
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ doctorPhone: cleanPhone(doctorPhone), type, to, vars })
    }).catch(() => {});
  } catch {}
}

export function getFollowupSmsStatus(doctorPhone) {
  return post('/api/sms/followup/status', { doctorPhone: cleanPhone(doctorPhone) });
}

export function sendBulkFollowupSms({ doctorPhone, doctorUserId = '', items = [] }) {
  return post('/api/sms/followup/send-bulk', {
    doctorPhone: cleanPhone(doctorPhone),
    doctorUserId: String(doctorUserId || ''),
    items
  });
}

export function triggerAutoFollowupCheck(doctorPhone) {
  try {
    const p = cleanPhone(doctorPhone);
    if (!p) return;
    fetch(`${API_BASE_URL}/api/sms/followup/auto-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ doctorPhone: p })
    }).catch(() => {});
  } catch {}
}

export async function fetchDoctorFollowUpRecords(doctorPhone) {
  const clean = cleanPhone(doctorPhone);
  if (!clean) return [];
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('*')
      .eq('full_data->>doctorPhone', clean)
      .not('next_visit', 'is', null)
      .neq('next_visit', '')
      .order('date', { ascending: false })
      .limit(500);

    if (error || !Array.isArray(data)) return [];

    return data.map((row) => {
      const fd = row.full_data || {};
      const rec = {
        ...fd,
        id: row.id,
        date: row.date || fd.date || '',
        diagnosis: row.diagnosis || fd.diagnosis || '',
        nextVisit: row.next_visit || fd.nextVisit || ''
      };
      return {
        ...rec,
        dueDate: resolveRecordFollowUpDueDate(rec)
      };
    });
  } catch {
    return [];
  }
}
