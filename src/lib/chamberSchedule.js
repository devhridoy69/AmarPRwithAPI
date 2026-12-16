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
