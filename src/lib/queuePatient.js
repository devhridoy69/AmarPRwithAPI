// Assistant-queue patient rules for the doctor workspace.
//
// Selecting a patient from the queue only LOADS them into the
// prescription form (status 'in_consultation'). The patient is NOT
// consumed by selecting: they stay in the queue list until the
// prescription is saved/printed (status 'completed') or the serial is
// cancelled. Before this, the workspace chip bar only showed
// 'waiting' patients, so a selected patient vanished from the list —
// and after a page refresh (form cleared, status still
// 'in_consultation' in the cloud) they were gone entirely even though
// no prescription had been written, saved or printed.

import { isOnlineBooking, isPendingOnlineBooking } from './collectVisit.js';

// Statuses that still belong to today's live queue. 'completed' and
// 'cancelled' are done; 'in_consultation' is the patient currently
// loaded in the workspace — still remaining until save/print.
export function isActiveQueueStatus(status) {
  return status === 'waiting' || status === 'in_consultation';
}

// Patients shown as chips in the Patient Information bar: active
// statuses, excluding online bookings whose fee is not collected yet
// (those live in Advance & Online Serial until Collect Visit).
export function activeQueuePatients(queue) {
  return (Array.isArray(queue) ? queue : [])
    .filter((item) => item && isActiveQueueStatus(item.status) && !isPendingOnlineBooking(item))
    .slice()
    .sort((a, b) => (Number(a.serialNo) || 0) - (Number(b.serialNo) || 0));
}

// The patient "Next Patient" loads: the first still-waiting serial.
// The in-consultation patient is already in the workspace, so Next
// must not reload them over an unsaved form.
export function nextWaitingPatient(queue) {
  return activeQueuePatients(queue).find((item) => item.status === 'waiting') || null;
}

// Chip label next to the patient name. Online serials read "Online";
// the hospital/chamber name is never shown on the chip (doctor's
// instruction). Manual/assistant serials get no label.
export function queueChipLabel(item) {
  return isOnlineBooking(item) ? 'Online' : '';
}

// Merge the two stored copies of one appointment: the dedicated
// chamber_appointments row (mapped to camelCase, no bookingSource /
// chamber columns) and the full record in prescriptions.full_data.
// The full record used to REPLACE the dedicated row wholesale, so if
// an edit had cleared notes or dropped bookingSource in full_data,
// an online booking silently became a manual-looking one (hospital
// name on the chip instead of "Online"). Preserve the online signal
// from either copy, and let the dedicated row win for status/payment
// (status and collect updates write it first).
export function mergeAppointmentSources(dedicated, full) {
  if (!dedicated) return full || null;
  if (!full) {
    return {
      ...dedicated,
      bookingSource: isOnlineBooking(dedicated) ? 'online' : (dedicated.bookingSource || 'assistant')
    };
  }
  const merged = { ...dedicated, ...full };
  if (isOnlineBooking(dedicated) || isOnlineBooking(full)) {
    merged.bookingSource = 'online';
    if (!String(merged.notes || '').toLowerCase().includes('online')) {
      merged.notes = dedicated.notes || full.notes || 'Online Booking';
    }
  }
  if (!merged.chamberName) merged.chamberName = dedicated.chamberName || '';
  if (!merged.chamberId) merged.chamberId = dedicated.chamberId || '';
  if (dedicated.status) merged.status = dedicated.status;
  if (dedicated.visitFee !== undefined && dedicated.visitFee !== null && dedicated.visitFee !== '') {
    merged.visitFee = dedicated.visitFee;
  }
  if (dedicated.paymentStatus) merged.paymentStatus = dedicated.paymentStatus;
  return merged;
}

// Fields an appointment edit/collect must never wipe: booking source
// and chamber identity. Returns the existing values to keep when the
// incoming edit carries blanks (the edit form has no source/chamber
// fields, so a blank means "unchanged", not "clear it").
export function preservedAppointmentFields(existing, incoming = {}) {
  const keep = {};
  if (!incoming.bookingSource && existing?.bookingSource) keep.bookingSource = existing.bookingSource;
  if (!incoming.chamberId && existing?.chamberId) keep.chamberId = existing.chamberId;
  if (!incoming.chamberName && existing?.chamberName) keep.chamberName = existing.chamberName;
  if (!incoming.chamberFee && existing?.chamberFee) keep.chamberFee = existing.chamberFee;
  if (!String(incoming.notes || '').trim() && existing?.notes) keep.notes = existing.notes;
  return keep;
}

// --- Selected-patient snapshot (refresh restore) ---
// Selecting a queue patient stores a small snapshot locally so a page
// refresh restores the patient info + active serial link instead of
// an empty form with the patient missing from the list. Cleared on
// save/print and on New Prescription. Same-day only.

export function activeQueueSnapshotKey(doctorPhone) {
  const clean = String(doctorPhone || '').replace(/\s+/g, '');
  return clean ? `amar_rx_active_queue_patient_${clean}` : 'amar_rx_active_queue_patient';
}

export function buildActiveQueueSnapshot(queuePatient, dateStr) {
  if (!queuePatient?.id) return null;
  return {
    id: queuePatient.id,
    date: dateStr,
    patient: {
      name: queuePatient.patientName || '',
      age: queuePatient.age !== undefined && queuePatient.age !== null ? String(queuePatient.age) : '',
      ageUnit: queuePatient.ageUnit || 'Y',
      gender: queuePatient.gender || 'Male',
      weight: queuePatient.weight !== undefined && queuePatient.weight !== null ? String(queuePatient.weight) : '',
      weightUnit: queuePatient.weightUnit || 'kg',
      bp: queuePatient.bp || '',
      phone: queuePatient.phone || '',
      visitFee: queuePatient.visitFee !== undefined && queuePatient.visitFee !== null ? String(queuePatient.visitFee) : '',
      paymentStatus: queuePatient.paymentStatus || 'paid',
      bookingSource: isOnlineBooking(queuePatient) ? 'online' : 'assistant'
    }
  };
}

// Parse + validate a stored snapshot. Returns null for another day's
// snapshot or malformed data, so yesterday's patient never reappears.
export function parseActiveQueueSnapshot(raw, todayStr) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed?.id || parsed.date !== todayStr || !parsed.patient) return null;
    return parsed;
  } catch {
    return null;
  }
}
