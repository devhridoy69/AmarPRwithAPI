// Chamber visiting days (JS Date.getDay(): 0 = Sunday ... 6 = Saturday)
export const CHAMBER_WEEKDAYS = [
  { id: 6, shortEn: 'Sat', shortBn: 'শনি', fullBn: 'শনিবার', fullEn: 'Saturday' },
  { id: 0, shortEn: 'Sun', shortBn: 'রবি', fullBn: 'রবিবার', fullEn: 'Sunday' },
  { id: 1, shortEn: 'Mon', shortBn: 'সোম', fullBn: 'সোমবার', fullEn: 'Monday' },
  { id: 2, shortEn: 'Tue', shortBn: 'মঙ্গল', fullBn: 'মঙ্গলবার', fullEn: 'Tuesday' },
  { id: 3, shortEn: 'Wed', shortBn: 'বুধ', fullBn: 'বুধবার', fullEn: 'Wednesday' },
  { id: 4, shortEn: 'Thu', shortBn: 'বৃহঃ', fullBn: 'বৃহস্পতিবার', fullEn: 'Thursday' },
  { id: 5, shortEn: 'Fri', shortBn: 'শুক্র', fullBn: 'শুক্রবার', fullEn: 'Friday' }
];

export function normalizeVisitingDays(days) {
  if (!Array.isArray(days)) return [];
  const valid = days
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  return Array.from(new Set(valid));
}

export function formatLocalDateYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Given a chamber's visitingDays (array of 0..6), returns the single next available
 * appointment date (starting from today: if today is a visiting day, returns today;
 * otherwise returns the nearest upcoming visiting day).
 * Returns null if visitingDays is empty.
 */
export function getNextChamberDate(visitingDays, now = new Date()) {
  return getChamberDateOptions(visitingDays, now, 1)[0] || null;
}

/**
 * The bookable date choices for a chamber: the next `count` chamber days
 * starting from today. If today is a chamber day it is the first option
 * (আজকের চেম্বার) and the following chamber day is the second
 * (পরবর্তী চেম্বার); if today is NOT a chamber day, the next chamber day
 * and the one after it are offered, so the patient always has two real
 * chamber dates to choose from (fewer only if visitingDays is empty).
 * Each option: { dateStr, dayId, dayInfo, isToday, isTomorrow, offset,
 * labelBn } where labelBn is আজকের চেম্বার / আগামীকালের চেম্বার /
 * পরবর্তী চেম্বার.
 */
export function getChamberDateOptions(visitingDays, now = new Date(), count = 2) {
  const validDays = normalizeVisitingDays(visitingDays);
  if (validDays.length === 0 || count < 1) return [];

  const options = [];
  // 14 days always covers 2 occurrences of any single weekday.
  for (let offset = 0; offset <= 14 && options.length < count; offset++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const dayId = candidate.getDay();
    if (!validDays.includes(dayId)) continue;
    const dayInfo = CHAMBER_WEEKDAYS.find((w) => w.id === dayId) || CHAMBER_WEEKDAYS[0];
    options.push({
      dateStr: formatLocalDateYMD(candidate),
      dayId,
      dayInfo,
      isToday: offset === 0,
      isTomorrow: offset === 1,
      offset,
      labelBn: offset === 0
        ? 'আজকের চেম্বার'
        : offset === 1
          ? 'আগামীকালের চেম্বার'
          : 'পরবর্তী চেম্বার'
    });
  }
  return options;
}

/**
 * Normalize a chamber list (cloud row sys_doctor_chambers / local cache
 * amar_rx_chambers_<phone>) into { id, chamberName, chamberAddress,
 * visitingHours, visitingDays, appointmentPhone, visitFee }. Chambers
 * saved by the app (ChamberModal) carry camelCase keys; older records
 * may use snake_case. Entries without a name and duplicate ids are
 * dropped. visitFee is '' when the chamber has no fee set.
 */
export function normalizeChamberList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seenIds = new Set();
  list.forEach((c, i) => {
    if (!c || typeof c !== 'object') return;
    const chamberName = String(c.chamberName || c.chamber_name || c.name || '').trim();
    if (!chamberName) return;
    const id = String(c.id || `chamber_${i}`);
    if (seenIds.has(id)) return;
    seenIds.add(id);
    const rawFee = c.visitFee ?? c.visit_fee ?? c.fee ?? '';
    out.push({
      id,
      chamberName,
      chamberAddress: String(c.chamberAddress || c.chamber_address || c.address || '').trim(),
      visitingHours: String(c.visitingHours || c.visiting_hours || '').trim(),
      visitingDays: normalizeVisitingDays(c.visitingDays || c.visiting_days || []),
      appointmentPhone: String(c.appointmentPhone || c.appointment_phone || c.chamberPhone || '').trim(),
      visitFee: String(rawFee).trim()
    });
  });
  return out;
}

export function formatVisitingDaysLabelBn(visitingDays) {
  const validDays = normalizeVisitingDays(visitingDays);
  if (validDays.length === 0) return '';
  return CHAMBER_WEEKDAYS
    .filter((w) => validDays.includes(w.id))
    .map((w) => w.fullBn)
    .join(', ');
}

/**
 * Visiting-hours text is free text the doctor/chamber sets (e.g.
 * "বিকাল ৫:০০ – রাত ৯:০০"). Older builds seeded an invented default —
 * "প্রতিদিন বিকাল ৫:০০ টা - রাত ৯:০০ টা (শুক্রবার বন্ধ)" /
 * "Daily 5:00 PM - 9:00 PM (Friday Closed)" — into profiles and new
 * chambers, and it got saved to the cloud, so it shows up even for a
 * Wed/Fri chamber (where "Friday closed" is plainly wrong).
 *
 * cleanVisitingHoursText returns only the real time text:
 * - the exact invented defaults are treated as "no time set" ('')
 *   unless the chamber days really are Sat–Thu (all but Friday),
 *   in which case just the time part is kept;
 * - a leading প্রতিদিন / Daily / Every day is always dropped — the
 *   actual chamber days are shown separately from visitingDays;
 * - "(… বন্ধ)" / "(… Closed)" notes are dropped — closed days are
 *   derived from visitingDays, never from stale free text;
 * - empty input stays empty: no invented time is ever substituted.
 */
const INVENTED_VISITING_HOURS = [
  'প্রতিদিন বিকাল ৫:০০ টা - রাত ৯:০০ টা (শুক্রবার বন্ধ)',
  'Daily 5:00 PM - 9:00 PM (Friday Closed)'
];

function normalizeHoursText(text) {
  return String(text || '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function cleanVisitingHoursText(text, visitingDays) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const days = normalizeVisitingDays(visitingDays);
  const isInventedDefault = INVENTED_VISITING_HOURS
    .some((d) => normalizeHoursText(d) === normalizeHoursText(raw));
  if (isInventedDefault) {
    const sitsSatToThu = days.length === 6 && !days.includes(5);
    if (!sitsSatToThu) return '';
  }
  return raw
    .replace(/^(প্রতিদিন|daily|every\s*day)\s+/i, '')
    .replace(/\s*\([^)]*(বন্ধ|closed)[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s,;·-]+$/, '')
    .trim();
}

/**
 * One-line schedule label for a specific chamber day, e.g.
 * "বুধবার, বিকাল ৫:০০ – রাত ৯:০০". Returns '' when no real time is
 * set, so callers show nothing instead of an invented time.
 */
export function formatChamberDayTimeBn(visitingHours, visitingDays, dayId) {
  const time = cleanVisitingHoursText(visitingHours, visitingDays);
  if (!time) return '';
  const day = CHAMBER_WEEKDAYS.find((w) => w.id === Number(dayId));
  return day ? `${day.fullBn}, ${time}` : time;
}

/**
 * Per-chamber booking links: a chamber's own QR encodes the doctor's
 * booking URL plus &chamber=<chamberId>, so scanning the QR printed in
 * that chamber opens the booking page with that chamber auto-selected.
 * Chamber ids are stable (chamber_main / chamber_<created-at>, kept on
 * edit), so printed QRs keep working. Old links without the param are
 * unchanged.
 */
export function appendChamberParam(url, chamberId) {
  const base = String(url || '');
  const id = String(chamberId || '').trim();
  if (!base || !id) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}chamber=${encodeURIComponent(id)}`;
}

/** Read ?chamber= from a query string (with or without leading '?'). */
export function parseChamberIdParam(search) {
  try {
    const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    return String(params.get('chamber') || '').trim();
  } catch {
    return '';
  }
}

/**
 * Which chamber the booking page selects on load. A chamber id from the
 * scanned QR/link wins when it matches one of the doctor's chambers;
 * otherwise the existing defaults apply in order (active chamber,
 * profile-name match, first chamber). Unknown/empty requested id falls
 * back silently — never crashes, never selects a non-existent chamber.
 */
export function resolveInitialChamberId(chambers, requestedId, fallbackIds = []) {
  const list = Array.isArray(chambers) ? chambers : [];
  if (list.length === 0) return '';
  const requested = String(requestedId || '').trim();
  if (requested && list.some((c) => c.id === requested)) return requested;
  for (const id of fallbackIds) {
    const fid = String(id || '').trim();
    if (fid && list.some((c) => c.id === fid)) return fid;
  }
  return list[0].id;
}
