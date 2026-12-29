import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EZ_STEPS, EZ_CLINICAL_STEP_IDS, clampEzStep, nextEzStep, prevEzStep, isLastEzStep, ezStepWarning } from '../src/lib/ezSteps.js';

test('EZ steps: one section per step, patient first, preview/print last', () => {
  assert.deepEqual(EZ_STEPS.map(s => s.id), [
    'patient', 'complaints', 'pastHistory', 'examination', 'diagnosis',
    'investigations', 'medicines', 'advice', 'preview',
  ]);
  assert.deepEqual(EZ_CLINICAL_STEP_IDS, ['complaints', 'pastHistory', 'examination', 'diagnosis', 'investigations']);
  assert.ok(EZ_STEPS.every(s => s.label && s.shortLabel));
});

test('EZ next/previous clamp at ends', () => {
  assert.equal(nextEzStep(0), 1);
  assert.equal(nextEzStep(8), 8);
  assert.equal(prevEzStep(0), 0);
  assert.equal(prevEzStep(8), 7);
  assert.equal(clampEzStep(99), 8);
  assert.equal(clampEzStep(-2), 0);
  assert.equal(isLastEzStep(8), true);
  assert.equal(isLastEzStep(7), false);
});

test('EZ patient-name warning only on patient step, never blocks', () => {
  assert.ok(ezStepWarning(0, { name: '' }));
  assert.ok(ezStepWarning(0, {}));
  assert.equal(ezStepWarning(0, { name: 'Rahim' }), '');
  assert.equal(ezStepWarning(1, { name: '' }), '');
});

test('EZ bottom bar center always shows Amar Prescription branding, not the step label', () => {
  const src = readFileSync(new URL('../src/components/EzStepNav.jsx', import.meta.url), 'utf8');
  const buttons = src.slice(src.indexOf('EzStepButtons'));
  assert.ok(buttons.includes('src="/logo.png"'));
  assert.ok(buttons.includes('Amar Prescription'));
  assert.ok(!buttons.includes('{EZ_STEPS[current].label}'));
});
