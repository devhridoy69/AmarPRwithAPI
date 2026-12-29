// Admin doctor-edit -> doctor-side sync (2026-12-29).
//
// Why this exists: the admin "Edit Doctor" form saves account fields to
// doctor_users, but the doctor workspace reads the pad profile from
// sys_doctor_profiles + sys_doctor_chambers (cloud), which override the
// account on login. Worse, workplace/chamber_name/chamber_address/
// visiting_hours/appointment_phone are not doctor_users columns at all,
// so they were silently dropped on save. Admin edits therefore never
// reached the doctor. These pure helpers map an admin edit onto the
// profile / chamber / landing records so every surface agrees.
//
// Rules (no data loss):
// - Only fields actually present in the admin edit are touched.
// - An empty value only clears a field when the previous value is known
//   (existingUser carried it); an unknown previous value means the form
//   may simply not have loaded it, so empty never wipes stored data.
// - Identity fields (name/degrees/specialty/BMDC/workplace) apply to the
//   profile and EVERY chamber profile (same doctor everywhere).
// - Chamber fields (chamber/hospital name, address, visiting hours,
//   appointment phone) apply to the profile and the MAIN chamber only;
//   extra chambers keep their own name/address/hours.
// - Landing doctors are updated only on an exact phone or exact
//   previous-name match; fee/hours/photo/link/category never touched.

export const ADMIN_PROFILE_FIELDS = [
  'full_name', 'degrees', 'specialty', 'bmdc_reg', 'workplace',
  'chamber_name', 'chamber_address', 'visiting_hours', 'appointment_phone'
];

const IDENTITY_MAP = {
  full_name: 'name',
  degrees: 'degrees',
  specialty: 'specialty',
  bmdc_reg: 'bmdcReg',
  workplace: 'workplace'
};

const CHAMBER_MAP = {
  chamber_name: 'chamberName',
  chamber_address: 'chamberAddress',
  visiting_hours: 'visitingHours',
  appointment_phone: 'appointmentPhone'
};

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, '');
const text = (v) => String(v ?? '').trim();

// Effective admin profile fields after the empty-value guard.
export function effectiveAdminProfileFields(fields, existingUser) {
  const out = {};
  for (const key of ADMIN_PROFILE_FIELDS) {
    if (!fields || !(key in fields) || fields[key] === undefined) continue;
    const value = text(fields[key]);
    if (value === '' && !(existingUser && key in existingUser)) continue;
    out[key] = value;
  }
  return out;
}

export function hasAdminProfileFields(fields, existingUser) {
  return Object.keys(effectiveAdminProfileFields(fields, existingUser)).length > 0;
}

function patchFrom(effective, map) {
  const patch = {};
  for (const [adminKey, profileKey] of Object.entries(map)) {
    if (adminKey in effective) patch[profileKey] = effective[adminKey];
  }
  return patch;
}

// Merge an admin edit into the doctor's pad profile object.
export function mergeAdminIntoProfile(profile, fields, existingUser, phone) {
  const effective = effectiveAdminProfileFields(fields, existingUser);
  const base = profile && typeof profile === 'object' ? profile : {};
  return {
    ...base,
    ...patchFrom(effective, IDENTITY_MAP),
    ...patchFrom(effective, CHAMBER_MAP),
    ...(phone ? { phone: clean(phone) } : {})
  };
}

// Merge an admin edit into the chamber profile list.
export function mergeAdminIntoChambers(chambers, fields, existingUser, phone) {
  const effective = effectiveAdminProfileFields(fields, existingUser);
  const identity = patchFrom(effective, IDENTITY_MAP);
  const chamberPatch = patchFrom(effective, CHAMBER_MAP);
  const list = Array.isArray(chambers) ? chambers.filter((c) => c && typeof c === 'object') : [];
  if (list.length === 0) {
    return [{
      id: 'chamber_main',
      ...identity,
      ...chamberPatch,
      ...(phone ? { phone: clean(phone) } : {})
    }];
  }
  const mainIdx = Math.max(0, list.findIndex((c) => c.id === 'chamber_main'));
  return list.map((chamber, idx) => ({
    ...chamber,
    ...identity,
    ...(idx === mainIdx ? chamberPatch : {})
  }));
}

const samePhone = (a, b) => {
  const x = clean(a).replace(/^\+?880/, '0');
  const y = clean(b).replace(/^\+?880/, '0');
  return Boolean(x && y && x === y);
};

// Merge an admin edit into the landing-doctor list (matched record only).
// Returns { doctors, changed }.
export function mergeAdminIntoLandingDoctors(doctors, fields, existingUser, phone) {
  const effective = effectiveAdminProfileFields(fields, existingUser);
  const list = Array.isArray(doctors) ? doctors : [];
  const oldName = text(existingUser?.full_name).toLowerCase();
  let changed = false;
  const next = list.map((doc) => {
    if (!doc || typeof doc !== 'object') return doc;
    const matched = samePhone(doc.phone, phone) ||
      (oldName && text(doc.name).toLowerCase() === oldName);
    if (!matched) return doc;
    const updated = { ...doc };
    if ('full_name' in effective && effective.full_name) updated.name = effective.full_name;
    if ('specialty' in effective && effective.specialty) {
      updated.specialty = effective.specialty;
      if (!text(updated.specialtyBn) || text(updated.specialtyBn) === text(existingUser?.specialty)) {
        updated.specialtyBn = effective.specialty;
      }
    }
    if ('degrees' in effective) updated.degrees = effective.degrees;
    if ('chamber_name' in effective) {
      updated.chamberName = effective.chamber_name;
      updated.chamber = effective.chamber_name;
    }
    if ('chamber_address' in effective) {
      updated.chamberAddress = effective.chamber_address;
      updated.address = effective.chamber_address;
    }
    if (JSON.stringify(updated) !== JSON.stringify(doc)) changed = true;
    return updated;
  });
  return { doctors: next, changed };
}

// Account-row enrichment for the admin list/edit form: chamber fields
// live on the profile/main chamber, so surface them on the user object
// (cloud profile wins over a stale local mirror; account identity wins).
export function enrichUserWithProfile(user, profile, chambers) {
  if (!user || typeof user !== 'object') return user;
  const list = Array.isArray(chambers) ? chambers : [];
  const main = list.find((c) => c?.id === 'chamber_main') || list[0] || {};
  const src = { ...main, ...(profile && typeof profile === 'object' ? profile : {}) };
  const pick = (...values) => {
    for (const v of values) if (text(v)) return text(v);
    return '';
  };
  return {
    ...user,
    workplace: pick(src.workplace, user.workplace),
    chamber_name: pick(src.chamberName, src.chamber_name, user.chamber_name),
    chamber_address: pick(src.chamberAddress, src.chamber_address, user.chamber_address),
    visiting_hours: pick(src.visitingHours, src.visiting_hours, user.visiting_hours),
    appointment_phone: pick(src.appointmentPhone, src.appointment_phone, user.appointment_phone)
  };
}
