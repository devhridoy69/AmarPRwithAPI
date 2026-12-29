import { createApiClient } from './apiClient';
import { setAuthToken } from './authToken';
import {
  APPOINTMENT_SETTINGS_ROW,
  normalizeAppointmentSetting
} from './appointmentSettings';
import {
  hasAdminProfileFields,
  mergeAdminIntoProfile,
  mergeAdminIntoChambers,
  mergeAdminIntoLandingDoctors,
  enrichUserWithProfile
} from './adminDoctorSync';

// All database requests go securely through /api/db/query (zero Supabase keys in browser)
export const supabase = createApiClient();

// Phase B: server-side auth first (issues a session token, transparently
// hashes legacy plaintext passwords). Any failure — AUTH_SECRET not set
// yet, network, server error — returns null and the caller falls back to
// the legacy flow, so nobody can be locked out in dual-mode. Existing
// ID/password always keep working; no forced changes, ever.
async function serverAuth(path, body) {
  try {
    const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) return null;
    return json;
  } catch {
    return null;
  }
}

const ADMIN_PASS_STORAGE_KEY = 'amar_rx_custom_admin_pass';
const ADMIN_LOCKOUT_KEY = 'amar_rx_admin_lockout';
const MAX_ADMIN_FAILED_ATTEMPTS = 5;
const ADMIN_LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes

let inMemoryLockout = null;

export function checkAdminLockout() {
  if (inMemoryLockout && inMemoryLockout.lockedUntil && Date.now() < inMemoryLockout.lockedUntil) {
    const remainingMinutes = Math.ceil((inMemoryLockout.lockedUntil - Date.now()) / 60000);
    return { locked: true, remainingMinutes };
  } else if (inMemoryLockout && inMemoryLockout.lockedUntil && Date.now() >= inMemoryLockout.lockedUntil) {
    inMemoryLockout = null;
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(ADMIN_LOCKOUT_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (data.lockedUntil && Date.now() < data.lockedUntil) {
          const remainingMinutes = Math.ceil((data.lockedUntil - Date.now()) / 60000);
          return { locked: true, remainingMinutes };
        } else if (data.lockedUntil && Date.now() >= data.lockedUntil) {
          localStorage.removeItem(ADMIN_LOCKOUT_KEY);
        }
      }
    } catch (e) {}
  }
  return { locked: false };
}

export function recordAdminLoginAttempt(isSuccess) {
  if (isSuccess) {
    inMemoryLockout = null;
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(ADMIN_LOCKOUT_KEY);
      } catch (e) {}
    }
    return;
  }

  if (!inMemoryLockout) inMemoryLockout = { attempts: 0 };
  inMemoryLockout.attempts = (inMemoryLockout.attempts || 0) + 1;
  inMemoryLockout.lastAttempt = Date.now();
  if (inMemoryLockout.attempts >= MAX_ADMIN_FAILED_ATTEMPTS) {
    inMemoryLockout.lockedUntil = Date.now() + ADMIN_LOCKOUT_DURATION_MS;
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ADMIN_LOCKOUT_KEY, JSON.stringify(inMemoryLockout));
    } catch (e) {}
  }
}

export function getCustomAdminPassword() {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ADMIN_PASS_STORAGE_KEY);
}

/**
 * Retrieves the active Master Admin password.
 * 1. Checks Supabase cloud row 'sys_admin_auth' in prescriptions table.
 * 2. Falls back to localStorage cache.
 * 3. Falls back to default 'admin' ONLY if no custom password was ever set.
 */
export async function getMasterAdminPassword() {
  // 1. Check Supabase cloud system row 'sys_admin_auth'
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_admin_auth')
      .maybeSingle();

    if (!error && data?.full_data?.password_hash) {
      const cloudPass = String(data.full_data.password_hash).trim();
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(ADMIN_PASS_STORAGE_KEY, cloudPass);
        } catch (e) {}
      }
      return cloudPass;
    }
  } catch (e) {
    console.warn('Cloud admin pass check notice:', e);
  }

  // 2. Check localStorage cache
  if (typeof window !== 'undefined') {
    try {
      const localPass = localStorage.getItem(ADMIN_PASS_STORAGE_KEY);
      if (localPass) return localPass.trim();
    } catch (e) {}
  }

  // 3. Initial default fallback only if never customized
  return 'admin';
}

/**
 * Checks whether the given phone and password are for Master Admin.
 * Verifies against active cloud/local master password.
 * Note: Default 'admin' password is PERMANENTLY BLOCKED once a custom password is set.
 */
export async function isMasterAdmin(phone, password) {
  const cleanPhone = (phone || '').trim().replace(/\s+/g, '');
  const pass = (password || '').trim();
  if (!cleanPhone || !pass) return false;

  const isPhoneAdmin = (cleanPhone === '01780960370' || cleanPhone === 'admin');
  if (!isPhoneAdmin) return false;

  // Check brute force lockout
  const lockout = checkAdminLockout();
  if (lockout.locked) {
    return false;
  }

  // Retrieve current active master password
  const currentMasterPass = await getMasterAdminPassword();

  if (pass === currentMasterPass) {
    recordAdminLoginAttempt(true);
    return true;
  }

  recordAdminLoginAttempt(false);
  return false;
}

/**
 * Updates Master Admin password in both Supabase cloud (prescriptions row 'sys_admin_auth')
 * and local storage, permanently disabling the default 'admin' key.
 */
export async function updateAdminMasterPassword(currentPassword, newPassword) {
  const cleanCurrent = (currentPassword || '').trim();
  const cleanNew = (newPassword || '').trim();

  if (!cleanNew || cleanNew.length < 8) {
    return { success: false, error: 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' };
  }

  if (cleanNew === 'admin') {
    return { success: false, error: 'নিরাপত্তার স্বার্থে ডিফল্ট "admin" পাসওয়ার্ডটি পুনরায় ব্যবহার করা যাবে না। একটি শক্তিশালী নতুন পাসওয়ার্ড দিন।' };
  }

  // Phase B server change (stores scrypt hash in sys_admin_auth).
  const serverChange = await serverAuth('/api/auth/admin-change-password', {
    currentPassword: cleanCurrent,
    newPassword: cleanNew
  });
  if (serverChange?.success) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(ADMIN_PASS_STORAGE_KEY);
        localStorage.removeItem(ADMIN_LOCKOUT_KEY);
      } catch {}
    }
    return { success: true };
  }

  // Validate current password against active master password (legacy)
  const currentMasterPass = await getMasterAdminPassword();
  if (cleanCurrent !== currentMasterPass) {
    return { success: false, error: 'বর্তমান এডমিন পাসওয়ার্ডটি সঠিক নয়।' };
  }

  // 1. Store in localStorage cache immediately
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ADMIN_PASS_STORAGE_KEY, cleanNew);
      localStorage.removeItem(ADMIN_LOCKOUT_KEY);
    } catch (e) {}
  }

  // 2. Synchronize to Supabase cloud in prescriptions table under id 'sys_admin_auth'
  try {
    const payload = {
      id: 'sys_admin_auth',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        password_hash: cleanNew,
        admin_phone: '01780960370',
        updated_at: new Date().toISOString()
      }
    };

    const { error } = await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.error('Supabase admin password sync error:', error);
      return { success: false, error: 'ক্লাউড ডাটাবেজে পাসওয়ার্ড সংরক্ষণ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।' };
    }
  } catch (e) {
    console.error('Supabase admin password sync exception:', e);
    return { success: false, error: 'সার্ভারে পাসওয়ার্ড আপডেট ব্যর্থ হয়েছে।' };
  }

  return { success: true };
}

// In-memory cache for online searches to reduce Supabase egress and repeated queries
const onlineSearchCache = new Map();
const MAX_SEARCH_CACHE_SIZE = 150;

/**
 * Search medicines from Supabase 'Medicine_Database'
 * Supports smart multi-word search e.g. "napa drop", "napa syrup", "cef-3 syp", "solbion inj"
 */
export async function searchMedicinesOnline(query, limit = 25) {
  if (!query || query.trim().length < 1) return [];

  const cleanQuery = query.trim();
  const cacheKey = `${cleanQuery.toLowerCase()}_${limit}`;
  if (onlineSearchCache.has(cacheKey)) {
    return onlineSearchCache.get(cacheKey);
  }

  const parts = cleanQuery.split(/\s+/).filter(Boolean);

  // Dosage type synonyms / keywords
  const typeKeywords = [
    'drop', 'drops', 'syp', 'syrup', 'susp', 'suspension',
    'tab', 'tablet', 'cap', 'capsule', 'inj', 'injection',
    'inhaler', 'gel', 'ointment', 'oint', 'suppository', 'cream', 'sachet'
  ];

  let targetTypeFilter = null;
  let textTokens = [];

  for (const part of parts) {
    const pLower = part.toLowerCase();
    if (!targetTypeFilter && typeKeywords.includes(pLower)) {
      targetTypeFilter = pLower;
    } else {
      textTokens.push(part);
    }
  }

  // The actual brand / generic query string
  const brandQuery = textTokens.length > 0 ? textTokens.join(' ') : cleanQuery;

  try {
    const fetchLimit = targetTypeFilter ? limit * 3 : limit;
    const { data: brandMatches, error: brandError } = await supabase
      .from('Medicine_Database')
      .select('id, Type, brand_name, strength, generic_name, company')
      .ilike('brand_name', `${brandQuery}%`)
      .limit(fetchLimit);

    if (brandError) {
      console.warn('Supabase brand search error:', brandError);
    }

    let results = brandMatches || [];

    if (results.length < fetchLimit) {
      const remainingLimit = fetchLimit - results.length;
      const existingIds = new Set(results.map(r => r.id));

      const { data: genericMatches } = await supabase
        .from('Medicine_Database')
        .select('id, Type, brand_name, strength, generic_name, company')
        .or(`generic_name.ilike.%${brandQuery}%,brand_name.ilike.%${brandQuery}%`)
        .limit(remainingLimit * 2);

      if (genericMatches) {
        for (const item of genericMatches) {
          if (!existingIds.has(item.id)) {
            existingIds.add(item.id);
            results.push(item);
            if (results.length >= fetchLimit) break;
          }
        }
      }
    }

    // If user specified a dosage type in their query (e.g. "napa drop"), filter by type!
    if (targetTypeFilter) {
      results = results.filter(item => {
        const t = (item.Type || '').toLowerCase();
        if (targetTypeFilter.startsWith('drop')) return t.includes('drop');
        if (targetTypeFilter.startsWith('syp') || targetTypeFilter.startsWith('syrup') || targetTypeFilter.startsWith('susp')) {
          return t.includes('syrup') || t.includes('susp') || t.includes('solution') || t.includes('elixir');
        }
        if (targetTypeFilter.startsWith('tab')) return t.includes('tab');
        if (targetTypeFilter.startsWith('cap')) return t.includes('cap');
        if (targetTypeFilter.startsWith('inj')) return t.includes('inj') || t.includes('infusion');
        if (targetTypeFilter.startsWith('inhal')) return t.includes('inhal') || t.includes('nebuli');
        if (targetTypeFilter.startsWith('oint') || targetTypeFilter.startsWith('gel') || targetTypeFilter.startsWith('cream')) {
          return t.includes('oint') || t.includes('gel') || t.includes('cream');
        }
        return t.includes(targetTypeFilter);
      });
    }

    // Map database fields to unified application shape
    const mapped = results.slice(0, limit).map(item => ({
      id: item.id,
      brandName: item.brand_name || item.brandName || '',
      genericName: item.generic_name || item.genericName || '',
      strength: item.strength || '',
      type: item.Type || item.type || 'Tab',
      company: item.company || '',
      source: 'supabase'
    }));

    // Cache results in memory to avoid redundant egress
    if (onlineSearchCache.size >= MAX_SEARCH_CACHE_SIZE) {
      const firstKey = onlineSearchCache.keys().next().value;
      if (firstKey) onlineSearchCache.delete(firstKey);
    }
    onlineSearchCache.set(cacheKey, mapped);

    return mapped;
  } catch (err) {
    console.error('Supabase medicine search exception:', err);
    return [];
  }
}

/**
 * Fetch all investigations from Supabase 'investigationchart' table
 * with local caching for instant search and offline support
 */
const INVESTIGATIONS_CACHE_KEY = 'amar_rx_investigations_cache';
const INVESTIGATIONS_SYNC_TIME_KEY = 'amar_rx_investigations_last_sync';

export async function fetchInvestigationsChart(forceRefresh = false) {
  // 1. Try local storage cache first for instant UI response & 0 egress
  let cachedList = [];
  try {
    const raw = localStorage.getItem(INVESTIGATIONS_CACHE_KEY);
    if (raw) {
      cachedList = JSON.parse(raw);
    }
  } catch (e) {}

  // SUPER-SAVE EGRESS: If already cached (> 500 tests) and not forced, NEVER download again!
  if (!forceRefresh && cachedList.length > 500) {
    return cachedList;
  }

  if (!navigator.onLine) {
    return cachedList;
  }

  // 2. Fetch from Supabase table ONLY once when cache is empty or explicitly refreshed
  try {
    const { data, error } = await supabase
      .from('investigationchart')
      .select('id, test_name')
      .order('id', { ascending: true })
      .limit(3000);

      if (!error && data && data.length > 0) {
        const cleanedList = data
          .map(d => (d.test_name || '').trim())
          .filter(name => name.length > 0 && name.toUpperCase() !== 'N/A');

        // Deduplicate
        const uniqueList = Array.from(new Set(cleanedList));

        try {
          localStorage.setItem(INVESTIGATIONS_CACHE_KEY, JSON.stringify(uniqueList));
          localStorage.setItem(INVESTIGATIONS_SYNC_TIME_KEY, String(Date.now()));
        } catch (e) {}

        return uniqueList;
      }
    } catch (err) {
      console.warn('Failed to fetch from investigationchart:', err);
    }

    return cachedList;
  }

/**
 * Fetch a single prescription by ID or rxId for public patient download / QR viewing
 */
export async function fetchSinglePrescriptionForPublic(prescriptionIdOrRxId) {
  if (!prescriptionIdOrRxId) return null;
  const cleanId = String(prescriptionIdOrRxId).trim();

  try {
    // 1. Try finding by id
    const { data: byId, error: err1 } = await supabase
      .from('prescriptions')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (byId && byId.full_data) {
      return {
        ...byId.full_data,
        id: byId.id,
        date: byId.date,
        diagnosis: byId.diagnosis,
        nextVisit: byId.next_visit,
        patientName: byId.patient_name
      };
    }

    // 2. Try finding by rx_id (exact, case-insensitive). ilike treats '_'
    // and '%' as wildcards, so only a plain ID (letters/digits/hyphens,
    // e.g. RX-XXXX-XXXX-XXXX-XXXX or legacy RX-####) may reach the query;
    // anything else can never be a real Rx ID and must match nothing.
    const { data: byRx, error: err2 } = /^[A-Za-z0-9-]+$/.test(cleanId)
      ? await supabase
          .from('prescriptions')
          .select('*')
          .ilike('rx_id', cleanId)
          .limit(1)
      : { data: [], error: null };

    if (byRx && byRx.length > 0 && byRx[0].full_data) {
      const match = byRx[0];
      return {
        ...match.full_data,
        id: match.id,
        date: match.date,
        diagnosis: match.diagnosis,
        nextVisit: match.next_visit,
        patientName: match.patient_name
      };
    }

    // NOTE: no partial/substring matching here. Exact id / exact rx_id only,
    // so a guessed fragment can never surface another patient's prescription.

    // 3. Fallback check local storage if offline or running in same chamber
    if (typeof window !== 'undefined') {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('amar_rx_records')) {
            const list = JSON.parse(localStorage.getItem(key) || '[]');
            const found = list.find(r => 
              String(r.id) === cleanId || 
              String(r.patient?.rxId) === cleanId ||
              String(r.rxId) === cleanId
            );
            if (found) return found;
          }
        }
      } catch (e) {}
    }

    return null;
  } catch (err) {
    console.error('Fetch single prescription public error:', err);
    return null;
  }
}

/**
 * Recursively strips null, undefined, empty strings, and empty arrays/objects
 * to dramatically reduce JSON storage size on Supabase free tier (500 MB limit)
 */
function cleanEmptyValues(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    const arr = obj.map(cleanEmptyValues).filter(v => v !== null && v !== undefined && v !== '');
    return arr.length > 0 ? arr : undefined;
  }
  const res = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v)) {
      const arr = cleanEmptyValues(v);
      if (arr && arr.length > 0) res[k] = arr;
    } else if (typeof v === 'object') {
      const nested = cleanEmptyValues(v);
      if (nested && Object.keys(nested).length > 0) res[k] = nested;
    } else {
      res[k] = v;
    }
  }
  return Object.keys(res).length > 0 ? res : undefined;
}

/**
 * Creates an ultra-lean compressed prescription payload for Supabase cloud storage.
 * Eliminates duplicate profiles, redundant UI states, and empty placeholders,
 * reducing payload size by ~40-60% while preserving 100% full prescription fidelity.
 */
export function slimPrescriptionPayload(record, doctorPhone = null) {
  if (!record) return null;
  const cleanPhone = doctorPhone || record.doctorPhone || record.doctor?.phone || null;

  const doc = record.doctor || record.doctorProfile || {};
  const cleanDoc = {
    // CamelCase fields (PrescriptionPreview expects: name, degrees, specialty, workplace, bmdcReg, phone, chamberName, chamberAddress, visitingHours, serialPhone, emergencyNote)
    name: doc.name || doc.full_name || '',
    degrees: doc.degrees || '',
    specialty: doc.specialty || '',
    workplace: doc.workplace || doc.designation || '',
    bmdcReg: doc.bmdcReg || doc.bmdc_reg || doc.bmdc_reg_no || '',
    phone: doc.phone || cleanPhone || '',
    chamberName: doc.chamberName || doc.chamber_name || '',
    chamberAddress: doc.chamberAddress || doc.chamber_address || doc.address || '',
    visitingHours: doc.visitingHours || doc.visiting_hours || '',
    serialPhone: doc.serialPhone || doc.appointmentPhone || doc.serial_phone || doc.appointment_phone || '',
    emergencyNote: doc.emergencyNote || doc.emergency_note || '',

    // Also preserve snake_case aliases for backwards compatibility with any older viewers/admin panels
    full_name: doc.full_name || doc.name || '',
    bmdc_reg_no: doc.bmdc_reg_no || doc.bmdcReg || doc.bmdc_reg || '',
    chamber_name: doc.chamber_name || doc.chamberName || '',
    address: doc.address || doc.chamberAddress || doc.chamber_address || '',
    visiting_hours: doc.visiting_hours || doc.visitingHours || '',
    show_qr: doc.show_qr !== undefined ? doc.show_qr : (record.show_qr !== undefined ? record.show_qr : true),
    has_watermark: doc.has_watermark !== undefined ? doc.has_watermark : (record.has_watermark !== undefined ? record.has_watermark : false),
    plan: doc.plan || record.plan || 'enterprise'
  };

  const patient = record.patient || {};
  const cleanPatient = {
    name: patient.name || '',
    age: patient.age || '',
    ageUnit: patient.ageUnit || 'Y',
    gender: patient.gender || '',
    phone: patient.phone || '',
    address: patient.address || '',
    weight: patient.weight || '',
    weightUnit: patient.weightUnit || 'kg',
    bp: patient.bp || '',
    // Visit fee / payment status must survive cloud sync, otherwise the
    // dashboard collection falls back to guessing from the appointment queue.
    visitFee: patient.visitFee ?? record.visitFee ?? '',
    paymentStatus: patient.paymentStatus || record.paymentStatus || '',
    rxId: patient.rxId || record.rxId || ''
  };

  const cleanMedicines = (record.medicines || []).map(m => ({
    type: m.type || 'Tab',
    brandName: m.brandName || '',
    genericName: m.genericName || '',
    strength: m.strength || '',
    dosage: m.dosage || '',
    duration: m.duration || '',
    instruction: m.instruction || ''
  }));

  const slim = {
    id: String(record.id),
    date: record.date || new Date().toISOString().split('T')[0],
    doctorPhone: cleanPhone,
    patient: cleanPatient,
    doctor: cleanDoc,
    complaints: record.complaints || [],
    pastHistory: record.pastHistory || [],
    vitals: record.vitals || {},
    diagnosis: record.diagnosis || '',
    investigations: record.investigations || [],
    medicines: cleanMedicines,
    adviceList: record.adviceList || record.advice || [],
    advice: record.advice || record.adviceList || [],
    specialNotes: record.specialNotes || record.specialNote || '',
    specialNote: record.specialNote || record.specialNotes || '',
    nextVisit: record.nextVisit || '',
    notes: record.notes || [],
    customSections: record.customSections || []
  };

  return cleanEmptyValues(slim) || slim;
}

/**
 * Fetch all prescriptions for the logged-in doctor from Supabase cloud
 * Separate account data by doctorPhone / doctorId
 */
export async function fetchPrescriptionsFromCloud(doctorPhone = null) {
  try {
    let query = supabase
      .from('prescriptions')
      .select('*')
      .order('date', { ascending: false });

    // SUPER-SAVE EGRESS: Filter at database level using JSON arrow query
    if (doctorPhone) {
      const cleanDoctorPhone = String(doctorPhone).trim().replace(/\s+/g, '');
      query = query.eq('full_data->>doctorPhone', cleanDoctorPhone);
    }

    // Limit initial sync load to save egress (recent 150 prescriptions)
    query = query.limit(150);

    const { data, error } = await query;

    if (error) {
      console.warn('Supabase fetch prescriptions error:', error);
      return null;
    }

    const allRecords = (data || [])
      // Appointment/serial fallback rows are dual-written into this table
      // (id "appt_<phone>_<date>_<id>", full_data has patientName but no
      // patient object). They are NOT prescriptions: including them made
      // history rows show "Unnamed Patient" and double-counted today's
      // patients and collection (serial + prescription for same patient).
      .filter(row => !String(row.id || '').startsWith('appt_') && row.full_data?.patient)
      .map(row => ({
        ...row.full_data,
        id: row.id,
        date: row.date || row.full_data?.date,
        diagnosis: row.diagnosis ?? row.full_data?.diagnosis,
        nextVisit: row.next_visit ?? row.full_data?.nextVisit,
        patient: {
          ...(row.full_data?.patient || {}),
          name: row.full_data?.patient?.name || row.patient_name || ''
        },
        timestamp: row.full_data?.timestamp || (row.created_at ? new Date(row.created_at).getTime() : undefined),
        syncedWithCloud: true
      }));

    return allRecords;
  } catch (err) {
    console.error('Failed to fetch prescriptions from Supabase:', err);
    return null;
  }
}

/**
 * Save / Upsert a single prescription to Supabase cloud
 * Tags record with doctor's phone/id to keep doctor data separate
 */
export async function savePrescriptionToCloud(record, doctorPhone = null) {
  if (!record || !record.id) return false;

  const cleanPhone = doctorPhone || record.doctorPhone || record.doctor?.phone || null;
  const slimData = slimPrescriptionPayload(record, cleanPhone);

  try {
    const payload = {
      id: String(record.id),
      date: record.date || new Date().toISOString().split('T')[0],
      rx_id: record.patient?.rxId || record.rxId || null,
      patient_name: record.patient?.name || null,
      patient_age: record.patient?.age ? `${record.patient.age} ${record.patient.ageUnit || 'Y'}` : null,
      patient_gender: record.patient?.gender || null,
      diagnosis: record.diagnosis || null,
      next_visit: record.nextVisit || null,
      full_data: slimData
    };

    const { error } = await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.warn('Supabase save prescription error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Failed to save prescription to Supabase:', err);
    return false;
  }
}

/**
 * Delete a prescription from Supabase cloud
 */
export async function deletePrescriptionFromCloud(recordId) {
  if (!recordId) return false;
  try {
    const { error } = await supabase
      .from('prescriptions')
      .delete()
      .eq('id', String(recordId));

    if (error) {
      console.warn('Supabase delete error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Failed to delete prescription from Supabase:', err);
    return false;
  }
}

// Local storage fallback key for doctor accounts
const LOCAL_USERS_KEY = 'amar_rx_registered_doctors';

export function getLocalUsers() {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export function saveLocalUsers(users) {
  try {
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  } catch (e) {}
}

// Valid columns in Supabase 'doctor_users' table (physical columns only)
const DB_USER_COLUMNS = new Set([
  'id',
  'phone',
  'full_name',
  'degrees',
  'specialty',
  'bmdc_reg',
  'password_hash',
  'status',
  'valid_until',
  'created_at'
]);

function filterDbUserFields(dataObj) {
  const clean = {};
  for (const [key, val] of Object.entries(dataObj || {})) {
    if (DB_USER_COLUMNS.has(key) && val !== undefined) {
      clean[key] = val;
    }
  }
  return clean;
}

// System doctor plan persistence (Cloud + LocalStorage)
const DOCTOR_PLANS_CACHE_KEY = 'amar_rx_doctor_plans_cache';

export function getLocalDoctorPlans() {
  try {
    const raw = localStorage.getItem(DOCTOR_PLANS_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

export function saveLocalDoctorPlans(plansMap) {
  try {
    localStorage.setItem(DOCTOR_PLANS_CACHE_KEY, JSON.stringify(plansMap));
  } catch (e) {}
}

export async function fetchDoctorPlansFromCloud() {
  const localMap = getLocalDoctorPlans();
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_plans')
      .maybeSingle();

    if (!error && data && data.full_data) {
      const merged = { ...localMap, ...data.full_data };
      saveLocalDoctorPlans(merged);
      return merged;
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_plans notice:', e);
  }
  return localMap;
}

export async function saveDoctorPlanToCloud(phone, planData) {
  if (!phone) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  
  // 1. Update local cache
  const localMap = getLocalDoctorPlans();
  localMap[cleanPhone] = { ...(localMap[cleanPhone] || {}), ...planData };
  saveLocalDoctorPlans(localMap);

  // 2. Update local registered doctors list
  const localUsers = getLocalUsers();
  const uIdx = localUsers.findIndex(u => u.phone === cleanPhone);
  if (uIdx >= 0) {
    localUsers[uIdx] = { ...localUsers[uIdx], ...planData };
    saveLocalUsers(localUsers);
  }

  // 3. Upsert to Supabase prescriptions row 'sys_doctor_plans'
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_plans')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const updatedCloudMap = {
      ...cloudMap,
      ...localMap,
      [cleanPhone]: {
        ...(cloudMap[cleanPhone] || {}),
        ...(localMap[cleanPhone] || {}),
        ...planData
      }
    };

    const payload = {
      id: 'sys_doctor_plans',
      date: new Date().toISOString().split('T')[0],
      full_data: updatedCloudMap
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
  } catch (err) {
    console.warn('saveDoctorPlanToCloud cloud sync notice:', err);
  }

  return true;
}

/**
 * Chamber Profiles Cloud Synchronization:
 * Saves and fetches doctors' multiple chamber profiles from Supabase cloud
 * so they persist across any browser, device, or cache clear.
 */
/**
 * Doctor Profile Settings Cloud Synchronization:
 * Saves and fetches doctor profile & credentials from Supabase cloud
 * so updates persist across logout/login and across devices.
 */
export async function fetchDoctorProfileFromCloud(phone) {
  if (!phone) return null;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_profiles')
      .maybeSingle();

    if (!error && data && data.full_data && data.full_data[cleanPhone]) {
      return data.full_data[cleanPhone];
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_profiles notice:', e);
  }
  return null;
}

export async function saveDoctorProfileToCloud(phone, profileData) {
  if (!phone || !profileData) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_profiles')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_profiles',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: profileData
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_profiles notice:', e);
    return false;
  }
}

export async function fetchChamberProfilesFromCloud(phone) {
  if (!phone) return null;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_chambers')
      .maybeSingle();

    if (!error && data && data.full_data && data.full_data[cleanPhone]) {
      return data.full_data[cleanPhone];
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_chambers notice:', e);
  }
  return null;
}

export async function saveChamberProfilesToCloud(phone, chambers) {
  if (!phone || !Array.isArray(chambers)) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_chambers')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_chambers',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: chambers
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_chambers notice:', e);
    return false;
  }
}

/**
 * Online Appointment On/Off Setting Cloud Synchronization:
 * One shared row `sys_doctor_appointment_settings` holding a map of
 * { [doctorPhone]: { enabled, notice } }. Default ON for doctors with
 * no entry. Kept out of the doctor profile so chamber switching (which
 * replaces the profile object) can never reset it.
 */
export async function fetchAppointmentSettingFromCloud(phone) {
  if (!phone) return normalizeAppointmentSetting(null);
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', APPOINTMENT_SETTINGS_ROW)
      .maybeSingle();

    if (!error && data && data.full_data) {
      return normalizeAppointmentSetting(data.full_data[cleanPhone]);
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_appointment_settings notice:', e);
  }
  return normalizeAppointmentSetting(null);
}

export async function saveAppointmentSettingToCloud(phone, setting) {
  if (!phone) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', APPOINTMENT_SETTINGS_ROW)
      .maybeSingle();
    if (error) return false;
    if (data && data.full_data && typeof data.full_data === 'object') {
      cloudMap = data.full_data;
    }

    const payload = {
      id: APPOINTMENT_SETTINGS_ROW,
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: {
          ...normalizeAppointmentSetting(setting),
          updatedAt: new Date().toISOString()
        }
      }
    };

    const { error: upsertError } = await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return !upsertError;
  } catch (e) {
    console.warn('Save sys_doctor_appointment_settings notice:', e);
    return false;
  }
}

/**
 * Fetch App Update & Bug Fix Notifications published by Admin
 */
export async function fetchAppUpdatesFromCloud() {
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_app_updates')
      .maybeSingle();

    if (!error && data && data.full_data && Array.isArray(data.full_data.updates)) {
      try {
        localStorage.setItem('amar_rx_app_updates', JSON.stringify(data.full_data.updates));
      } catch (e) {}
      return data.full_data.updates;
    }
  } catch (e) {
    console.warn('Fetch sys_app_updates notice:', e);
  }
  try {
    const cached = localStorage.getItem('amar_rx_app_updates');
    return cached ? JSON.parse(cached) : [];
  } catch (e) {
    return [];
  }
}

/**
 * Save / Publish App Update & Bug Fix Notifications from Admin Panel
 */
export async function saveAppUpdatesToCloud(updatesList) {
  if (!Array.isArray(updatesList)) return false;
  try {
    localStorage.setItem('amar_rx_app_updates', JSON.stringify(updatesList));
  } catch (e) {}
  try {
    const payload = {
      id: 'sys_app_updates',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        updates: updatesList
      }
    };
    const { error } = await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('amar_rx_updates_changed'));
    }
    return !error;
  } catch (e) {
    console.warn('Save sys_app_updates notice:', e);
    return false;
  }
}

/**
 * Landing-page "Our Doctors" Cloud Synchronization:
 * Saves and fetches the doctor list shown in the Our Doctors section of the
 * landing page (www.amarprescription.top /) so the admin can add/remove doctors
 * from the Admin Panel and the landing page updates without a code edit.
 * Same pattern as sys_plans_config / sys_app_updates: one shared row in the
 * `prescriptions` table, id 'sys_landing_doctors', with
 * full_data = { doctors: [...], categories: [...], updated_at: ... },
 * plus a localStorage cache (amar_rx_landing_doctors) as fallback when
 * offline / cloud is empty. `categories` holds the built-in three plus any
 * custom categories the admin added in the Admin Panel, so the landing
 * page filter can offer them too. Older rows without `categories` are read
 * as the built-in three.
 * fetchLandingDoctorsDataFromCloud returns { doctors, categories } or null
 * when no cloud row (or cache) exists yet — callers then fall back to
 * DEFAULT_LANDING_DOCTORS / LANDING_DOCTOR_CATEGORIES.
 * fetchLandingDoctorsFromCloud / saveLandingDoctorsToCloud are kept as
 * thin wrappers (doctors only) so older callers keep working.
 */
const LANDING_DOCTORS_ROW_ID = 'sys_landing_doctors';
const LANDING_DOCTORS_CACHE_KEY = 'amar_rx_landing_doctors';

// Categories are normalised in the data module; keep this file free of a
// circular import by normalising defensively here (built-ins + slug ids).
function normalizeLandingCategoriesLoose(list) {
  const builtin = [
    { id: 'child', label: 'Child Specialist', labelBn: 'শিশুরোগ বিশেষজ্ঞ' },
    { id: 'skin', label: 'Skin, Sexual & Allergy', labelBn: 'চর্ম, যৌন ও এলার্জি বিশেষজ্ঞ' },
    { id: 'surgery', label: 'Surgery & Cancer', labelBn: 'সার্জারি ও ক্যান্সার' },
  ];
  if (!Array.isArray(list) || list.length === 0) return builtin;
  const seen = new Set();
  const custom = [];
  for (const item of list) {
    const raw = item || {};
    const label = String(typeof raw === 'string' ? raw : raw.label || raw.id || '').trim();
    const id = String(typeof raw === 'string' ? raw : raw.id || label)
      .trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    if (!id || !label || seen.has(id) || builtin.some((b) => b.id === id)) continue;
    seen.add(id);
    custom.push({ id, label, labelBn: String((typeof raw === 'object' && raw.labelBn) || label).trim() || label });
  }
  return [...builtin, ...custom];
}

export async function fetchLandingDoctorsDataFromCloud() {
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', LANDING_DOCTORS_ROW_ID)
      .maybeSingle();

    if (!error && data && data.full_data && Array.isArray(data.full_data.doctors)) {
      try {
        localStorage.setItem(LANDING_DOCTORS_CACHE_KEY, JSON.stringify(data.full_data));
      } catch (e) {}
      return {
        doctors: data.full_data.doctors,
        categories: normalizeLandingCategoriesLoose(data.full_data.categories),
      };
    }
  } catch (e) {
    console.warn('Fetch sys_landing_doctors notice:', e);
  }
  try {
    const cached = localStorage.getItem(LANDING_DOCTORS_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed?.doctors)) {
        return {
          doctors: parsed.doctors,
          categories: normalizeLandingCategoriesLoose(parsed?.categories),
        };
      }
      if (Array.isArray(parsed)) {
        return { doctors: parsed, categories: normalizeLandingCategoriesLoose(undefined) };
      }
    }
  } catch (e) {}
  return null;
}

export async function fetchLandingDoctorsFromCloud() {
  const data = await fetchLandingDoctorsDataFromCloud();
  return data ? data.doctors : null;
}

export async function saveLandingDoctorsDataToCloud(doctorsList, categoriesList) {
  if (!Array.isArray(doctorsList)) return false;
  const fullData = {
    doctors: doctorsList,
    categories: normalizeLandingCategoriesLoose(categoriesList),
    updated_at: new Date().toISOString()
  };
  try {
    localStorage.setItem(LANDING_DOCTORS_CACHE_KEY, JSON.stringify(fullData));
  } catch (e) {}
  try {
    const payload = {
      id: LANDING_DOCTORS_ROW_ID,
      date: new Date().toISOString().split('T')[0],
      full_data: fullData
    };
    const { error } = await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('amar_rx_landing_doctors_changed'));
    }
    return !error;
  } catch (e) {
    console.warn('Save sys_landing_doctors notice:', e);
    return false;
  }
}

// Doctors-only wrapper kept for older callers. When categories are not
// passed, the categories already saved in the local cache are preserved
// (so a doctors-only save never wipes a custom category).
export async function saveLandingDoctorsToCloud(doctorsList, categoriesList) {
  let categories = categoriesList;
  if (!Array.isArray(categories)) {
    try {
      const cached = JSON.parse(localStorage.getItem(LANDING_DOCTORS_CACHE_KEY) || 'null');
      categories = cached?.categories;
    } catch (e) {}
  }
  return saveLandingDoctorsDataToCloud(doctorsList, categories);
}

/**
 * Landing-page "Pricing" cloud sync (Admin Panel → Pricing Plans).
 * Same pattern as the landing doctors: one shared row in the
 * `prescriptions` table, id 'sys_landing_pricing', with
 * full_data = { plans: [...], updated_at: ... }, plus a localStorage
 * cache (amar_rx_landing_pricing) as fallback when offline / cloud is
 * empty. This is LANDING-PAGE pricing only — it never touches the app's
 * doctor subscription plans (sys_plans_config).
 * fetchLandingPricingFromCloud returns a plan list or null when no cloud
 * row (or cache) exists yet — callers then fall back to
 * DEFAULT_LANDING_PRICING. An empty array is a real saved state (admin
 * removed all plans), so the landing page renders the section empty.
 */
const LANDING_PRICING_ROW_ID = 'sys_landing_pricing';
const LANDING_PRICING_CACHE_KEY = 'amar_rx_landing_pricing';

export async function fetchLandingPricingFromCloud() {
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', LANDING_PRICING_ROW_ID)
      .maybeSingle();

    if (!error && data && data.full_data && Array.isArray(data.full_data.plans)) {
      try {
        localStorage.setItem(LANDING_PRICING_CACHE_KEY, JSON.stringify(data.full_data));
      } catch (e) {}
      return data.full_data.plans;
    }
  } catch (e) {
    console.warn('Fetch sys_landing_pricing notice:', e);
  }
  try {
    const cached = localStorage.getItem(LANDING_PRICING_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      const list = Array.isArray(parsed) ? parsed : parsed?.plans;
      if (Array.isArray(list)) return list;
    }
  } catch (e) {}
  return null;
}

export async function saveLandingPricingToCloud(plansList) {
  if (!Array.isArray(plansList)) return false;
  const fullData = {
    plans: plansList,
    updated_at: new Date().toISOString()
  };
  try {
    localStorage.setItem(LANDING_PRICING_CACHE_KEY, JSON.stringify(fullData));
  } catch (e) {}
  try {
    const payload = {
      id: LANDING_PRICING_ROW_ID,
      date: new Date().toISOString().split('T')[0],
      full_data: fullData
    };
    const { error } = await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('amar_rx_landing_pricing_changed'));
    }
    return !error;
  } catch (e) {
    console.warn('Save sys_landing_pricing notice:', e);
    return false;
  }
}

/**
 * Medicine Custom Defaults Cloud Synchronization:
 * Saves and fetches per-doctor custom medicine defaults (e.g. Napa slots, dosage, unit, instruction, duration)
 * from Supabase cloud so defaults persist across logout/login and across devices.
 */
export async function fetchMedicineDefaultsFromCloud(phone) {
  if (!phone) return null;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_med_defaults')
      .maybeSingle();

    if (!error && data && data.full_data && data.full_data[cleanPhone]) {
      return data.full_data[cleanPhone];
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_med_defaults notice:', e);
  }
  return null;
}

export async function saveMedicineDefaultsToCloud(phone, medDefaults) {
  if (!phone || typeof medDefaults !== 'object') return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_med_defaults')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_med_defaults',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: medDefaults
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_med_defaults notice:', e);
    return false;
  }
}

/**
 * Doctor Custom Drugs Cloud Synchronization:
 * Saves and fetches per-doctor custom medicine additions from Supabase cloud
 * so doctor-added medicines persist across devices and re-logins on the doctor's ID only.
 */
export async function fetchDoctorCustomDrugsFromCloud(phone) {
  if (!phone) return [];
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_custom_drugs')
      .maybeSingle();

    if (!error && data?.full_data && data.full_data[cleanPhone]) {
      return Array.isArray(data.full_data[cleanPhone]) ? data.full_data[cleanPhone] : [];
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_custom_drugs notice:', e);
  }
  return [];
}

export async function saveDoctorCustomDrugsToCloud(phone, customDrugs) {
  if (!phone || !Array.isArray(customDrugs)) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_custom_drugs')
        .maybeSingle();
      if (data?.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_custom_drugs',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: customDrugs
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_custom_drugs notice:', e);
    return false;
  }
}

/**
 * Doctor Custom Presets Cloud Synchronization:
 * Saves and fetches per-doctor custom additions & deletions across:
 * - Medicine instructions chips
 * - Quick doses chips
 * - Units chips
 * - Injection/IV routes chips
 * - Saline flow rates chips
 * - Chief complaints custom items
 * - Past history custom items
 * - Diagnoses custom items
 * - Investigations custom items
 * - Advice custom items
 * from Supabase cloud so customizations persist across logout/login and across devices.
 */
export async function fetchDoctorPresetsFromCloud(phone) {
  if (!phone) return null;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_presets')
      .maybeSingle();

    if (!error && data && data.full_data && data.full_data[cleanPhone]) {
      return data.full_data[cleanPhone];
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_presets notice:', e);
  }
  return null;
}

export async function saveDoctorPresetsToCloud(phone, presets) {
  if (!phone || typeof presets !== 'object') return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_presets')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_presets',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: {
          ...(cloudMap[cleanPhone] || {}),
          ...presets
        }
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_presets notice:', e);
    return false;
  }
}

/**
 * Print & Pad Settings Cloud Synchronization:
 * Saves and fetches per-doctor print settings (printMode e.g. 'bw' vs 'color', showHeader,
 * headerHeightMm, pageCount, paperSize, scale) to Supabase cloud
 * so doctor pad/print preferences stay remembered across logins and devices.
 */
export async function fetchPrintSettingsFromCloud(phone) {
  if (!phone) return null;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_print_settings')
      .maybeSingle();

    if (!error && data && data.full_data && data.full_data[cleanPhone]) {
      return data.full_data[cleanPhone];
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_print_settings notice:', e);
  }
  return null;
}

export async function savePrintSettingsToCloud(phone, settings) {
  if (!phone || typeof settings !== 'object') return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_print_settings')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_print_settings',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: settings
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_print_settings notice:', e);
    return false;
  }
}

/**
 * Doctor Monotonic Prescription Usage Counter:
 * Tracks total prescriptions consumed/generated per doctor.
 * Once a new prescription is generated/saved, the count increases permanently (e.g. 500 -> 499 remaining).
 * Editing existing prescriptions or deleting them DOES NOT refund or decrement the counter.
 * Synchronized across devices via Supabase cloud row 'sys_doctor_usage'.
 */
export async function fetchDoctorUsageCountFromCloud(phone) {
  if (!phone) return null;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_usage')
      .maybeSingle();

    if (!error && data && data.full_data && data.full_data[cleanPhone] !== undefined) {
      return Number(data.full_data[cleanPhone]) || 0;
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_usage notice:', e);
  }
  return null;
}

export async function fetchAllDoctorUsageMapFromCloud() {
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_usage')
      .maybeSingle();

    if (!error && data && data.full_data) {
      return data.full_data;
    }
  } catch (e) {}
  return {};
}

export async function resetDoctorUsageCountInCloud(phone, newCount = 0) {
  if (!phone) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  const resetValue = Math.max(0, Number(newCount) || 0);

  // 1. Reset in local storage cache
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(`amar_rx_consumed_${cleanPhone}`, String(resetValue));
    } catch (e) {}
  }

  // 2. Persist to Supabase cloud row 'sys_doctor_usage'
  return saveDoctorUsageCountToCloud(cleanPhone, resetValue);
}

export async function saveDoctorUsageCountToCloud(phone, count) {
  if (!phone) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  const numCount = Number(count) || 0;
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_usage')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_usage',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: numCount
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_usage notice:', e);
    return false;
  }
}

/**
 * Global Plans Configuration Cloud Synchronization:
 * Saves and fetches pricing packages, limits (e.g. 900 Rx Limit), features, and contact info
 * so any edits in the Admin Panel sync across all doctor devices and instances immediately.
 */
export async function fetchPlansConfigFromCloud() {
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_plans_config')
      .maybeSingle();

    if (!error && data && data.full_data && typeof data.full_data === 'object') {
      return data.full_data;
    }
  } catch (e) {
    console.warn('Fetch sys_plans_config notice:', e);
  }
  return null;
}

// Merged permission sync: plans config + doctor plans in ONE gateway
// call (was two calls every 30s per open workspace). Returns
// { plansConfig, doctorPlans } with the same fallbacks as the
// individual fetchers above.
export async function fetchPlansSyncFromCloud() {
  const localMap = getLocalDoctorPlans();
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('id, full_data')
      .in('id', ['sys_plans_config', 'sys_doctor_plans']);
    if (!error && Array.isArray(data)) {
      const byId = {};
      for (const row of data) if (row?.id) byId[row.id] = row.full_data;
      const plansConfig =
        byId.sys_plans_config && typeof byId.sys_plans_config === 'object'
          ? byId.sys_plans_config
          : null;
      let doctorPlans = localMap;
      if (byId.sys_doctor_plans && typeof byId.sys_doctor_plans === 'object') {
        doctorPlans = { ...localMap, ...byId.sys_doctor_plans };
        saveLocalDoctorPlans(doctorPlans);
      }
      return { plansConfig, doctorPlans };
    }
  } catch (e) {
    console.warn('Fetch plans sync notice:', e);
  }
  return { plansConfig: null, doctorPlans: localMap };
}

export async function savePlansConfigToCloud(config) {
  if (!config || typeof config !== 'object') return false;
  try {
    const payload = {
      id: 'sys_plans_config',
      date: new Date().toISOString().split('T')[0],
      full_data: config
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_plans_config notice:', e);
    return false;
  }
}

/**
 * Custom Prescription Templates Cloud Synchronization:
 * Saves and fetches per-doctor custom templates (title, complaints, diagnosis, vitals, medicines, advice, etc.)
 * from Supabase cloud so created templates persist across logout/login and across any device.
 */
export async function fetchCustomTemplatesFromCloud(phone) {
  if (!phone) return null;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('full_data')
      .eq('id', 'sys_doctor_templates')
      .maybeSingle();

    if (!error && data && data.full_data && data.full_data[cleanPhone]) {
      return data.full_data[cleanPhone];
    }
  } catch (e) {
    console.warn('Fetch sys_doctor_templates notice:', e);
  }
  return null;
}

export async function saveCustomTemplatesToCloud(phone, templates) {
  if (!phone || !Array.isArray(templates)) return false;
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');
  try {
    let cloudMap = {};
    try {
      const { data } = await supabase
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_doctor_templates')
        .maybeSingle();
      if (data && data.full_data) {
        cloudMap = data.full_data;
      }
    } catch (e) {}

    const payload = {
      id: 'sys_doctor_templates',
      date: new Date().toISOString().split('T')[0],
      full_data: {
        ...cloudMap,
        [cleanPhone]: templates
      }
    };

    await supabase
      .from('prescriptions')
      .upsert(payload, { onConflict: 'id' });
    return true;
  } catch (e) {
    console.warn('Save sys_doctor_templates notice:', e);
    return false;
  }
}

/**
 * Register Doctor (Supabase + Local fallback)
 */
export async function registerDoctorOnline({ fullName, phone, password, degrees = '', specialty = '', bmdcReg = '' }) {
  if (!phone || !password) {
    return { success: false, error: 'ফোন নম্বর এবং পাসওয়ার্ড আবশ্যক।' };
  }

  const cleanPhone = phone.trim().replace(/\s+/g, '');
  const userId = 'doc_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

  // Default validity: 30 days from creation
  const defaultValidUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const payload = {
    id: userId,
    phone: cleanPhone,
    full_name: fullName ? fullName.trim() : 'Dr. User',
    degrees: degrees.trim(),
    specialty: specialty.trim(),
    bmdc_reg: bmdcReg.trim(),
    password_hash: password,
    status: 'pending', // 'pending' | 'approved' | 'rejected' | 'suspended'
    plan: 'free',
    has_watermark: true,
    show_qr: false,
    valid_until: defaultValidUntil,
    created_at: new Date().toISOString()
  };

  // 1. Check if phone already registered in cloud
  try {
    const { data: existingUser, error: checkErr } = await supabase
      .from('doctor_users')
      .select('phone')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (existingUser && existingUser.phone) {
      return { success: false, error: 'এই ফোন নম্বর দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা হয়েছে।' };
    }
  } catch (e) {
    console.warn('Pre-registration phone check warning:', e);
  }

  // 2. Insert into Supabase cloud table (Required for Admin to see the user)
  let supabaseSuccess = false;
  let supabaseErrorMsg = '';
  try {
    const dbPayload = filterDbUserFields(payload);
    const { data, error } = await supabase
      .from('doctor_users')
      .insert([dbPayload])
      .select();

    if (!error && data && data.length > 0) {
      supabaseSuccess = true;
    } else if (error) {
      if (error.code === '23505' || error.message?.includes('duplicate') || error.message?.includes('unique')) {
        return { success: false, error: 'এই ফোন নম্বর দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা হয়েছে।' };
      }
      console.error('Supabase registration insert error:', error);
      supabaseErrorMsg = error.message || 'ক্লাউড ডাটাবেজে সংরক্ষণ করা সম্ভব হয়নি।';
    }
  } catch (e) {
    console.error('Supabase registration exception:', e);
    supabaseErrorMsg = e.message || 'নেটওয়ার্ক বা সার্ভার সমস্যা।';
  }

  // If cloud insert failed, do NOT falsely report success to the registrant!
  if (!supabaseSuccess) {
    return {
      success: false,
      error: `রেজিস্ট্রেশন সার্ভারে পাঠাতে ব্যর্থ হয়েছে (${supabaseErrorMsg})। অনুগ্রহ করে ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।`
    };
  }

  // 3. Persist to registrant local mirror
  const localList = getLocalUsers();
  const existingLocal = localList.find(u => u.phone === cleanPhone);
  if (!existingLocal) {
    localList.unshift(payload);
    saveLocalUsers(localList);
  }

  return { 
    success: true, 
    data: payload,
    syncedCloud: true
  };
}

/**
 * Login Doctor (Checks Supabase, fallback to localStorage)
 */
export async function loginDoctorOnline(phone, password) {
  if (!phone || !password) {
    return { success: false, error: 'ফোন নম্বর এবং পাসওয়ার্ড প্রদান করুন।' };
  }

  const cleanPhone = phone.trim().replace(/\s+/g, '');
  const isPhoneAdmin = (cleanPhone === '01780960370' || cleanPhone === 'admin');

  // 0. Dedicated Master Admin Authentication & Protection
  if (isPhoneAdmin) {
    const lockout = checkAdminLockout();
    if (lockout.locked) {
      return { 
        success: false, 
        error: `নিরাপত্তার স্বার্থে অতিরিক্ত ভুল চেষ্টার কারণে এডমিন লগইন সাময়িকভাবে লক করা হয়েছে। অনুগ্রহ করে ${lockout.remainingMinutes} মিনিট পর আবার চেষ্টা করুন।` 
      };
    }

    const serverAdmin = await serverAuth('/api/auth/admin-login', { phone: cleanPhone, password });
    if (serverAdmin?.success && serverAdmin.token) {
      setAuthToken('admin', serverAdmin.token);
      return { success: true, isAdmin: true, doctor: serverAdmin.doctor };
    }
    const isAdminValid = await isMasterAdmin(phone, password);
    if (isAdminValid) {
      return {
        success: true,
        isAdmin: true,
        doctor: {
          id: 'admin_master',
          full_name: 'System Super Admin',
          phone: cleanPhone === 'admin' ? '01780960370' : cleanPhone,
          role: 'admin',
          specialty: 'System Administrator'
        }
      };
    } else {
      return {
        success: false,
        error: 'ভুল এডমিন পাসওয়ার্ড! অনুগ্রহ করে সঠিক পাসওয়ার্ড দিন।'
      };
    }
  }

  // 1a. Phase B server auth (token + transparent hash upgrade). On any
  // failure fall through to the legacy check below — same password either way.
  const serverLogin = await serverAuth('/api/auth/login', { phone: cleanPhone, password, remember: true });
  if (serverLogin?.success && serverLogin.isTeam && serverLogin.token) {
    setAuthToken('team', serverLogin.token);
    return { success: true, isAdmin: true, isTeam: true, doctor: serverLogin.doctor };
  }
  if (serverLogin?.isDisabled) {
    return { success: false, error: 'Your team account is disabled. Please contact the main admin.' };
  }
  if (serverLogin?.success && serverLogin.token && serverLogin.doctor) {
    setAuthToken('doctor', serverLogin.token);
    const plansMap = await fetchDoctorPlansFromCloud();
    const planInfo = plansMap[cleanPhone] || {};
    return {
      success: true,
      doctor: {
        ...serverLogin.doctor,
        plan: planInfo.plan || serverLogin.doctor.plan || 'free',
        has_watermark: planInfo.has_watermark !== undefined ? planInfo.has_watermark : serverLogin.doctor.has_watermark,
        show_footer: planInfo.show_footer !== undefined ? planInfo.show_footer : serverLogin.doctor.show_footer,
        show_qr: planInfo.show_qr !== undefined ? planInfo.show_qr : serverLogin.doctor.show_qr,
        can_switch_chambers: planInfo.can_switch_chambers !== undefined ? planInfo.can_switch_chambers : serverLogin.doctor.can_switch_chambers,
        custom_rx_limit: planInfo.custom_rx_limit !== undefined ? planInfo.custom_rx_limit : serverLogin.doctor.custom_rx_limit
      }
    };
  }
  if (serverLogin && serverLogin.success === false && (serverLogin.isPending || serverLogin.isRejected || serverLogin.isSuspended || serverLogin.isExpired)) {
    // Password was correct server-side; account state blocks login.
    if (serverLogin.isPending) return { success: false, isPending: true, doctor: serverLogin.doctor, error: 'আপনার অ্যাকাউন্টটি এডমিন অনুমোদনের অপেক্ষায় রয়েছে (Pending for Admin Approval)। অনুমোদন পাওয়ার পর প্রবেশ করতে পারবেন।' };
    if (serverLogin.isRejected) return { success: false, isRejected: true, error: 'আপনার আবেদনটি বাতিল করা হয়েছে। বিস্তারিত জানতে এডমিনের সাথে যোগাযোগ করুন।' };
    if (serverLogin.isSuspended) return { success: false, error: 'আপনার অ্যাকাউন্টের কার্যকারিতা সাময়িকভাবে স্থগিত করা হয়েছে। অনুগ্রহ করে এডমিনের সাথে যোগাযোগ করুন।' };
    return { success: false, error: `আপনার অ্যাকাউন্টের মেয়াদের তারিখ (${serverLogin.validUntil}) শেষ হয়েছে। মেয়াদ নবায়ন করতে এডমিনের সাথে যোগাযোগ করুন।` };
  }

  // 1. Try Supabase cloud first (legacy dual-mode fallback)
  try {
    const { data, error } = await supabase
      .from('doctor_users')
      .select('*')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (!error && data) {
      if (data.password_hash !== password) {
        return { success: false, error: 'ভুল পাসওয়ার্ড! অনুগ্রহ করে আবার চেষ্টা করুন।' };
      }

      if (data.status === 'pending') {
        return { 
          success: false, 
          isPending: true, 
          doctor: data,
          error: 'আপনার অ্যাকাউন্টটি এডমিন অনুমোদনের অপেক্ষায় রয়েছে (Pending for Admin Approval)। অনুমোদন পাওয়ার পর প্রবেশ করতে পারবেন।' 
        };
      }

      if (data.status === 'rejected') {
        return { 
          success: false, 
          isRejected: true,
          error: 'আপনার আবেদনটি বাতিল করা হয়েছে। বিস্তারিত জানতে এডমিনের সাথে যোগাযোগ করুন।' 
        };
      }

      if (data.status === 'suspended') {
        return { 
          success: false, 
          error: 'আপনার অ্যাকাউন্টের কার্যকারিতা সাময়িকভাবে স্থগিত করা হয়েছে। অনুগ্রহ করে এডমিনের সাথে যোগাযোগ করুন।' 
        };
      }

      // Check validity date
      if (data.valid_until) {
        const todayStr = new Date().toISOString().split('T')[0];
        if (data.valid_until < todayStr) {
          return {
            success: false,
            error: `আপনার অ্যাকাউন্টের মেয়াদের তারিখ (${data.valid_until}) শেষ হয়েছে। মেয়াদ নবায়ন করতে এডমিনের সাথে যোগাযোগ করুন।`
          };
        }
      }

      // Attach plan & feature permissions from plans map
      const plansMap = await fetchDoctorPlansFromCloud();
      const planInfo = plansMap[cleanPhone] || {};
      const enrichedDoctor = {
        ...data,
        plan: planInfo.plan || 'free',
        has_watermark: planInfo.has_watermark !== undefined ? planInfo.has_watermark : true,
        show_footer: planInfo.show_footer !== undefined ? planInfo.show_footer : true,
        show_qr: planInfo.show_qr !== undefined ? planInfo.show_qr : false,
        can_switch_chambers: planInfo.can_switch_chambers !== undefined ? planInfo.can_switch_chambers : undefined,
        custom_rx_limit: planInfo.custom_rx_limit !== undefined ? planInfo.custom_rx_limit : undefined
      };

      return { success: true, doctor: enrichedDoctor };
    }
  } catch (err) {}

  // 2. Fallback to LocalStorage users
  const localList = getLocalUsers();
  const user = localList.find(u => u.phone === cleanPhone);

  if (!user) {
    return { success: false, error: 'এই ফোন নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে রেজিস্টার করুন।' };
  }

  if (user.password_hash !== password) {
    return { success: false, error: 'ভুল পাসওয়ার্ড! অনুগ্রহ করে আবার চেষ্টা করুন।' };
  }

  if (user.status === 'pending') {
    return { 
      success: false, 
      isPending: true, 
      doctor: user,
      error: 'আপনার অ্যাকাউন্টটি এডমিন অনুমোদনের অপেক্ষায় রয়েছে (Pending for Admin Approval)। অনুমোদন পাওয়ার পর প্রবেশ করতে পারবেন।' 
    };
  }

  if (user.status === 'rejected') {
    return { 
      success: false, 
      isRejected: true,
      error: 'আপনার আবেদনটি বাতিল করা হয়েছে।' 
    };
  }

  if (user.status === 'suspended') {
    return { 
      success: false, 
      error: 'আপনার অ্যাকাউন্টের কার্যকারিতা সাময়িকভাবে স্থগিত করা হয়েছে।' 
    };
  }

  // Check validity date
  if (user.valid_until) {
    const todayStr = new Date().toISOString().split('T')[0];
    if (user.valid_until < todayStr) {
      return {
        success: false,
        error: `আপনার অ্যাকাউন্টের মেয়াদের তারিখ (${user.valid_until}) শেষ হয়েছে। মেয়াদ নবায়ন করতে এডমিনের সাথে যোগাযোগ করুন।`
      };
    }
  }

  const plansMap = getLocalDoctorPlans();
  const planInfo = plansMap[cleanPhone] || {};
  const enrichedUser = {
    ...user,
    plan: planInfo.plan || user.plan || 'free',
    has_watermark: planInfo.has_watermark !== undefined ? planInfo.has_watermark : (user.has_watermark !== undefined ? user.has_watermark : true),
    show_footer: planInfo.show_footer !== undefined ? planInfo.show_footer : (user.show_footer !== undefined ? user.show_footer : true),
    show_qr: planInfo.show_qr !== undefined ? planInfo.show_qr : (user.show_qr !== undefined ? user.show_qr : false),
    can_switch_chambers: planInfo.can_switch_chambers !== undefined ? planInfo.can_switch_chambers : user.can_switch_chambers,
    custom_rx_limit: planInfo.custom_rx_limit !== undefined ? planInfo.custom_rx_limit : user.custom_rx_limit
  };

  return { success: true, doctor: enrichedUser };
}

/**
 * Admin Panel Functions:
 * Fetch all doctors, Update doctor information (name, degree, specialty, bmdc, password, etc),
 * Watermark control, Validity time setting, Status changes, and Delete
 */
export async function adminFetchAllUsers() {
  let cloudUsers = [];
  try {
    const { data, error } = await supabase
      .from('doctor_users')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      cloudUsers = data;
    }
  } catch (e) {}

  const plansMap = await fetchDoctorPlansFromCloud();
  const localUsers = getLocalUsers();
  // Chamber/workplace fields live on the pad profile + main chamber
  // (sys_doctor_profiles / sys_doctor_chambers), not on doctor_users.
  // Load both maps so the admin list/edit form shows the doctor's real
  // current values instead of blanks/stale local mirrors.
  let profilesMap = {};
  let chambersMap = {};
  try {
    const [profilesRes, chambersRes] = await Promise.all([
      supabase.from('prescriptions').select('full_data').eq('id', 'sys_doctor_profiles').maybeSingle(),
      supabase.from('prescriptions').select('full_data').eq('id', 'sys_doctor_chambers').maybeSingle()
    ]);
    if (profilesRes?.data?.full_data) profilesMap = profilesRes.data.full_data;
    if (chambersRes?.data?.full_data) chambersMap = chambersRes.data.full_data;
  } catch (e) {}

  const userMap = new Map();

  // 1. Add all cloud users with plan enrichment
  cloudUsers.forEach(u => {
    const phone = u.phone;
    const planInfo = plansMap[phone] || {};
    userMap.set(phone, {
      ...u,
      plan: planInfo.plan || 'free',
      has_watermark: planInfo.has_watermark !== undefined ? planInfo.has_watermark : true,
      show_footer: planInfo.show_footer !== undefined ? planInfo.show_footer : true,
      show_qr: planInfo.show_qr !== undefined ? planInfo.show_qr : false,
      can_switch_chambers: planInfo.can_switch_chambers !== undefined ? planInfo.can_switch_chambers : undefined,
      custom_rx_limit: planInfo.custom_rx_limit !== undefined ? planInfo.custom_rx_limit : u.custom_rx_limit
    });
  });

  // 2. Merge local users (preserving custom local properties)
  localUsers.forEach(u => {
    const phone = u.phone;
    const planInfo = plansMap[phone] || {};
    if (userMap.has(phone)) {
      const existing = userMap.get(phone);
      userMap.set(phone, {
        ...u,
        ...existing,
        plan: planInfo.plan || u.plan || existing.plan || 'free',
        has_watermark: planInfo.has_watermark !== undefined 
          ? planInfo.has_watermark 
          : (u.has_watermark !== undefined ? u.has_watermark : existing.has_watermark),
        show_footer: planInfo.show_footer !== undefined 
          ? planInfo.show_footer 
          : (u.show_footer !== undefined ? u.show_footer : (existing.show_footer !== undefined ? existing.show_footer : true)),
        show_qr: planInfo.show_qr !== undefined 
          ? planInfo.show_qr 
          : (u.show_qr !== undefined ? u.show_qr : existing.show_qr),
        can_switch_chambers: planInfo.can_switch_chambers !== undefined
          ? planInfo.can_switch_chambers
          : (u.can_switch_chambers !== undefined ? u.can_switch_chambers : existing.can_switch_chambers),
        custom_rx_limit: planInfo.custom_rx_limit !== undefined
          ? planInfo.custom_rx_limit
          : (u.custom_rx_limit !== undefined ? u.custom_rx_limit : existing.custom_rx_limit)
      });
    } else {
      userMap.set(phone, {
        ...u,
        plan: planInfo.plan || u.plan || 'free',
        has_watermark: planInfo.has_watermark !== undefined 
          ? planInfo.has_watermark 
          : (u.has_watermark !== undefined ? u.has_watermark : true),
        show_footer: planInfo.show_footer !== undefined 
          ? planInfo.show_footer 
          : (u.show_footer !== undefined ? u.show_footer : true),
        show_qr: planInfo.show_qr !== undefined 
          ? planInfo.show_qr 
          : (u.show_qr !== undefined ? u.show_qr : false),
        can_switch_chambers: planInfo.can_switch_chambers !== undefined
          ? planInfo.can_switch_chambers
          : u.can_switch_chambers,
        custom_rx_limit: planInfo.custom_rx_limit !== undefined
          ? planInfo.custom_rx_limit
          : u.custom_rx_limit
      });
    }
  });

  return Array.from(userMap.values()).map((u) => {
    const key = String(u.phone || '').trim().replace(/\s+/g, '');
    return enrichUserWithProfile(u, profilesMap[key], chambersMap[key]);
  });
}

export async function adminUpdateUserFullDetails(userId, phone, updatedFields, existingUser = null) {
  const cleanPhone = String(phone).trim().replace(/\s+/g, '');

  // 1. Update in localStorage
  const localList = getLocalUsers();
  const idx = localList.findIndex(u => u.id === userId || u.phone === cleanPhone);
  if (idx >= 0) {
    localList[idx] = { ...localList[idx], ...updatedFields };
    saveLocalUsers(localList);
  }

  // 2. If plan or feature toggles are updated, save to cloud & local plan mapping
  if (updatedFields.plan !== undefined || updatedFields.has_watermark !== undefined || updatedFields.show_qr !== undefined || updatedFields.show_footer !== undefined || updatedFields.custom_rx_limit !== undefined || updatedFields.can_switch_chambers !== undefined) {
    const planData = {};
    if (updatedFields.plan !== undefined) planData.plan = updatedFields.plan;
    if (updatedFields.has_watermark !== undefined) planData.has_watermark = updatedFields.has_watermark;
    if (updatedFields.show_footer !== undefined) planData.show_footer = updatedFields.show_footer;
    if (updatedFields.show_qr !== undefined) planData.show_qr = updatedFields.show_qr;
    if (updatedFields.valid_until !== undefined) planData.valid_until = updatedFields.valid_until;
    if (updatedFields.custom_rx_limit !== undefined) planData.custom_rx_limit = updatedFields.custom_rx_limit;
    if (updatedFields.can_switch_chambers !== undefined) planData.can_switch_chambers = updatedFields.can_switch_chambers;
    
    await saveDoctorPlanToCloud(cleanPhone, planData);
  }

  // 3. Update in Supabase cloud (only passing physical columns that exist in schema)
  try {
    const dbFields = filterDbUserFields(updatedFields);
    if (Object.keys(dbFields).length > 0) {
      const { error } = await supabase
        .from('doctor_users')
        .update(dbFields)
        .eq('phone', cleanPhone);
      
      if (error) {
        console.error('Supabase admin update error:', error);
      }
    }
  } catch (e) {
    console.error('Supabase admin update exception:', e);
  }

  // 4. Doctor-side sync: the workspace pad reads sys_doctor_profiles +
  // sys_doctor_chambers (they override the account on login), and
  // workplace/chamber fields are not doctor_users columns at all.
  // Mirror profile fields there (identity -> every chamber, chamber
  // fields -> main chamber) plus the matched landing doctor, so an
  // admin edit is what the doctor/patient actually sees. Best-effort:
  // a sync failure never undoes the account save above.
  if (hasAdminProfileFields(updatedFields, existingUser)) {
    try {
      const [cloudProfile, cloudChambers] = await Promise.all([
        fetchDoctorProfileFromCloud(cleanPhone),
        fetchChamberProfilesFromCloud(cleanPhone)
      ]);
      await Promise.all([
        saveDoctorProfileToCloud(
          cleanPhone,
          mergeAdminIntoProfile(cloudProfile, updatedFields, existingUser, cleanPhone)
        ),
        saveChamberProfilesToCloud(
          cleanPhone,
          mergeAdminIntoChambers(cloudChambers, updatedFields, existingUser, cleanPhone)
        )
      ]);
    } catch (e) {
      console.warn('Admin edit doctor-profile sync notice:', e);
    }
    try {
      const landing = await fetchLandingDoctorsDataFromCloud();
      if (landing?.doctors?.length) {
        const merged = mergeAdminIntoLandingDoctors(
          landing.doctors, updatedFields, existingUser, cleanPhone
        );
        if (merged.changed) {
          await saveLandingDoctorsDataToCloud(merged.doctors, landing.categories);
        }
      }
    } catch (e) {
      console.warn('Admin edit landing sync notice:', e);
    }
  }

  return true;
}

export async function adminUpdateUserStatus(userId, phone, newStatus, newValidUntil = null, hasWatermark = null, showQr = null, plan = null) {
  const updateData = { status: newStatus };
  if (newValidUntil) updateData.valid_until = newValidUntil;
  if (hasWatermark !== null) updateData.has_watermark = hasWatermark;
  if (showQr !== null) updateData.show_qr = showQr;
  if (plan !== null) updateData.plan = plan;

  return adminUpdateUserFullDetails(userId, phone, updateData);
}

export async function updateUserPassword(phone, currentPassword, newPassword) {
  if (!phone || !currentPassword || !newPassword) {
    return { success: false, error: 'সবগুলো ঘর পূরণ করুন।' };
  }
  if (newPassword.length < 8) {
    return { success: false, error: 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' };
  }

  const cleanPhone = phone.trim().replace(/\s+/g, '');

  // 0. Phase B server change (stores scrypt hash). Fall back to legacy.
  const serverChange = await serverAuth('/api/auth/change-password', {
    phone: cleanPhone,
    currentPassword,
    newPassword
  });
  if (serverChange?.success) {
    const localList = getLocalUsers();
    const idx = localList.findIndex(u => u.phone === cleanPhone);
    if (idx >= 0) {
      localList[idx].password_hash = newPassword;
      saveLocalUsers(localList);
    }
    return { success: true };
  }

  // 1. Verify in Supabase or local
  try {
    const { data, error } = await supabase
      .from('doctor_users')
      .select('*')
      .eq('phone', cleanPhone)
      .maybeSingle();

    if (!error && data) {
      if (data.password_hash !== currentPassword) {
        return { success: false, error: 'বর্তমান পাসওয়ার্ডটি সঠিক নয়।' };
      }

      const { error: updateErr } = await supabase
        .from('doctor_users')
        .update({ password_hash: newPassword })
        .eq('phone', cleanPhone);

      if (updateErr) {
        return { success: false, error: updateErr.message || 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।' };
      }
    }
  } catch (e) {}

  // 2. Also update local storage users mirror
  const localList = getLocalUsers();
  const idx = localList.findIndex(u => u.phone === cleanPhone);
  if (idx >= 0) {
    if (localList[idx].password_hash !== currentPassword) {
      return { success: false, error: 'বর্তমান পাসওয়ার্ডটি সঠিক নয়।' };
    }
    localList[idx].password_hash = newPassword;
    saveLocalUsers(localList);
  }

  return { success: true };
}

export async function adminDeleteUser(userId, phone) {
  const cleanPhone = String(phone || '').trim().replace(/\s+/g, '');

  // 1. Delete user from localStorage
  const localList = getLocalUsers().filter(u => u.id !== userId && u.phone !== cleanPhone);
  saveLocalUsers(localList);

  // Clean local prescription cache & chamber profiles for this doctor
  try {
    localStorage.removeItem(`amar_rx_records_${cleanPhone}`);
    localStorage.removeItem(`amar_rx_chambers_${cleanPhone}`);
    localStorage.removeItem(`amar_rx_active_chamber_${cleanPhone}`);
  } catch (e) {}

  // 2. Delete user account from Supabase 'doctor_users' table
  try {
    await supabase
      .from('doctor_users')
      .delete()
      .or(`phone.eq.${cleanPhone},id.eq.${userId}`);
  } catch (e) {
    console.warn('Supabase delete user account notice:', e);
  }

  // 3. Delete ALL prescriptions created by this doctor from Supabase 'prescriptions' table
  // Protecting system rows (sys_*)
  try {
    await supabase
      .from('prescriptions')
      .delete()
      .not('id', 'like', 'sys_%')
      .eq('full_data->>doctorPhone', cleanPhone);
  } catch (e) {
    console.warn('Supabase delete user prescriptions notice:', e);
  }

  // 4. Remove doctor's plan and custom chamber settings from cloud system rows if present
  try {
    const plansMap = await fetchDoctorPlansFromCloud();
    if (plansMap[cleanPhone]) {
      delete plansMap[cleanPhone];
      await saveDoctorPlansToCloud(plansMap);
    }
  } catch (e) {}

  return true;
}

/**
 * Admin: Directly create a new doctor user from Admin Panel
 */
export async function adminCreateUser({ fullName, phone, password, degrees = '', specialty = '', bmdcReg = '', status = 'approved', validityDays = 30, plan = 'free', withWatermark = true }) {
  if (!phone || !password) {
    return { success: false, error: 'ফোন নম্বর এবং পাসওয়ার্ড আবশ্যক।' };
  }

  const cleanPhone = phone.trim().replace(/\s+/g, '');
  const userId = 'doc_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  const validUntil = new Date(Date.now() + (Number(validityDays) || 30) * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const payload = {
    id: userId,
    phone: cleanPhone,
    full_name: (fullName || 'Dr. User').trim(),
    degrees: (degrees || '').trim(),
    specialty: (specialty || '').trim(),
    bmdc_reg: (bmdcReg || '').trim(),
    password_hash: password.trim(),
    status: status || 'approved',
    plan: plan || 'free',
    has_watermark: withWatermark !== false,
    show_qr: plan === 'enterprise',
    valid_until: validUntil,
    created_at: new Date().toISOString()
  };

  // 1. Try Supabase cloud insert
  try {
    const dbPayload = filterDbUserFields(payload);
    const { data, error } = await supabase
      .from('doctor_users')
      .insert([dbPayload])
      .select();

    if (error) {
      if (error.code === '23505' || error.message?.includes('duplicate') || error.message?.includes('unique')) {
        return { success: false, error: 'এই ফোন নম্বর দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা হয়েছে।' };
      }
      console.error('Supabase admin create error:', error);
    }
  } catch (e) {
    console.error('Supabase admin create exception:', e);
  }

  // 2. Persist in LocalStorage
  const localList = getLocalUsers();
  const existingIdx = localList.findIndex(u => u.phone === cleanPhone);
  if (existingIdx >= 0) {
    localList[existingIdx] = { ...localList[existingIdx], ...payload };
  } else {
    localList.unshift(payload);
  }
  saveLocalUsers(localList);

  return { success: true, data: payload };
}

/**
 * Admin: Fetch all prescriptions summary & per-doctor prescription counts
 * Returns:
 * - totalPrescriptions: total count
 * - prescriptionsByDoctor: map of doctorPhone -> count
 * - prescriptions: array of recent prescriptions with doctor & patient info
 */
export async function adminFetchPrescriptionsStats() {
  const counts = {};
  let totalCount = 0;
  let allPrescriptions = [];

  // 1. Fetch from Supabase
  try {
    const { data, error } = await supabase
      .from('prescriptions')
      .select('id, date, created_at, rx_id, patient_name, diagnosis, next_visit, full_data')
      .not('id', 'like', 'sys_%')
      .order('date', { ascending: false });

    if (!error && Array.isArray(data)) {
      data.forEach(item => {
        const phone = item.full_data?.doctorPhone || item.full_data?.doctor?.phone || 'unknown';
        const cleanPhone = String(phone).trim().replace(/\s+/g, '');
        counts[cleanPhone] = (counts[cleanPhone] || 0) + 1;
        totalCount++;
        allPrescriptions.push({
          id: item.id,
          date: item.date,
          createdAt: item.created_at,
          rxId: item.rx_id || item.full_data?.patient?.rxId || '—',
          patientName: item.patient_name || item.full_data?.patient?.name || 'Unknown Patient',
          diagnosis: item.diagnosis || item.full_data?.diagnosis || '',
          nextVisit: item.next_visit || item.full_data?.nextVisit || '',
          doctorPhone: cleanPhone,
          doctorName: item.full_data?.doctor?.full_name || item.full_data?.doctor?.name || '',
          medicinesCount: Array.isArray(item.full_data?.medicines) ? item.full_data.medicines.length : 0
        });
      });
    }
  } catch (e) {
    console.warn('Supabase adminFetchPrescriptionsStats notice:', e);
  }

  // 2. Also incorporate local cache if offline or local prescriptions exist
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('amar_rx_records_')) {
        const phone = key.replace('amar_rx_records_', '').trim();
        const raw = localStorage.getItem(key);
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            // If supabase had 0 for this phone, use local count
            if (!counts[phone]) {
              counts[phone] = list.length;
              totalCount += list.length;
            } else {
              counts[phone] = Math.max(counts[phone], list.length);
            }
          }
        }
      }
    }
  } catch (e) {}

  return {
    totalCount,
    countsByDoctor: counts,
    prescriptions: allPrescriptions
  };
}

/**
 * Helper to fetch all rows from a Supabase table using 1000-row pagination
 */
async function fetchAllRowsPaginated(tableName) {
  const allRows = [];
  const chunkSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .range(offset, offset + chunkSize - 1);

    if (error) {
      console.warn(`Backup skip/warning for ${tableName}:`, error.message);
      break;
    }
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < chunkSize) break;
    offset += chunkSize;
  }

  return allRows;
}

/**
 * Admin: Export 100% full Supabase database backup (all tables) as portable JSON
 */
export async function exportFullDatabaseBackup(onProgress = null) {
  const tableNames = [
    'doctor_users',
    'prescriptions',
    'appointments',
    'investigationchart',
    'Medicine_Database'
  ];

  const tables = {};
  for (let i = 0; i < tableNames.length; i++) {
    const tName = tableNames[i];
    if (onProgress) onProgress({ step: i + 1, total: tableNames.length, table: tName });
    tables[tName] = await fetchAllRowsPaginated(tName);
  }

  const systemRowsCount = (tables.prescriptions || []).filter(
    r => String(r.id || '').startsWith('sys_')
  ).length;

  return {
    backup_version: '2.0',
    app: 'Amar Prescription',
    exported_at: new Date().toISOString(),
    source_supabase_url: SUPABASE_URL,
    summary: {
      doctor_users: tables.doctor_users.length,
      prescriptions: tables.prescriptions.length - systemRowsCount,
      system_configs: systemRowsCount,
      appointments: tables.appointments.length,
      investigationchart: tables.investigationchart.length,
      Medicine_Database: tables.Medicine_Database.length
    },
    tables
  };
}

/**
 * Convert an array of Supabase row objects into RFC-4180 CSV (matching Supabase Table Editor CSV export)
 */
export function convertRowsToCsv(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) return '';

  const headerSet = new Set();
  rows.forEach(row => {
    if (row && typeof row === 'object') {
      Object.keys(row).forEach(k => headerSet.add(k));
    }
  });
  const headers = Array.from(headerSet);

  const escapeCsvCell = (val) => {
    if (val === null || val === undefined) return '';
    const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map(row => headers.map(h => escapeCsvCell(row?.[h])).join(','))
  ];

  // UTF-8 BOM ensures Bangla & Unicode text renders cleanly in Excel and Supabase CSV import
  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Admin: Export every Supabase table as exact CSV strings
 */
export async function exportAllTablesAsCsv() {
  const backup = await exportFullDatabaseBackup();
  const csvTables = {};

  Object.entries(backup.tables).forEach(([tableName, rows]) => {
    csvTables[tableName] = {
      count: rows.length,
      csv: convertRowsToCsv(rows)
    };
  });

  return {
    summary: backup.summary,
    csvTables
  };
}


