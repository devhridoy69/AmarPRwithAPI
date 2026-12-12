// Phase A security helper tests. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAllowedOrigins,
  isOriginAllowed,
  createRateLimiter,
  FailureLockout,
  validateGatewayOperations,
  DEFAULT_ALLOWED_ORIGINS
} from '../server/security.js';
import { generateRxId, isLegacyRxId } from '../src/lib/rxId.js';

test('CORS: unset env falls back to own domains, not everyone', () => {
  const allowed = resolveAllowedOrigins('');
  assert.deepEqual(allowed, DEFAULT_ALLOWED_ORIGINS);
  assert.equal(isOriginAllowed('https://www.amarprescription.top', allowed), true);
  assert.equal(isOriginAllowed('https://amarprescription.top', allowed), true);
  assert.equal(isOriginAllowed('https://evil.example.com', allowed), false);
  assert.equal(isOriginAllowed('https://www.amarprescription.top.evil.com', allowed), false);
});

test('CORS: env overrides defaults; localhost dev allowed; no-origin allowed', () => {
  const allowed = resolveAllowedOrigins('https://example.org, https://foo.bar/');
  assert.deepEqual(allowed, ['https://example.org', 'https://foo.bar']);
  assert.equal(isOriginAllowed('https://www.amarprescription.top', allowed), false);
  assert.equal(isOriginAllowed('http://localhost:5173', allowed), true);
  assert.equal(isOriginAllowed('http://127.0.0.1:3000', allowed), true);
  assert.equal(isOriginAllowed(undefined, allowed), true);
  assert.equal(isOriginAllowed('https://localhost.evil.com', allowed), false);
});

test('rate limiter: allows up to max, then blocks, window slides', () => {
  const limited = createRateLimiter();
  const t0 = 1_000_000;
  assert.equal(limited('k', 3, 60_000, t0), false);
  assert.equal(limited('k', 3, 60_000, t0 + 1), false);
  assert.equal(limited('k', 3, 60_000, t0 + 2), false);
  assert.equal(limited('k', 3, 60_000, t0 + 3), true);
  assert.equal(limited('other', 3, 60_000, t0 + 3), false);
  assert.equal(limited('k', 3, 60_000, t0 + 61_000), false);
});

test('failure lockout: locks after 5 failures, unlocks after lockMs, success clears', () => {
  const lockout = new FailureLockout({ maxFailures: 5, lockMs: 15 * 60 * 1000 });
  const t0 = 2_000_000;
  for (let i = 0; i < 4; i++) assert.equal(lockout.recordFailure('a', t0 + i), false);
  assert.equal(lockout.isLocked('a', t0 + 10), false);
  assert.equal(lockout.recordFailure('a', t0 + 11), true);
  assert.equal(lockout.isLocked('a', t0 + 12), true);
  assert.equal(lockout.isLocked('b', t0 + 12), false);
  assert.equal(lockout.isLocked('a', t0 + 11 + 15 * 60 * 1000 + 1), false);

  lockout.recordFailure('c', t0);
  lockout.recordSuccess('c');
  for (let i = 0; i < 4; i++) lockout.recordFailure('c', t0 + i);
  assert.equal(lockout.isLocked('c', t0 + 10), false);
});

test('gateway guard: wildcard substring search blocked on sensitive tables only', () => {
  const substring = [{ method: 'select', args: ['*'] }, { method: 'ilike', args: ['rx_id', '%123%'] }];
  assert.equal(validateGatewayOperations('prescriptions', substring).ok, false);
  assert.equal(validateGatewayOperations('doctor_users', substring).ok, false);
  // Medicine catalog search legitimately uses substring matching.
  assert.equal(validateGatewayOperations('Medicine_Database', substring).ok, true);
  // Prefix search (assistant queue fallback appt_<phone>_<date>_%) stays allowed.
  const prefix = [{ method: 'select', args: ['id, full_data'] }, { method: 'ilike', args: ['id', 'appt_017_2026-12-12_%'] }];
  assert.equal(validateGatewayOperations('prescriptions', prefix).ok, true);
  // Exact rx_id lookup (public QR view) stays allowed.
  const exact = [{ method: 'select', args: ['*'] }, { method: 'ilike', args: ['rx_id', 'RX-ABCD-EFGH-JKMN-PQRS'] }];
  assert.equal(validateGatewayOperations('prescriptions', exact).ok, true);
});

test('gateway guard: or() substring enumeration blocked, plain or() allowed', () => {
  const bad = [{ method: 'or', args: ['id.ilike.%123%,rx_id.ilike.%123%'] }];
  assert.equal(validateGatewayOperations('prescriptions', bad).ok, false);
  const good = [{ method: 'or', args: ['phone.eq.01700000000,id.eq.doc_1'] }];
  assert.equal(validateGatewayOperations('doctor_users', good).ok, true);
  const catalog = [{ method: 'or', args: ['generic_name.ilike.%napa%,brand_name.ilike.%napa%'] }];
  assert.equal(validateGatewayOperations('Medicine_Database', catalog).ok, true);
});

test('gateway guard: limit/range/in caps', () => {
  assert.equal(validateGatewayOperations('prescriptions', [{ method: 'limit', args: [500] }]).ok, true);
  assert.equal(validateGatewayOperations('prescriptions', [{ method: 'limit', args: [100000] }]).ok, false);
  assert.equal(validateGatewayOperations('prescriptions', [{ method: 'range', args: [0, 999] }]).ok, true);
  assert.equal(validateGatewayOperations('prescriptions', [{ method: 'range', args: [0, 5000] }]).ok, false);
  assert.equal(validateGatewayOperations('prescriptions', [{ method: 'in', args: ['id', Array(501).fill('x')] }]).ok, false);
  assert.equal(validateGatewayOperations('prescriptions', [{ method: 'in', args: ['id', ['a', 'b']] }]).ok, true);
});

test('rx id: format, alphabet, uniqueness, legacy detection', () => {
  const id = generateRxId();
  assert.match(id, /^RX-[0-9A-HJ-KM-NP-TV-Z]{4}(-[0-9A-HJ-KM-NP-TV-Z]{4}){3}$/);
  const seen = new Set(Array.from({ length: 2000 }, () => generateRxId()));
  assert.equal(seen.size, 2000);
  // Deterministic with injected bytes; byte % 32 maps into the alphabet.
  const fixed = generateRxId(() => new Uint8Array(16).fill(0));
  assert.equal(fixed, 'RX-0000-0000-0000-0000');
  assert.equal(isLegacyRxId('RX-1234'), true);
  assert.equal(isLegacyRxId(id), false);
});
