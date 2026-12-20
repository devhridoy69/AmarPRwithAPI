// Online appointment on/off setting (doctor-level).
//
// Stored in the shared cloud row `sys_doctor_appointment_settings`
// (prescriptions table) as a map: { [doctorPhone]: { enabled, notice } }.
// It lives in its own row — not inside the doctor profile — because the
// profile object is replaced on chamber switch, which would silently
// reset the toggle. Default is ON: a doctor with no entry (every
// existing doctor) keeps accepting online appointments exactly as before.
//
// NOTE: server/appointmentSettings.js mirrors these helpers for the
// gateway enforcement check. Keep the two in sync.

export const APPOINTMENT_SETTINGS_ROW = 'sys_doctor_appointment_settings';

export const DEFAULT_APPOINTMENT_CLOSED_NOTICE =
  'Online appointment is temporarily closed. Please visit the chamber directly.';

export const MAX_APPOINTMENT_NOTICE_LENGTH = 500;

const cleanPhone = (p) => String(p || '').trim().replace(/\s+/g, '');

// Normalize one doctor's raw setting entry. Anything missing/garbled
// means online appointment is ON with no custom notice.
export function normalizeAppointmentSetting(raw) {
  if (!raw || typeof raw !== 'object') {
    return { enabled: true, notice: '' };
  }
  return {
    enabled: raw.enabled !== false,
    notice: String(raw.notice || '').trim().slice(0, MAX_APPOINTMENT_NOTICE_LENGTH)
  };
}

// Resolve a doctor's setting from the shared map.
export function appointmentSettingFor(map, phone) {
  const key = cleanPhone(phone);
  if (!key || !map || typeof map !== 'object') {
    return { enabled: true, notice: '' };
  }
  return normalizeAppointmentSetting(map[key]);
}

// The notice text patients see when online appointment is off.
export function appointmentClosedNotice(setting) {
  const notice = String(setting?.notice || '').trim();
  return notice || DEFAULT_APPOINTMENT_CLOSED_NOTICE;
}

export function isOnlineAppointmentOpen(setting) {
  return normalizeAppointmentSetting(setting).enabled;
}
