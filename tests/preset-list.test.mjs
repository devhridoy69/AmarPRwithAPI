// Deleted preset chips must stay deleted (Hridoy 2026-12-24).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  resolvePresetList, cloudPresetList,
  addTombstone, removeTombstone, shouldAutoSavePreset,
} from '../src/lib/presetList.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const DEFAULTS = ['খাবার পরে (ভরা পেটে)', 'চুষে খাবেন', 'বুকের দুধের সাথে মিশিয়ে খাবেন'];

test('never customized (null/missing) -> defaults first time', () => {
  assert.deepEqual(resolvePresetList(null, DEFAULTS), DEFAULTS);
  assert.deepEqual(resolvePresetList(undefined, DEFAULTS), DEFAULTS);
});

test('saved list is authoritative — deleted defaults do not merge back', () => {
  const saved = ['include oral cavity'];
  assert.deepEqual(resolvePresetList(saved, DEFAULTS), ['include oral cavity']);
});

test('empty saved list stays empty (all chips deleted)', () => {
  assert.deepEqual(resolvePresetList([], DEFAULTS), []);
});

test('cloud empty array is authoritative, missing is not', () => {
  assert.deepEqual(cloudPresetList([]), []);
  assert.deepEqual(cloudPresetList(['a']), ['a']);
  assert.equal(cloudPresetList(undefined), null);
  assert.equal(cloudPresetList(null), null);
});

test('tombstone blocks blur/confirm auto-save re-adding deleted chip', () => {
  let deleted = addTombstone([], 'বুকের দুধের সাথে মিশিয়ে খাবেন');
  deleted = addTombstone(deleted, 'বুকের দুধের সাথে মিশিয়ে খাবেন');
  assert.equal(deleted.length, 1);
  assert.equal(shouldAutoSavePreset('বুকের দুধের সাথে মিশিয়ে খাবেন', [], deleted), false);
  assert.equal(shouldAutoSavePreset('নতুন নিয়ম', [], deleted), true);
  assert.equal(shouldAutoSavePreset('নতুন নিয়ম', ['নতুন নিয়ম'], deleted), false);
  assert.equal(shouldAutoSavePreset('  ', [], deleted), false);
  // explicit re-add clears tombstone
  deleted = removeTombstone(deleted, 'বুকের দুধের সাথে মিশিয়ে খাবেন');
  assert.equal(shouldAutoSavePreset('বুকের দুধের সাথে মিশিয়ে খাবেন', [], deleted), true);
});

test('components no longer merge defaults back / resurrect empty lists', () => {
  const med = read('src/components/MedicineSection.jsx');
  assert.ok(!med.includes('DEFAULT_INSTRUCTIONS.forEach'), 'instruction merge-back removed');
  assert.ok(!med.includes('DEFAULT_QUICK_DOSES.forEach'), 'dose merge-back removed');
  assert.ok(med.includes('instructionsDeleted'), 'tombstone persisted to cloud');
  for (const f of ['src/components/MedicineSection.jsx', 'src/components/ClinicalSection.jsx', 'src/components/AdviceSection.jsx']) {
    const src = read(f);
    assert.ok(!/cloudPresets\.\w+ && cloudPresets\.\w+\.length > 0/.test(src), `${f}: cloud empty list accepted`);
    assert.ok(src.includes('resolvePresetList'), `${f}: uses authoritative resolver`);
  }
});
