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
  const validDays = normalizeVisitingDays(visitingDays);
  if (validDays.length === 0) return null;

  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const dayId = candidate.getDay();
    if (validDays.includes(dayId)) {
      const dayInfo = CHAMBER_WEEKDAYS.find((w) => w.id === dayId) || CHAMBER_WEEKDAYS[0];
      return {
        dateStr: formatLocalDateYMD(candidate),
        dayId,
        dayInfo,
        isToday: offset === 0,
        isTomorrow: offset === 1,
        offset
      };
    }
  }
  return null;
}

export function formatVisitingDaysLabelBn(visitingDays) {
  const validDays = normalizeVisitingDays(visitingDays);
  if (validDays.length === 0) return '';
  return CHAMBER_WEEKDAYS
    .filter((w) => validDays.includes(w.id))
    .map((w) => w.fullBn)
    .join(', ');
}
