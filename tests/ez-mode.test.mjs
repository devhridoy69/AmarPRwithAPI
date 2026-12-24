import test from 'node:test';
import assert from 'node:assert/strict';
import { EZ_STEPS, clampEzStep, nextEzStep, prevEzStep, isLastEzStep, ezStepWarning } from '../src/lib/ezSteps.js';

test('EZ steps: patient first, preview/print last', () => {
  assert.deepEqual(EZ_STEPS.map(s => s.id), ['patient', 'clinical', 'medicines', 'advice', 'preview']);
});

test('EZ next/previous clamp at ends', () => {
  assert.equal(nextEzStep(0), 1);
  assert.equal(nextEzStep(4), 4);
  assert.equal(prevEzStep(0), 0);
  assert.equal(prevEzStep(4), 3);
  assert.equal(clampEzStep(99), 4);
  assert.equal(clampEzStep(-2), 0);
  assert.equal(isLastEzStep(4), true);
  assert.equal(isLastEzStep(3), false);
});

test('EZ patient-name warning only on patient step, never blocks', () => {
  assert.ok(ezStepWarning(0, { name: '' }));
  assert.ok(ezStepWarning(0, {}));
  assert.equal(ezStepWarning(0, { name: 'Rahim' }), '');
  assert.equal(ezStepWarning(1, { name: '' }), '');
});
