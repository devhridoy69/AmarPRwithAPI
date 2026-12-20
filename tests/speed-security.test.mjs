// Speed + security bundle tests: async scrypt compatibility, TTL cache,
// gzip API compression, rate-limiter cleanup.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  hashPassword,
  verifyPassword,
  hashPasswordAsync,
  verifyPasswordAsync
} from '../server/auth.js';
import { createTtlCache } from '../server/cache.js';
import { gzipApiResponses } from '../server/compression.js';
import { createRateLimiter } from '../server/security.js';

test('async scrypt: same format, cross-verifies with sync hashes', async () => {
  const asyncHash = await hashPasswordAsync('old-password-1');
  assert.match(asyncHash, /^scrypt\$16384\$8\$1\$/);
  // Hash made by async path verifies on the old sync path and vice versa:
  // existing stored hashes keep working, nobody's password changes.
  assert.equal(verifyPassword('old-password-1', asyncHash).ok, true);
  const syncHash = hashPassword('old-password-1');
  assert.deepEqual(await verifyPasswordAsync('old-password-1', syncHash), {
    ok: true,
    needsUpgrade: false
  });
  assert.equal((await verifyPasswordAsync('wrong', syncHash)).ok, false);
});

test('async scrypt: legacy plaintext + PIN upgrade semantics unchanged', async () => {
  assert.deepEqual(await verifyPasswordAsync('secret123', 'secret123'), {
    ok: true,
    needsUpgrade: true
  });
  assert.equal((await verifyPasswordAsync('1234', '1234')).ok, true);
  assert.equal((await verifyPasswordAsync('x', '')).ok, false);
  assert.equal((await verifyPasswordAsync('x', null)).ok, false);
  assert.equal((await verifyPasswordAsync('x', 'scrypt$bad')).ok, false);
});

test('TTL cache: hit, expiry, invalidate', () => {
  const cache = createTtlCache(1000);
  assert.equal(cache.get(0), undefined);
  cache.set({ a: 1 }, 0);
  assert.deepEqual(cache.get(999), { a: 1 });
  assert.equal(cache.get(1000), undefined);
  cache.set('v', 2000);
  cache.invalidate();
  assert.equal(cache.get(2001), undefined);
});

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    getHeader(k) { return this.headers[k.toLowerCase()]; },
    removeHeader(k) { delete this.headers[k.toLowerCase()]; },
    send(body) { this.body = body; return this; }
  };
}

test('gzip middleware: large JSON compresses, small passes through', async () => {
  const payload = JSON.stringify({
    data: Array.from({ length: 200 }, (_, i) => ({
      id: `RX-${i}`,
      patientName: 'Sample Patient',
      medicines: ['Tab. Napa 500mg', 'Cap. Seclo 20mg']
    }))
  });
  const req = { headers: { 'accept-encoding': 'gzip, deflate' } };
  const res = mockRes();
  await new Promise((resolve) => gzipApiResponses(req, res, resolve));
  res.send(payload);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(res.headers['content-encoding'], 'gzip');
  const body = Buffer.isBuffer(res.body) ? res.body : Buffer.from(String(res.body));
  assert.equal(zlib.gunzipSync(body).toString(), payload);
  assert.ok(body.length < Buffer.byteLength(payload) / 3, 'gzip should shrink repetitive JSON a lot');

  const smallRes = mockRes();
  await new Promise((resolve) => gzipApiResponses(req, smallRes, resolve));
  smallRes.send('{"ok":true}');
  assert.equal(smallRes.body, '{"ok":true}');
  assert.equal(smallRes.headers['content-encoding'], undefined);
});

test('rate limiter: per-key windows expire independently', () => {
  const limited = createRateLimiter();
  const t0 = 1_000_000;
  assert.equal(limited('short', 1, 1000, t0), false);
  assert.equal(limited('short', 1, 1000, t0 + 500), true);
  assert.equal(limited('short', 1, 1000, t0 + 1500), false);
  assert.equal(limited('long', 1, 60_000, t0), false);
  assert.equal(limited('long', 1, 60_000, t0 + 1500), true);
});
