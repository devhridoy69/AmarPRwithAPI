// Favorite medicines ordering.
//
// Default order is alphabetical (brand name, then type, then strength).
// Once the doctor drags favorites into their own order, the mode flips
// to 'manual' and that exact order is kept across reloads/devices
// (persisted with the favorites list, local + cloud presets). The A-Z
// button sorts alphabetically again and returns to 'alpha' mode.

export const FAVORITE_ORDER_ALPHA = 'alpha';
export const FAVORITE_ORDER_MANUAL = 'manual';

export function favoriteKey(item) {
  return [
    String(item?.brandName || '').trim().toLowerCase(),
    String(item?.type || '').trim().toLowerCase(),
    String(item?.strength || '').trim().toLowerCase()
  ].join('|');
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function compareFavorites(a, b) {
  return (
    collator.compare(String(a?.brandName || ''), String(b?.brandName || '')) ||
    collator.compare(String(a?.type || ''), String(b?.type || '')) ||
    collator.compare(String(a?.strength || ''), String(b?.strength || ''))
  );
}

export function sortFavoritesAlphabetically(list) {
  return [...(Array.isArray(list) ? list : [])].sort(compareFavorites);
}

export function normalizeFavoriteOrderMode(mode) {
  return mode === FAVORITE_ORDER_MANUAL ? FAVORITE_ORDER_MANUAL : FAVORITE_ORDER_ALPHA;
}

// The order to display/store for a loaded list: manual order is kept
// exactly as saved; alphabetical mode (the default, incl. legacy lists
// saved before ordering existed) sorts A-Z.
export function resolveFavoriteOrder(list, mode) {
  const items = Array.isArray(list) ? list : [];
  return normalizeFavoriteOrderMode(mode) === FAVORITE_ORDER_MANUAL
    ? [...items]
    : sortFavoritesAlphabetically(items);
}

// Move one item to a new index (drag reorder). Out-of-range indexes are
// clamped; the input array is not mutated.
export function moveFavorite(list, fromIndex, toIndex) {
  const items = [...(Array.isArray(list) ? list : [])];
  if (items.length === 0) return items;
  const from = Math.max(0, Math.min(items.length - 1, fromIndex));
  const to = Math.max(0, Math.min(items.length - 1, toIndex));
  if (from === to) return items;
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved);
  return items;
}

// Insert a newly starred favorite: alphabetical position in alpha mode,
// end of the list in manual mode (doctor's own order stays untouched).
export function insertFavorite(list, entry, mode) {
  const items = [...(Array.isArray(list) ? list : []), entry];
  return normalizeFavoriteOrderMode(mode) === FAVORITE_ORDER_MANUAL
    ? items
    : sortFavoritesAlphabetically(items);
}
