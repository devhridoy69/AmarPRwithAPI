import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAVORITE_ORDER_ALPHA,
  FAVORITE_ORDER_MANUAL,
  favoriteKey,
  sortFavoritesAlphabetically,
  resolveFavoriteOrder,
  moveFavorite,
  insertFavorite,
  normalizeFavoriteOrderMode
} from '../src/lib/favoriteMedicines.js';

const med = (brandName, type = 'Tab', strength = '') => ({ brandName, type, strength });
const names = (list) => list.map((m) => m.brandName);

test('alphabetical is the default order (brand, then type, then strength)', () => {
  const list = [med('Zincovit'), med('Napa', 'Tab', '500mg'), med('Ace'), med('napa', 'Tab', '250mg')];
  assert.deepEqual(names(sortFavoritesAlphabetically(list)), ['Ace', 'napa', 'Napa', 'Zincovit']);
  // Legacy list with no saved mode resolves alphabetical.
  assert.deepEqual(names(resolveFavoriteOrder(list, undefined)), ['Ace', 'napa', 'Napa', 'Zincovit']);
  assert.deepEqual(names(resolveFavoriteOrder(list, FAVORITE_ORDER_ALPHA)), ['Ace', 'napa', 'Napa', 'Zincovit']);
  assert.equal(normalizeFavoriteOrderMode('whatever'), FAVORITE_ORDER_ALPHA);
  assert.equal(normalizeFavoriteOrderMode(FAVORITE_ORDER_MANUAL), FAVORITE_ORDER_MANUAL);
});

test('manual order is kept exactly on reload (never re-sorted)', () => {
  const manual = [med('Zincovit'), med('Ace'), med('Napa')];
  assert.deepEqual(names(resolveFavoriteOrder(manual, FAVORITE_ORDER_MANUAL)), ['Zincovit', 'Ace', 'Napa']);
});

test('drag move reorders and clamps indexes without mutating input', () => {
  const list = [med('Ace'), med('Napa'), med('Zincovit')];
  assert.deepEqual(names(moveFavorite(list, 2, 0)), ['Zincovit', 'Ace', 'Napa']);
  assert.deepEqual(names(moveFavorite(list, 0, 2)), ['Napa', 'Zincovit', 'Ace']);
  assert.deepEqual(names(moveFavorite(list, 1, 1)), ['Ace', 'Napa', 'Zincovit']);
  assert.deepEqual(names(moveFavorite(list, -5, 99)), ['Napa', 'Zincovit', 'Ace']);
  assert.deepEqual(names(list), ['Ace', 'Napa', 'Zincovit']);
  assert.deepEqual(moveFavorite([], 0, 1), []);
});

test('new favorite inserts alphabetically in alpha mode, appends in manual mode', () => {
  const list = [med('Ace'), med('Zincovit')];
  assert.deepEqual(
    names(insertFavorite(list, med('Napa'), FAVORITE_ORDER_ALPHA)),
    ['Ace', 'Napa', 'Zincovit']
  );
  assert.deepEqual(
    names(insertFavorite(list, med('Napa'), FAVORITE_ORDER_MANUAL)),
    ['Ace', 'Zincovit', 'Napa']
  );
});

test('favoriteKey is stable and case-insensitive', () => {
  assert.equal(favoriteKey(med('Napa', 'Tab', '500mg')), favoriteKey(med(' napa ', 'tab', '500MG')));
  assert.notEqual(favoriteKey(med('Napa', 'Tab', '500mg')), favoriteKey(med('Napa', 'Tab', '250mg')));
});
