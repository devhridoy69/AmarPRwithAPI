// Team accounts: presets, validation, gateway permission gating.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEAM_ROLE_PRESETS,
  sanitizePermissions,
  validateMemberInput,
  publicMember,
  describeGatewayMutation
} from '../server/team.js';
import { authorizeGateway, signToken, verifyToken } from '../server/auth.js';
import { adminCan, isMainAdmin } from '../src/lib/teamPermissions.js';

const marketing = {
  role: 'team',
  teamRole: 'marketing_officer',
  permissions: [...TEAM_ROLE_PRESETS.marketing_officer]
};
const subAdmin = {
  role: 'team',
  teamRole: 'sub_admin',
  permissions: [...TEAM_ROLE_PRESETS.sub_admin]
};
const upsertSys = (id) => [
  { method: 'upsert', args: [[{ id, full_data: {} }]] },
  { method: 'select', args: ['*'] }
];
const selectAll = [{ method: 'select', args: ['*'] }];

test('presets: marketing has no pricing/system/sms/team; sub-admin has most but no system', () => {
  assert.ok(!TEAM_ROLE_PRESETS.marketing_officer.includes('pricing_plans'));
  assert.ok(!TEAM_ROLE_PRESETS.marketing_officer.includes('system_settings'));
  assert.ok(!TEAM_ROLE_PRESETS.marketing_officer.includes('sms_settings'));
  assert.ok(!TEAM_ROLE_PRESETS.marketing_officer.includes('manage_team'));
  assert.ok(TEAM_ROLE_PRESETS.sub_admin.includes('manage_doctors'));
  assert.ok(!TEAM_ROLE_PRESETS.sub_admin.includes('system_settings'));
  assert.ok(!TEAM_ROLE_PRESETS.sub_admin.includes('manage_team'));
});

test('sanitizePermissions drops manage_team and unknown permissions', () => {
  assert.deepEqual(sanitizePermissions(['manage_team', 'view_dashboard', 'root']), ['view_dashboard']);
});

test('validateMemberInput: password 8+, reserved IDs blocked, preset default', () => {
  assert.equal(validateMemberInput({ name: 'A B', loginId: 'admin', role: 'sub_admin', password: '12345678' }).error, 'login_id_reserved');
  assert.equal(validateMemberInput({ name: 'A B', loginId: '01780960370', role: 'sub_admin', password: '12345678' }).error, 'login_id_reserved');
  assert.equal(validateMemberInput({ name: 'A B', loginId: 'team1', role: 'sub_admin', password: 'short' }, { requirePassword: true }).error, 'password_too_short');
  const ok = validateMemberInput({ name: 'A B', loginId: 'team1', role: 'marketing_officer', password: '12345678' }, { requirePassword: true });
  assert.deepEqual(ok.permissions, TEAM_ROLE_PRESETS.marketing_officer);
});

test('publicMember never exposes password hash', () => {
  assert.equal('password_hash' in publicMember({ id: '1', password_hash: 'scrypt$x' }), false);
});

test('gateway: marketing can write landing doctors + update alerts, not pricing/doctors/system', () => {
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: upsertSys('sys_landing_doctors'), claims: marketing, enforce: true }).allowed, true);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: upsertSys('sys_app_updates'), claims: marketing, enforce: true }).allowed, true);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: upsertSys('sys_landing_pricing'), claims: marketing, enforce: true }).allowed, false);
  assert.equal(authorizeGateway({ table: 'doctor_users', operations: [{ method: 'delete', args: [] }, { method: 'eq', args: ['phone', '01'] }], claims: marketing, enforce: true }).allowed, false);
  assert.equal(authorizeGateway({ table: 'app_settings', operations: selectAll, claims: marketing, enforce: true }).allowed, false);
});

test('gateway: team can never touch team accounts, activity, or admin auth rows', () => {
  for (const id of ['sys_team_accounts', 'sys_team_activity', 'sys_admin_auth']) {
    assert.equal(authorizeGateway({ table: 'prescriptions', operations: upsertSys(id), claims: subAdmin, enforce: true }).allowed, false);
    assert.equal(authorizeGateway({ table: 'prescriptions', operations: [{ method: 'select', args: ['*'] }, { method: 'eq', args: ['id', id] }], claims: subAdmin, enforce: true }).allowed, false);
  }
});

test('gateway: sub-admin manages doctors/pricing, team never edits patient prescriptions', () => {
  assert.equal(authorizeGateway({ table: 'doctor_users', operations: selectAll, claims: subAdmin, enforce: true }).allowed, true);
  assert.equal(authorizeGateway({ table: 'prescriptions', operations: upsertSys('sys_landing_pricing'), claims: subAdmin, enforce: true }).allowed, true);
  assert.equal(
    authorizeGateway({
      table: 'prescriptions',
      operations: [{ method: 'upsert', args: [[{ id: 'RX-1', full_data: { doctorPhone: '01' } }]] }],
      claims: subAdmin,
      enforce: true
    }).allowed,
    false
  );
});

test('team token verifies with role team; disabled handled server-side per request', () => {
  const token = signToken({ sub: 'team_1', phone: 'team1', role: 'team', permissions: ['view_dashboard'] }, 'test-secret-1234567890', 3600);
  const claims = verifyToken(token, 'test-secret-1234567890');
  assert.equal(claims.role, 'team');
  assert.deepEqual(claims.permissions, ['view_dashboard']);
});

test('UI permission helper: main admin all, team only granted', () => {
  assert.equal(isMainAdmin({ role: 'admin' }), true);
  assert.equal(adminCan({ role: 'admin' }, 'system_settings'), true);
  assert.equal(adminCan({ role: 'team', permissions: ['view_dashboard'] }, 'view_dashboard'), true);
  assert.equal(adminCan({ role: 'team', permissions: ['view_dashboard'] }, 'pricing_plans'), false);
});

test('audit description maps gateway writes to readable actions', () => {
  assert.deepEqual(describeGatewayMutation('prescriptions', upsertSys('sys_landing_pricing')), {
    action: 'update_landing_pricing',
    target: 'Pricing Plans'
  });
  assert.equal(describeGatewayMutation('doctor_users', [{ method: 'delete', args: [] }]).action, 'delete_doctor');
});
