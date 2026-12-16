// Preview-only tab handoff tests. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPreviewTabPayload,
  readPreviewTabPayload,
  removePreviewTabPayload,
  PREVIEW_TAB_TTL_MS,
  PREVIEW_PRINT_SAVE_REQUEST,
  PREVIEW_PRINT_SAVE_RESULT,
  isPreviewPrintSaveRequest,
  isPreviewPrintSaveResult,
  previewFormFingerprint,
} from '../src/lib/prescriptionPreviewTab.js';

const fakeStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
};

const sample = () => ({
  doctor: { name: 'Dr Test' },
  patient: { name: 'Patient A', rxId: 'RX-SECRET-1', phone: '01700000000' },
  medicines: [{ name: 'Napa' }],
  adviceList: ['Rest'],
  nextVisit: '2026-12-20',
});

test('preview payload round-trips and KEEPS rxId so the QR shows in preview', () => {
  // The workspace generates the Rx ID when the form starts and the save
  // path reuses it, so the preview QR is the same QR that works after
  // saving (Hridoy 2026-12-16: QR was missing in preview).
  const storage = fakeStorage();
  const token = createPreviewTabPayload(storage, sample(), 1_000_000);
  assert.ok(token);
  const data = readPreviewTabPayload(storage, token, 1_000_100);
  assert.equal(data.patient.name, 'Patient A');
  assert.equal(data.patient.rxId, 'RX-SECRET-1');
  assert.equal(data.medicines[0].name, 'Napa');
  assert.equal(data.nextVisit, '2026-12-20');
});

test('expired or unknown preview token returns null and is removed', () => {
  const storage = fakeStorage();
  const token = createPreviewTabPayload(storage, sample(), 1_000_000);
  assert.equal(readPreviewTabPayload(storage, 'nope', 1_000_100), null);
  assert.equal(
    readPreviewTabPayload(storage, token, 1_000_000 + PREVIEW_TAB_TTL_MS + 1),
    null
  );
  assert.equal(storage.length, 0);
});

test('creating a preview cleans up expired entries; remove works', () => {
  const storage = fakeStorage();
  const old = createPreviewTabPayload(storage, sample(), 1_000_000);
  const fresh = createPreviewTabPayload(
    storage,
    sample(),
    1_000_000 + PREVIEW_TAB_TTL_MS + 1
  );
  assert.notEqual(old, fresh);
  assert.equal(storage.length, 1);
  removePreviewTabPayload(storage, fresh);
  assert.equal(storage.length, 0);
});

test('print-and-save messages validate type and token', () => {
  assert.equal(
    isPreviewPrintSaveRequest({ type: PREVIEW_PRINT_SAVE_REQUEST, token: 'abc' }),
    true
  );
  assert.equal(isPreviewPrintSaveRequest({ type: 'other', token: 'abc' }), false);
  assert.equal(
    isPreviewPrintSaveRequest({ type: PREVIEW_PRINT_SAVE_REQUEST, token: '' }),
    false
  );
  assert.equal(isPreviewPrintSaveRequest(null), false);
  assert.equal(
    isPreviewPrintSaveResult(
      { type: PREVIEW_PRINT_SAVE_RESULT, token: 'abc', ok: true },
      'abc'
    ),
    true
  );
  assert.equal(
    isPreviewPrintSaveResult(
      { type: PREVIEW_PRINT_SAVE_RESULT, token: 'xyz', ok: true },
      'abc'
    ),
    false
  );
});

test('form fingerprint changes when the form is edited after preview', () => {
  const form = {
    patient: { name: 'Patient A', rxId: 'RX-1' },
    medicines: [{ brandName: 'Napa' }],
    adviceList: ['Rest'],
  };
  const before = previewFormFingerprint(form);
  assert.equal(previewFormFingerprint({ ...form }), before);
  assert.notEqual(
    previewFormFingerprint({ ...form, medicines: [{ brandName: 'Seclo' }] }),
    before
  );
  assert.notEqual(
    previewFormFingerprint({ ...form, patient: { name: 'Patient B', rxId: 'RX-1' } }),
    before
  );
});
