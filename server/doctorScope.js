// Admin-panel data scoping (Hridoy, 2026-12-24): a team member (Sub Admin /
// Marketing Officer) sees ONLY the doctors they added and those doctors'
// progress; the main admin sees everyone. Legacy doctors with no recorded
// creator belong to the main admin only. Exception (2026-12-25): the main
// admin may grant a member doctors.view_all (full list/progress, read-only
// scope override) and/or doctors.edit_all (also edit others' doctors;
// implies view_all). Both default OFF and are never in role presets.
//
// Ownership lives in two sys_* rows (same pattern as sys_doctor_plans),
// NOT in a new doctor_users column (no schema migration) and NOT inside
// the public sys_landing_doctors blob (that row is public-readable, so a
// createdBy field there would leak team names/ids to anyone):
//   sys_doctor_owners         { [doctorPhone]: {createdBy, createdByName, createdAt} }
//   sys_landing_doctor_owners { [landingDoctorId]: {createdBy, createdByName, createdAt} }
// These rows are never public and never team-readable via the gateway;
// the gateway annotates createdBy/createdByName onto admin/team reads.

import { expandPermissions } from './team.js';

export const DOCTOR_OWNERS_ROW = 'sys_doctor_owners';
export const LANDING_DOCTOR_OWNERS_ROW = 'sys_landing_doctor_owners';
export const OWNER_ROWS = [DOCTOR_OWNERS_ROW, LANDING_DOCTOR_OWNERS_ROW];
export const MAIN_ADMIN_ID = 'admin_master';

const clean = (v) => String(v || '').trim().replace(/\s+/g, '');

export function creatorOf(claims) {
  if (claims?.role === 'admin') return { createdBy: MAIN_ADMIN_ID, createdByName: 'Main Admin' };
  if (claims?.role === 'team') {
    return { createdBy: String(claims.sub || ''), createdByName: String(claims.name || claims.phone || '') };
  }
  return null;
}

export function ownerEntry(map, key) {
  if (!map || typeof map !== 'object') return null;
  const entry = map[clean(key)] || map[String(key || '')];
  return entry && typeof entry === 'object' && entry.createdBy ? entry : null;
}

export function isOwnKey(map, key, claims) {
  if (claims?.role === 'admin') return true;
  if (claims?.role !== 'team') return false;
  return ownerEntry(map, key)?.createdBy === String(claims.sub || '');
}

export function canViewAllDoctors(claims) {
  if (claims?.role === 'admin') return true;
  if (claims?.role !== 'team') return false;
  const perms = expandPermissions(claims.permissions);
  return perms.includes('doctors.view_all') || perms.includes('doctors.edit_all');
}

export function canEditAllDoctors(claims) {
  if (claims?.role === 'admin') return true;
  if (claims?.role !== 'team') return false;
  return expandPermissions(claims.permissions).includes('doctors.edit_all');
}

// Write access to one doctor/landing-doctor key: own, main admin, or a
// member granted doctors.edit_all. view_all alone never grants writes.
export function canEditKey(map, key, claims) {
  return canEditAllDoctors(claims) || isOwnKey(map, key, claims);
}

export function ownKeys(map, claims) {
  const out = new Set();
  if (!map || typeof map !== 'object' || claims?.role !== 'team') return out;
  for (const [key, entry] of Object.entries(map)) {
    if (entry?.createdBy === String(claims.sub || '')) out.add(clean(key));
  }
  return out;
}

export function stampOwners(map, keys, claims, now = new Date().toISOString()) {
  const creator = creatorOf(claims);
  const next = { ...(map && typeof map === 'object' ? map : {}) };
  if (!creator) return next;
  for (const key of keys || []) {
    const k = clean(key);
    // First creator wins: re-saving/editing never transfers ownership.
    if (k && !ownerEntry(next, k)) next[k] = { ...creator, createdAt: now };
  }
  return next;
}

export function removeOwners(map, keys) {
  const next = { ...(map && typeof map === 'object' ? map : {}) };
  for (const key of keys || []) delete next[clean(key)];
  return next;
}

const annotate = (row, entry) => ({
  ...row,
  createdBy: entry?.createdBy || '',
  createdByName: entry?.createdByName || ''
});

// doctor_users rows: main admin (and view_all members) get all, annotated
// with who added each doctor; other team members get only their own.
export function scopeDoctorUserRows(rows, doctorOwners, claims) {
  const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
  const scoped = list
    .filter((row) => row && typeof row === 'object')
    .filter((row) => claims?.role !== 'team' || canViewAllDoctors(claims) || isOwnKey(doctorOwners, row.phone, claims))
    .map((row) => annotate(row, ownerEntry(doctorOwners, row.phone)));
  return Array.isArray(rows) ? scoped : scoped[0] ?? null;
}

// Patient prescription rows: a team member only sees prescriptions of
// doctors they added. Rows without a doctor phone are dropped for team
// (never leak an unattributed patient record into a scoped panel).
export function scopePrescriptionRows(rows, doctorOwners, claims) {
  if (claims?.role !== 'team' || canViewAllDoctors(claims)) return rows;
  const own = ownKeys(doctorOwners, claims);
  const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
  const scoped = list.filter((row) => {
    const phone = clean(row?.full_data?.doctorPhone || row?.full_data?.doctor?.phone);
    return phone && own.has(phone);
  });
  return Array.isArray(rows) ? scoped : scoped[0] ?? null;
}

export function scopeAppointmentRows(rows, doctorOwners, claims) {
  if (claims?.role !== 'team' || canViewAllDoctors(claims)) return rows;
  const own = ownKeys(doctorOwners, claims);
  const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
  const scoped = list.filter((row) => own.has(clean(row?.doctor_phone)));
  return Array.isArray(rows) ? scoped : scoped[0] ?? null;
}

// sys_* blob reads for a team member: landing doctors filtered to their
// own (categories are shared website structure and stay visible); every
// per-doctor map (plans, usage, profiles, chambers, templates...) is
// filtered to their doctors' phones. Main admin: landing doctors are
// annotated with the creator so he can see each member's progress.
export function scopeSysRowData(rowId, data, { doctorOwners, landingOwners } = {}, claims) {
  if (!data || typeof data !== 'object') return data;
  if (rowId === 'sys_landing_doctors' && Array.isArray(data.doctors)) {
    const doctors = data.doctors
      .filter((doc) => claims?.role !== 'team' || canViewAllDoctors(claims) || isOwnKey(landingOwners, doc?.id, claims))
      .map((doc) =>
        claims?.role === 'admin' || claims?.role === 'team'
          ? annotate(doc, ownerEntry(landingOwners, doc?.id))
          : doc
      );
    return { ...data, doctors };
  }
  if (claims?.role === 'team' && !canViewAllDoctors(claims) && rowId.startsWith('sys_doctor_')) {
    const own = ownKeys(doctorOwners, claims);
    const out = {};
    for (const [key, value] of Object.entries(data)) {
      if (own.has(clean(key))) out[key] = value;
    }
    return out;
  }
  return data;
}

// Team write to a shared sys_* blob: the member's panel only holds their
// own slice, so a whole-blob save must MERGE — other members'/main
// admin's doctors and map entries are preserved untouched, and changing
// or deleting someone else's entry is refused.
// Returns { data, addedKeys, removedKeys } or { error }.
export function mergeTeamSysWrite(rowId, oldData, newData, { doctorOwners, landingOwners } = {}, claims) {
  if (claims?.role !== 'team') return { data: newData, addedKeys: [], removedKeys: [] };

  // edit_all member holds the full list like the main admin: their save
  // replaces the blob (creator fields stripped, added/removed tracked so
  // ownership stamps stay correct; first creator still wins on edits).
  if (canEditAllDoctors(claims)) {
    if (rowId === 'sys_landing_doctors') {
      const { addedKeys, removedKeys } = landingWriteDiff(oldData, newData);
      const doctors = (Array.isArray(newData?.doctors) ? newData.doctors : []).map(stripCreatorFields);
      return { data: { ...(newData || {}), doctors }, addedKeys, removedKeys };
    }
    return { data: newData, addedKeys: [], removedKeys: [] };
  }

  if (rowId === 'sys_landing_doctors') {
    const oldDoctors = Array.isArray(oldData?.doctors) ? oldData.doctors : [];
    const newDoctors = Array.isArray(newData?.doctors) ? newData.doctors : [];
    const oldById = new Map(oldDoctors.map((d) => [String(d?.id), d]));
    const newById = new Map(newDoctors.map((d) => [String(d?.id), d]));
    const addedKeys = [];
    const removedKeys = [];
    const merged = [];
    for (const doc of newDoctors) {
      const id = String(doc?.id || '');
      const before = oldById.get(id);
      if (!before) {
        addedKeys.push(id);
        merged.push(stripCreatorFields(doc));
      } else if (isOwnKey(landingOwners, id, claims)) {
        merged.push(stripCreatorFields(doc));
      } else if (JSON.stringify(stripCreatorFields(doc)) !== JSON.stringify(stripCreatorFields(before))) {
        return { error: 'not_own_doctor' };
      }
      // Unchanged foreign doctor in payload: kept from old data below.
    }
    for (const doc of oldDoctors) {
      const id = String(doc?.id || '');
      if (newById.has(id)) {
        if (!isOwnKey(landingOwners, id, claims)) merged.push(doc);
      } else if (isOwnKey(landingOwners, id, claims)) {
        removedKeys.push(id); // own doctor removed by its creator
      } else {
        merged.push(doc); // not in the member's slice: never deleted by them
      }
    }
    return {
      data: { ...(newData || {}), doctors: merged },
      addedKeys,
      removedKeys
    };
  }

  if (rowId.startsWith('sys_doctor_')) {
    const oldMap = oldData && typeof oldData === 'object' ? oldData : {};
    const newMap = newData && typeof newData === 'object' ? newData : {};
    const merged = { ...oldMap };
    for (const [key, value] of Object.entries(newMap)) {
      // Only own doctors' entries may change; foreign keys in the payload
      // (whole-map writers) are ignored so the stored value survives.
      if (isOwnKey(doctorOwners, key, claims)) merged[key] = value;
    }
    // Own keys missing from the payload were removed by the member
    // (e.g. plan entry deleted with the doctor); foreign keys stay.
    for (const key of Object.keys(oldMap)) {
      if (isOwnKey(doctorOwners, key, claims) && !(key in newMap)) delete merged[key];
    }
    return { data: merged, addedKeys: [], removedKeys: [] };
  }

  return { data: newData, addedKeys: [], removedKeys: [] };
}

function stripCreatorFields(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const { createdBy: _cb, createdByName: _cbn, ...rest } = doc;
  return rest;
}

// Main-admin landing write: stamp creators for newly added doctors and
// drop owner entries for removed ones (computed by the gateway).
export function landingWriteDiff(oldData, newData) {
  const oldIds = new Set((Array.isArray(oldData?.doctors) ? oldData.doctors : []).map((d) => String(d?.id)));
  const newIds = new Set((Array.isArray(newData?.doctors) ? newData.doctors : []).map((d) => String(d?.id)));
  return {
    addedKeys: [...newIds].filter((id) => id && !oldIds.has(id)),
    removedKeys: [...oldIds].filter((id) => id && !newIds.has(id))
  };
}

export async function loadOwnerMaps(db) {
  const { data } = await db
    .from('prescriptions')
    .select('id, full_data')
    .in('id', OWNER_ROWS);
  const byId = {};
  for (const row of Array.isArray(data) ? data : []) byId[row.id] = row.full_data || {};
  return {
    doctorOwners: byId[DOCTOR_OWNERS_ROW] || {},
    landingOwners: byId[LANDING_DOCTOR_OWNERS_ROW] || {}
  };
}

export async function saveOwnerMap(db, rowId, map) {
  const { error } = await db.from('prescriptions').upsert(
    { id: rowId, date: new Date().toISOString().split('T')[0], full_data: map },
    { onConflict: 'id' }
  );
  if (error) throw new Error(error.message || 'owner_save_failed');
}
