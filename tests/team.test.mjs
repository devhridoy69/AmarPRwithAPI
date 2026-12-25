// Team accounts: granular per-action permissions, legacy migration,
// gateway lane gating + diff-based action detection.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEAM_PERMISSIONS,
  TEAM_ROLE_PRESETS,
  expandPermissions,
  sanitizePermissions,
  validateMemberInput,
  publicMember,
  describeGatewayMutation,
  requiredDoctorUpdatePermissions,
  requiredSysWritePermissions,
  hasPermission
} from '../server/team.js';
import { authorizeGateway, signToken, verifyToken } from '../server/auth.js';
import { adminCan, isMainAdmin, TEAM_PERMISSIONS as UI_PERMISSIONS } from '../src/lib/teamPermissions.js';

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
const viewOnlyDoctor = { role: 'team', teamRole: 'sub_admin', permissions: ['doctors.view'] };
const upsertSys = (id) => [
  { method: 'upsert', args: [[{ id, full_data: {} }]] },
  { method: 'select', args: ['*'] }
];
const selectAll = [{ method: 'select', args: ['*'] }];
const gw = (table, operations, claims) =>
  authorizeGateway({ table, operations, claims, enforce: true }).allowed;

test('granular catalogue: 41 individual actions, server/UI in sync, no manage_team', () => {
  assert.equal(TEAM_PERMISSIONS.length, 41);
  assert.deepEqual(UI_PERMISSIONS, TEAM_PERMISSIONS);
  assert.ok(!TEAM_PERMISSIONS.includes('manage_team'));
  for (const p of ['doctors.view', 'doctors.delete', 'landing_doctors.edit_appointment_link',
    'pricing.edit', 'updates.publish', 'sms.send', 'system.import_database',
    'doctors.view_all', 'doctors.edit_all']) {
    assert.ok(TEAM_PERMISSIONS.includes(p), p);
  }
});

test('presets: marketing detailed but no doctor changes/deletes/pricing-edit/sms/system; sub-admin near-all except system', () => {
  const m = TEAM_ROLE_PRESETS.marketing_officer;
  assert.ok(m.includes('landing_doctors.create') && m.includes('landing_doctors.edit'));
  assert.ok(!m.includes('landing_doctors.delete'));
  assert.ok(m.includes('updates.publish') && !m.includes('updates.delete'));
  assert.ok(m.includes('pricing.view') && !m.includes('pricing.edit'));
  assert.ok(!m.some((p) => p.startsWith('sms.') || p.startsWith('system.')));
  assert.ok(!m.includes('doctors.edit') && !m.includes('doctors.delete') && !m.includes('doctors.approve'));
  const sub = TEAM_ROLE_PRESETS.sub_admin;
  assert.equal(sub.length, TEAM_PERMISSIONS.length - 5); // minus System x3, view_all, edit_all
  assert.ok(!sub.some((p) => p.startsWith('system.')));
  assert.ok(sub.includes('doctors.delete') && sub.includes('sms.send') && sub.includes('pricing.delete'));
  // Scope override is opt-in per member: never in presets (default OFF).
  assert.ok(!m.includes('doctors.view_all') && !m.includes('doctors.edit_all'));
  assert.ok(!sub.includes('doctors.view_all') && !sub.includes('doctors.edit_all'));
});

test('legacy coarse permissions migrate to equivalent granular set, no gain', () => {
  assert.deepEqual(expandPermissions(['manage_doctors']), [
    'doctors.view', 'doctors.create', 'doctors.edit', 'doctors.delete',
    'doctors.approve', 'doctors.reject', 'doctors.suspend',
    'doctors.reset_password', 'doctors.view_prescriptions'
  ]);
  // Old marketing member keeps working: landing + updates + reports + dashboard.
  const oldMarketing = expandPermissions(['view_dashboard', 'landing_doctors', 'update_alerts', 'view_reports']);
  for (const p of ['dashboard.view', 'landing_doctors.create', 'landing_doctors.delete',
    'updates.publish', 'updates.delete', 'reports.view', 'doctors.view']) {
    assert.ok(oldMarketing.includes(p), p);
  }
  assert.ok(!oldMarketing.includes('pricing.edit'));
  assert.ok(!oldMarketing.includes('doctors.delete'));
  assert.ok(!oldMarketing.includes('sms.send'));
  // Old system_settings expands only to system actions.
  assert.deepEqual(expandPermissions(['system_settings']),
    ['system.export_database', 'system.import_database', 'system.edit_catalog']);
  // hasPermission / adminCan understand legacy keys directly.
  assert.equal(hasPermission({ role: 'team', permissions: ['manage_doctors'] }, 'doctors.delete'), true);
  assert.equal(hasPermission({ role: 'team', permissions: ['manage_doctors'] }, 'pricing.edit'), false);
  assert.equal(adminCan({ role: 'team', permissions: ['pricing_plans'] }, 'pricing.delete'), true);
  // publicMember shows migrated permissions.
  assert.ok(publicMember({ id: '1', permissions: ['sms_settings'] }).permissions.includes('sms.send'));
});

test('sanitizePermissions drops manage_team and unknown, expands legacy', () => {
  assert.deepEqual(sanitizePermissions(['manage_team', 'doctors.view', 'root']), ['doctors.view']);
  assert.ok(sanitizePermissions(['view_reports']).includes('reports.view'));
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

test('gateway lane: marketing writes landing/updates, not pricing/doctors/system', () => {
  assert.equal(gw('prescriptions', upsertSys('sys_landing_doctors'), marketing), true);
  assert.equal(gw('prescriptions', upsertSys('sys_app_updates'), marketing), true);
  assert.equal(gw('prescriptions', upsertSys('sys_landing_pricing'), marketing), false);
  assert.equal(gw('doctor_users', [{ method: 'delete', args: [] }, { method: 'eq', args: ['phone', '01'] }], marketing), false);
  assert.equal(gw('app_settings', selectAll, marketing), false);
});

test('gateway lane: doctors.view alone can read list but cannot delete/edit/create', () => {
  assert.equal(gw('doctor_users', selectAll, viewOnlyDoctor), true);
  assert.equal(gw('doctor_users', [{ method: 'delete', args: [] }, { method: 'eq', args: ['phone', '01'] }], viewOnlyDoctor), false);
  assert.equal(gw('doctor_users', [{ method: 'update', args: [{ status: 'approved' }] }, { method: 'eq', args: ['phone', '01'] }], viewOnlyDoctor), false);
  // Admin-created doctor starts approved (public self-registration is pending).
  assert.equal(gw('doctor_users', [{ method: 'insert', args: [[{ phone: '01', status: 'approved' }]] }], viewOnlyDoctor), false);
});

test('gateway: team can never touch team accounts, activity, or admin auth rows', () => {
  for (const id of ['sys_team_accounts', 'sys_team_activity', 'sys_admin_auth']) {
    assert.equal(gw('prescriptions', upsertSys(id), subAdmin), false);
    assert.equal(gw('prescriptions', [{ method: 'select', args: ['*'] }, { method: 'eq', args: ['id', id] }], subAdmin), false);
  }
});

test('gateway: sub-admin manages doctors/pricing, team never edits patient prescriptions', () => {
  assert.equal(gw('doctor_users', selectAll, subAdmin), true);
  assert.equal(gw('prescriptions', upsertSys('sys_landing_pricing'), subAdmin), true);
  assert.equal(
    gw('prescriptions', [{ method: 'upsert', args: [[{ id: 'RX-1', full_data: { doctorPhone: '01' } }]] }], subAdmin),
    false
  );
  // Doctor delete may delete that doctor's prescriptions (same UI action).
  assert.equal(
    gw('prescriptions', [{ method: 'delete', args: [] }, { method: 'eq', args: ['full_data->>doctorPhone', '01'] }], subAdmin),
    true
  );
  assert.equal(
    gw('prescriptions', [{ method: 'delete', args: [] }, { method: 'eq', args: ['full_data->>doctorPhone', '01'] }], marketing),
    false
  );
});

test('diff: landing doctors create/edit/delete/link-only and categories are separate actions', () => {
  const before = { doctors: [{ id: 'd1', name: 'A', appointmentLink: 'x' }], categories: [{ id: 'c1', label: 'C' }] };
  assert.deepEqual(
    requiredSysWritePermissions('sys_landing_doctors', before,
      { doctors: [...before.doctors, { id: 'd2', name: 'B' }], categories: before.categories }),
    ['landing_doctors.create']
  );
  assert.deepEqual(
    requiredSysWritePermissions('sys_landing_doctors', before, { doctors: [], categories: before.categories }),
    ['landing_doctors.delete']
  );
  assert.deepEqual(
    requiredSysWritePermissions('sys_landing_doctors', before,
      { doctors: [{ id: 'd1', name: 'A2', appointmentLink: 'x' }], categories: before.categories }),
    ['landing_doctors.edit']
  );
  assert.deepEqual(
    requiredSysWritePermissions('sys_landing_doctors', before,
      { doctors: [{ id: 'd1', name: 'A', appointmentLink: 'y' }], categories: before.categories }),
    ['landing_doctors.edit_appointment_link']
  );
  assert.deepEqual(
    requiredSysWritePermissions('sys_landing_doctors', before, { doctors: before.doctors, categories: [] }),
    ['categories.delete']
  );
  // No change -> no permission required (edit-form re-save).
  assert.deepEqual(requiredSysWritePermissions('sys_landing_doctors', before, before), []);
});

test('diff: pricing and update alerts create/edit/delete separated', () => {
  const plans = [{ id: 'p1', price: 499 }];
  assert.deepEqual(requiredSysWritePermissions('sys_landing_pricing', plans, [{ id: 'p1', price: 599 }]), ['pricing.edit']);
  assert.deepEqual(requiredSysWritePermissions('sys_landing_pricing', plans, []), ['pricing.delete']);
  assert.deepEqual(requiredSysWritePermissions('sys_landing_pricing', plans, [...plans, { id: 'p2' }]), ['pricing.create']);
  const updates = [{ id: 'u1', title: 'T' }];
  assert.deepEqual(requiredSysWritePermissions('sys_app_updates', updates, [...updates, { id: 'u2' }]), ['updates.publish']);
  assert.deepEqual(requiredSysWritePermissions('sys_app_updates', updates, []), ['updates.delete']);
});

test('diff: doctor update fields map to individual actions; bundles covered', () => {
  assert.deepEqual(requiredDoctorUpdatePermissions(['status', 'valid_until', 'has_watermark'], { status: 'approved' }), ['doctors.approve']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['status'], { status: 'rejected' }), ['doctors.reject']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['status'], { status: 'suspended' }), ['doctors.suspend']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['plan', 'show_qr'], { plan: 'standard' }), ['doctor_plans.assign']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['valid_until'], {}), ['doctor_plans.extend_validity']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['has_watermark'], {}), ['doctor_plans.edit_features']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['custom_rx_limit'], {}), ['doctor_plans.edit_rx_limit']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['password_hash'], {}), ['doctors.reset_password']);
  assert.deepEqual(requiredDoctorUpdatePermissions(['full_name'], {}), ['doctors.edit']);
  assert.deepEqual(requiredDoctorUpdatePermissions([], {}), []);
  // A member with only doctors.view lacks every one of these.
  for (const perm of ['doctors.delete', 'doctors.approve', 'doctor_plans.assign']) {
    assert.equal(hasPermission(viewOnlyDoctor, perm), false);
  }
});

test('diff: doctor plans map and usage reset', () => {
  assert.deepEqual(
    requiredSysWritePermissions('sys_doctor_plans', { '01': { plan: 'free' } }, { '01': { plan: 'standard', show_qr: true } }),
    ['doctor_plans.assign']
  );
  assert.deepEqual(requiredSysWritePermissions('sys_doctor_usage', { '01': 5 }, { '01': 0 }), ['doctor_plans.reset_usage']);
  assert.deepEqual(requiredSysWritePermissions('sys_plans_config', {}, { plans: [] }), ['doctor_plans.edit_plan_config']);
});

test('team token verifies; UI helper: main admin all, team only granted (incl legacy)', () => {
  const token = signToken({ sub: 'team_1', phone: 'team1', role: 'team', permissions: ['doctors.view'] }, 'test-secret-1234567890', 3600);
  const claims = verifyToken(token, 'test-secret-1234567890');
  assert.equal(claims.role, 'team');
  assert.deepEqual(claims.permissions, ['doctors.view']);
  assert.equal(isMainAdmin({ role: 'admin' }), true);
  assert.equal(adminCan({ role: 'admin' }, 'system.import_database'), true);
  assert.equal(adminCan({ role: 'team', permissions: ['doctors.view'] }, 'doctors.view'), true);
  assert.equal(adminCan({ role: 'team', permissions: ['doctors.view'] }, 'doctors.delete'), false);
});

test('audit description names the specific granular action', () => {
  assert.deepEqual(describeGatewayMutation('prescriptions', upsertSys('sys_landing_pricing'), ['pricing.edit']), {
    action: 'pricing.edit',
    target: 'sys_landing_pricing'
  });
  assert.equal(
    describeGatewayMutation('doctor_users', [{ method: 'delete', args: [] }, { method: 'eq', args: ['phone', '01'] }], ['doctors.delete']).action,
    'doctors.delete'
  );
});
