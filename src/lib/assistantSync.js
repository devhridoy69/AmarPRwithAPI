import { supabase, fetchDoctorProfileFromCloud, fetchChamberProfilesFromCloud, fetchAppointmentSettingFromCloud } from './supabase';
import { appointmentClosedNotice } from './appointmentSettings';
import { setAuthToken, authHeaders } from './authToken';
import { mergeAppointmentSources, preservedAppointmentFields } from './queuePatient';

// Table name in Supabase
const APPT_TABLE = 'chamber_appointments';

/**
 * Format date to YYYY-MM-DD
 */
export const getTodayDateString = () => {
  // Local calendar date (e.g. Asia/Dhaka), NOT UTC: a serial/prescription
  // created at 1 AM Dhaka time belongs to that Dhaka day, not the UTC day
  // before it.
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Clean phone number
 */
export const cleanPhone = (phone = '') => {
  return String(phone || '').trim().replace(/\s+/g, '');
};

/**
 * Get local storage key for appointments cache
 */
const getCacheKey = (doctorPhone, dateStr) => {
  return `amar_rx_appt_${cleanPhone(doctorPhone)}_${dateStr}`;
};

/**
 * Get Assistant PIN key in localStorage
 */
const getPinKey = (doctorPhone) => {
  return `amar_rx_assistant_pin_${cleanPhone(doctorPhone)}`;
};

/**
 * Retrieve Doctor's Assistant PIN (Cloud first, then fallback to local)
 */
export async function getDoctorAssistantPin(doctorPhone) {
  const phone = cleanPhone(doctorPhone);
  if (!phone) return '1234';

  // 1. Try local cache first for instant UI response
  const cached = localStorage.getItem(getPinKey(phone));

  // 2. Try fetching from Supabase doctor_users or sys row
  try {
    const { data, error } = await supabase
      .from('doctor_users')
      .select('full_data')
      .eq('phone', phone)
      .maybeSingle();

    if (!error && data?.full_data?.assistant_pin) {
      const cloudPin = String(data.full_data.assistant_pin).trim();
      // Phase B: PIN may be stored as a scrypt hash — never show/cache that.
      if (cloudPin.startsWith('scrypt$')) return cached || '••••';
      localStorage.setItem(getPinKey(phone), cloudPin);
      return cloudPin;
    }
  } catch (e) {}

  return cached || '1234';
}

/**
 * Save/Update Doctor's Assistant PIN
 */
export async function setDoctorAssistantPin(doctorPhone, newPin) {
  const phone = cleanPhone(doctorPhone);
  const cleanPinStr = String(newPin || '1234').trim();
  if (!phone) return false;

  localStorage.setItem(getPinKey(phone), cleanPinStr);

  // Phase B: store hashed via server when a doctor token is available.
  try {
    const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
    const res = await fetch(`${base}/api/auth/assistant-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ pin: cleanPinStr })
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) return true;
  } catch {}

  // Sync to Supabase doctor_users (legacy dual-mode fallback)
  try {
    const { data: existing } = await supabase
      .from('doctor_users')
      .select('*')
      .eq('phone', phone)
      .maybeSingle();

    if (existing) {
      const updatedFullData = {
        ...(existing.full_data || {}),
        assistant_pin: cleanPinStr
      };
      await supabase
        .from('doctor_users')
        .update({ full_data: updatedFullData })
        .eq('phone', phone);
    }
    return true;
  } catch (e) {
    return true; // cached locally
  }
}

/**
 * Fetch latest merged Doctor & Active Chamber profile for Assistant Portal
 * Combines `doctor_users` + `sys_doctor_profiles` + `sys_doctor_chambers` + local cache
 */
export async function fetchDoctorInfoForAssistant(doctorPhone) {
  const phone = cleanPhone(doctorPhone);
  if (!phone) return null;

  let baseUser = null;
  let cloudProfile = null;
  let cloudChambers = null;
  let appointmentSetting = null;

  // 1. Fetch from Supabase in parallel
  try {
    const [userRes, profileRes, chambersRes, appointmentSettingRes] = await Promise.all([
      supabase.from('doctor_users').select('*').eq('phone', phone).maybeSingle(),
      fetchDoctorProfileFromCloud(phone),
      fetchChamberProfilesFromCloud(phone),
      fetchAppointmentSettingFromCloud(phone)
    ]);
    appointmentSetting = appointmentSettingRes;

    if (!userRes?.error && userRes?.data) {
      baseUser = userRes.data;
    }
    if (profileRes && typeof profileRes === 'object') {
      cloudProfile = profileRes;
    }
    if (Array.isArray(chambersRes) && chambersRes.length > 0) {
      cloudChambers = chambersRes;
    }
  } catch (e) {}

  // 2. Fallback check local users & doctor cache if offline or missing
  let localUser = null;
  try {
    const localUsers = JSON.parse(localStorage.getItem('amar_rx_local_users') || '[]');
    localUser = localUsers.find(u => cleanPhone(u.phone) === phone) || null;
  } catch (e) {}

  let localDoc = null;
  try {
    const docByPhone = JSON.parse(localStorage.getItem(`amar_rx_doctor_${phone}`) || 'null');
    const curDoc = JSON.parse(localStorage.getItem('amar_rx_doctor') || 'null');
    if (docByPhone && typeof docByPhone === 'object') {
      localDoc = docByPhone;
    } else if (curDoc && (cleanPhone(curDoc.phone) === phone || !curDoc.phone)) {
      localDoc = curDoc;
    }
  } catch (e) {}

  let localActiveChamber = null;
  try {
    const activeChamberId = localStorage.getItem(`amar_rx_active_chamber_${phone}`);
    const localChambers = JSON.parse(localStorage.getItem(`amar_rx_chambers_${phone}`) || '[]');
    if (Array.isArray(localChambers) && localChambers.length > 0) {
      localActiveChamber = localChambers.find(c => c.id === activeChamberId) || localChambers[0];
    }
  } catch (e) {}

  const cloudActiveChamber = cloudChambers ? cloudChambers[0] : null;
  const srcUser = baseUser || localUser;

  if (!srcUser && !cloudProfile && !localDoc && !cloudActiveChamber) {
    return null;
  }

  // Merge priority: cloudProfile (latest saved settings) -> activeChamber -> localDoc -> srcUser
  const mergedName =
    cloudProfile?.name ||
    localDoc?.name ||
    cloudActiveChamber?.name ||
    srcUser?.full_name ||
    'Dr. ' + phone;

  const mergedChamberName =
    cloudProfile?.chamberName ||
    cloudActiveChamber?.chamberName ||
    localActiveChamber?.chamberName ||
    localDoc?.chamberName ||
    srcUser?.chamber_name ||
    srcUser?.full_data?.chamberName ||
    '';

  const mergedChamberAddress =
    cloudProfile?.chamberAddress ||
    cloudActiveChamber?.chamberAddress ||
    localActiveChamber?.chamberAddress ||
    localDoc?.chamberAddress ||
    srcUser?.chamber_address ||
    srcUser?.full_data?.chamberAddress ||
    '';

  const mergedChamberPhone =
    cloudProfile?.appointmentPhone ||
    cloudProfile?.chamberPhone ||
    cloudActiveChamber?.appointmentPhone ||
    localActiveChamber?.appointmentPhone ||
    localDoc?.appointmentPhone ||
    localDoc?.phone ||
    srcUser?.appointment_phone ||
    srcUser?.full_data?.chamberPhone ||
    srcUser?.phone ||
    phone;

  return {
    phone: srcUser?.phone || phone,
    name: mergedName,
    chamberName: mergedChamberName,
    chamberAddress: mergedChamberAddress,
    chamberPhone: mergedChamberPhone,
    visitingDays:
      (Array.isArray(cloudProfile?.visitingDays) && cloudProfile.visitingDays.length > 0 && cloudProfile.visitingDays) ||
      (Array.isArray(cloudActiveChamber?.visitingDays) && cloudActiveChamber.visitingDays.length > 0 && cloudActiveChamber.visitingDays) ||
      (Array.isArray(localActiveChamber?.visitingDays) && localActiveChamber.visitingDays.length > 0 && localActiveChamber.visitingDays) ||
      (Array.isArray(localDoc?.visitingDays) && localDoc.visitingDays.length > 0 && localDoc.visitingDays) ||
      [],
    degrees:
      cloudProfile?.degrees ||
      cloudProfile?.degree ||
      localDoc?.degrees ||
      srcUser?.degrees ||
      srcUser?.full_data?.degrees ||
      srcUser?.full_data?.degree ||
      '',
    designation:
      cloudProfile?.workplace ||
      cloudProfile?.designation ||
      localDoc?.workplace ||
      localDoc?.designation ||
      srcUser?.workplace ||
      srcUser?.full_data?.workplace ||
      srcUser?.full_data?.designation ||
      '',
    specialty:
      cloudProfile?.specialty ||
      localDoc?.specialty ||
      srcUser?.specialty ||
      srcUser?.full_data?.specialty ||
      '',
    hospital:
      cloudProfile?.hospital ||
      localDoc?.hospital ||
      srcUser?.full_data?.hospital ||
      '',
    onlineAppointmentEnabled: appointmentSetting ? appointmentSetting.enabled : true,
    onlineAppointmentNotice: appointmentSetting ? appointmentSetting.notice : '',
    assistantPin:
      srcUser?.full_data?.assistant_pin ||
      localStorage.getItem(getPinKey(phone)) ||
      '1234'
  };
}

/**
 * Verify Assistant Login Credentials
 * Matches doctor phone + assistant pin
 */
export async function verifyAssistantLogin(doctorPhone, assistantPin) {
  const phone = cleanPhone(doctorPhone);
  const inputPin = String(assistantPin || '').trim();

  if (!phone) {
    return { success: false, error: 'ডাক্তারের মোবাইল নম্বর দিন।' };
  }
  if (!inputPin) {
    return { success: false, error: 'সহকারী পিন (PIN) কোড প্রদান করুন।' };
  }

  // Phase B server PIN check (lockout + transparent hash upgrade + token).
  // Any failure falls back to the legacy check below; same PIN either way.
  try {
    const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
    const res = await fetch(`${base}/api/auth/assistant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, pin: inputPin })
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.token) {
      setAuthToken('assistant', json.token);
      const doctorInfo = await fetchDoctorInfoForAssistant(phone);
      return { success: true, doctor: doctorInfo || json.doctor };
    }
  } catch {}

  const doctorInfo = await fetchDoctorInfoForAssistant(phone);

  if (!doctorInfo) {
    return { success: false, error: 'এই ফোন নম্বরে কোনো ডাক্তার প্রোফাইল পাওয়া যায়নি।' };
  }

  const expectedPin = String(doctorInfo.assistantPin || localStorage.getItem(getPinKey(phone)) || '1234').trim();

  if (inputPin !== expectedPin) {
    return { success: false, error: 'ভুল সহকারী পিন (PIN)! ডাক্তারের কাছ থেকে সঠিক পিন জেনে নিন।' };
  }

  return {
    success: true,
    doctor: doctorInfo
  };
}

/**
 * Fetch Appointments and Queue for a given doctor & date
 * Handles dual-fallback (chamber_appointments table -> prescriptions table -> localStorage)
 */
export async function fetchAppointmentsFromCloud(doctorPhone, dateStr = getTodayDateString(), options = {}) {
  const phone = cleanPhone(doctorPhone);
  if (!phone) return [];

  const cacheKey = getCacheKey(phone, dateStr);
  const mergedMap = new Map();
  let fetchedAnyCloud = false;

  const prefix = `appt_${phone}_${dateStr}_`;

  // Fetch from BOTH dedicated chamber_appointments table and prescriptions fallback in parallel.
  // Background polls (options.poll) use the server short cache + hash
  // fast path; every other caller reads fresh. Both copies are always
  // fetched: chamber/source/fee live only in prescriptions.full_data.
  const markPoll = (builder) => (options.poll ? builder.poll() : builder);
  try {
    const [apptRes, prescRes] = await Promise.all([
      markPoll(supabase
        .from(APPT_TABLE)
        .select('*'))
        .eq('doctor_phone', phone)
        .eq('appointment_date', dateStr)
        .order('serial_no', { ascending: true })
        .then(r => r)
        .catch(() => ({ data: null, error: true })),
      markPoll(supabase
        .from('prescriptions')
        .select('id, full_data'))
        .ilike('id', `${prefix}%`)
        .then(r => r)
        .catch(() => ({ data: null, error: true }))
    ]);

    if (!apptRes?.error && Array.isArray(apptRes?.data)) {
      fetchedAnyCloud = true;
      apptRes.data.forEach(item => {
        mergedMap.set(item.id, {
          id: item.id,
          doctorPhone: item.doctor_phone,
          serialNo: item.serial_no,
          patientName: item.patient_name,
          age: item.age,
          ageUnit: item.age_unit || 'Y',
          gender: item.gender || 'Male',
          phone: item.phone || '',
          weight: item.weight || '',
          weightUnit: item.weight_unit || 'kg',
          bp: item.bp || '',
          pulse: item.pulse || '',
          temp: item.temp || '',
          visitFee: item.visit_fee ?? item.visitFee ?? '',
          paymentStatus: item.payment_status ?? item.paymentStatus ?? 'paid',
          // Dedicated table has no bookingSource column; the notes
          // carry the online signal ("Online Booking (Chamber)").
          bookingSource: String(item.notes || '').toLowerCase().includes('online') ? 'online' : 'assistant',
          appointmentDate: item.appointment_date,
          appointmentTime: item.appointment_time || '',
          status: item.status || 'waiting',
          notes: item.notes || '',
          // Chamber the patient booked (multi-chamber doctors). The
          // dedicated table has no chamber columns, so the full record
          // in prescriptions.full_data (merged after this) carries
          // chamberId/chamberName; older online bookings only have the
          // chamber name inside notes — recover it from there.
          chamberId: item.chamber_id || '',
          chamberName: item.chamber_name
            || (String(item.notes || '').match(/Online Booking \((.+)\)$/)?.[1] || ''),
          createdAt: item.created_at
        });
      });
    }

    if (!prescRes?.error && Array.isArray(prescRes?.data)) {
      fetchedAnyCloud = true;
      prescRes.data.forEach(p => {
        if (p?.full_data?.id) {
          // Merge, never replace: replacing lost the online signal
          // when full_data notes/bookingSource had been cleared.
          mergedMap.set(
            p.full_data.id,
            mergeAppointmentSources(mergedMap.get(p.full_data.id), p.full_data)
          );
        }
      });
    }
  } catch (err) {}

  if (fetchedAnyCloud) {
    const list = Array.from(mergedMap.values());
    list.sort((a, b) => (Number(a.serialNo) || 0) - (Number(b.serialNo) || 0));
    try {
      localStorage.setItem(cacheKey, JSON.stringify(list));
    } catch (e) {}
    return list;
  }

  // Fallback to localStorage cache if offline
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (e) {}

  return [];
}

/**
 * Highest serial number already taken for a doctor+date, fetching ONLY
 * serial numbers — never other patients' names/phones. Used by the public
 * online-booking page, which previously downloaded the day's full
 * appointment list into the visitor's browser just to pick the next serial.
 */
export async function fetchMaxSerialNo(doctorPhone, dateStr = getTodayDateString()) {
  const phone = cleanPhone(doctorPhone);
  if (!phone) return 0;
  const prefix = `appt_${phone}_${dateStr}_`;
  let maxSerial = 0;
  try {
    const [apptRes, prescRes] = await Promise.all([
      supabase
        .from(APPT_TABLE)
        .select('serial_no')
        .eq('doctor_phone', phone)
        .eq('appointment_date', dateStr),
      supabase
        .from('prescriptions')
        .select('serial:full_data->serialNo')
        .ilike('id', `${prefix}%`)
    ]);
    if (Array.isArray(apptRes?.data)) {
      for (const row of apptRes.data) {
        maxSerial = Math.max(maxSerial, Number(row?.serial_no) || 0);
      }
    }
    if (Array.isArray(prescRes?.data)) {
      for (const row of prescRes.data) {
        maxSerial = Math.max(maxSerial, Number(row?.serial) || 0);
      }
    }
  } catch (e) {}
  return maxSerial;
}

/**
 * Save New Patient / Appointment
 */
export async function saveAppointmentToCloud(doctorPhone, apptData) {
  const phone = cleanPhone(doctorPhone);
  if (!phone) throw new Error('Doctor phone required');

  const dateStr = apptData.appointmentDate || getTodayDateString();
  const cacheKey = getCacheKey(phone, dateStr);

  const bookingSource = apptData.bookingSource || 'assistant';
  const isOnlineBooking = bookingSource === 'online';

  // Online appointment turned off by the doctor: refuse before writing
  // anything, with the doctor's notice as the error message. The server
  // gateway enforces the same rule; this check keeps the patient from
  // seeing a fake serial token when the write would be rejected.
  // Assistant/doctor manual serials are never blocked.
  if (isOnlineBooking) {
    const setting = await fetchAppointmentSettingFromCloud(phone);
    if (!setting.enabled) {
      const err = new Error(appointmentClosedNotice(setting));
      err.code = 'online_appointment_closed';
      throw err;
    }
  }

  // Compute next serial number for this date so bookings never collide.
  // Public online booking fetches serial numbers ONLY (no other patients'
  // names/phones reach the visitor's browser); assistant/doctor flows keep
  // the full list they legitimately display.
  let currentList = [];
  let maxSerial = 0;
  if (isOnlineBooking && !Number(apptData.serialNo)) {
    maxSerial = await fetchMaxSerialNo(phone, dateStr);
  } else if (!isOnlineBooking) {
    try {
      currentList = await fetchAppointmentsFromCloud(phone, dateStr);
    } catch (e) {
      try {
        currentList = JSON.parse(localStorage.getItem(cacheKey) || '[]');
      } catch {}
    }
    maxSerial = currentList.reduce((max, item) => Math.max(max, Number(item.serialNo) || 0), 0);
  }
  const serialNo = Number(apptData.serialNo) || (maxSerial + 1);

  const id = apptData.id || `appt_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

  const paymentStatus = apptData.paymentStatus === 'free' ? 'free' : 'paid';
  const visitFee = paymentStatus === 'free' ? '0' : String(apptData.visitFee ?? '').trim();

  const cleanRecord = {
    id,
    doctorPhone: phone,
    serialNo,
    patientName: apptData.patientName || apptData.name || '',
    age: apptData.age || '',
    ageUnit: apptData.ageUnit || 'Y',
    gender: apptData.gender || 'Male',
    phone: apptData.phone || '',
    weight: apptData.weight || '',
    weightUnit: apptData.weightUnit || 'kg',
    bp: apptData.bp || '',
    pulse: apptData.pulse || '',
    temp: apptData.temp || '',
    visitFee,
    paymentStatus,
    bookingSource,
    chamberId: apptData.chamberId || '',
    chamberName: apptData.chamberName || '',
    chamberFee: String(apptData.chamberFee ?? '').trim(),
    appointmentDate: dateStr,
    appointmentTime: apptData.appointmentTime || '',
    status: apptData.status || 'waiting',
    notes: apptData.notes || (bookingSource === 'online' ? 'Online Booking' : ''),
    createdAt: apptData.createdAt || new Date().toISOString()
  };

  // 1. Update local cache immediately for snappy UI (staff flows only —
  // the public booking page must not cache the chamber queue)
  if (!isOnlineBooking) {
    const updatedLocal = [...currentList.filter(item => item.id !== id), cleanRecord];
    updatedLocal.sort((a, b) => (Number(a.serialNo) || 0) - (Number(b.serialNo) || 0));
    try {
      localStorage.setItem(cacheKey, JSON.stringify(updatedLocal));
    } catch (e) {}
  }

  // 2. Try inserting/upserting to dedicated table
  try {
    const payload = {
      id: cleanRecord.id,
      doctor_phone: cleanRecord.doctorPhone,
      serial_no: cleanRecord.serialNo,
      patient_name: cleanRecord.patientName,
      age: cleanRecord.age,
      age_unit: cleanRecord.ageUnit,
      gender: cleanRecord.gender,
      phone: cleanRecord.phone,
      weight: cleanRecord.weight,
      weight_unit: cleanRecord.weightUnit,
      bp: cleanRecord.bp,
      pulse: cleanRecord.pulse,
      temp: cleanRecord.temp,
      visit_fee: cleanRecord.visitFee,
      payment_status: cleanRecord.paymentStatus,
      appointment_date: cleanRecord.appointmentDate,
      appointment_time: cleanRecord.appointmentTime,
      status: cleanRecord.status,
      notes: cleanRecord.notes
    };

    const { error: apptError } = await supabase
      .from(APPT_TABLE)
      .upsert(payload, { onConflict: 'id' });
    if (isOnlineBooking && apptError?.code === 'online_appointment_closed') {
      const err = new Error(apptError.message);
      err.code = 'online_appointment_closed';
      throw err;
    }
  } catch (err) {
    if (err?.code === 'online_appointment_closed') throw err;
  }

  // 3. Always sync full record to prescriptions table so bookingSource & visitFee are preserved across all devices
  try {
    const fallbackId = `appt_${phone}_${dateStr}_${id}`;
    const { error: fallbackError } = await supabase
      .from('prescriptions')
      .upsert({
        id: fallbackId,
        full_data: cleanRecord,
        date: dateStr,
        patient_name: cleanRecord.patientName
      }, { onConflict: 'id' });
    if (isOnlineBooking && fallbackError?.code === 'online_appointment_closed') {
      const err = new Error(fallbackError.message);
      err.code = 'online_appointment_closed';
      throw err;
    }
  } catch (e) {
    if (e?.code === 'online_appointment_closed') throw e;
  }

  // Trigger custom window event for instant in-tab sync
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('amar_rx_queue_updated', {
      detail: { doctorPhone: phone, dateStr, record: cleanRecord }
    }));
  }

  return cleanRecord;
}

/**
 * Update full patient details / visit fee / payment status for an Appointment
 */
export async function updateAppointmentInCloud(id, updatedFields, doctorPhone, dateStr = getTodayDateString()) {
  const phone = cleanPhone(doctorPhone);
  if (!id || !phone) return null;

  const cacheKey = getCacheKey(phone, dateStr);
  const paymentStatus = updatedFields.paymentStatus === 'free' ? 'free' : 'paid';
  const visitFee = paymentStatus === 'free' ? '0' : String(updatedFields.visitFee ?? '').trim();

  const normalizedFields = {
    patientName: updatedFields.patientName ?? updatedFields.name ?? '',
    age: updatedFields.age ?? '',
    ageUnit: updatedFields.ageUnit ?? 'Y',
    gender: updatedFields.gender ?? 'Male',
    phone: updatedFields.phone ?? '',
    weight: updatedFields.weight ?? '',
    bp: updatedFields.bp ?? '',
    visitFee,
    paymentStatus,
    notes: updatedFields.notes ?? ''
  };

  let updatedRecord = null;

  // 1. Update local cache. The edit/collect form has no booking
  // source or chamber fields — blanks there mean "unchanged", so an
  // online booking keeps its source/chamber/notes through an edit.
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
    const updated = cached.map(item => {
      if (item.id === id) {
        updatedRecord = {
          ...item,
          ...normalizedFields,
          ...preservedAppointmentFields(item, { ...updatedFields, ...normalizedFields })
        };
        return updatedRecord;
      }
      return item;
    });
    localStorage.setItem(cacheKey, JSON.stringify(updated));
  } catch (e) {}
  if (updatedRecord?.notes) normalizedFields.notes = updatedRecord.notes;

  // 2. Try dedicated table update
  try {
    await supabase
      .from(APPT_TABLE)
      .update({
        patient_name: normalizedFields.patientName,
        age: normalizedFields.age,
        age_unit: normalizedFields.ageUnit,
        gender: normalizedFields.gender,
        phone: normalizedFields.phone,
        weight: normalizedFields.weight,
        bp: normalizedFields.bp,
        visit_fee: normalizedFields.visitFee,
        payment_status: normalizedFields.paymentStatus,
        notes: normalizedFields.notes
      })
      .eq('id', id);
  } catch (e) {}

  // 3. Always sync to prescriptions table so visitFee/paymentStatus & edits are never lost
  try {
    const fallbackId = `appt_${phone}_${dateStr}_${id}`;
    const { data } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', fallbackId)
      .maybeSingle();

    const baseData = data?.full_data || updatedRecord || { id, doctorPhone: phone, appointmentDate: dateStr };
    const merged = {
      ...baseData,
      ...normalizedFields,
      ...preservedAppointmentFields(
        { ...baseData, ...(updatedRecord || {}) },
        { ...updatedFields, ...normalizedFields }
      )
    };
    updatedRecord = merged;
    await supabase
      .from('prescriptions')
      .upsert({
        id: fallbackId,
        date: dateStr,
        patient_name: merged.patientName,
        full_data: merged
      }, { onConflict: 'id' });
  } catch (e) {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('amar_rx_queue_updated', {
      detail: { doctorPhone: phone, dateStr, id, updated: normalizedFields }
    }));
  }

  return updatedRecord || { id, ...normalizedFields };
}

/**
 * Update Appointment Status (waiting, in_consultation, completed, cancelled)
 */
export async function updateAppointmentStatusInCloud(id, newStatus, doctorPhone, dateStr = getTodayDateString()) {
  const phone = cleanPhone(doctorPhone);
  if (!id || !phone) return false;

  const cacheKey = getCacheKey(phone, dateStr);

  // 1. Update local cache
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
    const updated = cached.map(item => item.id === id ? { ...item, status: newStatus } : item);
    localStorage.setItem(cacheKey, JSON.stringify(updated));
  } catch (e) {}

  // 2. Try dedicated table update
  try {
    await supabase
      .from(APPT_TABLE)
      .update({ status: newStatus })
      .eq('id', id);
  } catch (e) {}

  // 3. Always update prescriptions fallback if record exists there
  try {
    const fallbackId = `appt_${phone}_${dateStr}_${id}`;
    const { data } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', fallbackId)
      .maybeSingle();

    if (data?.full_data) {
      await supabase
        .from('prescriptions')
        .update({
          full_data: { ...data.full_data, status: newStatus }
        })
        .eq('id', fallbackId);
    }
  } catch (e) {}

  // Broadcast event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('amar_rx_queue_updated', {
      detail: { doctorPhone: phone, dateStr, id, status: newStatus }
    }));
  }

  return true;
}

/**
 * Delete an Appointment / Serial
 */
export async function deleteAppointmentFromCloud(id, doctorPhone, dateStr = getTodayDateString()) {
  const phone = cleanPhone(doctorPhone);
  if (!id || !phone) return false;

  const cacheKey = getCacheKey(phone, dateStr);

  // 1. Remove from local cache
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
    const updated = cached.filter(item => item.id !== id);
    localStorage.setItem(cacheKey, JSON.stringify(updated));
  } catch (e) {}

  // 2. Delete from dedicated table
  try {
    await supabase.from(APPT_TABLE).delete().eq('id', id);
  } catch (e) {}

  // 3. Fallback delete from prescriptions table
  try {
    const fallbackId = `appt_${phone}_${dateStr}_${id}`;
    await supabase.from('prescriptions').delete().eq('id', fallbackId);
  } catch (e) {}

  // Broadcast event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('amar_rx_queue_updated', {
      detail: { doctorPhone: phone, dateStr, deletedId: id }
    }));
  }

  return true;
}

/**
 * Fetch all upcoming appointments (today and future dates) for a doctor,
 * especially useful for seeing all online serials booked across upcoming dates.
 */
export async function fetchUpcomingAppointmentsFromCloud(doctorPhone, options = {}) {
  const phone = cleanPhone(doctorPhone);
  if (!phone) return [];

  const today = getTodayDateString();
  const mergedMap = new Map();
  const prefix = `appt_${phone}_`;

  const markPoll = (builder) => (options.poll ? builder.poll() : builder);
  try {
    const [apptRes, prescRes] = await Promise.all([
      markPoll(supabase
        .from(APPT_TABLE)
        .select('*'))
        .eq('doctor_phone', phone)
        .gte('appointment_date', today)
        .order('appointment_date', { ascending: true })
        .then(r => r)
        .catch(() => ({ data: null, error: true })),
      markPoll(supabase
        .from('prescriptions')
        .select('id, date, full_data'))
        .ilike('id', `${prefix}%`)
        .gte('date', today)
        .then(r => r)
        .catch(() => ({ data: null, error: true }))
    ]);

    if (!apptRes?.error && Array.isArray(apptRes?.data)) {
      apptRes.data.forEach(item => {
        mergedMap.set(item.id, {
          id: item.id,
          doctorPhone: item.doctor_phone,
          serialNo: item.serial_no,
          patientName: item.patient_name,
          age: item.age,
          ageUnit: item.age_unit || 'Y',
          gender: item.gender || 'Male',
          phone: item.phone || '',
          weight: item.weight || '',
          weightUnit: item.weight_unit || 'kg',
          bp: item.bp || '',
          visitFee: item.visit_fee ?? '',
          paymentStatus: item.payment_status ?? 'paid',
          bookingSource: (item.notes || '').toLowerCase().includes('online') ? 'online' : 'assistant',
          appointmentDate: item.appointment_date,
          appointmentTime: item.appointment_time || '',
          status: item.status || 'waiting',
          notes: item.notes || '',
          // Chamber the patient booked (multi-chamber doctors). The
          // dedicated table has no chamber columns, so the full record
          // in prescriptions.full_data (merged after this) carries
          // chamberId/chamberName; older online bookings only have the
          // chamber name inside notes — recover it from there.
          chamberId: item.chamber_id || '',
          chamberName: item.chamber_name
            || (String(item.notes || '').match(/Online Booking \((.+)\)$/)?.[1] || ''),
          createdAt: item.created_at
        });
      });
    }

    if (!prescRes?.error && Array.isArray(prescRes?.data)) {
      prescRes.data.forEach(p => {
        if (p?.full_data?.id && (p.full_data.appointmentDate || p.date || '') >= today) {
          mergedMap.set(
            p.full_data.id,
            mergeAppointmentSources(mergedMap.get(p.full_data.id), p.full_data)
          );
        }
      });
    }
  } catch (e) {}

  const list = Array.from(mergedMap.values());
  list.sort((a, b) => {
    const dCmp = String(a.appointmentDate || '').localeCompare(String(b.appointmentDate || ''));
    if (dCmp !== 0) return dCmp;
    return (Number(a.serialNo) || 0) - (Number(b.serialNo) || 0);
  });
  return list;
}
