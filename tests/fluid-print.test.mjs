import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isFluidPrintEnabled,
  fluidFontSize,
  buildFluidPrintCss,
  FLUID_TEXT_SIZES_PX,
} from '../src/lib/fluidPrint.js';

test('fluid print defaults OFF for existing doctors', () => {
  assert.equal(isFluidPrintEnabled(undefined), false);
  assert.equal(isFluidPrintEnabled({}), false);
  assert.equal(isFluidPrintEnabled({ paperSize: 'A4' }), false);
  assert.equal(isFluidPrintEnabled({ fluidPrint: false }), false);
  assert.equal(isFluidPrintEnabled({ fluidPrint: 'true' }), false);
  assert.equal(isFluidPrintEnabled({ fluidPrint: true }), true);
});

test('fluid font size is vw-based and clamped', () => {
  // 11px at A4 width (794px) ≈ 1.386vw — same look on A4 as today.
  assert.equal(fluidFontSize(11), 'clamp(7.9px, 1.385vw, 16px)');
  for (const px of FLUID_TEXT_SIZES_PX) {
    const css = fluidFontSize(px);
    assert.match(css, /^clamp\([\d.]+px, [\d.]+vw, [\d.]+px\)$/);
  }
});

test('fluid print CSS: 100% width, vw padding, percentage columns, no fixed mm', () => {
  const css = buildFluidPrintCss(5);
  assert.match(css, /\.prescription-paper\.fluid-print \{[^}]*width: 100% !important/);
  assert.match(css, /max-width: 100% !important/);
  assert.match(css, /height: 100vh !important/);
  assert.match(css, /padding: 3\.8vw 5\.7vw 2\.8vw 5\.7vw !important/);
  assert.match(css, /table \{[^}]*width: 100% !important/);
  assert.ok(!/\dmm/.test(css), 'fluid CSS must not pin layout to fixed mm');
  // every arbitrary text size in the paper gets a fluid override
  for (const px of FLUID_TEXT_SIZES_PX) {
    const escaped = `text-\\[${String(px).replace('.', '\\.')}px\\]`;
    assert.ok(css.includes(escaped), `missing fluid rule for text-[${px}px]`);
  }
  assert.match(css, /\.text-xs \{ font-size: clamp\(/);
});

test('fluid padding compacts with many medicines', () => {
  assert.match(buildFluidPrintCss(11), /padding: 2\.8vw 5\.2vw/);
  assert.match(buildFluidPrintCss(14), /padding: 1\.9vw 4\.7vw/);
});
