// Preview-only tab handoff tests. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPreviewTabPayload,
  readPreviewTabPayload,
  removePreviewTabPayload,
  PREVIEW_TAB_TTL_MS,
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

test('preview payload round-trips and strips rxId (no fake QR/Rx link)', () => {
  const storage = fakeStorage();
  const token = createPreviewTabPayload(storage, sample(), 1_000_000);
  assert.ok(token);
  const data = readPreviewTabPayload(storage, token, 1_000_100);
  assert.equal(data.patient.name, 'Patient A');
  assert.equal(data.patient.rxId, undefined);
  assert.equal(data.medicines[0].name, 'Napa');
  assert.equal(data.nextVisit, '2026-12-20');
  // Stored JSON must not contain the rxId anywhere.
  const raw = [...storage._map.values()].join('');
  assert.equal(raw.includes('RX-SECRET-1'), false);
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
