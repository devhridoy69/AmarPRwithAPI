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
//   fee        — consultation fee in Taka (number)
//   photoUrl   — optional photo URL. Empty means the landing page keeps the
//                photo it already has for that doctor (matched by name), or
//                shows initials when there is no existing photo.
//   appointmentLink — optional link to the doctor's main appointment tab
//                (set in the Admin Panel when the doctor is added/edited).
//                Empty means booking stays on the WhatsApp serial flow.
//                Only http(s) links are kept; anything else is dropped.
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
  return {
    id: String(d.id || ('doc_' + Date.now() + '_' + Math.floor(Math.random() * 1000))),
    name: String(d.name || '').trim(),
    specialty: String(d.specialty || '').trim(),
    specialtyBn: String(d.specialtyBn || d.specialty || '').trim(),
    category: rawCategory && (knownIds.includes(rawCategory) || rawCategory) ? rawCategory : 'child',
    hours: String(d.hours || '').trim(),
    hoursBn: String(d.hoursBn || d.hours || '').trim(),
    fee: Number(d.fee) || 0,
    photoUrl: String(d.photoUrl || '').trim(),
    appointmentLink: normalizeAppointmentLink(d),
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
