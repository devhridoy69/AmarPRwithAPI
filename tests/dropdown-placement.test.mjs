import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDropdownPlacement } from '../src/lib/dropdownPlacement.js';

test('tablet: input mid-screen opens below capped to viewport', () => {
  const p = computeDropdownPlacement({ inputTop: 430, inputBottom: 470, viewportHeight: 800 });
  assert.equal(p.opensUp, false);
  assert.ok(p.maxHeight <= 800 - 470 - 22);
});

test('tablet screenshot case: limited space above never exceeds it', () => {
  // Input near bottom, only ~250px above under header: must not use 320px.
  const p = computeDropdownPlacement({ inputTop: 330, inputBottom: 370, viewportHeight: 560 });
  if (p.opensUp) assert.ok(p.maxHeight <= 330 - 78);
  else assert.ok(p.maxHeight <= 560 - 370 - 22);
});

test('plenty of space below uses full height', () => {
  const p = computeDropdownPlacement({ inputTop: 200, inputBottom: 240, viewportHeight: 1000 });
  assert.deepEqual(p, { opensUp: false, maxHeight: 320 });
});

test('input at very bottom flips up within space above', () => {
  const p = computeDropdownPlacement({ inputTop: 700, inputBottom: 740, viewportHeight: 800 });
  assert.equal(p.opensUp, true);
  assert.equal(p.maxHeight, 320);
});
