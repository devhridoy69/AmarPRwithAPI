import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeViewMode, viewModeStorageKey, parseViewModePref, makeViewModePref, pickViewModePref, isLivePreviewVisible } from '../src/lib/viewModePref.js';

test('view mode: only Editor/Split/Preview/EZ, default split', () => {
  assert.equal(normalizeViewMode('ez'), 'ez');
  assert.equal(normalizeViewMode('preview'), 'preview');
  assert.equal(normalizeViewMode('bogus'), 'split');
  assert.equal(normalizeViewMode(undefined), 'split');
});

test('view mode pref: per-doctor key, parse round-trip, invalid rejected', () => {
  assert.equal(viewModeStorageKey('01780 960370'), 'amar_rx_view_mode_01780960370');
  assert.equal(viewModeStorageKey(''), 'amar_rx_view_mode_default');
  const pref = makeViewModePref('ez', 3, 1234);
  assert.deepEqual(parseViewModePref(JSON.stringify(pref)), pref);
  assert.deepEqual(parseViewModePref(pref), pref);
  assert.equal(parseViewModePref('not json'), null);
  assert.equal(parseViewModePref({ viewMode: 'nope' }), null);
  assert.equal(parseViewModePref(null), null);
});

test('view mode pref: newer device choice wins, tie keeps local', () => {
  const local = makeViewModePref('ez', 2, 2000);
  const olderCloud = makeViewModePref('split', 0, 1000);
  const newerCloud = makeViewModePref('preview', 0, 3000);
  assert.equal(pickViewModePref(local, olderCloud), local);
  assert.equal(pickViewModePref(local, newerCloud), newerCloud);
  assert.equal(pickViewModePref(local, makeViewModePref('editor', 0, 2000)), local);
  assert.equal(pickViewModePref(null, newerCloud), newerCloud);
  assert.equal(pickViewModePref(local, null), local);
  assert.equal(pickViewModePref(null, null), null);
});

test('live preview: editor shows it below, EZ only on preview step', () => {
  assert.equal(isLivePreviewVisible('editor'), true);
  assert.equal(isLivePreviewVisible('split'), true);
  assert.equal(isLivePreviewVisible('preview'), true);
  assert.equal(isLivePreviewVisible('ez', 'patient'), false);
  assert.equal(isLivePreviewVisible('ez', 'medicines'), false);
  assert.equal(isLivePreviewVisible('ez', 'preview'), true);
});
