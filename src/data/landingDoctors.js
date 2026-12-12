// Landing-page "Our Doctors" — the list shown on the site root (/).
//
// This list is managed from the Admin Panel (AdminPanelModal) and stored in
// Supabase the same way as the plans config and app updates: one shared row
// in the `prescriptions` table, id `sys_landing_doctors`, with
// full_data = { doctors: [...], categories: [...] }. See
// fetchLandingDoctorsDataFromCloud / saveLandingDoctorsDataToCloud in
// src/lib/supabase.js. The landing page (public/landing/index.html) fetches
// that same row through the existing POST /api/db/query gateway and
// re-renders its Our Doctors section (including the category filter), so an
// admin add/remove — or a newly added category — shows up on the landing
// page without a code edit. If the cloud row is missing or the fetch fails,
// the landing page falls back to the baked-in cards, and the admin panel
// falls back to DEFAULT_LANDING_DOCTORS / LANDING_DOCTOR_CATEGORIES.
//
// Doctor shape:
//   id         — stable string, e.g. 'doc-sohag' (used as the React/DOM key)
//   name       — display name, English (shown in both languages)
//   specialty  — specialty text, English
//   specialtyBn— specialty text, Bangla
//   category   — a category id: one of the built-in ids ('child' | 'skin' |
//                'surgery') or a custom id created in the admin panel
//                (slugified from the English label, e.g. 'cardiology').
//   hours      — Friday chamber time, English, e.g. 'Friday · 8:00 PM – 12:00 AM'
//   hoursBn    — Friday chamber time, Bangla
//   chamberSessions — one or more chamber sessions per day, e.g.
//                [{ day: 'Friday', start: '10:00', end: '14:00' },
//                 { day: 'Friday', start: '18:00', end: '20:00' }]
//                (start/end are 24-hour "HH:MM"). A doctor who chambers
//                twice a day (morning + evening) has two sessions on the
//                same day. `hours` / `hoursBn` are auto-generated from
//                this list on save; old records without it keep their
//                hand-typed hours text (parsed back into sessions when
//                possible, see parseHoursTextToChamberSessions).
//   fee        — consultation fee in Taka (number)
//   photoUrl   — optional photo URL. Empty means the landing page keeps the
//                photo it already has for that doctor (matched by name), or
//                shows initials when there is no existing photo.
//   appointmentLink — optional link to the doctor's main appointment tab
//                (set in the Admin Panel when the doctor is added/edited).
//                Empty means booking stays on the WhatsApp serial flow.
//                Only http(s) links are kept; anything else is dropped.
//   degrees      — optional degrees/qualifications, e.g. 'MBBS, DCH'
//   treatments   — optional list of diseases/conditions the doctor
//                treats, e.g. ['Fever', 'Asthma', 'Diarrhoea']. Stored
//                as an array of strings; the admin form accepts comma-
//                or newline-separated text (see normalizeTreatments).
//                Old records without it keep working (empty list).
//   chamberName  — optional chamber name, e.g. 'Shafipur General Hospital'
//   chamberAddress — optional chamber address (free text)
//   bio          — optional short bio / about text
//   phone        — optional contact phone (shown on the profile page;
//                the landing-page booking number stays 01780-960370)
//                These five profile fields are edited in the Admin Panel
//                and shown on the public profile page
//                (/doctor/<name>-<shortid>, see doctorProfileSlug).
//                Old records without them keep working (empty strings).
//
// Category shape: { id, label, labelBn } — label is English, labelBn Bangla.

export const LANDING_DOCTOR_CATEGORIES = [
  { id: 'child', label: 'Child Specialist', labelBn: 'শিশুরোগ বিশেষজ্ঞ' },
  { id: 'skin', label: 'Skin, Sexual & Allergy', labelBn: 'চর্ম, যৌন ও এলার্জি বিশেষজ্ঞ' },
  { id: 'surgery', label: 'Surgery & Cancer', labelBn: 'সার্জারি ও ক্যান্সার' },
];

// Built-in category ids — these can never be deleted from the admin panel.
export const BUILTIN_LANDING_CATEGORY_IDS = LANDING_DOCTOR_CATEGORIES.map((c) => c.id);

// Keep only safe appointment links: http(s) URLs, nothing else.
// Accepts the raw admin input and returns a trimmed http(s) URL or ''.
// javascript:, data:, vbscript: and other schemes are dropped.
export function sanitizeAppointmentLink(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) return '';
  return value;
}

export function normalizeAppointmentLink(doc) {
  const d = doc || {};
  return sanitizeAppointmentLink(d.appointmentLink || d.appointmentUrl);
}

// Diseases/conditions a doctor treats. Accepts the stored array form
// or the admin form's free text (comma- or newline-separated, Bangla
// comma '،' and semicolons also split). Returns a clean array: trimmed,
// blanks dropped, duplicates removed (case-insensitive), each item
// capped at 80 chars, at most 30 items. Missing/garbage input -> [].
export function normalizeTreatments(value) {
  const parts = Array.isArray(value)
    ? value.flatMap((v) => String(v == null ? '' : v).split(/[,\n;،]+/))
    : String(value == null ? '' : value).split(/[,\n;،]+/);
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const item = part.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 30) break;
  }
  return out;
}

// ---- Doctor profile URL slug (/doctor/<name>-<shortid>) ----
// SEO-friendly profile link: the doctor's name plus a small unique
// code, e.g. /doctor/ahmedur-rahman-shuvo-8hntjw. The code is a
// deterministic hash of the doctor's stable id, so the same doctor
// always gets the same URL (no stored slug, no migration) and two
// doctors with the same name still get different URLs. Old
// /doctor/<id> links keep working — the profile page redirects them
// to the slug URL. IMPORTANT: this algorithm is duplicated in
// public/landing/landing-doctors.js and public/landing/doctor.html
// (plain scripts, no imports) — keep all three in sync.
export function doctorShortCode(id) {
  // FNV-1a 32-bit hash of the id, base36, last 6 chars.
  let h = 0x811c9dc5;
  const s = String(id == null ? '' : id);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(6, '0').slice(-6);
}

export function slugifyDoctorName(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^\s*(?:dr|doctor)\.?\s+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function doctorProfileSlug(doc) {
  const d = doc || {};
  const code = doctorShortCode(d.id || d.name || 'doctor');
  const nameSlug = slugifyDoctorName(d.name);
  // Bangla-only (or otherwise non-Latin) name: id-based fallback.
  return (nameSlug || 'doctor') + '-' + code;
}

export function doctorProfilePath(doc) {
  return '/doctor/' + doctorProfileSlug(doc);
}

// ---- Chamber sessions: one doctor, several sessions a day ----
// Weekdays in week order, with Bangla names. Shared by the admin panel
// picker and by the hours-text generation/parsing below, so the three
// never drift apart.
export const LANDING_WEEKDAYS = [
  { en: 'Saturday', bn: 'শনিবার' },
  { en: 'Sunday', bn: 'রবিবার' },
  { en: 'Monday', bn: 'সোমবার' },
  { en: 'Tuesday', bn: 'মঙ্গলবার' },
  { en: 'Wednesday', bn: 'বুধবার' },
  { en: 'Thursday', bn: 'বৃহস্পতিবার' },
  { en: 'Friday', bn: 'শুক্রবার' },
];

const BN_DIGITS = { 0: '০', 1: '১', 2: '২', 3: '৩', 4: '৪', 5: '৫', 6: '৬', 7: '৭', 8: '৮', 9: '৯' };
export function toBnDigits(s) {
  return String(s == null ? '' : s).replace(/[0-9]/g, (d) => BN_DIGITS[d] || d);
}

function to24Hour(hhmm) {
  const parts = String(hhmm || '').split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function formatTimeEn(hhmm) {
  const parts = String(hhmm || '').split(':');
  const h = Number(parts[0]) || 0;
  const m = String(parts[1] || '00').padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return h12 + ':' + m + ' ' + ampm;
}

function bnPeriodForHour(h) {
  if (h >= 4 && h < 6) return 'ভোর';
  if (h >= 6 && h < 12) return 'সকাল';
  if (h >= 12 && h < 16) return 'দুপুর';
  if (h >= 16 && h < 18) return 'বিকাল';
  if (h >= 18 && h < 21) return 'সন্ধ্যা';
  return 'রাত';
}

function formatTimeBn(hhmm) {
  const parts = String(hhmm || '').split(':');
  const h = Number(parts[0]) || 0;
  const m = String(parts[1] || '00').padStart(2, '0');
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return bnPeriodForHour(h) + ' ' + toBnDigits(h12 + ':' + m);
}

// Normalise one chamber session { day, start, end }. start/end are
// 24-hour "HH:MM". Returns null for anything unusable.
export function normalizeChamberSession(s) {
  const raw = s || {};
  const dayRaw = String(raw.day || '').trim().toLowerCase();
  const day = LANDING_WEEKDAYS.find((w) => w.en.toLowerCase() === dayRaw);
  const start = to24Hour(raw.start);
  const end = to24Hour(raw.end);
  if (!day || !start || !end) return null;
  return { day: day.en, start, end };
}

export function normalizeChamberSessions(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const s = normalizeChamberSession(item);
    if (!s) continue;
    const key = s.day + '|' + s.start + '|' + s.end;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  // Week order, then start time, so the generated text reads naturally.
  const dayOrder = new Map(LANDING_WEEKDAYS.map((w, i) => [w.en, i]));
  out.sort((a, b) => (dayOrder.get(a.day) - dayOrder.get(b.day)) || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  return out;
}

// Group sessions by day, in week order:
//   [{ day: 'Friday', sessions: [{ start, end }, ...] }, ...]
export function groupChamberSessionsByDay(sessions) {
  const list = normalizeChamberSessions(sessions);
  const byDay = new Map();
  for (const s of list) {
    if (!byDay.has(s.day)) byDay.set(s.day, []);
    byDay.get(s.day).push({ start: s.start, end: s.end });
  }
  return LANDING_WEEKDAYS.filter((w) => byDay.has(w.en)).map((w) => ({
    day: w.en,
    sessions: byDay.get(w.en),
  }));
}

// Generate the display hours text from sessions, e.g.
//   EN: "Friday · 10:00 AM – 2:00 PM, 6:00 PM – 8:00 PM"
//   BN: "শুক্রবার · সকাল ১০:০০ – দুপুর ২:০০, সন্ধ্যা ৬:০০ – রাত ৮:০০"
// Days sharing the exact same sessions are grouped:
//   "Friday, Saturday · 10:00 AM – 2:00 PM, 6:00 PM – 8:00 PM"
// Days with different sessions are separated with '; '.
export function formatChamberSessionsToHoursText(sessions) {
  const groups = groupChamberSessionsByDay(sessions);
  if (groups.length === 0) return { en: '', bn: '' };
  const signature = (g) => g.sessions.map((s) => s.start + '-' + s.end).join(',');
  const merged = [];
  for (const g of groups) {
    const last = merged[merged.length - 1];
    if (last && last.signature === signature(g)) last.days.push(g.day);
    else merged.push({ days: [g.day], sessions: g.sessions, signature: signature(g) });
  }
  const rangeEn = (s) => formatTimeEn(s.start) + ' – ' + formatTimeEn(s.end);
  const rangeBn = (s) => formatTimeBn(s.start) + ' – ' + formatTimeBn(s.end);
  return {
    en: merged.map((g) => g.days.join(', ') + ' · ' + g.sessions.map(rangeEn).join(', ')).join('; '),
    bn: merged.map((g) => g.days.map((d) => (LANDING_WEEKDAYS.find((w) => w.en === d) || { bn: d }).bn).join(', ') + ' · ' + g.sessions.map(rangeBn).join(', ')).join('; '),
  };
}

// Parse a free-text hours value back into sessions. Understands both the
// generated multi-session text ("Friday · 10:00 AM – 2:00 PM, 6:00 PM –
// 8:00 PM", "Friday, Saturday · ...", "Friday · ...; Saturday · ...")
// and the old single-session text ("Friday · 8:00 PM – 12:00 AM").
// Returns [] when nothing can be parsed — the caller then leaves the
// hand-typed text untouched.
export function parseHoursTextToChamberSessions(text) {
  const raw = String(text || '');
  if (!raw) return [];
  const out = [];
  const groups = raw.split(';');
  let lastDays = [];
  for (const group of groups) {
    const beforeFirstTime = group.split(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i)[0];
    const days = LANDING_WEEKDAYS.filter((w) => new RegExp('\\b' + w.en + '\\b', 'i').test(beforeFirstTime)).map((w) => w.en);
    const useDays = days.length > 0 ? days : lastDays;
    if (useDays.length === 0) continue;
    lastDays = useDays;
    const times = [...group.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/gi)];
    for (let i = 0; i + 1 < times.length; i += 2) {
      const to24 = (m) => {
        let h = Number(m[1]) % 12;
        if (/pm/i.test(m[3])) h += 12;
        return String(h).padStart(2, '0') + ':' + String(m[2] || '00').padStart(2, '0');
      };
      const start = to24(times[i]);
      const end = to24(times[i + 1]);
      for (const day of useDays) {
        const s = normalizeChamberSession({ day, start, end });
        if (s) out.push(s);
      }
    }
  }
  return normalizeChamberSessions(out);
}

// Turn an admin-typed category name into a stable, URL/filter-safe id,
// e.g. "Heart Specialist" -> "heart-specialist". Returns '' for empty input.
export function slugifyCategoryId(label) {
  return String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function normalizeLandingCategory(c) {
  const raw = c || {};
  // Accept either { id, label, labelBn } or a plain string label.
  const label = String(typeof raw === 'string' ? raw : raw.label || raw.id || '').trim();
  const id = slugifyCategoryId(typeof raw === 'string' ? raw : raw.id || label);
  if (!id || !label) return null;
  return {
    id,
    label,
    labelBn: String((typeof raw === 'object' && raw.labelBn) || label).trim() || label,
  };
}

// Normalise a category list coming from the cloud. Falls back to the
// built-in three when the saved list is missing, empty, or invalid — but
// keeps any custom categories the admin added, after the built-ins.
export function normalizeLandingCategories(list) {
  const defaults = LANDING_DOCTOR_CATEGORIES.map((c) => ({ ...c }));
  if (!Array.isArray(list) || list.length === 0) return defaults;
  const seen = new Set();
  const custom = [];
  for (const item of list) {
    const cat = normalizeLandingCategory(item);
    if (!cat || seen.has(cat.id)) continue;
    seen.add(cat.id);
    if (!BUILTIN_LANDING_CATEGORY_IDS.includes(cat.id)) custom.push(cat);
  }
  // Built-ins always keep their canonical labels (in case an old saved
  // list has a stale label for one of them).
  return [...defaults, ...custom];
}

export function categoryLabel(categories, id, bn = false) {
  const cat = (categories || []).find((c) => c.id === id);
  if (!cat) return id;
  return bn ? cat.labelBn || cat.label : cat.label;
}

export const DEFAULT_LANDING_DOCTORS = [
  {
    id: 'doc-sohag',
    name: 'Dr. Md. Shahjalal Sohag',
    specialty: 'Child Disease Specialist',
    specialtyBn: 'শিশুরোগ বিশেষজ্ঞ',
    category: 'child',
    hours: 'Friday · 8:00 PM – 12:00 AM',
    hoursBn: 'শুক্রবার · রাত ৮:০০ – ১২:০০',
    chamberSessions: [{ day: 'Friday', start: '20:00', end: '00:00' }],
    fee: 115,
    photoUrl: '',
    appointmentLink: '',
  },
  {
    id: 'doc-fatima',
    name: 'Dr. Fatima Wahida',
    specialty: 'Skin, Sexual & Allergy Specialist',
    specialtyBn: 'চর্ম, যৌন ও এলার্জি বিশেষজ্ঞ',
    category: 'skin',
    hours: 'Friday · 9:00 PM – 10:00 PM',
    hoursBn: 'শুক্রবার · রাত ৯:০০ – ১০:০০',
    chamberSessions: [{ day: 'Friday', start: '21:00', end: '22:00' }],
    fee: 155,
    photoUrl: '',
    appointmentLink: '',
  },
  {
    id: 'doc-kallol',
    name: 'Dr. Kallol De',
    specialty: 'General, Laparoscopic Surgeon & Surgical Oncologist (Cancer Surgeon)',
    specialtyBn: 'জেনারেল, ল্যাপারোস্কোপিক সার্জন ও সার্জিক্যাল অনকোলজিস্ট (ক্যান্সার সার্জন)',
    category: 'surgery',
    hours: 'Friday · 9:00 PM – 9:00 AM',
    hoursBn: 'শুক্রবার · রাত ৯:০০ – সকাল ৯:০০',
    chamberSessions: [{ day: 'Friday', start: '21:00', end: '09:00' }],
    fee: 144,
    photoUrl: '',
    appointmentLink: '',
  },
];

export const LANDING_DOCTORS_STORAGE_KEY = 'amar_rx_landing_doctors';

// Normalise one doctor record coming from the cloud / admin form so the
// landing page never receives a half-empty card. `categories` is the
// current category list (built-in + custom); any slug-safe category id is
// kept, so doctors in a custom category keep working even if the category
// list has not loaded yet. Unknown / empty categories fall back to 'child'.
export function normalizeLandingDoctor(doc, categories) {
  const d = doc || {};
  const knownIds = Array.isArray(categories) && categories.length > 0
    ? categories.map((c) => c.id)
    : LANDING_DOCTOR_CATEGORIES.map((c) => c.id);
  const rawCategory = slugifyCategoryId(d.category);
  // Chamber sessions: prefer a saved session list (canonical — the hours
  // text is regenerated from it); otherwise parse the hours text back
  // into sessions so an old record still edits/displays correctly.
  const savedSessions = normalizeChamberSessions(d.chamberSessions);
  const parsedSessions = savedSessions.length > 0 ? savedSessions : parseHoursTextToChamberSessions(d.hours);
  let hours = String(d.hours || '').trim();
  let hoursBn = String(d.hoursBn || d.hours || '').trim();
  if (savedSessions.length > 0) {
    const generated = formatChamberSessionsToHoursText(savedSessions);
    if (generated.en) hours = generated.en;
    if (generated.bn) hoursBn = generated.bn;
  }
  return {
    id: String(d.id || ('doc_' + Date.now() + '_' + Math.floor(Math.random() * 1000))),
    name: String(d.name || '').trim(),
    specialty: String(d.specialty || '').trim(),
    specialtyBn: String(d.specialtyBn || d.specialty || '').trim(),
    category: rawCategory && (knownIds.includes(rawCategory) || rawCategory) ? rawCategory : 'child',
    hours,
    hoursBn,
    chamberSessions: parsedSessions,
    fee: Number(d.fee) || 0,
    photoUrl: String(d.photoUrl || '').trim(),
    appointmentLink: normalizeAppointmentLink(d),
    degrees: String(d.degrees || '').trim().slice(0, 200),
    treatments: normalizeTreatments(d.treatments),
    chamberName: String(d.chamberName || d.chamber || '').trim().slice(0, 200),
    chamberAddress: String(d.chamberAddress || d.address || '').trim().slice(0, 500),
    bio: String(d.bio || d.about || '').trim().slice(0, 1000),
    phone: String(d.phone || '').trim().slice(0, 30),
    appointment_phone: String(d.appointment_phone || '').trim().slice(0, 30),
  };
}

export function normalizeLandingDoctors(list, categories) {
  if (!Array.isArray(list)) return [];
  return list
    .map((d) => normalizeLandingDoctor(d, categories))
    .filter((d) => d.name && d.specialty);
}

// Local cache (same pattern as the plans config / app updates cache).
// Returns { doctors, categories } or null. Plain-array caches written by
// older versions are read as doctors with the built-in categories.
export function getLandingDoctorsLocal() {
  try {
    const raw = localStorage.getItem(LANDING_DOCTORS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.doctors;
    if (!Array.isArray(list)) return null;
    const categories = normalizeLandingCategories(Array.isArray(parsed) ? undefined : parsed?.categories);
    return { doctors: normalizeLandingDoctors(list, categories), categories };
  } catch (e) {
    return null;
  }
}

export function saveLandingDoctorsLocal(list, categories) {
  try {
    const cats = normalizeLandingCategories(categories);
    localStorage.setItem(
      LANDING_DOCTORS_STORAGE_KEY,
      JSON.stringify({ doctors: normalizeLandingDoctors(list, cats), categories: cats, updated_at: new Date().toISOString() })
    );
  } catch (e) {}
}
