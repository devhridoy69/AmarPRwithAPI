import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CODE128_PATTERNS, encodeCode128B } from '../src/lib/code128.js';

test('pattern table: 107 symbols, 11 modules each, stop 13', () => {
  assert.equal(CODE128_PATTERNS.length, 107);
  CODE128_PATTERNS.forEach((p, i) => {
    const sum = [...p].reduce((a, d) => a + Number(d), 0);
    assert.equal(sum, i === 106 ? 13 : 11, `value ${i}`);
  });
});

test('known vector HELLO: start B, data, checksum 40, stop', () => {
  const enc = encodeCode128B('HELLO');
  assert.deepEqual(enc.values, [104, 40, 37, 44, 44, 47, 40, 106]);
  assert.equal(enc.checksum, 40);
});

test('Rx ID encodes exact text and round-trips from bars', () => {
  const id = 'RX-DFP9-15WQ-TA06-7FV6';
  const enc = encodeCode128B(id);
  assert.equal(enc.values[0], 104);
  assert.equal(enc.values.at(-1), 106);
  const decoded = enc.values.slice(1, -2).map((v) => String.fromCharCode(v + 32)).join('');
  assert.equal(decoded, id);
  // checksum verify
  let sum = 104;
  enc.values.slice(1, -2).forEach((v, i) => { sum += v * (i + 1); });
  assert.equal(sum % 103, enc.checksum);
  // modules: (start + 22 data + checksum) * 11 + stop 13
  assert.equal(enc.modules, 24 * 11 + 13);
  // bars within bounds, non-overlapping, sorted
  let prevEnd = 0;
  for (const bar of enc.bars) {
    assert.ok(bar.x >= prevEnd && bar.width >= 1 && bar.x + bar.width <= enc.modules);
    prevEnd = bar.x + bar.width;
  }
});

test('empty / non-subset-B input returns null', () => {
  assert.equal(encodeCode128B(''), null);
  assert.equal(encodeCode128B('রোগী'), null);
});
