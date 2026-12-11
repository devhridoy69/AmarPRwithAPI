// Landing-page "Pricing" — the plans shown in the Pricing section on
// the site root (/).
//
// This list is managed from the Admin Panel (AdminPanelModal, "Pricing
// Plans" section) and stored in Supabase the same way as the landing
// doctors: one shared row in the `prescriptions` table, id
// `sys_landing_pricing`, with full_data = { plans: [...], updated_at }.
// See fetchLandingPricingFromCloud / saveLandingPricingToCloud in
// src/lib/supabase.js. The landing page (public/landing/index.html +
// public/landing/landing-pricing.js) fetches that same row through the
// existing POST /api/db/query gateway and re-renders its Pricing section,
// so an admin add/edit/remove shows up on the landing page without a
// code edit. If the cloud row is missing or the fetch fails, the landing
// page falls back to the baked-in cards, and the admin panel falls back
// to DEFAULT_LANDING_PRICING.
//
// NOTE: this is the LANDING-PAGE pricing only. It is completely separate
// from the app's doctor subscription plans (plansConfig.js — Enterprise
// VIP / Standard Pro / Free Plan), which the admin edits in the "Manage"
// plans modal. Editing a landing plan never touches a doctor's account
// or app plan.
//
// Plan shape:
//   id                  — stable string, e.g. 'starter' (used as the
//                         React/DOM key)
//   name                — plan name, e.g. 'Starter'
//   tagline             — short description under the name
//   price               — price in Taka (number), e.g. 499. Null when the
//                         plan uses custom price text instead.
//   priceText           — custom price text, e.g. 'Please contact for
//                         more information'. Used when price is null.
//   priceSuffix         — suffix after a numeric price, e.g. '/ month'
//   prescriptionsPerDay — number of prescriptions per day (number) or
//                         null when the plan has no quota box.
//   badge               — optional badge text, e.g. 'Most popular'.
//                         A plan with a badge is rendered with the
//                         highlighted (dark) "popular" card style.
//   features            — array of feature lines, each shown with a ✓
//   note                — optional note box text under the price, e.g.
//                         'Call us and we will share the Clinical
//                         Package details with you.'
//   ctaLabel            — label of the call button, e.g.
//                         'Call 01780-960370'. The button always dials
//                         01780-960370.

export const DEFAULT_LANDING_PRICING = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For a single doctor getting started with digital prescriptions.',
    price: 499,
    priceText: '',
    priceSuffix: '/ month',
    prescriptionsPerDay: 30,
    badge: '',
    features: [],
    note: '',
    ctaLabel: 'Call 01780-960370',
  },
  {
    id: 'premium',
    name: 'Premium',
    tagline: 'For a busy chamber where an assistant keeps patients flowing.',
    price: 999,
    priceText: '',
    priceSuffix: '/ month',
    prescriptionsPerDay: 50,
    badge: 'Most popular',
    features: [
      'QR Code PDF',
      'QR Code Online Appointment',
      'Doctor Profile Online',
      'Chamber Assistant Automation System',
      'SMS System',
      'All Premium Features Unlocked',
      '30 Days Data Backup',
      'Fast Customer Priority Support',
      'And more',
    ],
    note: '',
    ctaLabel: 'Call 01780-960370',
  },
  {
    id: 'clinical',
    name: 'Clinical Package',
    tagline: 'For clinics and diagnostic centres with several doctors.',
    price: null,
    priceText: 'Please contact for more information',
    priceSuffix: '',
    prescriptionsPerDay: null,
    badge: '',
    features: [],
    note: 'Call us and we will share the Clinical Package details with you.',
    ctaLabel: 'Call 01780-960370',
  },
];

export const LANDING_PRICING_STORAGE_KEY = 'amar_rx_landing_pricing';

// Defaults for a brand-new plan created with "＋ Add plan" in the admin
// panel. Hridoy edits the name / price / features right after adding it.
export function newLandingPlan() {
  return {
    id: 'plan_' + Date.now(),
    name: 'New Plan',
    tagline: '',
    price: 499,
    priceText: '',
    priceSuffix: '/ month',
    prescriptionsPerDay: 30,
    badge: '',
    features: [],
    note: '',
    ctaLabel: 'Call 01780-960370',
  };
}

// Normalise one plan record coming from the cloud / admin form so the
// landing page never receives a half-empty card. A numeric price wins
// when present; otherwise the custom price text is used (and vice versa
// a plan with neither shows the contact text as a last resort).
export function normalizeLandingPlan(plan) {
  const p = plan || {};
  const priceRaw = p.price;
  const price =
    priceRaw === '' || priceRaw === null || priceRaw === undefined
      ? null
      : Math.max(0, Number(priceRaw) || 0);
  const priceText = String(p.priceText || '').trim();
  const features = Array.isArray(p.features)
    ? p.features.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 30)
    : [];
  const quotaRaw = p.prescriptionsPerDay;
  const prescriptionsPerDay =
    quotaRaw === '' || quotaRaw === null || quotaRaw === undefined
      ? null
      : Math.max(0, Math.floor(Number(quotaRaw) || 0));
  return {
    id: String(p.id || ('plan_' + Date.now() + '_' + Math.floor(Math.random() * 1000))),
    name: String(p.name || '').trim(),
    tagline: String(p.tagline || '').trim().slice(0, 300),
    price,
    priceText: priceText.slice(0, 120),
    priceSuffix: String(p.priceSuffix || '').trim().slice(0, 30),
    prescriptionsPerDay,
    badge: String(p.badge || '').trim().slice(0, 60),
    features,
    note: String(p.note || '').trim().slice(0, 300),
    ctaLabel: String(p.ctaLabel || 'Call 01780-960370').trim().slice(0, 60) || 'Call 01780-960370',
  };
}

export function normalizeLandingPricing(list) {
  if (!Array.isArray(list)) return [];
  return list.map((p) => normalizeLandingPlan(p)).filter((p) => p.name);
}

// Local cache (same pattern as the landing doctors cache).
// Returns a normalised plan list or null.
export function getLandingPricingLocal() {
  try {
    const raw = localStorage.getItem(LANDING_PRICING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.plans;
    if (!Array.isArray(list)) return null;
    return normalizeLandingPricing(list);
  } catch (e) {
    return null;
  }
}

export function saveLandingPricingLocal(list) {
  try {
    localStorage.setItem(
      LANDING_PRICING_STORAGE_KEY,
      JSON.stringify({ plans: normalizeLandingPricing(list), updated_at: new Date().toISOString() })
    );
  } catch (e) {}
}
