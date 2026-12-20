import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAppointmentSetting,
  appointmentSettingFor,
  appointmentClosedNotice,
  DEFAULT_APPOINTMENT_CLOSED_NOTICE
} from '../src/lib/appointmentSettings.js';
import {
  detectOnlineBookingWrite,
  checkOnlineBookingAllowed,
  invalidateAppointmentSettingsCache
} from '../server/appointmentSettings.js';
import { isPublicGatewayOperation, authorizeGateway } from '../server/auth.js';

const PHONE = '01711111111';

test('default is ON for doctors with no setting (existing doctors unaffected)', () => {
  assert.deepEqual(normalizeAppointmentSetting(null), { enabled: true, notice: '' });
  assert.deepEqual(normalizeAppointmentSetting(undefined), { enabled: true, notice: '' });
  assert.deepEqual(appointmentSettingFor({}, PHONE), { enabled: true, notice: '' });
  assert.deepEqual(appointmentSettingFor(null, PHONE), { enabled: true, notice: '' });
  assert.equal(normalizeAppointmentSetting({ notice: 'x' }).enabled, true);
});

test('off setting + notice normalize; empty notice falls back to default English', () => {
  const setting = normalizeAppointmentSetting({ enabled: false, notice: '  Closed for Eid.  ' });
  assert.equal(setting.enabled, false);
  assert.equal(setting.notice, 'Closed for Eid.');
  assert.equal(appointmentClosedNotice(setting), 'Closed for Eid.');
  assert.equal(
    appointmentClosedNotice({ enabled: false, notice: '' }),
    DEFAULT_APPOINTMENT_CLOSED_NOTICE
  );
  const map = { [PHONE]: { enabled: false, notice: 'No serials today.' } };
  assert.equal(appointmentSettingFor(map, PHONE).enabled, false);
  assert.equal(appointmentSettingFor(map, '01722222222').enabled, true);
});

test('settings row is publicly readable (booking page) and doctor-writable', () => {
  const read = [
    { method: 'select', args: ['full_data'] },
    { method: 'eq', args: ['id', 'sys_doctor_appointment_settings'] },
    { method: 'maybeSingle', args: [] }
  ];
  assert.equal(isPublicGatewayOperation('prescriptions', read), true);
  const write = [
    {
      method: 'upsert',
      args: [{ id: 'sys_doctor_appointment_settings', full_data: { [PHONE]: { enabled: false } } }]
    }
  ];
  const doctor = authorizeGateway({
    table: 'prescriptions',
    operations: write,
    claims: { role: 'doctor', phone: PHONE },
    enforce: true
  });
  assert.equal(doctor.allowed, true);
  const assistant = authorizeGateway({
    table: 'prescriptions',
    operations: write,
    claims: { role: 'assistant', phone: PHONE },
    enforce: true
  });
  assert.equal(assistant.allowed, false);
});

test('detectOnlineBookingWrite spots patient booking writes only', () => {
  assert.deepEqual(
    detectOnlineBookingWrite('prescriptions', [
      {
        method: 'upsert',
        args: [{
          id: `appt_${PHONE}_2026-12-21_appt_1`,
          full_data: { doctorPhone: PHONE, bookingSource: 'online' }
        }]
      }
    ]),
    { doctorPhone: PHONE, recordId: `appt_${PHONE}_2026-12-21_appt_1` }
  );
  // Assistant-source fallback row is not an online booking.
  assert.equal(
    detectOnlineBookingWrite('prescriptions', [
      {
        method: 'upsert',
        args: [{ id: `appt_${PHONE}_2026-12-21_appt_2`, full_data: { doctorPhone: PHONE, bookingSource: 'assistant' } }]
      }
    ]),
    null
  );
  assert.deepEqual(
    detectOnlineBookingWrite('chamber_appointments', [
      { method: 'upsert', args: [{ id: 'appt_3', doctor_phone: PHONE }] }
    ]),
    { doctorPhone: PHONE, recordId: 'appt_3' }
  );
  // Reads and unrelated writes are untouched.
  assert.equal(detectOnlineBookingWrite('prescriptions', [{ method: 'select', args: ['*'] }]), null);
});

// Minimal Supabase stub: chainable from().select().eq().maybeSingle()
function stubDb({ settingsMap = {}, existingIds = new Set() } = {}) {
  return {
    from(table) {
      const filters = {};
      const builder = {
        select() { return builder; },
        eq(col, val) { filters[col] = val; return builder; },
        async maybeSingle() {
          if (table === 'prescriptions' && filters.id === 'sys_doctor_appointment_settings') {
            return { data: { full_data: settingsMap }, error: null };
          }
          if (existingIds.has(filters.id)) return { data: { id: filters.id }, error: null };
          return { data: null, error: null };
        }
      };
      return builder;
    }
  };
}

const onlineWrite = {
  table: 'prescriptions',
  operations: [
    {
      method: 'upsert',
      args: [{
        id: `appt_${PHONE}_2026-12-21_appt_9`,
        full_data: { doctorPhone: PHONE, bookingSource: 'online' }
      }]
    }
  ]
};

test('server blocks new online booking while off, with the doctor notice', async () => {
  invalidateAppointmentSettingsCache();
  const db = stubDb({ settingsMap: { [PHONE]: { enabled: false, notice: 'Chamber closed this week.' } } });
  const res = await checkOnlineBookingAllowed({ ...onlineWrite, claims: null, db });
  assert.equal(res.allowed, false);
  assert.equal(res.notice, 'Chamber closed this week.');

  const chamberWrite = {
    table: 'chamber_appointments',
    operations: [{ method: 'upsert', args: [{ id: 'appt_9', doctor_phone: PHONE, notes: 'Online Booking' }] }]
  };
  const res2 = await checkOnlineBookingAllowed({ ...chamberWrite, claims: null, db });
  assert.equal(res2.allowed, false);
});

test('server allows booking when on / no setting / staff token / existing record edit', async () => {
  invalidateAppointmentSettingsCache();
  const offDb = stubDb({ settingsMap: { [PHONE]: { enabled: false, notice: 'Closed.' } } });
  // Assistant manual serial (staff token) unaffected.
  assert.equal(
    (await checkOnlineBookingAllowed({ ...onlineWrite, claims: { role: 'assistant', phone: PHONE }, db: offDb })).allowed,
    true
  );
  assert.equal(
    (await checkOnlineBookingAllowed({ ...onlineWrite, claims: { role: 'doctor', phone: PHONE }, db: offDb })).allowed,
    true
  );
  // Editing an existing booking (record already there) unaffected.
  const existingDb = stubDb({
    settingsMap: { [PHONE]: { enabled: false, notice: 'Closed.' } },
    existingIds: new Set([`appt_${PHONE}_2026-12-21_appt_9`])
  });
  assert.equal(
    (await checkOnlineBookingAllowed({ ...onlineWrite, claims: null, db: existingDb })).allowed,
    true
  );
  // No setting = ON.
  invalidateAppointmentSettingsCache();
  assert.equal(
    (await checkOnlineBookingAllowed({ ...onlineWrite, claims: null, db: stubDb() })).allowed,
    true
  );
  // Explicitly ON.
  invalidateAppointmentSettingsCache();
  const onDb = stubDb({ settingsMap: { [PHONE]: { enabled: true, notice: '' } } });
  assert.equal(
    (await checkOnlineBookingAllowed({ ...onlineWrite, claims: null, db: onDb })).allowed,
    true
  );
});
