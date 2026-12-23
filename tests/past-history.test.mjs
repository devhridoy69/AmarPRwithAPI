// Past History field tests (Hridoy 2026-12-24). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeTemplate } from '../src/lib/templateMerge.js';
import { previewFormFingerprint } from '../src/lib/prescriptionPreviewTab.js';
import { COMMON_PAST_HISTORY } from '../src/data/complaintsData.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('template apply merges past history, dedupes, keeps duration optional', () => {
  const merged = mergeTemplate(
    { complaints: [], pastHistory: [{ text: 'Diabetes Mellitus', duration: '5 years' }] },
    { complaints: [], pastHistory: [
      { text: 'diabetes mellitus', duration: '' },
      { text: 'Hypertension', duration: '' },
      { text: 'Asthma', duration: '2 years' },
      { text: '  ', duration: '' },
    ] }
  );
  assert.deepEqual(merged.pastHistory, [
    { text: 'Diabetes Mellitus', duration: '5 years' },
    { text: 'Hypertension', duration: '' },
    { text: 'Asthma', duration: '2 years' },
  ]);
});

test('old templates/records without pastHistory merge to empty list', () => {
  assert.deepEqual(mergeTemplate({}, {}).pastHistory, []);
});

test('preview fingerprint changes when past history changes', () => {
  const a = previewFormFingerprint({ pastHistory: [] });
  const b = previewFormFingerprint({ pastHistory: [{ text: 'Hypertension', duration: '' }] });
  assert.notEqual(a, b);
});

test('common past history presets exist for 1-click select', () => {
  assert.ok(COMMON_PAST_HISTORY.includes('Diabetes Mellitus'));
  assert.ok(COMMON_PAST_HISTORY.length >= 10);
});

test('workspace: Past History section below CC, saved library local+cloud', () => {
  const src = read('src/components/ClinicalSection.jsx');
  assert.ok(src.indexOf('Chief Complaints (C/C)') < src.indexOf('{/* 1b. Past History */}'));
  assert.ok(src.indexOf('{/* 1b. Past History */}') < src.indexOf('On Examination (O/E) & Diagnosis'));
  assert.match(src, /amar_rx_past_history_/);
  assert.match(src, /saveDoctorPresetsToCloud\(userPhone, \{ pastHistory: updated \}\)/);
  assert.match(src, /Without Days \(No duration\)/);
});

test('print: Past History below C/C, hidden when empty; record saved to cloud slim', () => {
  const preview = read('src/components/PrescriptionPreview.jsx');
  assert.ok(preview.indexOf('C / C :') < preview.indexOf('Past History :'));
  assert.ok(preview.indexOf('Past History :') < preview.indexOf('O / E :'));
  assert.match(preview, /pastHistory\.length > 0/);
  assert.match(read('src/lib/supabase.js'), /pastHistory: record\.pastHistory \|\| \[\]/);
  assert.match(read('src/components/PublicPrescriptionView.jsx'), /pastHistory=\{prescription\.pastHistory/);
});
