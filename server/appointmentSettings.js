// Online appointment on/off — server-side enforcement.
//
// The doctor's toggle lives in the shared cloud row
// `sys_doctor_appointment_settings` (prescriptions table), a map of
// { [doctorPhone]: { enabled, notice } }. Default ON: no entry means
// online booking works exactly as before.
//
// NOTE: src/lib/appointmentSettings.js mirrors the normalize helpers
// for the client. Keep the two in sync.

import { createTtlCache } from './cache.js';

export const APPOINTMENT_SETTINGS_ROW = 'sys_doctor_appointment_settings';

// 30s cache of the settings map so each online booking check does not
// re-read the shared row. Gateway writes to the row invalidate it on
// this instance (see app.js); other instances converge within 30s.
const settingsCache = createTtlCache(30 * 1000);

export function invalidateAppointmentSettingsCache() {
  settingsCache.invalidate();
}

export const DEFAULT_APPOINTMENT_CLOSED_NOTICE =
  'Online appointment is temporarily closed. Please visit the chamber directly.';

const cleanPhone = (p) => String(p || '').trim().replace(/\s+/g, '');

export function normalizeAppointmentSetting(raw) {
  if (!raw || typeof raw !== 'object') return { enabled: true, notice: '' };
  return {
    enabled: raw.enabled !== false,
    notice: String(raw.notice || '').trim().slice(0, 500)
  };
}

export function appointmentSettingFor(map, phone) {
  const key = cleanPhone(phone);
  if (!key || !map || typeof map !== 'object') return { enabled: true, notice: '' };
  return normalizeAppointmentSetting(map[key]);
}

export function appointmentClosedNotice(setting) {
  const notice = String(setting?.notice || '').trim();
  return notice || DEFAULT_APPOINTMENT_CLOSED_NOTICE;
}

function payloadRows(operations) {
  const rows = [];
  for (const op of operations || []) {
    if (!['insert', 'upsert'].includes(op?.method)) continue;
    const arg = op.args?.[0];
    if (Array.isArray(arg)) rows.push(...arg);
    else if (arg && typeof arg === 'object') rows.push(arg);
  }
  return rows;
}

// Detect a NEW online (patient) booking write through the gateway.
// Returns { doctorPhone, recordId } for the first such row, else null.
//
// - prescriptions fallback rows: full_data.bookingSource === 'online'
//   marks a patient booking (assistant edits of an existing online
//   booking keep that marker, so the caller must allow writes whose
//   record already exists — see checkOnlineBookingAllowed).
// - chamber_appointments rows carry no bookingSource column. A patient
//   booking is recognizable by its "Online Booking" note, but a caller
//   could omit the note — so any tokenless create counts as a public
//   booking. Staff with a doctor/assistant/admin token are exempt
//   (manual serials keep working while online appointment is off);
//   the caller applies that exemption.
export function detectOnlineBookingWrite(table, operations) {
  const rows = payloadRows(operations);
  if (rows.length === 0) return null;
  if (table === 'prescriptions') {
    for (const row of rows) {
      const id = String(row?.id || '');
      if (!id.startsWith('appt_')) continue;
      if (row?.full_data?.bookingSource !== 'online') continue;
      const doctorPhone = cleanPhone(row.full_data.doctorPhone);
      if (doctorPhone) return { doctorPhone, recordId: id };
    }
    return null;
  }
  if (table === 'chamber_appointments') {
    for (const row of rows) {
      const doctorPhone = cleanPhone(row?.doctor_phone);
      if (doctorPhone) return { doctorPhone, recordId: String(row?.id || '') };
    }
    return null;
  }
  return null;
}

// Decide whether a gateway write may proceed. `db` is the server
// Supabase client (stubbed in tests). Returns
// { allowed: true } or { allowed: false, notice }.
//
// Rules:
// - Not a booking write -> allowed.
// - Doctor/assistant/admin token -> allowed (manual serials unaffected).
// - Record already exists -> allowed (assistant editing/status change
//   of an existing booking, incl. one made online before closing).
// - Doctor has online appointment ON (or no setting) -> allowed.
// - Otherwise blocked with the doctor's notice.
export async function checkOnlineBookingAllowed({ table, operations, claims, db }) {
  const write = detectOnlineBookingWrite(table, operations);
  if (!write) return { allowed: true };
  if (claims && ['doctor', 'assistant', 'admin'].includes(claims.role)) {
    return { allowed: true };
  }
  try {
    if (write.recordId) {
      const { data: existing } = await db
        .from(table)
        .select('id')
        .eq('id', write.recordId)
        .maybeSingle();
      if (existing) return { allowed: true };
    }
    let settingsMap = settingsCache.get();
    if (settingsMap === undefined) {
      const { data } = await db
        .from('prescriptions')
        .select('full_data')
        .eq('id', APPOINTMENT_SETTINGS_ROW)
        .maybeSingle();
      settingsMap = data?.full_data || {};
      settingsCache.set(settingsMap);
    }
    const setting = appointmentSettingFor(settingsMap, write.doctorPhone);
    if (setting.enabled) return { allowed: true };
    return { allowed: false, notice: appointmentClosedNotice(setting) };
  } catch {
    // Settings lookup failed: never break live booking on our error.
    return { allowed: true };
  }
}
