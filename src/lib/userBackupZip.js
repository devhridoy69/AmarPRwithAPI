import {
  fetchPrescriptionsFromCloud,
  savePrescriptionToCloud,
  fetchDoctorProfileFromCloud,
  saveDoctorProfileToCloud,
  fetchChamberProfilesFromCloud,
  saveChamberProfilesToCloud,
  fetchMedicineDefaultsFromCloud,
  saveMedicineDefaultsToCloud,
  fetchDoctorCustomDrugsFromCloud,
  saveDoctorCustomDrugsToCloud,
  fetchDoctorPresetsFromCloud,
  saveDoctorPresetsToCloud,
  fetchPrintSettingsFromCloud,
  savePrintSettingsToCloud,
  fetchCustomTemplatesFromCloud,
  saveCustomTemplatesToCloud
} from './supabase';
import {
  fetchUpcomingAppointmentsFromCloud,
  saveAppointmentToCloud,
  cleanPhone
} from './assistantSync';

const readJsonLS = (key, fallback = null) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

/**
 * Collects all data for a single doctor (Cloud + LocalStorage) and builds a portable .zip backup
 */
export async function exportUserBackupZip(currentUser, localRecords = []) {
  const JSZip = (await import('jszip')).default;
  const phone = cleanPhone(currentUser?.phone || 'default');

  // Fetch latest cloud copies in parallel (falling back cleanly to localStorage)
  const [
    cloudRx,
    cloudProfile,
    cloudChambers,
    cloudMedDefaults,
    cloudCustomDrugs,
    cloudPresets,
    cloudPrintSettings,
    cloudTemplates,
    cloudAppts
  ] = await Promise.all([
    phone !== 'default' ? fetchPrescriptionsFromCloud(phone).catch(() => []) : Promise.resolve([]),
    phone !== 'default' ? fetchDoctorProfileFromCloud(phone).catch(() => null) : Promise.resolve(null),
    phone !== 'default' ? fetchChamberProfilesFromCloud(phone).catch(() => []) : Promise.resolve([]),
    phone !== 'default' ? fetchMedicineDefaultsFromCloud(phone).catch(() => null) : Promise.resolve(null),
    phone !== 'default' ? fetchDoctorCustomDrugsFromCloud(phone).catch(() => []) : Promise.resolve([]),
    phone !== 'default' ? fetchDoctorPresetsFromCloud(phone).catch(() => null) : Promise.resolve(null),
    phone !== 'default' ? fetchPrintSettingsFromCloud(phone).catch(() => null) : Promise.resolve(null),
    phone !== 'default' ? fetchCustomTemplatesFromCloud(phone).catch(() => []) : Promise.resolve([]),
    phone !== 'default' ? fetchUpcomingAppointmentsFromCloud(phone).catch(() => []) : Promise.resolve([])
  ]);

  // Merge local + cloud prescriptions uniquely by id
  const rxMap = new Map();
  [...(Array.isArray(cloudRx) ? cloudRx : []), ...(Array.isArray(localRecords) ? localRecords : [])].forEach(r => {
    if (r && r.id) rxMap.set(r.id, r);
  });
  const prescriptions = Array.from(rxMap.values());

  const doctorProfile =
    cloudProfile ||
    readJsonLS(`amar_rx_doctor_${phone}`) ||
    readJsonLS('amar_rx_doctor') ||
    {};

  const chamberProfiles =
    (Array.isArray(cloudChambers) && cloudChambers.length > 0 ? cloudChambers : null) ||
    readJsonLS(`amar_rx_chambers_${phone}`, []);

  const customTemplates =
    (Array.isArray(cloudTemplates) && cloudTemplates.length > 0 ? cloudTemplates : null) ||
    readJsonLS(`amar_rx_custom_templates_${phone}`, []);

  const customDrugs =
    (Array.isArray(cloudCustomDrugs) && cloudCustomDrugs.length > 0 ? cloudCustomDrugs : null) ||
    readJsonLS(`amar_rx_custom_drugs_${phone}`, []);

  const medDefaults =
    cloudMedDefaults ||
    readJsonLS(`amar_rx_med_defaults_${phone}`, {});

  const presets = {
    ...(readJsonLS(`amar_rx_presets_${phone}`, {}) || {}),
    ...(cloudPresets && typeof cloudPresets === 'object' ? cloudPresets : {}),
    favoriteMedicines:
      cloudPresets?.favoriteMedicines ||
      readJsonLS(`amar_rx_favorite_medicines_${phone}`, []),
    instructions:
      cloudPresets?.instructions ||
      readJsonLS(`amar_rx_instructions_${phone}`, null),
    quickDoses:
      cloudPresets?.quickDoses ||
      readJsonLS(`amar_rx_quick_doses_${phone}`, null),
    units:
      cloudPresets?.units ||
      readJsonLS(`amar_rx_units_${phone}`, null),
    routes:
      cloudPresets?.routes ||
      readJsonLS(`amar_rx_inj_routes_${phone}`, null),
    salineRates:
      cloudPresets?.salineRates ||
      readJsonLS(`amar_rx_saline_rates_${phone}`, null),
    complaints:
      cloudPresets?.complaints ||
      readJsonLS(`amar_rx_complaints_${phone}`, null),
    diagnoses:
      cloudPresets?.diagnoses ||
      readJsonLS(`amar_rx_diagnoses_${phone}`, null),
    pastHistory:
      cloudPresets?.pastHistory ||
      readJsonLS(`amar_rx_past_history_${phone}`, null)
  };

  const printSettings =
    cloudPrintSettings ||
    readJsonLS(`amar_rx_print_settings_${phone}`) ||
    readJsonLS('amar_rx_print_settings') ||
    null;

  const appointments = Array.isArray(cloudAppts) ? cloudAppts : [];

  const manifest = {
    backupVersion: '2.0',
    app: 'Amar Prescription',
    doctorPhone: phone,
    doctorName: currentUser?.full_name || doctorProfile?.name || '',
    exportedAt: new Date().toISOString(),
    counts: {
      prescriptions: prescriptions.length,
      chambers: chamberProfiles.length,
      customTemplates: customTemplates.length,
      customDrugs: customDrugs.length,
      favoriteMedicines: Array.isArray(presets.favoriteMedicines) ? presets.favoriteMedicines.length : 0,
      appointments: appointments.length
    }
  };

  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('doctor_profile.json', JSON.stringify(doctorProfile, null, 2));
  zip.file('chamber_profiles.json', JSON.stringify(chamberProfiles, null, 2));
  zip.file('prescriptions.json', JSON.stringify(prescriptions, null, 2));
  zip.file('custom_templates.json', JSON.stringify(customTemplates, null, 2));
  zip.file('custom_drugs.json', JSON.stringify(customDrugs, null, 2));
  zip.file('med_defaults.json', JSON.stringify(medDefaults, null, 2));
  zip.file('presets.json', JSON.stringify(presets, null, 2));
  zip.file('print_settings.json', JSON.stringify(printSettings, null, 2));
  zip.file('appointments.json', JSON.stringify(appointments, null, 2));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const dateTag = new Date().toISOString().split('T')[0];
  const filename = `amar-rx-backup-${phone}-${dateTag}.zip`;

  return { blob, filename, manifest };
}

/**
 * Parses an uploaded .zip backup file for preview in Admin Panel
 */
export async function parseUserBackupZip(file) {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(file);

  const readZipJson = async (name, fallback = null) => {
    const entry = zip.file(name);
    if (!entry) return fallback;
    try {
      const text = await entry.async('string');
      return JSON.parse(text);
    } catch {
      return fallback;
    }
  };

  const manifest = await readZipJson('manifest.json', {});
  const doctorProfile = await readZipJson('doctor_profile.json', null);
  const chamberProfiles = await readZipJson('chamber_profiles.json', []);
  const prescriptions = await readZipJson('prescriptions.json', []);
  const customTemplates = await readZipJson('custom_templates.json', []);
  const customDrugs = await readZipJson('custom_drugs.json', []);
  const medDefaults = await readZipJson('med_defaults.json', null);
  const presets = await readZipJson('presets.json', null);
  const printSettings = await readZipJson('print_settings.json', null);
  const appointments = await readZipJson('appointments.json', []);

  return {
    manifest: {
      ...manifest,
      counts: {
        prescriptions: Array.isArray(prescriptions) ? prescriptions.length : 0,
        chambers: Array.isArray(chamberProfiles) ? chamberProfiles.length : 0,
        customTemplates: Array.isArray(customTemplates) ? customTemplates.length : 0,
        customDrugs: Array.isArray(customDrugs) ? customDrugs.length : 0,
        favoriteMedicines: Array.isArray(presets?.favoriteMedicines) ? presets.favoriteMedicines.length : 0,
        appointments: Array.isArray(appointments) ? appointments.length : 0
      }
    },
    data: {
      doctorProfile,
      chamberProfiles,
      prescriptions,
      customTemplates,
      customDrugs,
      medDefaults,
      presets,
      printSettings,
      appointments
    }
  };
}

/**
 * Imports parsed backup data into Supabase cloud + localStorage for the selected target doctor
 */
export async function importUserBackupToCloud(targetDoctorPhone, parsedData, onProgress = null) {
  const phone = cleanPhone(targetDoctorPhone);
  if (!phone) throw new Error('Target doctor phone is required');

  const d = parsedData || {};
  let importedPrescriptions = 0;
  let importedAppointments = 0;

  if (d.doctorProfile && typeof d.doctorProfile === 'object' && Object.keys(d.doctorProfile).length > 0) {
    if (onProgress) onProgress('ডাক্তার প্রোফাইল সিঙ্ক হচ্ছে...');
    const updatedProfile = { ...d.doctorProfile, phone };
    await saveDoctorProfileToCloud(phone, updatedProfile);
    try { localStorage.setItem(`amar_rx_doctor_${phone}`, JSON.stringify(updatedProfile)); } catch {}
  }

  if (Array.isArray(d.chamberProfiles) && d.chamberProfiles.length > 0) {
    if (onProgress) onProgress('চেম্বার প্রোফাইল সিঙ্ক হচ্ছে...');
    await saveChamberProfilesToCloud(phone, d.chamberProfiles);
    try { localStorage.setItem(`amar_rx_chambers_${phone}`, JSON.stringify(d.chamberProfiles)); } catch {}
  }

  if (Array.isArray(d.customTemplates) && d.customTemplates.length > 0) {
    if (onProgress) onProgress('কাস্টম টেমপ্লেট সিঙ্ক হচ্ছে...');
    await saveCustomTemplatesToCloud(phone, d.customTemplates);
    try { localStorage.setItem(`amar_rx_custom_templates_${phone}`, JSON.stringify(d.customTemplates)); } catch {}
  }

  if (Array.isArray(d.customDrugs) && d.customDrugs.length > 0) {
    if (onProgress) onProgress('কাস্টম মেডিসিন সিঙ্ক হচ্ছে...');
    await saveDoctorCustomDrugsToCloud(phone, d.customDrugs);
    try { localStorage.setItem(`amar_rx_custom_drugs_${phone}`, JSON.stringify(d.customDrugs)); } catch {}
  }

  if (d.medDefaults && typeof d.medDefaults === 'object' && Object.keys(d.medDefaults).length > 0) {
    await saveMedicineDefaultsToCloud(phone, d.medDefaults);
    try { localStorage.setItem(`amar_rx_med_defaults_${phone}`, JSON.stringify(d.medDefaults)); } catch {}
  }

  if (d.presets && typeof d.presets === 'object') {
    if (onProgress) onProgress('ফেভারিট মেডিসিন ও প্রিসেট সিঙ্ক হচ্ছে...');
    const cleanPresets = {};
    Object.entries(d.presets).forEach(([k, v]) => {
      if (v !== null && v !== undefined) cleanPresets[k] = v;
    });
    if (Object.keys(cleanPresets).length > 0) {
      await saveDoctorPresetsToCloud(phone, cleanPresets);
      if (Array.isArray(cleanPresets.favoriteMedicines)) {
        try { localStorage.setItem(`amar_rx_favorite_medicines_${phone}`, JSON.stringify(cleanPresets.favoriteMedicines)); } catch {}
      }
    }
  }

  if (d.printSettings && typeof d.printSettings === 'object') {
    await savePrintSettingsToCloud(phone, d.printSettings);
    try { localStorage.setItem(`amar_rx_print_settings_${phone}`, JSON.stringify(d.printSettings)); } catch {}
  }

  if (Array.isArray(d.prescriptions) && d.prescriptions.length > 0) {
    for (let i = 0; i < d.prescriptions.length; i++) {
      if (onProgress) onProgress(`প্রেসক্রিপশন ইমপোর্ট হচ্ছে (${i + 1}/${d.prescriptions.length})...`);
      const rec = {
        ...d.prescriptions[i],
        doctorPhone: phone,
        doctor: d.prescriptions[i]?.doctor ? { ...d.prescriptions[i].doctor, phone } : undefined
      };
      await savePrescriptionToCloud(rec, phone);
      importedPrescriptions++;
    }
    try { localStorage.setItem(`amar_rx_records_${phone}`, JSON.stringify(d.prescriptions)); } catch {}
  }

  if (Array.isArray(d.appointments) && d.appointments.length > 0) {
    for (let i = 0; i < d.appointments.length; i++) {
      if (onProgress) onProgress(`সিরিয়াল/অ্যাপয়েন্টমেন্ট ইমপোর্ট হচ্ছে (${i + 1}/${d.appointments.length})...`);
      await saveAppointmentToCloud(phone, d.appointments[i]);
      importedAppointments++;
    }
  }

  return {
    importedPrescriptions,
    importedChambers: Array.isArray(d.chamberProfiles) ? d.chamberProfiles.length : 0,
    importedTemplates: Array.isArray(d.customTemplates) ? d.customTemplates.length : 0,
    importedDrugs: Array.isArray(d.customDrugs) ? d.customDrugs.length : 0,
    importedAppointments
  };
}
