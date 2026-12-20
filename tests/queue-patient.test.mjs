import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeQueuePatients,
  nextWaitingPatient,
  queueChipLabel,
  mergeAppointmentSources,
  preservedAppointmentFields,
  buildActiveQueueSnapshot,
  parseActiveQueueSnapshot
} from '../src/lib/queuePatient.js';
import { isOnlineBooking } from '../src/lib/collectVisit.js';

const queue = [
  { id: 'a', serialNo: 1, patientName: 'A', status: 'completed', bookingSource: 'assistant' },
  { id: 'b', serialNo: 2, patientName: '213', status: 'in_consultation', bookingSource: 'online', chamberName: 'Evercare Hospital', visitFee: '500' },
  { id: 'c', serialNo: 3, patientName: 'C', status: 'waiting', bookingSource: 'assistant', chamberName: 'Evercare Hospital' },
  { id: 'd', serialNo: 4, patientName: 'D', status: 'cancelled', bookingSource: 'assistant' },
  { id: 'e', serialNo: 5, patientName: 'E', status: 'waiting', bookingSource: 'online', visitFee: '' }
];

test('selected (in_consultation) patient stays in queue list until save/print', () => {
  const active = activeQueuePatients(queue);
  // b selected but not saved/printed: still listed. Completed/cancelled
  // gone; pending online (fee not collected) stays in Advance tab.
  assert.deepEqual(active.map((i) => i.id), ['b', 'c']);
});

test('refresh scenario: in_consultation from cloud is still listed', () => {
  const afterRefresh = [{ ...queue[1] }];
  assert.deepEqual(activeQueuePatients(afterRefresh).map((i) => i.id), ['b']);
});

test('next patient is first waiting, never reloads in-consultation patient', () => {
  assert.equal(nextWaitingPatient(queue)?.id, 'c');
  assert.equal(nextWaitingPatient([{ ...queue[1] }]), null);
});

test('chip label: Online for online serial, never hospital name', () => {
  assert.equal(queueChipLabel(queue[1]), 'Online');
  assert.equal(queueChipLabel({ bookingSource: 'assistant', chamberName: 'Evercare Hospital', notes: '' }), '');
  assert.equal(queueChipLabel({ notes: 'Online Booking (Evercare Hospital)', chamberName: 'Evercare Hospital' }), 'Online');
});

test('online detection tolerates source variants', () => {
  assert.equal(isOnlineBooking({ bookingSource: 'Online' }), true);
  assert.equal(isOnlineBooking({ booking_source: 'online_booking' }), true);
  assert.equal(isOnlineBooking({ bookingSource: 'assistant', notes: '' }), false);
});

test('merge preserves online signal when full_data lost it', () => {
  const dedicated = {
    id: 'b', status: 'in_consultation', visitFee: '500', paymentStatus: 'paid',
    bookingSource: 'online', notes: 'Online Booking (Evercare Hospital)',
    chamberName: 'Evercare Hospital'
  };
  // Edit/collect overwrote full_data with cleared notes, no source.
  const full = { id: 'b', status: 'waiting', notes: '', chamberName: 'Evercare Hospital', patientName: '213' };
  const merged = mergeAppointmentSources(dedicated, full);
  assert.equal(merged.bookingSource, 'online');
  assert.equal(queueChipLabel(merged), 'Online');
  assert.equal(merged.status, 'in_consultation'); // dedicated row wins
  assert.equal(merged.visitFee, '500');
});

test('merge keeps manual patient manual', () => {
  const merged = mergeAppointmentSources(
    { id: 'c', status: 'waiting', bookingSource: 'assistant', notes: '', chamberName: 'Evercare Hospital' },
    { id: 'c', status: 'waiting', bookingSource: 'assistant', notes: '', chamberName: 'Evercare Hospital' }
  );
  assert.equal(merged.bookingSource, 'assistant');
  assert.equal(queueChipLabel(merged), '');
});

test('edit preserves source/chamber/notes when form blanks them', () => {
  const existing = {
    bookingSource: 'online', chamberId: 'ch1', chamberName: 'Evercare Hospital',
    chamberFee: '500', notes: 'Online Booking (Evercare Hospital)'
  };
  const keep = preservedAppointmentFields(existing, { notes: '' });
  assert.deepEqual(keep, existing);
  // Explicit new notes win.
  assert.equal(preservedAppointmentFields(existing, { notes: 'Follow-up' }).notes, undefined);
});

test('snapshot restores selected patient same day only', () => {
  const snap = buildActiveQueueSnapshot(queue[1], '2026-12-20');
  assert.equal(snap.id, 'b');
  assert.equal(snap.patient.name, '213');
  assert.equal(snap.patient.bookingSource, 'online');
  assert.deepEqual(parseActiveQueueSnapshot(JSON.stringify(snap), '2026-12-20'), snap);
  assert.equal(parseActiveQueueSnapshot(JSON.stringify(snap), '2026-12-21'), null);
  assert.equal(parseActiveQueueSnapshot('not json', '2026-12-20'), null);
  assert.equal(buildActiveQueueSnapshot({ patientName: 'No id' }, '2026-12-20'), null);
});
