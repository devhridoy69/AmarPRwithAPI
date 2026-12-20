// Smart queue polling: cacheable query shapes, hash stability, TTL
// cache + invalidation (15s poll without heavy database load).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createQueueCache,
  isQueuePollQuery,
  queueCacheKey,
  hashQueueData,
  QUEUE_CACHE_TTL_MS
} from '../server/queueCache.js';

const apptOps = [
  { method: 'select', args: ['*'] },
  { method: 'eq', args: ['doctor_phone', '01700000000'] },
  { method: 'eq', args: ['appointment_date', '2026-12-20'] },
  { method: 'order', args: ['serial_no', { ascending: true }] }
];
const fallbackOps = [
  { method: 'select', args: ['id, full_data'] },
  { method: 'ilike', args: ['id', 'appt_01700000000_2026-12-20_%'] }
];
const upcomingOps = [
  { method: 'select', args: ['id, date, full_data'] },
  { method: 'ilike', args: ['id', 'appt_01700000000_%'] },
  { method: 'gte', args: ['date', '2026-12-20'] }
];

test('queue poll shapes are cacheable, everything else is not', () => {
  assert.equal(isQueuePollQuery('chamber_appointments', apptOps), true);
  assert.equal(isQueuePollQuery('prescriptions', fallbackOps), true);
  assert.equal(isQueuePollQuery('prescriptions', upcomingOps), true);
  // Prescription history / sys rows / public Rx lookup: never cached.
  assert.equal(isQueuePollQuery('prescriptions', [
    { method: 'select', args: ['*'] },
    { method: 'eq', args: ['full_data->>doctorPhone', '01700000000'] }
  ]), false);
  assert.equal(isQueuePollQuery('prescriptions', [
    { method: 'select', args: ['full_data'] },
    { method: 'eq', args: ['id', 'sys_doctor_profiles'] }
  ]), false);
  assert.equal(isQueuePollQuery('doctor_users', apptOps), false);
  // Mutations are never cacheable.
  assert.equal(isQueuePollQuery('chamber_appointments', [
    { method: 'update', args: [{ status: 'completed' }] },
    { method: 'eq', args: ['doctor_phone', '01700000000'] }
  ]), false);
  assert.equal(isQueuePollQuery('chamber_appointments', []), false);
});

test('hash: stable for same data, changes with data', () => {
  const a = [{ id: '1', status: 'waiting' }];
  assert.equal(hashQueueData(a), hashQueueData([{ id: '1', status: 'waiting' }]));
  assert.notEqual(hashQueueData(a), hashQueueData([{ id: '1', status: 'completed' }]));
  assert.notEqual(hashQueueData(a), hashQueueData([]));
});

test('cache: hit within TTL, expiry, mutation invalidation, scope keys', () => {
  const cache = createQueueCache(3000);
  const key = queueCacheKey('chamber_appointments', apptOps, 'doctor:01700000000');
  const otherScope = queueCacheKey('chamber_appointments', apptOps, 'assistant:01700000000');
  assert.notEqual(key, otherScope);
  const entry = cache.set(key, [{ id: '1' }], 0);
  assert.equal(cache.get(key, 2999).hash, entry.hash);
  assert.equal(cache.get(key, 3000), undefined);
  cache.set(key, [{ id: '2' }], 5000);
  cache.invalidateAll();
  assert.equal(cache.get(key, 5001), undefined);
  assert.equal(QUEUE_CACHE_TTL_MS, 3000);
});
