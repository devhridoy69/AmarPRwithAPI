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

test('our doctors name links to profile, calendar icon to booking', async () => {
  // Hridoy 2026-12-21: clicking the doctor NAME in Our Doctors must go
  // to the profile page (/doctor/<slug>); only the calendar icon books.
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../public/landing/landing-doctors.js', import.meta.url), 'utf8');
  assert.match(src, /nameA\.href = profileUrlFor\(doc\)/);
  assert.doesNotMatch(src, /nameA\.href = cardBookingHref/);
  assert.match(src, /book\.href = cardBookingHref\(doc\)/);
});

test('landing scripts process CDN GET result, not only gateway fallback', async () => {
  // Regression (2026-12-21): the .then processing chain was inside the
  // publicLandingData callback, attached only to the gateway fetch, so a
  // successful /api/public/landing response was dropped and no doctors
  // or pricing rendered. The chain must close the callback first.
  const fs = await import('node:fs');
  for (const file of ['public/landing/landing-doctors.js', 'public/landing/landing-pricing.js']) {
    const src = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(
      src,
      /\}\);\n {4}\}\)\n {6}\.then\(function \(res\) \{ return res\.json\(\)/,
      file + ': processing chain must be outside publicLandingData callback'
    );
  }
});
