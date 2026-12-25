// Admin-panel data scoping: team member sees only own doctors/progress,
// main admin sees all, legacy unowned doctors are main-admin only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stampOwners, removeOwners, isOwnKey, scopeDoctorUserRows,
  scopePrescriptionRows, scopeAppointmentRows, scopeSysRowData,
  mergeTeamSysWrite, landingWriteDiff,
  canViewAllDoctors, canEditAllDoctors, canEditKey
} from '../server/doctorScope.js';
import { authorizeGateway } from '../server/auth.js';
import { scopeDoctorRecords, isOwnDoctorRecord, canViewAllDoctors as uiCanViewAll } from '../src/lib/teamPermissions.js';
import { TEAM_ROLE_PRESETS } from '../server/team.js';

const main = { role: 'admin', sub: 'admin_master' };
const rahim = { role: 'team', sub: 'team_1', name: 'Rahim', teamRole: 'marketing_officer', permissions: [...TEAM_ROLE_PRESETS.marketing_officer] };
const karim = { role: 'team', sub: 'team_2', name: 'Karim', teamRole: 'sub_admin', permissions: [...TEAM_ROLE_PRESETS.sub_admin] };

const doctorOwners = {
  '01711111111': { createdBy: 'team_1', createdByName: 'Rahim', createdAt: '2026-12-24' },
  '01722222222': { createdBy: 'team_2', createdByName: 'Karim', createdAt: '2026-12-24' },
  '01733333333': { createdBy: 'admin_master', createdByName: 'Main Admin', createdAt: '2026-12-24' }
  // 01744444444 legacy: no owner entry
};
const landingOwners = {
  doc_a: { createdBy: 'team_1', createdByName: 'Rahim' },
  doc_b: { createdBy: 'team_2', createdByName: 'Karim' }
};
const maps = { doctorOwners, landingOwners };

test('stamp: first creator wins, main admin stamped, removal works', () => {
  const stamped = stampOwners({}, ['01755555555'], rahim, '2026-12-24T00:00:00Z');
  assert.equal(stamped['01755555555'].createdBy, 'team_1');
  assert.equal(stampOwners(stamped, ['01755555555'], karim)['01755555555'].createdBy, 'team_1');
  assert.equal(stampOwners({}, ['01766666666'], main)['01766666666'].createdByName, 'Main Admin');
  assert.deepEqual(removeOwners(stamped, ['01755555555']), {});
});

test('doctor list: team sees only own, main sees all annotated, legacy main-only', () => {
  const rows = ['01711111111', '01722222222', '01733333333', '01744444444'].map((phone) => ({ phone }));
  assert.deepEqual(scopeDoctorUserRows(rows, doctorOwners, rahim).map((r) => r.phone), ['01711111111']);
  assert.deepEqual(scopeDoctorUserRows(rows, doctorOwners, karim).map((r) => r.phone), ['01722222222']);
  const all = scopeDoctorUserRows(rows, doctorOwners, main);
  assert.equal(all.length, 4);
  assert.equal(all[0].createdByName, 'Rahim');
  assert.equal(all[3].createdBy, '');
  assert.equal(isOwnKey(doctorOwners, '01744444444', rahim), false);
  assert.equal(isOwnKey(doctorOwners, '01744444444', main), true);
});

test('progress: prescriptions/appointments/plans/usage filtered to own doctors', () => {
  const rx = [
    { id: 'RX1', full_data: { doctorPhone: '01711111111' } },
    { id: 'RX2', full_data: { doctorPhone: '01722222222' } },
    { id: 'RX3', full_data: {} }
  ];
  assert.deepEqual(scopePrescriptionRows(rx, doctorOwners, rahim).map((r) => r.id), ['RX1']);
  assert.equal(scopePrescriptionRows(rx, doctorOwners, main).length, 3);
  const appts = [{ doctor_phone: '01711111111' }, { doctor_phone: '01722222222' }];
  assert.equal(scopeAppointmentRows(appts, doctorOwners, rahim).length, 1);
  const plans = scopeSysRowData('sys_doctor_plans',
    { '01711111111': { plan: 'standard' }, '01722222222': { plan: 'free' } }, maps, rahim);
  assert.deepEqual(Object.keys(plans), ['01711111111']);
  const usage = scopeSysRowData('sys_doctor_usage', { '01711111111': 5, '01733333333': 9 }, maps, rahim);
  assert.deepEqual(usage, { '01711111111': 5 });
});

test('landing doctors read: team own only, main all with creator, categories shared', () => {
  const data = { doctors: [{ id: 'doc_a', name: 'A' }, { id: 'doc_b', name: 'B' }, { id: 'doc_legacy', name: 'L' }], categories: [{ id: 'child' }] };
  const scoped = scopeSysRowData('sys_landing_doctors', data, maps, rahim);
  assert.deepEqual(scoped.doctors.map((d) => d.id), ['doc_a']);
  assert.equal(scoped.categories.length, 1);
  const all = scopeSysRowData('sys_landing_doctors', data, maps, main);
  assert.equal(all.doctors.length, 3);
  assert.equal(all.doctors[1].createdByName, 'Karim');
});

test('landing write merge: team save cannot wipe/edit/delete others doctors', () => {
  const oldData = { doctors: [{ id: 'doc_a', name: 'A' }, { id: 'doc_b', name: 'B' }, { id: 'doc_legacy', name: 'L' }], categories: [] };
  // Rahim edits own + adds new; payload lacks doc_b/doc_legacy (his slice).
  const merged = mergeTeamSysWrite('sys_landing_doctors', oldData,
    { doctors: [{ id: 'doc_a', name: 'A2' }, { id: 'doc_new', name: 'N', createdBy: 'team_1' }], categories: [] }, maps, rahim);
  assert.deepEqual(merged.data.doctors.map((d) => d.id).sort(), ['doc_a', 'doc_b', 'doc_legacy', 'doc_new']);
  assert.equal(merged.data.doctors.find((d) => d.id === 'doc_a').name, 'A2');
  assert.equal('createdBy' in merged.data.doctors.find((d) => d.id === 'doc_new'), false);
  assert.deepEqual(merged.addedKeys, ['doc_new']);
  // Rahim deletes own doctor.
  const deleted = mergeTeamSysWrite('sys_landing_doctors', oldData, { doctors: [], categories: [] }, maps, rahim);
  assert.deepEqual(deleted.data.doctors.map((d) => d.id), ['doc_b', 'doc_legacy']);
  assert.deepEqual(deleted.removedKeys, ['doc_a']);
  // Rahim tries to edit Karim's doctor -> refused.
  const attack = mergeTeamSysWrite('sys_landing_doctors', oldData,
    { doctors: [{ id: 'doc_b', name: 'Hacked' }], categories: [] }, maps, rahim);
  assert.equal(attack.error, 'not_own_doctor');
});

test('plans write merge: foreign entries preserved, own changes apply', () => {
  const merged = mergeTeamSysWrite('sys_doctor_plans',
    { '01711111111': { plan: 'free' }, '01722222222': { plan: 'standard' } },
    { '01711111111': { plan: 'premium' }, '01722222222': { plan: 'free' } }, maps, rahim);
  assert.equal(merged.data['01711111111'].plan, 'premium');
  assert.equal(merged.data['01722222222'].plan, 'standard');
});

test('gateway: team can never read/write owner rows', () => {
  for (const id of ['sys_doctor_owners', 'sys_landing_doctor_owners']) {
    assert.equal(authorizeGateway({ table: 'prescriptions', claims: karim, enforce: true,
      operations: [{ method: 'select', args: ['*'] }, { method: 'eq', args: ['id', id] }] }).allowed, false);
    assert.equal(authorizeGateway({ table: 'prescriptions', claims: karim, enforce: true,
      operations: [{ method: 'upsert', args: [[{ id, full_data: {} }]] }] }).allowed, false);
  }
});

test('landing diff for main-admin stamping; UI scope helpers match server', () => {
  assert.deepEqual(
    landingWriteDiff({ doctors: [{ id: 'a' }, { id: 'b' }] }, { doctors: [{ id: 'b' }, { id: 'c' }] }),
    { addedKeys: ['c'], removedKeys: ['a'] });
  const uiRahim = { role: 'team', id: 'team_1' };
  assert.equal(isOwnDoctorRecord(uiRahim, { createdBy: 'team_1' }), true);
  assert.equal(isOwnDoctorRecord(uiRahim, { createdBy: 'team_2' }), false);
  assert.equal(isOwnDoctorRecord(uiRahim, {}), false);
  assert.equal(scopeDoctorRecords({ role: 'admin', id: 'admin_master' }, [{}, {}]).length, 2);
  assert.equal(scopeDoctorRecords(uiRahim, [{ createdBy: 'team_1' }, {}]).length, 1);
});

test('view_all: full list/progress/landing/plans, but writes to others still blocked', () => {
  const viewer = { role: 'team', sub: 'team_1', name: 'Rahim', permissions: ['doctors.view_all'] };
  assert.equal(canViewAllDoctors(viewer), true);
  assert.equal(canEditAllDoctors(viewer), false);
  assert.equal(canViewAllDoctors(rahim), false);
  const rows = ['01711111111', '01722222222', '01744444444'].map((phone) => ({ phone }));
  const all = scopeDoctorUserRows(rows, doctorOwners, viewer);
  assert.equal(all.length, 3); // incl. legacy unowned
  assert.equal(all[1].createdByName, 'Karim'); // Added by badge data kept
  assert.equal(scopePrescriptionRows(
    [{ id: 'RX2', full_data: { doctorPhone: '01722222222' } }], doctorOwners, viewer).length, 1);
  assert.equal(scopeAppointmentRows([{ doctor_phone: '01722222222' }], doctorOwners, viewer).length, 1);
  const landing = scopeSysRowData('sys_landing_doctors',
    { doctors: [{ id: 'doc_a' }, { id: 'doc_b' }], categories: [] }, maps, viewer);
  assert.equal(landing.doctors.length, 2);
  const plans = scopeSysRowData('sys_doctor_plans',
    { '01711111111': 1, '01722222222': 2 }, maps, viewer);
  assert.deepEqual(Object.keys(plans).sort(), ['01711111111', '01722222222']);
  // Write scope unchanged: foreign doctor edit/delete refused in merge + key check.
  assert.equal(canEditKey(doctorOwners, '01722222222', viewer), false);
  assert.equal(canEditKey(doctorOwners, '01711111111', viewer), true);
  const attack = mergeTeamSysWrite('sys_landing_doctors',
    { doctors: [{ id: 'doc_a', name: 'A' }, { id: 'doc_b', name: 'B' }], categories: [] },
    { doctors: [{ id: 'doc_a', name: 'A' }, { id: 'doc_b', name: 'Hacked' }], categories: [] },
    maps, viewer);
  assert.equal(attack.error, 'not_own_doctor');
  const planAttack = mergeTeamSysWrite('sys_doctor_plans',
    { '01722222222': { plan: 'standard' } }, { '01722222222': { plan: 'free' } }, maps, viewer);
  assert.equal(planAttack.data['01722222222'].plan, 'standard');
  // UI helper agrees.
  assert.equal(uiCanViewAll({ role: 'team', id: 'team_1', permissions: ['doctors.view_all'] }), true);
  assert.equal(scopeDoctorRecords(
    { role: 'team', id: 'team_1', permissions: ['doctors.view_all'] },
    [{ createdBy: 'team_2' }, {}]).length, 2);
});

test('edit_all: implies view_all + basic edit, full write scope, stamps tracked', () => {
  const editor = { role: 'team', sub: 'team_1', name: 'Rahim', permissions: ['doctors.edit_all'] };
  assert.equal(canViewAllDoctors(editor), true);
  assert.equal(canEditAllDoctors(editor), true);
  assert.equal(canEditKey(doctorOwners, '01722222222', editor), true);
  assert.equal(canEditKey(doctorOwners, '01744444444', editor), true); // legacy too
  const rows = ['01711111111', '01722222222'].map((phone) => ({ phone }));
  assert.equal(scopeDoctorUserRows(rows, doctorOwners, editor).length, 2);
  // Landing save replaces like main admin; added/removed reported for stamps,
  // creator annotation never stored in the public blob.
  const merged = mergeTeamSysWrite('sys_landing_doctors',
    { doctors: [{ id: 'doc_a', name: 'A' }, { id: 'doc_b', name: 'B' }], categories: [] },
    { doctors: [{ id: 'doc_b', name: 'B2', createdBy: 'team_2' }, { id: 'doc_new', name: 'N' }], categories: [] },
    maps, editor);
  assert.deepEqual(merged.data.doctors.map((d) => d.id), ['doc_b', 'doc_new']);
  assert.equal(merged.data.doctors[0].name, 'B2');
  assert.equal('createdBy' in merged.data.doctors[0], false);
  assert.deepEqual(merged.addedKeys, ['doc_new']);
  assert.deepEqual(merged.removedKeys, ['doc_a']);
  const plans = mergeTeamSysWrite('sys_doctor_plans',
    { '01722222222': { plan: 'standard' } }, { '01722222222': { plan: 'premium' } }, maps, editor);
  assert.equal(plans.data['01722222222'].plan, 'premium');
});
