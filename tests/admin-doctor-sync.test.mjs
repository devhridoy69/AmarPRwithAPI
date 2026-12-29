import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeAdminIntoProfile, mergeAdminIntoChambers,
  mergeAdminIntoLandingDoctors, enrichUserWithProfile,
  hasAdminProfileFields
} from '../src/lib/adminDoctorSync.js';
import { requiredSysWritePermissions } from '../server/team.js';

const existing = {
  full_name: 'Dr Old', specialty: 'Medicine', chamber_name: 'Old Hospital',
  workplace: 'Old Workplace', chamber_address: 'Old Road'
};
const edit = {
  full_name: 'Dr New', specialty: 'Cardiology', degrees: 'MBBS, MD',
  bmdc_reg: '123', workplace: 'New Hospital',
  chamber_name: 'New Chamber', chamber_address: 'New Road',
  visiting_hours: 'Sat-Thu 6-9pm', appointment_phone: '01700000000'
};

test('admin edit merges into pad profile, keeps untouched fields', () => {
  const p = mergeAdminIntoProfile({ name: 'Dr Old', logoUrl: 'x.png', serialPhone: '01' }, edit, existing, '01711111111');
  assert.equal(p.name, 'Dr New');
  assert.equal(p.specialty, 'Cardiology');
  assert.equal(p.chamberName, 'New Chamber');
  assert.equal(p.workplace, 'New Hospital');
  assert.equal(p.bmdcReg, '123');
  assert.equal(p.logoUrl, 'x.png');
  assert.equal(p.serialPhone, '01');
});

test('identity goes to every chamber, chamber fields only to main', () => {
  const chambers = [
    { id: 'chamber_main', chamberName: 'Old Hospital', chamberAddress: 'Old Road' },
    { id: 'ch2', chamberName: 'Second', chamberAddress: 'Far', visitingHours: 'Fri' }
  ];
  const out = mergeAdminIntoChambers(chambers, edit, existing, '01711111111');
  assert.equal(out[0].chamberName, 'New Chamber');
  assert.equal(out[0].specialty, 'Cardiology');
  assert.equal(out[1].chamberName, 'Second');
  assert.equal(out[1].chamberAddress, 'Far');
  assert.equal(out[1].visitingHours, 'Fri');
  assert.equal(out[1].specialty, 'Cardiology');
  assert.equal(out[1].name, 'Dr New');
});

test('no chambers yet creates main chamber from admin edit', () => {
  const out = mergeAdminIntoChambers(null, edit, existing, '01711111111');
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'chamber_main');
  assert.equal(out[0].chamberName, 'New Chamber');
});

test('empty form field never wipes unknown stored value, clears known one', () => {
  const unknown = mergeAdminIntoProfile({ chamberName: 'Keep Me' }, { chamber_name: '' }, null, '01');
  assert.equal(unknown.chamberName, 'Keep Me');
  const cleared = mergeAdminIntoProfile({ chamberName: 'Old Hospital' }, { chamber_name: '' }, existing, '01');
  assert.equal(cleared.chamberName, '');
  assert.equal(hasAdminProfileFields({ plan: 'premium' }, existing), false);
  assert.equal(hasAdminProfileFields({ specialty: 'X' }, existing), true);
});

test('landing doctor matched by phone or old name, fee/link untouched', () => {
  const docs = [
    { id: 'a', name: 'Dr Old', specialty: 'Medicine', specialtyBn: 'Medicine', chamberName: 'Old Hospital', fee: 500, appointmentLink: 'https://x' },
    { id: 'b', name: 'Other', specialty: 'Skin', chamberName: 'Elsewhere', fee: 300 }
  ];
  const byName = mergeAdminIntoLandingDoctors(docs, edit, existing, '01711111111');
  assert.equal(byName.changed, true);
  assert.equal(byName.doctors[0].name, 'Dr New');
  assert.equal(byName.doctors[0].specialty, 'Cardiology');
  assert.equal(byName.doctors[0].chamberName, 'New Chamber');
  assert.equal(byName.doctors[0].fee, 500);
  assert.equal(byName.doctors[0].appointmentLink, 'https://x');
  assert.equal(byName.doctors[1].chamberName, 'Elsewhere');
  const byPhone = mergeAdminIntoLandingDoctors(
    [{ id: 'c', name: 'Someone', phone: '+8801711111111', specialty: 'Medicine' }],
    edit, existing, '01711111111'
  );
  assert.equal(byPhone.doctors[0].specialty, 'Cardiology');
  const none = mergeAdminIntoLandingDoctors(docs, edit, { full_name: 'Nobody' }, '01999999999');
  assert.equal(none.changed, false);
});

test('admin list enrichment surfaces profile chamber fields', () => {
  const u = enrichUserWithProfile(
    { phone: '01', chamber_name: 'Stale Local' },
    { chamberName: 'Cloud Chamber', workplace: 'Cloud Hospital' },
    [{ id: 'chamber_main', chamberAddress: 'Main Road', visitingHours: '6-9' }]
  );
  assert.equal(u.chamber_name, 'Cloud Chamber');
  assert.equal(u.workplace, 'Cloud Hospital');
  assert.equal(u.chamber_address, 'Main Road');
  assert.equal(u.visiting_hours, '6-9');
});

test('team profile/chamber sync needs doctors.edit, unchanged needs none', () => {
  assert.deepEqual(requiredSysWritePermissions('sys_doctor_profiles', { a: 1 }, { a: 2 }), ['doctors.edit']);
  assert.deepEqual(requiredSysWritePermissions('sys_doctor_chambers', { a: 1 }, { a: 1 }), []);
});
