// Doctor preset/chip lists (instructions, complaints, past history, diagnoses,
// advice, doses, units, routes...).
//
// Rule (Hridoy 2026-12-24): a chip the doctor deletes must stay deleted
// forever. Only what the doctor adds / leaves in the list appears.
//
// How it works:
// - A doctor who has never customized a list has no saved value (null /
//   missing) -> they see the built-in defaults, first time only.
// - Once a list has been saved (localStorage or cloud), that saved list is
//   authoritative EXACTLY as saved — even if it is empty. Defaults are never
//   merged back in, so deleted defaults cannot resurrect.
// - Deleted instruction texts are also tombstoned so the blur/confirm
//   auto-save cannot silently re-add a chip the doctor removed. Explicitly
//   re-adding via the "+ Add" button clears the tombstone.

export function isSavedPresetList(value) {
  return Array.isArray(value);
}

// saved: parsed localStorage/cloud value (null when never saved).
// defaults: built-in list for first-time doctors.
export function resolvePresetList(saved, defaults) {
  if (Array.isArray(saved)) return saved;
  return Array.isArray(defaults) ? [...defaults] : [];
}

// Cloud value for a preset list: an array (even empty) is authoritative and
// must replace local state; anything else means "never saved to cloud".
export function cloudPresetList(value) {
  return Array.isArray(value) ? value : null;
}

export function addTombstone(deleted, item) {
  const list = Array.isArray(deleted) ? deleted : [];
  if (!item || list.includes(item)) return list;
  return [...list, item];
}

export function removeTombstone(deleted, item) {
  const list = Array.isArray(deleted) ? deleted : [];
  return list.filter((d) => d !== item);
}

// Auto-save (blur/confirm) may only add text that is new AND was not
// deliberately deleted by the doctor before.
export function shouldAutoSavePreset(text, list, deleted) {
  const clean = (text || '').trim();
  if (!clean) return false;
  if (Array.isArray(list) && list.includes(clean)) return false;
  if (Array.isArray(deleted) && deleted.includes(clean)) return false;
  return true;
}
