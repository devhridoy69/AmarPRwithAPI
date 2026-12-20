import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPublicLandingPayload,
  PUBLIC_LANDING_ROWS,
  PUBLIC_LANDING_CACHE_CONTROL
} from '../server/publicLanding.js';
import { authorizeGateway, PUBLIC_SYS_ROWS } from '../server/auth.js';

test('public landing payload maps rows, missing rows become null', () => {
  const payload = buildPublicLandingPayload([
    { id: 'sys_landing_doctors', full_data: { doctors: [{ name: 'A' }] } },
    { id: 'sys_landing_pricing', full_data: { plans: [] } }
  ]);
  assert.deepEqual(payload.doctors, { doctors: [{ name: 'A' }] });
  assert.deepEqual(payload.pricing, { plans: [] });
  assert.equal(payload.appointmentSettings, null);
  assert.deepEqual(buildPublicLandingPayload(null), {
    doctors: null,
    pricing: null,
    appointmentSettings: null
  });
});

test('public landing only exposes already-public sys rows', () => {
  for (const id of PUBLIC_LANDING_ROWS) assert.ok(PUBLIC_SYS_ROWS.has(id), id);
  assert.match(PUBLIC_LANDING_CACHE_CONTROL, /s-maxage=120/);
  assert.match(PUBLIC_LANDING_CACHE_CONTROL, /stale-while-revalidate/);
});

const inOps = (ids) => [
  { method: 'select', args: ['id, full_data'] },
  { method: 'in', args: ['id', ids] }
];

test('gateway in-list read: doctor may read plans config + doctor plans merged', () => {
  const claims = { role: 'doctor', phone: '01700000000' };
  assert.equal(
    authorizeGateway({ table: 'prescriptions', operations: inOps(['sys_plans_config', 'sys_doctor_plans']), claims, enforce: true }).allowed,
    true
  );
  // Any non-readable row in the list denies the whole read.
  assert.equal(
    authorizeGateway({ table: 'prescriptions', operations: inOps(['sys_plans_config', 'sys_admin_auth']), claims, enforce: true }).allowed,
    false
  );
  assert.equal(
    authorizeGateway({ table: 'prescriptions', operations: inOps(['sys_team_accounts']), claims, enforce: true }).allowed,
    false
  );
});

test('gateway in-list read: public only for public sys rows', () => {
  assert.equal(
    authorizeGateway({ table: 'prescriptions', operations: inOps(['sys_landing_doctors', 'sys_landing_pricing']), claims: null, enforce: true }).allowed,
    true
  );
  assert.equal(
    authorizeGateway({ table: 'prescriptions', operations: inOps(['sys_landing_doctors', 'sys_doctor_plans']), claims: null, enforce: true }).allowed,
    false
  );
});
