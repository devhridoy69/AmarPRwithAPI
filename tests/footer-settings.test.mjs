import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isAdminFooterOff,
  resolveShowFooter,
  clampFooterHeightMm,
  DEFAULT_FOOTER_HEIGHT_MM,
} from '../src/lib/footerSettings.js';

test('admin footer on or unset: footer always shows, no doctor card', () => {
  assert.equal(isAdminFooterOff(true), false);
  assert.equal(isAdminFooterOff(undefined), false);
  assert.equal(resolveShowFooter(true, undefined), true);
  assert.equal(resolveShowFooter(undefined, undefined), true);
  // Doctor override cannot hide the footer while admin keeps it on.
  assert.equal(resolveShowFooter(true, false), true);
});

test('admin footer off: doctor card appears, default stays blank space', () => {
  assert.equal(isAdminFooterOff(false), true);
  // Untouched doctors (no override saved) keep current behavior.
  assert.equal(resolveShowFooter(false, undefined), false);
  assert.equal(resolveShowFooter(false, false), false);
  // Doctor turns it on from Pad Settings.
  assert.equal(resolveShowFooter(false, true), true);
});

test('footer height mm clamps to a safe print range', () => {
  assert.equal(clampFooterHeightMm(25), 25);
  assert.equal(clampFooterHeightMm(0), 0);
  assert.equal(clampFooterHeightMm(-10), 0);
  assert.equal(clampFooterHeightMm(500), 80);
  assert.equal(clampFooterHeightMm('30'), 30);
  assert.equal(clampFooterHeightMm(undefined), DEFAULT_FOOTER_HEIGHT_MM);
  assert.equal(clampFooterHeightMm('abc'), DEFAULT_FOOTER_HEIGHT_MM);
});
