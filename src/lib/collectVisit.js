// Collect Visit flow for online bookings (Advance & Online Serial tab).
//
// An online booking stays "pending" until the visit fee is collected:
// paymentStatus is not 'free' and no visitFee > 0 is recorded yet.
// Collecting marks it PAID (visitFee recorded — Today's Collection
// counts today's queue fees once, matched against prescription records
// so the same patient is never double-counted), then the token slip
// print option opens automatically, and after printing the view moves
// to Today's Serial when the booking date is today.

export function isOnlineBooking(item) {
  const source = String(item?.bookingSource || item?.booking_source || item?.source || '')
    .trim()
    .toLowerCase();
  return (
    source.includes('online') ||
    String(item?.notes || '').toLowerCase().includes('online')
  );
}

export function isCollected(item) {
  return item?.paymentStatus === 'free' || Number(item?.visitFee) > 0;
}

export function isPendingOnlineBooking(item) {
  return isOnlineBooking(item) && !isCollected(item);
}

// Validate a collect attempt. Returns { ok, alreadyCollected, error,
// patch } where patch is the payment fields to save.
export function planCollectVisit(item, { paymentStatus, visitFee } = {}) {
  if (isCollected(item)) {
    return { ok: false, alreadyCollected: true, error: 'This visit fee is already collected.' };
  }
  if (paymentStatus === 'free') {
    return { ok: true, alreadyCollected: false, patch: { paymentStatus: 'free', visitFee: '0' } };
  }
  const fee = Number(String(visitFee ?? '').trim());
  if (!Number.isFinite(fee) || fee <= 0) {
    return {
      ok: false,
      alreadyCollected: false,
      error: 'Enter the visit fee amount to collect, or mark it Free.'
    };
  }
  return {
    ok: true,
    alreadyCollected: false,
    patch: { paymentStatus: 'paid', visitFee: String(fee) }
  };
}

// What happens after a successful collect + print: always show the
// token slip print option; move to Today's Serial only when the
// booking is for today (future advance bookings stay in Advance tab,
// shown as PAID). Cancelling the print dialog still navigates — the
// payment is already recorded either way.
export function afterCollectAction(item, todayStr) {
  return {
    showPrintSlip: true,
    goToTodaySerial: Boolean(item?.appointmentDate) && item.appointmentDate === todayStr
  };
}

export function paidBadgeLabel(item) {
  if (item?.paymentStatus === 'free') return 'FREE';
  if (Number(item?.visitFee) > 0) return `PAID ৳${item.visitFee}`;
  return '';
}

// Auto-print outcome after a Collect Visit. The print dialog is
// requested after an async cloud save, i.e. without a fresh user
// gesture, so some browsers (mobile Chrome, installed PWA, in-app
// browsers) silently suppress window.print() — and may still fire
// afterprint. Only a real dialog (beforeprint fired) may close the
// slip and move to Today's Serial; a suppressed attempt must keep
// the slip open with a manual Print button (a fresh tap = gesture).
export function printOutcome({ beforePrintFired } = {}) {
  return beforePrintFired ? 'close-slip' : 'keep-slip-open';
}
