import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOnlineBooking,
  isCollected,
  isPendingOnlineBooking,
  planCollectVisit,
  afterCollectAction,
  paidBadgeLabel,
  printOutcome
} from '../src/lib/collectVisit.js';

const pending = {
  id: 'appt_1', bookingSource: 'online', paymentStatus: 'paid',
  visitFee: '', chamberFee: '500', appointmentDate: '2026-12-20'
};

test('pending online booking detection', () => {
  assert.equal(isOnlineBooking(pending), true);
  assert.equal(isPendingOnlineBooking(pending), true);
  assert.equal(isPendingOnlineBooking({ ...pending, visitFee: '500' }), false);
  assert.equal(isPendingOnlineBooking({ ...pending, paymentStatus: 'free', visitFee: '0' }), false);
  assert.equal(isPendingOnlineBooking({ ...pending, bookingSource: 'assistant', notes: '' }), false);
  assert.equal(isCollected({ paymentStatus: 'paid', visitFee: '0' }), false);
});

test('online badge source detection: online vs manual/assistant patient', () => {
  // Workspace patient loaded from an online serial gets bookingSource 'online'
  assert.equal(isOnlineBooking({ bookingSource: 'online' }), true);
  assert.equal(isOnlineBooking({ bookingSource: 'assistant', notes: 'Online Booking' }), true);
  assert.equal(isOnlineBooking({ bookingSource: 'assistant', notes: '' }), false);
  assert.equal(isOnlineBooking({ bookingSource: '' }), false);
  assert.equal(isOnlineBooking(null), false);
});

test('collect marks PAID with recorded fee; empty fee rejected', () => {
  const plan = planCollectVisit(pending, { paymentStatus: 'paid', visitFee: '500' });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.patch, { paymentStatus: 'paid', visitFee: '500' });
  assert.equal(paidBadgeLabel({ ...pending, ...plan.patch }), 'PAID ৳500');

  const empty = planCollectVisit(pending, { paymentStatus: 'paid', visitFee: '' });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /Enter the visit fee/);

  const free = planCollectVisit(pending, { paymentStatus: 'free', visitFee: '' });
  assert.deepEqual(free.patch, { paymentStatus: 'free', visitFee: '0' });
  assert.equal(paidBadgeLabel({ ...pending, ...free.patch }), 'FREE');
});

test('double collect is prevented', () => {
  const collected = { ...pending, visitFee: '500' };
  const again = planCollectVisit(collected, { paymentStatus: 'paid', visitFee: '500' });
  assert.equal(again.ok, false);
  assert.equal(again.alreadyCollected, true);
});

test('after collect: print slip always, Today Serial only for today', () => {
  assert.deepEqual(afterCollectAction(pending, '2026-12-20'), {
    showPrintSlip: true, goToTodaySerial: true
  });
  assert.deepEqual(afterCollectAction({ ...pending, appointmentDate: '2026-12-25' }, '2026-12-20'), {
    showPrintSlip: true, goToTodaySerial: false
  });
});

test('suppressed print popup keeps slip open; real dialog closes it', () => {
  // Browser suppressed window.print() (no beforeprint): slip must
  // stay open with manual Print, not vanish to Today's Serial.
  assert.equal(printOutcome({ beforePrintFired: false }), 'keep-slip-open');
  assert.equal(printOutcome({}), 'keep-slip-open');
  assert.equal(printOutcome(), 'keep-slip-open');
  // Real dialog opened and closed (printed or cancelled): close slip.
  assert.equal(printOutcome({ beforePrintFired: true }), 'close-slip');
});
