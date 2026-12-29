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

test('gateway guard: rx_id wildcard leak blocked (_ and %), exact ID allowed', () => {
  const rx = (pattern) => [{ method: 'select', args: ['*'] }, { method: 'ilike', args: ['rx_id', pattern] }];
  // '_' matches any single character: a run of them matches any Rx ID of
  // that length, leaking a stranger's prescription (the audited leak).
  assert.equal(validateGatewayOperations('prescriptions', rx('___________________')).ok, false);
  assert.equal(validateGatewayOperations('prescriptions', rx('RX-____-____-____-____')).ok, false);
  assert.equal(validateGatewayOperations('prescriptions', rx('RX-%')).ok, false);
  assert.equal(validateGatewayOperations('prescriptions', rx('%')).ok, false);
  assert.equal(validateGatewayOperations('prescriptions', rx('RX-ABCD%')).ok, false);
  // Exact IDs keep working: new unguessable format and legacy RX-####.
  assert.equal(validateGatewayOperations('prescriptions', rx('RX-ABCD-EFGH-JKMN-PQRS')).ok, true);
  assert.equal(validateGatewayOperations('prescriptions', rx('rx-1234')).ok, true);
  // Same trick through or() is blocked too.
  const orRx = [{ method: 'or', args: ['rx_id.ilike.RX-____'] }];
  assert.equal(validateGatewayOperations('prescriptions', orRx).ok, false);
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

// ---- Phase B: auth tokens, scrypt migration, gateway scoping ----
import {
  hashPassword,
  isHashedPassword,
  verifyPassword,
  signToken,
  verifyToken,
  getAuthSecret,
  authorizeGateway,
  isPublicGatewayOperation,
  sanitizeGatewayResult
} from '../server/auth.js';

const SECRET = 'test-secret-at-least-16-chars';
const doctor = { sub: 'doc_1', phone: '01711111111', role: 'doctor' };
const assistant = { sub: 'assistant:01711111111', phone: '01711111111', role: 'assistant' };
const admin = { sub: 'admin_master', phone: '01780960370', role: 'admin' };
const ops = (...list) => list.map(([method, ...args]) => ({ method, args }));

test('scrypt: hash verifies, wrong password fails, format tagged', () => {
  const stored = hashPassword('old-password-1');
  assert.equal(isHashedPassword(stored), true);
  assert.deepEqual(verifyPassword('old-password-1', stored), { ok: true, needsUpgrade: false });
  assert.equal(verifyPassword('wrong', stored).ok, false);
  assert.notEqual(hashPassword('old-password-1'), stored); // salted
});

test('legacy plaintext: same password works and flags transparent upgrade', () => {
  assert.deepEqual(verifyPassword('secret123', 'secret123'), { ok: true, needsUpgrade: true });
  assert.equal(verifyPassword('nope', 'secret123').ok, false);
  assert.equal(verifyPassword('1234', '1234').ok, true); // default PIN unchanged
  assert.equal(verifyPassword('x', '').ok, false);
  assert.equal(verifyPassword('x', null).ok, false);
  // upgraded value then verifies as hash with the SAME password
  const upgraded = hashPassword('secret123');
  assert.equal(verifyPassword('secret123', upgraded).ok, true);
});

test('token: sign/verify roundtrip, expiry, tamper, wrong secret', () => {
  const now = 1_800_000_000;
  const token = signToken(doctor, SECRET, 3600, now);
  const claims = verifyToken(token, SECRET, now + 10);
  assert.equal(claims.role, 'doctor');
  assert.equal(claims.phone, doctor.phone);
  assert.equal(verifyToken(token, SECRET, now + 3601), null); // expired
  assert.equal(verifyToken(token, 'another-secret-16-chars!', now), null);
  const [body, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...doctor, role: 'admin', exp: now + 9999 })).toString('base64url');
  assert.equal(verifyToken(`${forged}.${sig}`, SECRET, now), null); // tampered payload
  assert.equal(verifyToken('garbage', SECRET, now), null);
  assert.equal(verifyToken(null, SECRET, now), null);
  assert.equal(body.length > 0, true);
});

test('auth secret: unset/short fails safe (null), long accepted', () => {
  assert.equal(getAuthSecret({}), null);
  assert.equal(getAuthSecret({ AUTH_SECRET: 'short' }), null);
  assert.equal(getAuthSecret({ AUTH_SECRET: SECRET }), SECRET);
});

test('public allowlist: landing, Rx view, booking, catalog, registration', () => {
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', 'full_data'], ['eq', 'id', 'sys_landing_doctors'])), true);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', '*'], ['eq', 'id', 'RX-ABCD-EFGH-JKLM-NPQR'])), true);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', '*'], ['ilike', 'rx_id', 'RX-1234'])), true);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', '*'], ['eq', 'id', 'sys_admin_auth'])), false);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', '*'], ['ilike', 'rx_id', 'RX-%'])), false);
  assert.equal(isPublicGatewayOperation('Medicine_Database', ops(['select', '*'], ['ilike', 'brand', 'napa%'])), true);
  assert.equal(isPublicGatewayOperation('Medicine_Database', ops(['delete'], ['eq', 'id', 1])), false);
  assert.equal(isPublicGatewayOperation('chamber_appointments', ops(['select', 'serial_no'], ['eq', 'doctor_phone', '0171'], ['eq', 'appointment_date', '2026-12-12'])), true);
  assert.equal(isPublicGatewayOperation('chamber_appointments', ops(['select', '*'], ['eq', 'doctor_phone', '0171'], ['eq', 'appointment_date', '2026-12-12'])), false);
  assert.equal(isPublicGatewayOperation('chamber_appointments', ops(['insert', [{ doctor_phone: '0171', patient_name: 'X' }]])), true);
  assert.equal(isPublicGatewayOperation('doctor_users', ops(['select', 'phone'], ['eq', 'phone', '0171'])), true);
  assert.equal(isPublicGatewayOperation('doctor_users', ops(['insert', [{ phone: '0171', status: 'pending' }]])), true);
  assert.equal(isPublicGatewayOperation('doctor_users', ops(['insert', [{ phone: '0171', status: 'approved' }]])), false);
  assert.equal(isPublicGatewayOperation('doctor_users', ops(['select', '*'])), false);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['upsert', { id: 'appt_0171_2026-12-12_x', full_data: { doctorPhone: '0171' } }])), true);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['upsert', { id: 'appt_0171_2026-12-12_x', full_data: { doctorPhone: '9999' } }])), false);
});

test('public serial lookup: exact serial column only, extra columns denied', () => {
  const like = ['ilike', 'id', 'appt_0171_2026-12-29_%'];
  // Legitimate booking path (fetchMaxSerialNo) keeps working.
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', 'serial:full_data->serialNo'], like)), true);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', ' serial : full_data->serialNo '], like)), true);
  // Extra columns must not ride along (patient name/phone leak, Dec 29 finding).
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', 'serial:full_data->serialNo, full_data'], like)), false);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', 'serial:full_data->serialNo, phone:full_data->phone'], like)), false);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', 'serial:full_data->serialNo, patient:full_data->patient'], like)), false);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', '*'], like)), false);
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', 'full_data'], like)), false);
  // A second select op must not widen the first.
  assert.equal(isPublicGatewayOperation('prescriptions', ops(['select', 'serial:full_data->serialNo'], ['select', 'full_data'], like)), false);
  assert.equal(isPublicGatewayOperation('chamber_appointments', ops(['select', 'serial_no'], ['select', 'phone'], ['eq', 'doctor_phone', '0171'], ['eq', 'appointment_date', '2026-12-29'])), false);
});

test('gateway dual-mode: no token legacy-allowed, enforce blocks non-public', () => {
  const dump = ops(['select', '*']);
  assert.equal(authorizeGateway({ table: 'doctor_users', operations: dump, claims: null, enforce: false }).allowed, true);
  assert.equal(authorizeGateway({ table: 'doctor_users', operations: dump, claims: null, enforce: true }).allowed, false);
  const landing = ops(['select', 'full_data'], ['eq', 'id', 'sys_landing_pricing']);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: landing, claims: null, enforce: true }).allowed, true);
});

test('gateway scoping: doctor only own rows, sys_admin_auth never', () => {
  const own = ops(['select', '*'], ['eq', 'full_data->>doctorPhone', doctor.phone], ['limit', 150]);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: own, claims: doctor, enforce: false }).allowed, true);
  const other = ops(['select', '*'], ['eq', 'full_data->>doctorPhone', '01722222222']);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: other, claims: doctor, enforce: false }).allowed, false);
  const unscoped = ops(['select', '*'], ['order', 'date']);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: unscoped, claims: doctor, enforce: false }).allowed, false);
  const adminRow = ops(['select', 'full_data'], ['eq', 'id', 'sys_admin_auth']);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: adminRow, claims: doctor, enforce: false }).allowed, false);
  const saveOwn = ops(['upsert', { id: 'rx1', full_data: { doctorPhone: doctor.phone } }]);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: saveOwn, claims: doctor, enforce: false }).allowed, true);
  const saveOther = ops(['upsert', { id: 'rx1', full_data: { doctorPhone: '01722222222' } }]);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: saveOther, claims: doctor, enforce: false }).allowed, false);
  const templates = ops(['upsert', { id: 'sys_doctor_templates', full_data: {} }]);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: templates, claims: doctor, enforce: false }).allowed, true);
  const landingWrite = ops(['upsert', { id: 'sys_landing_doctors', full_data: {} }]);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: landingWrite, claims: doctor, enforce: false }).allowed, false);
  const selfApprove = ops(['update', { status: 'approved' }], ['eq', 'phone', doctor.phone]);
  assert.equal(authorizeGateway({ table: 'doctor_users', operations: selfApprove, claims: doctor, enforce: false }).allowed, false);
  const ownProfile = ops(['update', { full_data: {} }], ['eq', 'phone', doctor.phone]);
  assert.equal(authorizeGateway({ table: 'doctor_users', operations: ownProfile, claims: doctor, enforce: false }).allowed, true);
});

test('gateway scoping: assistant queue only, admin everything', () => {
  const queue = ops(['select', '*'], ['eq', 'doctor_phone', assistant.phone], ['eq', 'appointment_date', '2026-12-12']);
  assert.equal(authorizeGateway({ table: 'chamber_appointments', operations: queue, claims: assistant, enforce: true }).allowed, true);
  const rxList = ops(['select', '*'], ['eq', 'full_data->>doctorPhone', assistant.phone]);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: rxList, claims: assistant, enforce: true }).allowed, false);
  const status = ops(['update', { status: 'completed' }], ['eq', 'id', 'appt_1']);
  assert.equal(authorizeGateway({ table: 'chamber_appointments', operations: status, claims: assistant, enforce: true }).allowed, true);
  const dump = ops(['select', '*']);
  assert.equal(authorizeGateway({ table: 'doctor_users', operations: dump, claims: admin, enforce: true }).allowed, true);
  const adminRow = ops(['select', 'full_data'], ['eq', 'id', 'sys_admin_auth']);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: adminRow, claims: admin, enforce: true }).allowed, true);
});

test('sanitize: password/PIN stripped for non-admin, legacy dual-mode untouched', () => {
  const row = { phone: '0171', password_hash: 'x', full_data: { assistant_pin: '1234', a: 1 } };
  const stripped = sanitizeGatewayResult('doctor_users', [row], doctor, false);
  assert.equal('password_hash' in stripped[0], false);
  assert.equal('assistant_pin' in stripped[0].full_data, false);
  assert.equal(stripped[0].full_data.a, 1);
  assert.equal(sanitizeGatewayResult('doctor_users', [row], admin, true)[0].password_hash, 'x');
  assert.equal(sanitizeGatewayResult('doctor_users', [row], null, false)[0].password_hash, 'x'); // legacy admin panel
  assert.equal('password_hash' in sanitizeGatewayResult('doctor_users', [row], null, true)[0], false);
});
