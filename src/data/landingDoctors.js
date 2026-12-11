// Landing-page "Our Doctors" — the list shown on amarprescription.top (/).
//
// This list is managed from the Admin Panel (AdminPanelModal) and stored in
// Supabase the same way as the plans config and app updates: one shared row
// in the `prescriptions` table, id `sys_landing_doctors`, with
// full_data = { doctors: [...] }. See fetchLandingDoctorsFromCloud /
// saveLandingDoctorsToCloud in src/lib/supabase.js. The landing page
// (public/landing/index.html) fetches that same row through the existing
// POST /api/db/query gateway and re-renders its Our Doctors section, so an
// admin add/remove shows up on the landing page without a code edit. If the
// cloud row is missing or the fetch fails, the landing page falls back to
// the baked-in cards, and the admin panel falls back to DEFAULT_LANDING_DOCTORS.
//
// Doctor shape:
//   id         — stable string, e.g. 'doc-sohag' (used as the React/DOM key)
//   name       — display name, English (shown in both languages)
//   specialty  — specialty text, English
//   specialtyBn— specialty text, Bangla
//   category   — one of 'child' | 'skin' | 'surgery' (the landing page
//                filter categories: Child Specialist, Skin/Sexual & Allergy,
//                Surgery & Cancer). Any other value only shows under "All".
//   hours      — Friday chamber time, English, e.g. 'Friday · 8:00 PM – 12:00 AM'
//   hoursBn    — Friday chamber time, Bangla
//   fee        — consultation fee in Taka (number)
//   photoUrl   — optional photo URL. Empty means the landing page keeps the
//                photo it already has for that doctor (matched by name), or
//                shows initials when there is no existing photo.

export const LANDING_DOCTOR_CATEGORIES = [
  { id: 'child', label: 'Child Specialist', labelBn: 'শিশুরোগ বিশেষজ্ঞ' },
  { id: 'skin', label: 'Skin, Sexual & Allergy', labelBn: 'চর্ম, যৌন ও এলার্জি বিশেষজ্ঞ' },
  { id: 'surgery', label: 'Surgery & Cancer', labelBn: 'সার্জারি ও ক্যান্সার' },
];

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
  },
];

export const LANDING_DOCTORS_STORAGE_KEY = 'amar_rx_landing_doctors';

// Normalise one doctor record coming from the cloud / admin form so the
// landing page never receives a half-empty card.
export function normalizeLandingDoctor(doc) {
  const d = doc || {};
  const categoryIds = LANDING_DOCTOR_CATEGORIES.map((c) => c.id);
  return {
    id: String(d.id || ('doc_' + Date.now() + '_' + Math.floor(Math.random() * 1000))),
    name: String(d.name || '').trim(),
    specialty: String(d.specialty || '').trim(),
    specialtyBn: String(d.specialtyBn || d.specialty || '').trim(),
    category: categoryIds.includes(d.category) ? d.category : 'child',
    hours: String(d.hours || '').trim(),
    hoursBn: String(d.hoursBn || d.hours || '').trim(),
    fee: Number(d.fee) || 0,
    photoUrl: String(d.photoUrl || '').trim(),
  };
}

export function normalizeLandingDoctors(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(normalizeLandingDoctor)
    .filter((d) => d.name && d.specialty);
}

// Local cache (same pattern as the plans config / app updates cache).
export function getLandingDoctorsLocal() {
  try {
    const raw = localStorage.getItem(LANDING_DOCTORS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.doctors;
    return Array.isArray(list) ? normalizeLandingDoctors(list) : null;
  } catch (e) {
    return null;
  }
}

export function saveLandingDoctorsLocal(list) {
  try {
    localStorage.setItem(
      LANDING_DOCTORS_STORAGE_KEY,
      JSON.stringify({ doctors: normalizeLandingDoctors(list), updated_at: new Date().toISOString() })
    );
  } catch (e) {}
}
