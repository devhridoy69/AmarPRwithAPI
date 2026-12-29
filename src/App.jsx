import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import Navbar from './components/Navbar';
import PatientInfoBar from './components/PatientInfoBar';
import MedicineSection from './components/MedicineSection';
import ClinicalSection from './components/ClinicalSection';
import AdviceSection from './components/AdviceSection';
import PrescriptionPreview from './components/PrescriptionPreview';
import AuthModal from './components/AuthModal';
import MobileSectionTabs from './components/MobileSectionTabs';
import { EzStepIndicator, EzStepButtons } from './components/EzStepNav';
import { EZ_STEPS, EZ_CLINICAL_STEP_IDS, clampEzStep, nextEzStep, prevEzStep, ezStepWarning } from './lib/ezSteps';
import { viewModeStorageKey, parseViewModePref, makeViewModePref, pickViewModePref, normalizeViewMode, isLivePreviewVisible } from './lib/viewModePref';
const DoctorProfileModal = lazy(() => import('./components/DoctorProfileModal'));
const TemplatesModal = lazy(() => import('./components/TemplatesModal'));
const DashboardModal = lazy(() => import('./components/DashboardModal'));
import { sendSmsNotification, computeFollowUpDueDate, triggerAutoFollowupCheck } from './lib/smsClient';
import { mergeTemplate } from './lib/templateMerge';
import { generateRxId } from './lib/rxId';
import {
  createPreviewTabPayload,
  isPreviewPrintSaveRequest,
  PREVIEW_PRINT_SAVE_RESULT,
  previewFormFingerprint,
} from './lib/prescriptionPreviewTab';
const AdminPanelModal = lazy(() => import('./components/AdminPanelModal'));
const PublicPrescriptionView = lazy(() => import('./components/PublicPrescriptionView'));
const PricingModal = lazy(() => import('./components/PricingModal'));
const ChamberModal = lazy(() => import('./components/ChamberModal').then(m => ({ default: m.ChamberModal })));
const AssistantPortal = lazy(() => import('./components/AssistantPortal').then(m => ({ default: m.AssistantPortal })));
const DoctorAssistantModal = lazy(() => import('./components/DoctorAssistantModal').then(m => ({ default: m.DoctorAssistantModal })));
import { 
  fetchAppointmentsFromCloud, 
  updateAppointmentStatusInCloud, 
  getTodayDateString 
} from './lib/assistantSync';
import { getPlansConfig, getPlanPermissions, normalizePlanId } from './data/plansConfig';
import { DEFAULT_DOCTOR } from './data/defaultDoctor';
import { cleanVisitingHoursText } from './lib/chamberSchedule';
import { isOnlineBooking } from './lib/collectVisit';
import {
  activeQueueSnapshotKey,
  buildActiveQueueSnapshot,
  parseActiveQueueSnapshot
} from './lib/queuePatient';
import { PRESCRIPTION_TEMPLATES } from './data/templatesData';
import { FONT_PAIR_PRESETS } from './data/fontPresets';
import { 
  fetchPrescriptionsFromCloud, 
  savePrescriptionToCloud, 
  deletePrescriptionFromCloud,
  fetchChamberProfilesFromCloud,
  saveChamberProfilesToCloud,
  fetchDoctorProfileFromCloud,
  saveDoctorProfileToCloud,
  fetchPrintSettingsFromCloud,
  savePrintSettingsToCloud,
  fetchDoctorPresetsFromCloud,
  saveDoctorPresetsToCloud,
  fetchPlansSyncFromCloud,
  fetchDoctorUsageCountFromCloud,
  saveDoctorUsageCountToCloud,
  fetchAppUpdatesFromCloud
} from './lib/supabase';
import { clearAuthToken } from './lib/authToken';
import { 
  downloadMedicinesForOffline, 
  queuePendingPrescription, 
  getPendingPrescriptionsCount, 
  syncPendingPrescriptionsToCloud 
} from './lib/offlineSync';

export function App() {
  // ROUTING — landing page is the main page, this app is the doctor app only:
  //   /            -> landing page (public/landing/index.html, served by the
  //                 Vercel rewrite in vercel.json). This React app is NOT
  //                 loaded at / at all in production.
  //   /login       -> this app: AuthModal login when logged out, prescription
  //                 workspace when logged in. Reached only from the landing
  //                 page's Doctor Login / Start Writing Prescription buttons.
  //   /login?rx=.. / /login?book=.. / /login?assistant=true
  //              -> the same public views as before (QR prescription, online
  //                 booking, assistant portal), now under /login.
  //   /?rx=.. etc (old QR / booking links printed before this change)
  //              -> the landing page redirects those to /login with the same
  //                 query string (see public/landing/index.html), so old
  //                 QR codes keep working. The public-view checks below also
  //                 take precedence over the landing-page guard, so the app
  //                 still renders if it is ever loaded at / with one of
  //                 those query params (e.g. local dev server).
  const appPath = typeof window !== 'undefined'
    ? (window.location.pathname.replace(/\/+$/, '') || '/')
    : '/';
  const isLoginRoute = appPath === '/login' || appPath.startsWith('/login/');

  // Detect if user visited via QR code link (?rx=... or ?id=...)
  const [publicRxId, setPublicRxId] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('rx') || params.get('id') || null;
    } catch (e) {
      return null;
    }
  });

  // Detect if patient visited via Direct Online Appointment Link (?book=<doctorPhone> or ?appointment=<doctorPhone>)
  const [publicBookDoctorPhone, setPublicBookDoctorPhone] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('book') || params.get('appointment') || null;
    } catch (e) {
      return null;
    }
  });

  // Per-chamber QR/link (?book=<code>&chamber=<chamberId>): the booking
  // page auto-selects that chamber. Absent on old links — unchanged.
  const [publicBookChamberId] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      return new URLSearchParams(window.location.search).get('chamber') || null;
    } catch {
      return null;
    }
  });

  // Detect if visited via Assistant Portal Link (?assistant=true or ?portal=assistant)
  const [isAssistantView, setIsAssistantView] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('assistant') === 'true' || params.get('portal') === 'assistant';
    } catch (e) {
      return false;
    }
  });

  const [isDoctorAssistantModalOpen, setIsDoctorAssistantModalOpen] = useState(false);
  const [todayQueue, setTodayQueue] = useState([]);
  // Serial ids cancelled by deleting today's prescription record. The 7s
  // queue poll re-fetches from cloud; if that fetch lands before the
  // cancel write does, it would briefly resurrect the serial (and its
  // fee in Today's Collection). Remembering the ids keeps it cancelled.
  const cancelledQueueIdsRef = useRef(new Set());
  // Manual queue refresh (Patient Information header button): forces a
  // fresh queue fetch only — no page reload, form untouched.
  const [isQueueRefreshing, setIsQueueRefreshing] = useState(false);
  const refreshQueueRef = useRef(null);
  const [appUpdates, setAppUpdates] = useState([]);
  const [isUpdatesModalOpen, setIsUpdatesModalOpen] = useState(false);
  const [lastSeenUpdateId, setLastSeenUpdateId] = useState(() => {
    try {
      return localStorage.getItem('amar_rx_last_seen_update_id') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    const loadUpdates = () => {
      fetchAppUpdatesFromCloud().then(list => {
        if (Array.isArray(list)) setAppUpdates(list);
      });
    };
    loadUpdates();
    window.addEventListener('amar_rx_updates_changed', loadUpdates);
    return () => window.removeEventListener('amar_rx_updates_changed', loadUpdates);
  }, []);

  // Check remember me validity (1 month = 30 days) on initial mount
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('amar_rx_current_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
          localStorage.removeItem('amar_rx_current_user');
          return null; // Expired 1 month session
        }
        return parsed;
      }
    } catch (e) {
      return null;
    }
    return null;
  });

  // Chamber profiles list for the logged-in doctor
  const [chamberProfiles, setChamberProfiles] = useState(() => {
    try {
      const userPhone = JSON.parse(localStorage.getItem('amar_rx_current_user') || '{}')?.phone || 'default';
      const savedList = localStorage.getItem(`amar_rx_chambers_${userPhone}`);
      if (savedList) {
        const parsed = JSON.parse(savedList);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    const savedDoc = typeof window !== 'undefined' ? localStorage.getItem('amar_rx_doctor') : null;
    const docData = savedDoc ? JSON.parse(savedDoc) : DEFAULT_DOCTOR;
    return [{ ...DEFAULT_DOCTOR, ...docData, id: 'chamber_main' }];
  });

  const [activeChamberId, setActiveChamberId] = useState(() => {
    try {
      const userPhone = JSON.parse(localStorage.getItem('amar_rx_current_user') || '{}')?.phone || 'default';
      return localStorage.getItem(`amar_rx_active_chamber_${userPhone}`) || 'chamber_main';
    } catch (e) {
      return 'chamber_main';
    }
  });

  // Dedicated Chamber Add / Edit Modal states
  const [isChamberModalOpen, setIsChamberModalOpen] = useState(false);
  const [editingChamberProfile, setEditingChamberProfile] = useState(null);

  // Doctor state: initialize from user account if logged in, else default
  const [doctor, setDoctor] = useState(() => {
    try {
      const savedUser = localStorage.getItem('amar_rx_current_user');
      if (savedUser) {
        const u = JSON.parse(savedUser);
        return {
          ...DEFAULT_DOCTOR,
          name: u.full_name || DEFAULT_DOCTOR.name,
          degrees: u.degrees || DEFAULT_DOCTOR.degrees,
          specialty: u.specialty || DEFAULT_DOCTOR.specialty,
          bmdcReg: u.bmdc_reg || DEFAULT_DOCTOR.bmdcReg,
          phone: u.phone || DEFAULT_DOCTOR.phone,
          workplace: u.workplace || DEFAULT_DOCTOR.workplace,
          chamberName: u.chamber_name || DEFAULT_DOCTOR.chamberName,
          chamberAddress: u.chamber_address || DEFAULT_DOCTOR.chamberAddress,
          visitingHours: u.visiting_hours || DEFAULT_DOCTOR.visitingHours,
          appointmentPhone: u.appointment_phone || DEFAULT_DOCTOR.appointmentPhone,
          has_watermark: u.has_watermark,
          show_qr: u.show_qr,
          can_switch_chambers: u.can_switch_chambers,
          plan: u.plan || 'free'
        };
      }
      const savedDoc = localStorage.getItem('amar_rx_doctor');
      if (savedDoc) {
        return { ...DEFAULT_DOCTOR, ...JSON.parse(savedDoc) };
      }
    } catch (e) {}
    return DEFAULT_DOCTOR;
  });

  // Selected queue patient snapshot: selecting a serial patient only
  // loads them into the form — the serial is consumed on save/print,
  // not on select. The snapshot lets a page refresh restore the
  // patient info (and the active serial link below) instead of an
  // empty form with the patient missing from the queue list.
  const [restoredQueueSnapshot] = useState(() => {
    try {
      const phone = currentUser?.phone || doctor?.phone || '';
      return parseActiveQueueSnapshot(
        localStorage.getItem(activeQueueSnapshotKey(phone)),
        getTodayDateString()
      );
    } catch {
      return null;
    }
  });

  // Patient Info State (Default blank for doctor to fill up)
  const [patient, setPatient] = useState(() => ({
    name: '',
    age: '',
    ageUnit: 'Y',
    gender: 'Male',
    date: getTodayDateString(),
    rxId: generateRxId(),
    weight: '',
    weightUnit: 'kg',
    bp: '',
    phone: '',
    visitFee: '',
    paymentStatus: 'paid',
    bookingSource: '',
    ...(restoredQueueSnapshot?.patient || {})
  }));

  // Clinical State (Default blank for doctor to fill up)
  const [complaints, setComplaints] = useState([]);
  const [pastHistory, setPastHistory] = useState([]);
  const [vitals, setVitals] = useState(() => ({
    bp: restoredQueueSnapshot?.patient?.bp || '',
    pulse: '',
    temp: '',
    weight: restoredQueueSnapshot?.patient?.weight || '',
    spo2: '',
    rbs: ''
  }));
  const [diagnosis, setDiagnosis] = useState('');
  const [investigations, setInvestigations] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [adviceList, setAdviceList] = useState([]);
  const [nextVisit, setNextVisit] = useState('');
  const [specialNote, setSpecialNote] = useState('');

  // UI Modals & Views
  const [isDoctorModalOpen, setIsDoctorModalOpen] = useState(false);
  const [isTemplatesModalOpen, setIsTemplatesModalOpen] = useState(false);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
  const [plansConfig, setPlansConfig] = useState(getPlansConfig);

  // Listen to plan config updates from admin panel and sync plans + active user permissions from cloud
  useEffect(() => {
    const handlePlanUpdate = () => {
      setPlansConfig(getPlansConfig());
    };
    window.addEventListener('amar_rx_plans_updated', handlePlanUpdate);

    const syncPermissionsFromCloud = async () => {
      // One merged gateway call for plans config + doctor plans
      // (was two calls); interval below is 60s, focus refreshes at once.
      let plansMap = null;
      try {
        const sync = await fetchPlansSyncFromCloud();
        plansMap = sync?.doctorPlans || null;
        const cloudCfg = sync?.plansConfig;
        if (cloudCfg && typeof cloudCfg === 'object') {
          savePlansConfig(cloudCfg);
          setPlansConfig(cloudCfg);
        }
      } catch (e) {}

      // Also sync active doctor's permissions (plan, chamber mgmt, watermark, qr, limit)
      try {
        const rawUser = localStorage.getItem('amar_rx_current_user');
        if (rawUser) {
          const parsedUser = JSON.parse(rawUser);
          const cleanPhone = String(parsedUser?.phone || '').trim().replace(/\s+/g, '');
          if (cleanPhone) {
            const planInfo = plansMap?.[cleanPhone];
            if (planInfo) {
              const updatedUser = {
                ...parsedUser,
                plan: planInfo.plan || parsedUser.plan || 'free',
                has_watermark: planInfo.has_watermark !== undefined ? planInfo.has_watermark : parsedUser.has_watermark,
                show_footer: planInfo.show_footer !== undefined ? planInfo.show_footer : parsedUser.show_footer,
                show_qr: planInfo.show_qr !== undefined ? planInfo.show_qr : parsedUser.show_qr,
                can_switch_chambers: planInfo.can_switch_chambers !== undefined ? planInfo.can_switch_chambers : parsedUser.can_switch_chambers,
                custom_rx_limit: planInfo.custom_rx_limit !== undefined ? planInfo.custom_rx_limit : parsedUser.custom_rx_limit
              };
              const changed =
                updatedUser.plan !== parsedUser.plan ||
                updatedUser.has_watermark !== parsedUser.has_watermark ||
                updatedUser.show_footer !== parsedUser.show_footer ||
                updatedUser.show_qr !== parsedUser.show_qr ||
                updatedUser.can_switch_chambers !== parsedUser.can_switch_chambers ||
                updatedUser.custom_rx_limit !== parsedUser.custom_rx_limit;

              if (changed) {
                localStorage.setItem('amar_rx_current_user', JSON.stringify(updatedUser));
                setCurrentUser(updatedUser);
                setDoctor(prev => ({
                  ...prev,
                  has_watermark: updatedUser.has_watermark,
                  show_footer: updatedUser.show_footer,
                  show_qr: updatedUser.show_qr,
                  can_switch_chambers: updatedUser.can_switch_chambers,
                  plan: updatedUser.plan || 'free'
                }));
              }
            }
          }
        }
      } catch (e) {}
    };

    syncPermissionsFromCloud();
    // 60s poll, paused while the tab is hidden; focus/visibility return
    // refreshes immediately so plan changes still land fast in chamber.
    const syncTimer = setInterval(() => {
      if (document.visibilityState === 'visible') syncPermissionsFromCloud();
    }, 60000);
    const handleVisibleSync = () => {
      if (document.visibilityState === 'visible') syncPermissionsFromCloud();
    };
    window.addEventListener('focus', syncPermissionsFromCloud);
    document.addEventListener('visibilitychange', handleVisibleSync);

    return () => {
      window.removeEventListener('amar_rx_plans_updated', handlePlanUpdate);
      window.removeEventListener('focus', syncPermissionsFromCloud);
      document.removeEventListener('visibilitychange', handleVisibleSync);
      clearInterval(syncTimer);
    };
  }, [currentUser?.phone]);

  // Listen to user plan/watermark updates from admin panel in real-time
  useEffect(() => {
    const handleUserUpdate = (e) => {
      if (e.detail) {
        setCurrentUser(e.detail);
        setDoctor(prev => ({
          ...prev,
          ...e.detail,
          has_watermark: e.detail.has_watermark,
          show_qr: e.detail.show_qr,
          can_switch_chambers: e.detail.can_switch_chambers,
          plan: e.detail.plan || 'free'
        }));
      }
    };
    window.addEventListener('amar_rx_user_updated', handleUserUpdate);
    return () => window.removeEventListener('amar_rx_user_updated', handleUserUpdate);
  }, []);

  // Listen to doctor usage reset / sync events in real-time
  useEffect(() => {
    const handleUsageReset = (e) => {
      if (e.detail && e.detail.phone) {
        const cleanEventPhone = String(e.detail.phone).trim().replace(/\s+/g, '');
        const currentCleanPhone = String(currentUser?.phone || '').trim().replace(/\s+/g, '');
        if (cleanEventPhone === currentCleanPhone) {
          const newUsage = Number(e.detail.count) || 0;
          setConsumedCount(newUsage);
        }
      }
    };
    window.addEventListener('amar_rx_usage_updated', handleUsageReset);
    return () => window.removeEventListener('amar_rx_usage_updated', handleUsageReset);
  }, [currentUser]);

  // Live Assistant Queue Polling & Event Listener for Real-time Cross-device Sync
  useEffect(() => {
    const docPhone = currentUser?.phone || doctor?.phone;
    if (!docPhone) return;

    let lastQueueJson = '';
    const syncQueue = async (poll = false, manual = false) => {
      // Manual refresh: no poll flag, so the request bypasses the
      // server short cache + hash/unchanged fast path and always
      // reads the assistant's latest entries from cloud.
      if (manual) setIsQueueRefreshing(true);
      try {
        const list = await fetchAppointmentsFromCloud(
          docPhone, getTodayDateString(), poll ? { poll: true } : {}
        );
        const mapped = list.map(item =>
          cancelledQueueIdsRef.current.has(item.id) ? { ...item, status: 'cancelled' } : item
        );
        // Unchanged queue: skip setState so the workspace does not
        // re-render every poll tick.
        const json = JSON.stringify(mapped);
        if (json === lastQueueJson) return;
        lastQueueJson = json;
        setTodayQueue(mapped);
      } catch (e) {} finally {
        if (manual) setIsQueueRefreshing(false);
      }
    };
    refreshQueueRef.current = () => syncQueue(false, true);

    syncQueue();
    // 15s smart poll: server short cache + hash make unchanged polls
    // tiny and database-free. Paused while hidden; queue events,
    // returning to the tab, and the manual Refresh button refresh
    // fresh immediately.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') syncQueue(true);
    }, 15000);

    const handleQueueEvt = (e) => {
      if (!e.detail?.doctorPhone || e.detail.doctorPhone === docPhone) {
        syncQueue();
      }
    };
    const handleVisibleQueue = () => {
      if (document.visibilityState === 'visible') syncQueue();
    };
    window.addEventListener('amar_rx_queue_updated', handleQueueEvt);
    document.addEventListener('visibilitychange', handleVisibleQueue);

    return () => {
      clearInterval(interval);
      refreshQueueRef.current = null;
      window.removeEventListener('amar_rx_queue_updated', handleQueueEvt);
      document.removeEventListener('visibilitychange', handleVisibleQueue);
    };
  }, [currentUser?.phone, doctor?.phone]);

  // 1-Click Auto Fill: Populate prescription form when doctor selects patient from Assistant Queue
  const [activeQueuePatientId, setActiveQueuePatientId] = useState(
    () => restoredQueueSnapshot?.id || null
  );

  const clearActiveQueueSnapshot = () => {
    try {
      localStorage.removeItem(activeQueueSnapshotKey(currentUser?.phone || doctor?.phone || ''));
    } catch {}
  };

  const handleLoadQueuePatient = (qPatient) => {
    if (!qPatient) return;
    setActiveQueuePatientId(qPatient.id || null);
    // Snapshot for refresh restore. Selecting another patient
    // replaces it; the previous patient returns to 'waiting' below
    // and stays in the queue list.
    try {
      const snapshot = buildActiveQueueSnapshot(qPatient, getTodayDateString());
      if (snapshot) {
        localStorage.setItem(
          activeQueueSnapshotKey(currentUser?.phone || doctor?.phone || ''),
          JSON.stringify(snapshot)
        );
      }
    } catch {}
    setPatient(prev => ({
      ...prev,
      name: qPatient.patientName || prev.name,
      age: qPatient.age !== undefined && qPatient.age !== null ? String(qPatient.age) : prev.age,
      ageUnit: qPatient.ageUnit || prev.ageUnit || 'Y',
      gender: qPatient.gender || prev.gender,
      weight: qPatient.weight !== undefined && qPatient.weight !== null ? String(qPatient.weight) : prev.weight,
      weightUnit: qPatient.weightUnit || prev.weightUnit || 'kg',
      bp: qPatient.bp || prev.bp,
      phone: qPatient.phone || prev.phone,
      visitFee: qPatient.visitFee !== undefined && qPatient.visitFee !== null ? String(qPatient.visitFee) : (prev.visitFee || ''),
      paymentStatus: qPatient.paymentStatus || prev.paymentStatus || 'paid',
      bookingSource: isOnlineBooking(qPatient) ? 'online' : 'assistant',
      rxId: prev.rxId || (generateRxId())
    }));

    if (qPatient.bp) {
      setVitals(v => ({ ...v, bp: qPatient.bp }));
    }
    // Weight stays only in the header Wt field (patient.weight above).
    // Do NOT copy it into vitals — that duplicated it under O/E on print.

    // Auto mark ONLY this patient as 'in_consultation' (Prescribing) and revert any other in_consultation to 'waiting' (Pending)
    const docPhone = currentUser?.phone || doctor?.phone;
    const todayDate = getTodayDateString();
    if (docPhone && qPatient.id) {
      todayQueue.forEach(item => {
        if (item.status === 'in_consultation' && item.id !== qPatient.id) {
          updateAppointmentStatusInCloud(item.id, 'waiting', docPhone, todayDate);
        }
      });
      updateAppointmentStatusInCloud(qPatient.id, 'in_consultation', docPhone, todayDate);
      setTodayQueue(prev => prev.map(item => {
        if (item.id === qPatient.id) return { ...item, status: 'in_consultation' };
        if (item.status === 'in_consultation') return { ...item, status: 'waiting' };
        return item;
      }));
    }
  };
  const [adminUser, setAdminUser] = useState(() => {
    try {
      const saved = localStorage.getItem('amar_rx_admin_user');
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!parsed || parsed.role !== 'admin' || (parsed.expiresAt && Date.now() > parsed.expiresAt)) {
        localStorage.removeItem('amar_rx_admin_user');
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  });
  const [editingRecordId, setEditingRecordId] = useState(null); // Track if currently editing a saved record
  const [saveStatusFeedback, setSaveStatusFeedback] = useState(null); // 'saved' | 'updated' | 'error'
  // Last selected workspace mode (Editor/Split/Preview/EZ) is remembered
  // per doctor: localStorage for instant restore, cloud presets so a
  // login on another device continues from the same mode.
  const [initialViewPref] = useState(() => {
    try {
      const phone = JSON.parse(localStorage.getItem('amar_rx_current_user') || '{}')?.phone;
      return parseViewModePref(localStorage.getItem(viewModeStorageKey(phone)));
    } catch (e) { return null; }
  });
  const [viewMode, setViewMode] = useState(initialViewPref?.viewMode || 'split'); // 'split' | 'editor' | 'preview' | 'ez'
  const [mobileTab, setMobileTab] = useState('medicines'); // 'patient' | 'clinical' | 'medicines' | 'advice'
  const [ezStep, setEzStep] = useState(clampEzStep(initialViewPref?.ezStep || 0)); // EZ wizard step index (see lib/ezSteps)
  const viewPrefRef = useRef(initialViewPref);
  const persistViewPref = (mode, step) => {
    const pref = makeViewModePref(mode, clampEzStep(step));
    viewPrefRef.current = pref;
    try { localStorage.setItem(viewModeStorageKey(currentUser?.phone), JSON.stringify(pref)); } catch (e) {}
    if (currentUser?.phone) saveDoctorPresetsToCloud(currentUser.phone, { workspaceView: pref });
  };
  const handleSetViewMode = (mode) => {
    const next = normalizeViewMode(mode);
    setViewMode(next);
    persistViewPref(next, ezStep);
  };
  const handleSetEzStep = (step) => {
    const next = clampEzStep(step);
    setEzStep(next);
    persistViewPref(viewMode, next);
  };
  // On login: restore this doctor's saved mode (local first, then cloud
  // if another device chose a newer one).
  useEffect(() => {
    const phone = currentUser?.phone;
    if (!phone) return;
    let local = null;
    try { local = parseViewModePref(localStorage.getItem(viewModeStorageKey(phone))); } catch (e) {}
    if (local) {
      viewPrefRef.current = local;
      setViewMode(local.viewMode);
      setEzStep(clampEzStep(local.ezStep));
    }
    let cancelled = false;
    fetchDoctorPresetsFromCloud(phone).then((presets) => {
      if (cancelled) return;
      const cloud = parseViewModePref(presets?.workspaceView);
      const chosen = pickViewModePref(viewPrefRef.current, cloud);
      if (!chosen) return;
      if (cloud && chosen === cloud) {
        viewPrefRef.current = cloud;
        setViewMode(cloud.viewMode);
        setEzStep(clampEzStep(cloud.ezStep));
        try { localStorage.setItem(viewModeStorageKey(phone), JSON.stringify(cloud)); } catch (e) {}
      } else if (!cloud || chosen.updatedAt > cloud.updatedAt) {
        saveDoctorPresetsToCloud(phone, { workspaceView: chosen });
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [currentUser?.phone]);

  // Separate local storage records key per logged-in doctor
  const getDoctorStorageKey = (phone) => {
    return phone ? `amar_rx_records_${phone.replace(/\s+/g, '')}` : 'amar_rx_records';
  };

  // Monotonic Prescription Usage Counter:
  // Tracks total consumed prescriptions for limit calculation (e.g. 500 limit -> 499 remaining).
  // Once a new prescription is saved/generated, this count increases permanently.
  // Editing existing prescriptions or deleting them DOES NOT refund or decrement the counter.
  const [consumedCount, setConsumedCount] = useState(() => {
    try {
      const savedUser = localStorage.getItem('amar_rx_current_user');
      const phone = savedUser ? JSON.parse(savedUser).phone : null;
      if (phone) {
        const cleanPhone = phone.replace(/\s+/g, '');
        const saved = localStorage.getItem(`amar_rx_consumed_${cleanPhone}`);
        if (saved !== null) return Number(saved) || 0;
      }
    } catch (e) {}
    return 0;
  });

  // Patient Prescription Records / History (localStorage + Supabase Cloud Sync)
  const [patientRecords, setPatientRecords] = useState(() => {
    try {
      const savedUser = localStorage.getItem('amar_rx_current_user');
      const phone = savedUser ? JSON.parse(savedUser).phone : null;
      const key = getDoctorStorageKey(phone);
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  // Sync with Supabase cloud when user logs in or initial load
  useEffect(() => {
    async function loadCloudRecords() {
      if (!currentUser && !adminUser) {
        setPatientRecords([]);
        return;
      }
      try {
        const cloudData = await fetchPrescriptionsFromCloud(currentUser?.phone);
        if (cloudData && cloudData.length > 0) {
          const docKey = getDoctorStorageKey(currentUser?.phone);
          let deletedIds = new Set();
          try {
            deletedIds = new Set(JSON.parse(
              localStorage.getItem(`amar_rx_deleted_records_${String(currentUser?.phone || '').replace(/\s+/g, '')}`) || '[]'
            ));
          } catch {}
          const visibleData = cloudData.filter(r => !deletedIds.has(String(r.id)));
          // Retry the cloud delete for tombstoned rows still present.
          cloudData.forEach(r => {
            if (deletedIds.has(String(r.id))) deletePrescriptionFromCloud(r.id);
          });
          setPatientRecords(visibleData);
          try {
            localStorage.setItem(docKey, JSON.stringify(visibleData));
          } catch (e) {}
        }

        // Fetch monotonic consumed usage count from Supabase
        if (currentUser?.phone) {
          const cleanPhone = currentUser.phone.replace(/\s+/g, '');
          const cloudUsage = await fetchDoctorUsageCountFromCloud(currentUser.phone);
          if (cloudUsage !== null && !isNaN(cloudUsage)) {
            setConsumedCount(cloudUsage);
            try {
              localStorage.setItem(`amar_rx_consumed_${cleanPhone}`, String(cloudUsage));
            } catch (e) {}
          } else {
            // If no cloud counter yet, initialize to at least current cloud records length
            const initialCount = (cloudData && cloudData.length) ? cloudData.length : 0;
            setConsumedCount(prev => Math.max(prev, initialCount));
            try {
              localStorage.setItem(`amar_rx_consumed_${cleanPhone}`, String(initialCount));
              saveDoctorUsageCountToCloud(currentUser.phone, initialCount);
            } catch (e) {}
          }
        }

        // Also sync doctor profile & chamber profiles from Supabase cloud
        if (currentUser?.phone) {
          const cloudDoc = await fetchDoctorProfileFromCloud(currentUser.phone);
          if (cloudDoc && typeof cloudDoc === 'object' && cloudDoc.name) {
            setDoctor(prev => ({
              ...prev,
              ...cloudDoc,
              has_watermark: currentUser.has_watermark !== undefined ? currentUser.has_watermark : prev.has_watermark,
              show_qr: currentUser.show_qr !== undefined ? currentUser.show_qr : prev.show_qr,
              show_footer: currentUser.show_footer !== undefined ? currentUser.show_footer : prev.show_footer,
              can_switch_chambers: currentUser.can_switch_chambers !== undefined ? currentUser.can_switch_chambers : prev.can_switch_chambers,
              plan: currentUser.plan || prev.plan
            }));
            try {
              localStorage.setItem('amar_rx_doctor', JSON.stringify(cloudDoc));
              localStorage.setItem(`amar_rx_doctor_${currentUser.phone}`, JSON.stringify(cloudDoc));
            } catch (e) {}
          }

          const cloudChambers = await fetchChamberProfilesFromCloud(currentUser.phone);
          if (cloudChambers && Array.isArray(cloudChambers) && cloudChambers.length > 0) {
            setChamberProfiles(cloudChambers);
            try {
              localStorage.setItem(`amar_rx_chambers_${currentUser.phone}`, JSON.stringify(cloudChambers));
            } catch (e) {}

            // Keep the active chamber synced with cloud selection or first chamber
            const savedActiveId = localStorage.getItem(`amar_rx_active_chamber_${currentUser.phone}`);
            const matchedChamber = cloudChambers.find(c => c.id === savedActiveId) || cloudChambers[0];
            if (matchedChamber) {
              setActiveChamberId(matchedChamber.id);
              setDoctor(prev => ({
                ...prev,
                ...matchedChamber,
                has_watermark: currentUser.has_watermark !== undefined ? currentUser.has_watermark : prev.has_watermark,
                show_qr: currentUser.show_qr !== undefined ? currentUser.show_qr : prev.show_qr,
                show_footer: currentUser.show_footer !== undefined ? currentUser.show_footer : prev.show_footer,
                can_switch_chambers: currentUser.can_switch_chambers !== undefined ? currentUser.can_switch_chambers : prev.can_switch_chambers,
                plan: currentUser.plan || prev.plan
              }));
              try {
                localStorage.setItem(`amar_rx_active_chamber_${currentUser.phone}`, matchedChamber.id);
                localStorage.setItem('amar_rx_doctor', JSON.stringify(matchedChamber));
              } catch (e) {}
            }
          }

          // Also fetch cloud print settings on load
          const cloudPrint = await fetchPrintSettingsFromCloud(currentUser.phone);
          if (cloudPrint && typeof cloudPrint === 'object') {
            setPrintSettings(prev => ({ ...prev, ...cloudPrint }));
            try {
              localStorage.setItem(`amar_rx_print_settings_${currentUser.phone}`, JSON.stringify(cloudPrint));
              localStorage.setItem('amar_rx_print_settings', JSON.stringify(cloudPrint));
            } catch (e) {}
          }
        }
      } catch (err) {
        console.warn('Initial cloud sync notice:', err);
      }
    }
    loadCloudRecords();
  }, [currentUser, adminUser]);

  // Offline & Online Network Detection + Sync State
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  // Background Cache: Download 21k medicines into IndexedDB for 100% offline access
  useEffect(() => {
    downloadMedicinesForOffline();

    // Check pending count initially
    getPendingPrescriptionsCount().then(setPendingSyncCount);

    const handleOnline = async () => {
      setIsOnline(true);
      // Auto-sync any queued offline prescriptions to Supabase cloud!
      const synced = await syncPendingPrescriptionsToCloud();
      if (synced > 0) {
        getPendingPrescriptionsCount().then(setPendingSyncCount);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleSyncedEvent = () => {
      getPendingPrescriptionsCount().then(setPendingSyncCount);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('rx_offline_synced', handleSyncedEvent);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('rx_offline_synced', handleSyncedEvent);
    };
  }, []);

  // Periodic background check to dispatch scheduled auto follow-up SMS when due
  useEffect(() => {
    const phone = currentUser?.phone;
    if (!phone) return;
    triggerAutoFollowupCheck(phone);
    const id = setInterval(() => triggerAutoFollowupCheck(phone), 15 * 60 * 1000);
    return () => clearInterval(id);
  }, [currentUser?.phone]);

  // Listen to beforeprint / afterprint to expand mobile viewport so printing from phone/tablet fills entire sheet without narrow cutoff or vertical border
  useEffect(() => {
    const handleBeforePrint = () => {
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) {
        meta.setAttribute('data-original-content', meta.getAttribute('content') || '');
        meta.setAttribute('content', 'width=1024');
      }
    };

    const handleAfterPrint = () => {
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) {
        const orig = meta.getAttribute('data-original-content') || 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
        meta.setAttribute('content', orig);
      }
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);

  // Save records to doctor's separate localStorage and async backup to Supabase
  const saveRecordsToStorage = (records, recordToSync = null) => {
    setPatientRecords(records);
    const docKey = getDoctorStorageKey(currentUser?.phone);
    try {
      localStorage.setItem(docKey, JSON.stringify(records));
    } catch (e) {
      console.error('Failed to save patient records to storage:', e);
    }

    // Async push to Supabase cloud if online, or queue for offline auto-sync
    if (recordToSync) {
      if (navigator.onLine) {
        savePrescriptionToCloud(recordToSync, currentUser?.phone).catch(async (err) => {
          console.warn('Cloud sync error, queuing locally:', err);
          await queuePendingPrescription(recordToSync, currentUser?.phone);
          const count = await getPendingPrescriptionsCount();
          setPendingSyncCount(count);
        });
      } else {
        // Queue for offline auto-sync
        queuePendingPrescription(recordToSync, currentUser?.phone).then(async () => {
          const count = await getPendingPrescriptionsCount();
          setPendingSyncCount(count);
        });
      }
    }
  };

  // Helper to save or update current prescription into history
  const saveCurrentPrescriptionToHistory = () => {
    if (!patient.name && medicines.length === 0 && !diagnosis) {
      return null; // Blank prescription, no need to auto-save
    }

    const currentRecordId = editingRecordId || ('rec-' + (patient.rxId || Date.now()));

    const newRecord = {
      id: currentRecordId,
      date: patient.date || getTodayDateString(),
      timestamp: Date.now(),
      patient: { ...patient },
      // Save current doctor details so public QR view displays full doctor header.
      // show_footer snapshot lets the public view respect the admin footer
      // setting + the doctor's Pad Settings footer choice.
      doctor: { ...doctor, show_footer: currentUser?.show_footer !== undefined ? currentUser.show_footer : doctor.show_footer },
      doctorProfile: { ...doctor, show_footer: currentUser?.show_footer !== undefined ? currentUser.show_footer : doctor.show_footer },
      complaints: [...complaints],
      pastHistory: [...pastHistory],
      vitals: { ...vitals },
      diagnosis,
      investigations: [...investigations],
      medicines: [...medicines],
      adviceList: [...adviceList],
      nextVisit,
      specialNote,
      format: printSettings?.format || 'format1',
      printSettings: { ...printSettings },
      isFollowUpDone: false,
      followUpDate: nextVisit
        ? computeFollowUpDueDate(patient.date || getTodayDateString(), nextVisit)
        : null
    };

    const existingIdx = patientRecords.findIndex(r => 
      r.id === currentRecordId || 
      (r.patient?.rxId && patient.rxId && r.patient.rxId === patient.rxId)
    );

    // If saving a new prescription, enforce subscription usage limit and increment consumed counter
    if (existingIdx < 0) {
      const perms = getPlanPermissions(currentUser?.plan, currentUser);
      const maxLimit = perms.prescriptionLimit;

      if (maxLimit !== Infinity && consumedCount >= maxLimit) {
        alert(`⚠️ প্রেসক্রিপশন লিমিট অতিক্রম করেছে!\n\nআপনার প্যাকেজ লিমিট (${maxLimit}টি) পূর্ণ হয়ে গেছে। অনুগ্রহ করে লিমিট বাড়াতে অ্যাডমিনের সাথে যোগাযোগ করুন (WhatsApp: 01780960370)।`);
      }

      // Deduct 1 from remaining / increment consumed counter monotonically
      const nextConsumed = (consumedCount || 0) + 1;
      setConsumedCount(nextConsumed);
      if (currentUser?.phone) {
        const cleanPhone = currentUser.phone.replace(/\s+/g, '');
        try {
          localStorage.setItem(`amar_rx_consumed_${cleanPhone}`, String(nextConsumed));
          saveDoctorUsageCountToCloud(currentUser.phone, nextConsumed);
        } catch (e) {}
      }
    }

    let updated;
    if (existingIdx >= 0) {
      updated = [...patientRecords];
      updated[existingIdx] = { ...updated[existingIdx], ...newRecord };
    } else {
      updated = [newRecord, ...patientRecords];
    }

    setEditingRecordId(currentRecordId);
    saveRecordsToStorage(updated, newRecord);

    // Update Recent Suggestions permanently only when prescription is saved/printed
    try {
      // 1. Recent Complaints
      if (complaints && complaints.length > 0) {
        const RECENT_COMPLAINTS_KEY = 'amar_rx_recent_complaints';
        const savedComplaints = JSON.parse(localStorage.getItem(RECENT_COMPLAINTS_KEY) || '[]');
        let mergedComplaints = [...savedComplaints];
        complaints.forEach(item => {
          if (!item.text) return;
          mergedComplaints = [
            { text: item.text },
            ...mergedComplaints.filter(c => c.text !== item.text)
          ];
        });
        localStorage.setItem(RECENT_COMPLAINTS_KEY, JSON.stringify(mergedComplaints.slice(0, 10)));
      }

      // 1b. Recent Past History
      if (pastHistory && pastHistory.length > 0) {
        const RECENT_PAST_HISTORY_KEY = 'amar_rx_recent_past_history';
        const savedPast = JSON.parse(localStorage.getItem(RECENT_PAST_HISTORY_KEY) || '[]');
        let mergedPast = [...savedPast];
        pastHistory.forEach(item => {
          if (!item.text) return;
          mergedPast = [{ text: item.text }, ...mergedPast.filter(c => c.text !== item.text)];
        });
        localStorage.setItem(RECENT_PAST_HISTORY_KEY, JSON.stringify(mergedPast.slice(0, 10)));
      }

      // 2. Recent Diagnoses
      if (diagnosis && diagnosis.trim()) {
        const RECENT_DIAGNOSES_KEY = 'amar_rx_recent_diagnoses';
        const savedDiagnoses = JSON.parse(localStorage.getItem(RECENT_DIAGNOSES_KEY) || '[]');
        const diagItems = diagnosis.split(',').map(d => d.trim()).filter(Boolean);
        let mergedDiagnoses = [...savedDiagnoses];
        diagItems.forEach(d => {
          mergedDiagnoses = [d, ...mergedDiagnoses.filter(x => x !== d)];
        });
        localStorage.setItem(RECENT_DIAGNOSES_KEY, JSON.stringify(mergedDiagnoses.slice(0, 10)));
      }

      // 3. Recent Investigations
      if (investigations && investigations.length > 0) {
        const RECENT_INVESTIGATIONS_KEY = 'amar_rx_recent_investigations';
        const savedInv = JSON.parse(localStorage.getItem(RECENT_INVESTIGATIONS_KEY) || '[]');
        let mergedInv = [...savedInv];
        investigations.forEach(inv => {
          if (!inv) return;
          mergedInv = [inv, ...mergedInv.filter(x => x !== inv)];
        });
        localStorage.setItem(RECENT_INVESTIGATIONS_KEY, JSON.stringify(mergedInv.slice(0, 10)));
      }

      // 4. Recent Medicines
      if (medicines && medicines.length > 0) {
        const RECENT_MEDICINES_KEY = 'amar_rx_recent_medicines';
        const savedMeds = JSON.parse(localStorage.getItem(RECENT_MEDICINES_KEY) || '[]');
        let mergedMeds = [...savedMeds];
        medicines.forEach(m => {
          if (!m.brandName) return;
          mergedMeds = [
            {
              type: m.type || 'Tab',
              brandName: m.brandName,
              genericName: m.genericName || '',
              strength: m.strength || '',
              dosage: m.dosage || '1+0+1',
              unit: m.unit || '',
              instruction: m.instruction || '',
              duration: m.duration || ''
            },
            ...mergedMeds.filter(x => 
              (x.brandName || '').toLowerCase() !== (m.brandName || '').toLowerCase() ||
              x.type !== m.type
            )
          ];
        });
        localStorage.setItem(RECENT_MEDICINES_KEY, JSON.stringify(mergedMeds.slice(0, 10)));
      }

      // 5. Recent Advice
      if (adviceList && adviceList.length > 0) {
        const RECENT_ADVICE_KEY = 'amar_rx_recent_advice';
        const savedAdvice = JSON.parse(localStorage.getItem(RECENT_ADVICE_KEY) || '[]');
        let mergedAdvice = [...savedAdvice];
        adviceList.forEach(adv => {
          if (!adv) return;
          mergedAdvice = [adv, ...mergedAdvice.filter(x => x !== adv)];
        });
        localStorage.setItem(RECENT_ADVICE_KEY, JSON.stringify(mergedAdvice.slice(0, 10)));
      }

      // Notify all sections that recents have updated for the next patient/prescription
      window.dispatchEvent(new Event('rx_recent_updated'));
    } catch (err) {
      console.warn('Failed to sync recent suggestions:', err);
    }

    return newRecord;
  };

  // Load a historic prescription into editor for Re-Editing
  const handleLoadPrescription = (record) => {
    if (!record) return;
    setEditingRecordId(record.id);
    if (record.patient) setPatient(record.patient);
    if (record.complaints) setComplaints(record.complaints);
    setPastHistory(record.pastHistory || []);
    if (record.vitals) setVitals(record.vitals);
    setDiagnosis(record.diagnosis || '');
    if (record.investigations) setInvestigations(record.investigations);
    if (record.medicines) setMedicines(record.medicines);
    if (record.adviceList) setAdviceList(record.adviceList);
    setNextVisit(record.nextVisit || '');
    setSpecialNote(record.specialNote || '');
  };

  // 1-Click direct reprint from history
  const handleReprintPrescription = (record) => {
    handleLoadPrescription(record);
    // Close dashboard modal so screen is clean
    setIsDashboardOpen(false);
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) {
      meta.setAttribute('content', 'width=1024');
    }
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        if (meta) {
          meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
        }
      }, 1000);
    }, 250);
  };

  // Delete a patient record from history and Supabase cloud
  const handleDeleteRecord = (recordId) => {
    const deletedRecord = patientRecords.find(r => r.id === recordId);
    // Functional update so a stale closure can never resurrect/drop other
    // records, and persist under THIS doctor's storage key (the generic
    // 'amar_rx_records' key left the doctor's cached list untouched, so a
    // later reload/cloud merge could bring back a mismatched list).
    setPatientRecords(prev => {
      const updated = prev.filter(r => r.id !== recordId);
      try {
        localStorage.setItem(getDoctorStorageKey(currentUser?.phone), JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    deletePrescriptionFromCloud(recordId);
    // Tombstone the id so a failed/offline cloud delete cannot resurrect
    // the record (and its fee) on the next load; load retries the delete.
    try {
      const tombKey = `amar_rx_deleted_records_${String(currentUser?.phone || '').replace(/\s+/g, '')}`;
      const tomb = JSON.parse(localStorage.getItem(tombKey) || '[]');
      if (!tomb.includes(String(recordId))) tomb.push(String(recordId));
      localStorage.setItem(tombKey, JSON.stringify(tomb.slice(-500)));
    } catch {}

    // Deleting TODAY's record must also minus its fee from Today's
    // Collection. The collection counts today's records PLUS unmatched
    // serial/queue entries, so removing only the record made the
    // patient's serial "unmatched" and its fee was counted again via
    // the queue (10 x 500 stayed 5000 after deleting one). Cancelling
    // the matching serial is the consistent semantics: the visit is
    // removed, so its serial is removed too. Serial-only patients (fee
    // paid, no prescription yet) are untouched and still counted, and a
    // same-day re-prescription still counts via its new record.
    const recordDate = deletedRecord?.date || deletedRecord?.patient?.date || '';
    const todayStr = getTodayDateString();
    const docPhone = currentUser?.phone || doctor?.phone;
    if (deletedRecord && recordDate === todayStr && docPhone) {
      const normPhone = (v) => {
        let d = String(v || '').replace(/\D/g, '');
        if (d.length === 13 && d.startsWith('880')) d = '0' + d.slice(3);
        return d;
      };
      const normName = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const recPhone = normPhone(deletedRecord.patient?.phone);
      const recName = normName(deletedRecord.patient?.name);
      const recFee = Number(deletedRecord.patient?.visitFee ?? deletedRecord.visitFee);
      // Best single match: must agree on phone/name where both sides
      // have them (siblings sharing a phone must not cancel each
      // other), prefer both-fields match, then a completed serial (the
      // one this prescription came from), then equal fee.
      const findSerialMatch = (list) => {
        let best = null;
        let bestScore = -1;
        (list || []).forEach(item => {
          const qDate = item.appointmentDate || item.date || todayStr;
          if (qDate !== todayStr) return;
          if (item.status === 'cancelled' || item.status === 'canceled') return;
          const qPhone = normPhone(item.phone);
          const qName = normName(item.patientName);
          const phoneMatch = Boolean(recPhone && qPhone && recPhone === qPhone);
          const nameMatch = Boolean(recName && qName && recName === qName);
          if (!phoneMatch && !nameMatch) return;
          if (recPhone && qPhone && !phoneMatch) return;
          if (recName && qName && !nameMatch) return;
          let score = (phoneMatch && nameMatch) ? 4 : phoneMatch ? 3 : 2;
          if (item.status === 'completed') score += 2;
          else if (item.status === 'in_consultation') score += 1;
          if (!Number.isNaN(recFee) && Number(item.visitFee) === recFee) score += 1;
          if (score > bestScore) { bestScore = score; best = item; }
        });
        return best;
      };
      const cancelSerial = (item) => {
        if (!item?.id) return;
        cancelledQueueIdsRef.current.add(item.id);
        setTodayQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: 'cancelled' } : q));
        updateAppointmentStatusInCloud(item.id, 'cancelled', docPhone, todayStr);
      };
      const stateMatch = findSerialMatch(todayQueue);
      if (stateMatch) {
        cancelSerial(stateMatch);
      } else {
        // Serial may exist in cloud but not yet in local state (poll
        // lag / another device); check there so it cannot resurrect
        // the fee on the next sync.
        fetchAppointmentsFromCloud(docPhone, todayStr)
          .then(list => cancelSerial(findSerialMatch(list)))
          .catch(() => {});
      }
    }

    // If currently editing this record, reset editing state
    if (editingRecordId === recordId) {
      setEditingRecordId(null);
    }
  };

  // Toggle follow-up complete/pending status
  const handleToggleFollowUpStatus = (recordId) => {
    let toggledRecord = null;
    const updated = patientRecords.map(r => {
      if (r.id === recordId) {
        toggledRecord = { ...r, isFollowUpDone: !r.isFollowUpDone };
        return toggledRecord;
      }
      return r;
    });
    saveRecordsToStorage(updated, toggledRecord);
  };

  // Dark Mode State with localStorage persistence
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem('amar_rx_theme');
      return saved === 'dark';
    } catch (e) {
      return false;
    }
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('amar_rx_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('amar_rx_theme', 'light');
    }
  }, [darkMode]);

  const toggleDarkMode = () => {
    setDarkMode(prev => !prev);
  };

  // Multi-Font Typography State with localStorage persistence (Default: Hind Siliguri + Roboto)
  const [selectedFontId, setSelectedFontId] = useState(() => {
    try {
      const saved = localStorage.getItem('amar_rx_font_id');
      if (saved && FONT_PAIR_PRESETS.some(f => f.id === saved)) {
        return saved;
      }
    } catch (e) {
      // fallback
    }
    return 'hind-roboto'; // Default font: Hind Siliguri + Roboto
  });

  const selectedFont = FONT_PAIR_PRESETS.find(f => f.id === selectedFontId) || FONT_PAIR_PRESETS[0];

  useEffect(() => {
    if (selectedFont) {
      document.documentElement.style.setProperty('--app-font', selectedFont.fontFamily);
      localStorage.setItem('amar_rx_font_id', selectedFontId);
    }
  }, [selectedFontId, selectedFont]);

  // UI Font Size Zoom State with localStorage persistence (Default: 108% for better readability)
  const [uiTextZoom, setUiTextZoom] = useState(() => {
    try {
      const saved = localStorage.getItem('amar_rx_ui_zoom');
      if (saved) {
        const parsed = Number(saved);
        if (parsed <= 100) return 108; // Upgrade previous 100% to 108%
        return parsed;
      }
    } catch (e) {}
    return 108;
  });

  useEffect(() => {
    document.documentElement.style.setProperty('--ui-text-zoom', `${uiTextZoom}%`);
    localStorage.setItem('amar_rx_ui_zoom', String(uiTextZoom));
  }, [uiTextZoom]);

  const handleSelectFontId = (fontId) => {
    setSelectedFontId(fontId);
  };

  // Print pad settings (Blank Header/Footer for pre-printed pads, Paper size A4/Letter, Scale, Multi-page)
  const [printSettings, setPrintSettings] = useState(() => {
    try {
      const savedUser = localStorage.getItem('amar_rx_current_user');
      const phone = savedUser ? JSON.parse(savedUser).phone : null;
      const userSettingsKey = phone ? `amar_rx_print_settings_${phone.replace(/\s+/g, '')}` : 'amar_rx_print_settings';
      const saved = localStorage.getItem(userSettingsKey) || localStorage.getItem('amar_rx_print_settings');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {}

    return {
      showHeader: true, // true = print doctor header, false = blank space for pre-printed hospital pad
      headerHeightMm: 45, // height of blank header space in mm
      showFooter: true, // true = print software/emergency footer, false = blank space
      footerHeightMm: 25, // height of blank footer space in mm
      pageCount: 1, // 1 or 2 pages
      paperSize: 'A4', // 'A4' or 'Letter'
      scale: 100, // zoom/scale percentage: 80 to 120%
      printMode: 'color', // 'color' or 'bw' (Black & White high-contrast for laser printer)
      format: 'format1', // 'format1' (Header QR) or 'format2' (Bottom QR between Advice & Signature)
      fluidPrint: false // true = fluid responsive print, auto-scales to any paper size
    };
  });

  const handleUpdatePrintSettings = (newSettings) => {
    setPrintSettings(newSettings);
    const userPhone = currentUser?.phone || 'default';
    try {
      localStorage.setItem('amar_rx_print_settings', JSON.stringify(newSettings));
      if (userPhone && userPhone !== 'default') {
        localStorage.setItem(`amar_rx_print_settings_${userPhone}`, JSON.stringify(newSettings));
        savePrintSettingsToCloud(userPhone, newSettings);
      }
    } catch (e) {}
  };

  // Persist doctor profile and sync with active chamber profile & Supabase Cloud
  const handleSaveDoctor = (updatedDoctor) => {
    setDoctor(updatedDoctor);
    const userPhone = currentUser?.phone || 'default';
    const chamberId = activeChamberId || 'chamber_main';

    try {
      localStorage.setItem('amar_rx_doctor', JSON.stringify(updatedDoctor));
      if (userPhone && userPhone !== 'default') {
        localStorage.setItem(`amar_rx_doctor_${userPhone}`, JSON.stringify(updatedDoctor));
        saveDoctorProfileToCloud(userPhone, updatedDoctor);
      }
    } catch (e) {}

    setChamberProfiles(prev => {
      const idx = prev.findIndex(p => p.id === chamberId);
      let updatedList;
      if (idx >= 0) {
        updatedList = [...prev];
        updatedList[idx] = { ...prev[idx], ...updatedDoctor };
      } else {
        updatedList = [...prev, { ...updatedDoctor, id: chamberId }];
      }
      try {
        localStorage.setItem(`amar_rx_chambers_${userPhone}`, JSON.stringify(updatedList));
        saveChamberProfilesToCloud(userPhone, updatedList);
      } catch (e) {}
      return updatedList;
    });
  };

  // Switch Active Chamber Profile
  const handleSelectChamberProfile = (profile) => {
    const perms = getPlanPermissions(currentUser?.plan, currentUser);
    if (!perms.canSwitchChambers && chamberProfiles.length > 1 && profile.id !== chamberProfiles[0]?.id) {
      setIsPricingModalOpen(true);
      alert('মাল্টিপল চেম্বার সুইচিং (পপুলার, ইবনে সিনা বা একাধিক চেম্বার আলাদা পরিচালনা) ফিচারটি আপনার বর্তমান প্ল্যানে অন্তর্ভুক্ত নয়। আপগ্রেড করতে প্রাইসিং প্ল্যান দেখুন।');
      return;
    }
    setActiveChamberId(profile.id);
    setDoctor(profile);
    const userPhone = currentUser?.phone || 'default';
    try {
      localStorage.setItem(`amar_rx_active_chamber_${userPhone}`, profile.id);
      localStorage.setItem('amar_rx_doctor', JSON.stringify(profile));
      if (userPhone && userPhone !== 'default') {
        localStorage.setItem(`amar_rx_doctor_${userPhone}`, JSON.stringify(profile));
        saveDoctorProfileToCloud(userPhone, profile);
      }
    } catch (e) {}
  };

  // Add New Chamber (Opens ChamberModal in new mode)
  const handleAddNewChamber = () => {
    const perms = getPlanPermissions(currentUser?.plan, currentUser);
    if (!perms.canSwitchChambers && chamberProfiles.length >= 1) {
      setIsPricingModalOpen(true);
      alert('মাল্টিপল চেম্বার যুক্ত করার জন্য Enterprise VIP প্যাকেজ প্রয়োজন।');
      return;
    }
    setEditingChamberProfile(null);
    setIsChamberModalOpen(true);
  };

  // Edit Existing Chamber (Opens ChamberModal in edit mode)
  const handleEditChamberProfile = (chamber) => {
    setEditingChamberProfile(chamber);
    setIsChamberModalOpen(true);
  };

  // Save Chamber from ChamberModal (Add new or Update existing)
  const handleSaveChamber = (chamberData, isNew = false, setAsActive = true) => {
    const userPhone = currentUser?.phone || 'default';
    let updatedList;

    if (isNew) {
      updatedList = [...chamberProfiles, chamberData];
    } else {
      updatedList = chamberProfiles.map(p => (p.id === chamberData.id ? { ...p, ...chamberData } : p));
    }

    setChamberProfiles(updatedList);
    try {
      localStorage.setItem(`amar_rx_chambers_${userPhone}`, JSON.stringify(updatedList));
      saveChamberProfilesToCloud(userPhone, updatedList);
    } catch (e) {}

    if (setAsActive || activeChamberId === chamberData.id) {
      const updatedDoc = { ...doctor, ...chamberData };
      setActiveChamberId(chamberData.id);
      setDoctor(updatedDoc);
      try {
        localStorage.setItem(`amar_rx_active_chamber_${userPhone}`, chamberData.id);
        localStorage.setItem('amar_rx_doctor', JSON.stringify(updatedDoc));
        if (userPhone && userPhone !== 'default') {
          localStorage.setItem(`amar_rx_doctor_${userPhone}`, JSON.stringify(updatedDoc));
          saveDoctorProfileToCloud(userPhone, updatedDoc);
        }
      } catch (e) {}
    }
  };

  // Restore Default Main Chamber
  const handleRestoreMainChamber = () => {
    const userPhone = currentUser?.phone || 'default';
    const mainChamber = {
      ...DEFAULT_DOCTOR,
      ...doctor,
      id: 'chamber_main',
      chamberName: DEFAULT_DOCTOR.chamberName,
      chamberAddress: DEFAULT_DOCTOR.chamberAddress,
      visitingHours: cleanVisitingHoursText(doctor.visitingHours, doctor.visitingDays),
      appointmentPhone: DEFAULT_DOCTOR.phone
    };

    let updatedList;
    const exists = chamberProfiles.some(p => p.id === 'chamber_main');
    if (exists) {
      updatedList = chamberProfiles.map(p => (p.id === 'chamber_main' ? mainChamber : p));
    } else {
      updatedList = [mainChamber, ...chamberProfiles];
    }

    setChamberProfiles(updatedList);
    setActiveChamberId('chamber_main');
    setDoctor(mainChamber);

    try {
      localStorage.setItem(`amar_rx_chambers_${userPhone}`, JSON.stringify(updatedList));
      localStorage.setItem(`amar_rx_active_chamber_${userPhone}`, 'chamber_main');
      localStorage.setItem('amar_rx_doctor', JSON.stringify(mainChamber));
      saveChamberProfilesToCloud(userPhone, updatedList);
      if (userPhone && userPhone !== 'default') {
        localStorage.setItem(`amar_rx_doctor_${userPhone}`, JSON.stringify(mainChamber));
        saveDoctorProfileToCloud(userPhone, mainChamber);
      }
    } catch (e) {}

    alert('প্রধান চেম্বার ("' + DEFAULT_DOCTOR.chamberName + '") সফলভাবে রিস্টোর ও সক্রিয় করা হয়েছে!');
  };

  // Delete a Chamber Profile
  const handleDeleteChamberProfile = (profileId) => {
    if (chamberProfiles.length <= 1) {
      alert('কমপক্ষে একটি চেম্বার প্রোফাইল অবশ্যই থাকতে হবে।');
      return;
    }
    const userPhone = currentUser?.phone || 'default';
    const remaining = chamberProfiles.filter(p => p.id !== profileId);
    setChamberProfiles(remaining);
    try {
      localStorage.setItem(`amar_rx_chambers_${userPhone}`, JSON.stringify(remaining));
      saveChamberProfilesToCloud(userPhone, remaining);
    } catch (e) {}

    if (activeChamberId === profileId && remaining.length > 0) {
      handleSelectChamberProfile(remaining[0]);
    }
  };

  // Medicine handlers
  const handleAddMedicine = (newMed) => {
    setMedicines(prev => [...prev, newMed]);
  };

  const handleRemoveMedicine = (index) => {
    setMedicines(prev => prev.filter((_, i) => i !== index));
  };

  const handleUpdateMedicine = (index, updatedMed) => {
    setMedicines(prev => prev.map((m, i) => i === index ? updatedMed : m));
  };

  const handleReorderMedicines = (newOrder) => {
    setMedicines(newOrder);
  };

  // Apply a ready-made template: MERGE with what the doctor already wrote
  // (existing symptoms/medicines/etc. stay, template entries are added,
  // duplicates deduped; typed scalar fields are never erased). Patient
  // info is never touched. See src/lib/templateMerge.js.
  const handleApplyTemplate = (tpl) => {
    const merged = mergeTemplate(
      { diagnosis, complaints, pastHistory, vitals, investigations, medicines, adviceList, nextVisit, specialNote },
      tpl
    );
    setDiagnosis(merged.diagnosis);
    setComplaints(merged.complaints);
    setPastHistory(merged.pastHistory);
    setVitals(merged.vitals);
    setInvestigations(merged.investigations);
    setMedicines(merged.medicines);
    setAdviceList(merged.adviceList);
    setNextVisit(merged.nextVisit);
    setSpecialNote(merged.specialNote);
  };

  // Reset entire prescription for new patient (Auto-saves current to history if has data)
  const handleNewPrescription = (forceReset = false) => {
    // If current prescription has patient name or medicines and not forced, save to history before reset
    if (!forceReset && (patient.name || medicines.length > 0)) {
      saveCurrentPrescriptionToHistory();
    }

    setEditingRecordId(null);
    setActiveQueuePatientId(null);
    clearActiveQueueSnapshot();
    setPatient({
      name: '',
      age: '',
      ageUnit: 'Y',
      gender: 'Male',
      date: getTodayDateString(),
      rxId: generateRxId(),
      weight: '',
      weightUnit: 'kg',
      bp: '',
      phone: '',
      visitFee: '',
      paymentStatus: 'paid',
      bookingSource: ''
    });
    setComplaints([]);
    setPastHistory([]);
    setVitals({ bp: '', pulse: '', temp: '', weight: '', spo2: '', rbs: '', heart: '', lungs: '', abdomen: '', customOE: [] });
    setDiagnosis('');
    setInvestigations([]);
    setMedicines([]);
    setAdviceList([]);
    setNextVisit('');
    setSpecialNote('');
  };

  const saveInProgressRef = useRef(false);

  // One shared save path for "Print and Save" and save-only (follow-up
  // patients where the doctor writes on the old prescription): identical
  // persistence, cloud sync, history, follow-up date, usage counting, SMS
  // and queue completion — save-only just skips window.print(), then the
  // form clears exactly like after printing.
  const handleSavePrescription = ({ print = true, onSaved = null } = {}) => {
    if (saveInProgressRef.current) return null; // double-click cannot save twice
    saveInProgressRef.current = true;
    const releaseSaveLock = () => { saveInProgressRef.current = false; };
    const perms = getPlanPermissions(currentUser?.plan);
    const maxLimit = perms.prescriptionLimit;

    if (!editingRecordId && maxLimit !== Infinity && consumedCount >= maxLimit) {
      alert(`⚠️ প্রেসক্রিপশন লিমিট অতিক্রম করেছে!\n\nআপনার প্যাকেজ লিমিট (${maxLimit}টি) পূর্ণ হয়ে গেছে। অনুগ্রহ করে লিমিট বাড়াতে অ্যাডমিনের সাথে যোগাযোগ করুন (WhatsApp: 01780960370)।`);
    }

    // Auto-save to patient records upon print so history is always current
    const savedRecord = saveCurrentPrescriptionToHistory();

    // Prescription SMS (only if doctor enabled it server-side and patient has a number; once per prescription)
    try {
      const smsPhone = String(patient?.phone || '').trim();
      const smsKey = savedRecord?.patient?.rxId || patient?.rxId;
      const sentKey = `amar_rx_sms_sent_${smsKey}`;
      if (savedRecord && smsPhone && smsKey && !localStorage.getItem(sentKey)) {
        localStorage.setItem(sentKey, '1');
        sendSmsNotification({
          doctorPhone: currentUser?.phone || doctor?.phone,
          type: 'prescription',
          to: smsPhone,
          vars: { patient_name: patient?.name || '', rx_id: smsKey, date: patient?.date || '' }
        });
      }
    } catch {}

    // Mark active assistant queue patient as 'completed' when doctor saves
    const docPhone = currentUser?.phone || doctor?.phone;
    if (activeQueuePatientId && docPhone) {
      const completedId = activeQueuePatientId;
      updateAppointmentStatusInCloud(completedId, 'completed', docPhone, getTodayDateString());
      setTodayQueue(prev => prev.map(item => item.id === completedId ? { ...item, status: 'completed' } : item));
      setActiveQueuePatientId(null);
      clearActiveQueueSnapshot();
    }
    
    if (!print) {
      handleNewPrescription(true);
      setTimeout(releaseSaveLock, 600);
      if (onSaved) onSaved(savedRecord);
      return savedRecord;
    }

    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) {
      meta.setAttribute('content', 'width=1024');
    }
    setTimeout(() => {
      window.print();
      handleNewPrescription(true);
      releaseSaveLock();
      setTimeout(() => {
        if (meta) {
          meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
        }
      }, 1000);
    }, 120);
  };

  const handlePrint = () => handleSavePrescription({ print: true });
  const handleSaveOnly = () => handleSavePrescription({ print: false });

  // Preview only: open the current (unsaved) prescription in a NEW TAB.
  // Nothing is saved, printed, cleared or counted — the form stays exactly
  // as it is. Data is handed over via localStorage on this device only
  // (30-minute expiry). The form's Rx ID is kept so the preview shows the
  // QR code; saving reuses that same ID, so the QR works after save.
  // window.open runs synchronously in the click
  // handler so tablet/phone Chrome popup blockers allow the tab.
  // Preview tabs opened from this workspace: token -> form fingerprint +
  // saved Rx ID once Print and Save has run for that preview.
  const previewTabsRef = useRef(new Map());

  const handlePreviewOnly = () => {
    const token = createPreviewTabPayload(window.localStorage, {
      doctor,
      patient,
      complaints,
      pastHistory,
      vitals,
      diagnosis,
      investigations,
      medicines,
      adviceList,
      nextVisit,
      specialNote,
      printSettings,
      fontId: selectedFontId,
      // Only display flags the preview needs — never credentials/session.
      currentUser: currentUser
        ? {
            plan: currentUser.plan,
            show_qr: currentUser.show_qr,
            has_watermark: currentUser.has_watermark,
            show_footer: currentUser.show_footer,
          }
        : null,
    });
    if (!token) {
      alert('প্রিভিউ খোলা যায়নি। আবার চেষ্টা করুন।\nCould not open preview. Please try again.');
      return;
    }
    previewTabsRef.current.set(token, {
      fingerprint: previewFormFingerprint({
        patient, complaints, pastHistory, vitals, diagnosis, investigations,
        medicines, adviceList, nextVisit, specialNote,
      }),
      savedRxId: null,
    });
    const previewTab = window.open(`/login?preview=${token}`, '_blank');
    if (!previewTab) {
      previewTabsRef.current.delete(token);
      alert('ব্রাউজার নতুন ট্যাব খুলতে দেয়নি। এই সাইটের জন্য popup/tab allow করে আবার Preview চাপুন।\nYour browser blocked the new tab. Please allow popups/tabs for this site and tap Preview again.');
    }
  };

  // Preview tab "Print and Save": the preview tab asks THIS workspace tab
  // (its opener) to save, so the exact existing save path runs — database/
  // cloud save, serial completion, collection counting, Rx ID/QR, SMS and
  // form clear behave exactly like the normal Print and Save button. The
  // only difference: printing happens in the preview tab (with the saved
  // Rx ID/QR) instead of here. Re-saving an already-saved record updates
  // the same record (existing dedupe by Rx ID), never double-counts.
  const handlePreviewPrintSaveRequest = (event) => {
    if (event.origin !== window.location.origin) return;
    if (!isPreviewPrintSaveRequest(event.data)) return;
    const { token } = event.data;
    const reply = (payload) => {
      try {
        event.source?.postMessage(
          { type: PREVIEW_PRINT_SAVE_RESULT, token, ...payload },
          event.origin
        );
      } catch {}
    };
    const entry = previewTabsRef.current.get(token);
    if (!entry) {
      reply({ ok: false, reason: 'unknown-preview' });
      return;
    }
    if (entry.savedRxId) {
      // Already saved from this preview — just let it print again.
      reply({ ok: true, alreadySaved: true, rxId: entry.savedRxId, showQr: currentUser?.show_qr });
      return;
    }
    const currentFingerprint = previewFormFingerprint({
      patient, complaints, pastHistory, vitals, diagnosis, investigations,
      medicines, adviceList, nextVisit, specialNote,
    });
    if (currentFingerprint !== entry.fingerprint) {
      reply({ ok: false, reason: 'form-changed' });
      return;
    }
    let replied = false;
    const result = handleSavePrescription({
      print: false,
      onSaved: (savedRecord) => {
        replied = true;
        if (!savedRecord) {
          reply({ ok: false, reason: 'nothing-to-save' });
          return;
        }
        const rxId = savedRecord.patient?.rxId || patient?.rxId || '';
        entry.savedRxId = rxId;
        reply({ ok: true, rxId, showQr: currentUser?.show_qr });
      },
    });
    if (!replied && !result) {
      // Save lock was busy (another save just ran) — never pretend saved.
      reply({ ok: false, reason: 'save-busy' });
    }
  };

  // Listen once; always call the latest handler (fresh form state).
  const previewPrintSaveHandlerRef = useRef(null);
  useEffect(() => {
    previewPrintSaveHandlerRef.current = handlePreviewPrintSaveRequest;
  });
  useEffect(() => {
    const listener = (event) => previewPrintSaveHandlerRef.current?.(event);
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);

  const handleLoginSuccess = (userData, remember = true) => {
    // 1 Month = 30 days validity if remember me checked, else 1 day session
    const validityDurationMs = remember 
      ? 30 * 24 * 60 * 60 * 1000 
      : 24 * 60 * 60 * 1000;

    // Never persist credential material in the session copy.
    const { password_hash: _ph, password: _pw, ...safeUserData } = userData || {};
    const sessionUser = {
      ...safeUserData,
      rememberMe: remember,
      expiresAt: Date.now() + validityDurationMs
    };

    setCurrentUser(sessionUser);
    try {
      localStorage.setItem('amar_rx_current_user', JSON.stringify(sessionUser));
    } catch (e) {}
    
    // Auto populate doctor profile with registered doctor details
    if (userData.full_name) {
      const userPhone = userData.phone || 'default';
      let existingProfile = null;
      try {
        const savedPerUser = localStorage.getItem(`amar_rx_doctor_${userPhone}`);
        if (savedPerUser) existingProfile = JSON.parse(savedPerUser);
      } catch (e) {}

      const initialDoc = {
        ...DEFAULT_DOCTOR,
        name: userData.full_name,
        degrees: userData.degrees || DEFAULT_DOCTOR.degrees,
        specialty: userData.specialty || DEFAULT_DOCTOR.specialty,
        bmdcReg: userData.bmdc_reg || DEFAULT_DOCTOR.bmdcReg,
        phone: userData.phone || DEFAULT_DOCTOR.phone,
        workplace: userData.workplace || DEFAULT_DOCTOR.workplace,
        chamberName: userData.chamber_name || DEFAULT_DOCTOR.chamberName,
        chamberAddress: userData.chamber_address || DEFAULT_DOCTOR.chamberAddress,
        visitingHours: userData.visiting_hours || DEFAULT_DOCTOR.visitingHours,
        appointmentPhone: userData.appointment_phone || DEFAULT_DOCTOR.appointmentPhone,
        has_watermark: userData.has_watermark,
        show_qr: userData.show_qr,
        can_switch_chambers: userData.can_switch_chambers,
        plan: userData.plan || 'free',
        ...(existingProfile || {})
      };
      setDoctor(initialDoc);
      try {
        localStorage.setItem('amar_rx_doctor', JSON.stringify(initialDoc));
      } catch (e) {}

      // Load or initialize user's chamber profiles
      let userChambers = [];
      try {
        const raw = localStorage.getItem(`amar_rx_chambers_${userPhone}`);
        if (raw) userChambers = JSON.parse(raw);
      } catch (e) {}

      if (!userChambers || userChambers.length === 0) {
        const defaultProfile = { ...initialDoc, id: 'chamber_main' };
        userChambers = [defaultProfile];
        try {
          localStorage.setItem(`amar_rx_chambers_${userPhone}`, JSON.stringify(userChambers));
          localStorage.setItem(`amar_rx_active_chamber_${userPhone}`, 'chamber_main');
        } catch (e) {}
      }
      setChamberProfiles(userChambers);
      const savedActiveId = localStorage.getItem(`amar_rx_active_chamber_${userPhone}`);
      const activeChamber = userChambers.find(c => c.id === savedActiveId) || userChambers[0];
      setActiveChamberId(activeChamber.id);
      setDoctor(prev => ({ ...prev, ...activeChamber }));

      // Fetch cloud profiles immediately on login so new device gets cloud updates right away
      fetchDoctorProfileFromCloud(userPhone).then(cloudDoc => {
        if (cloudDoc && typeof cloudDoc === 'object' && cloudDoc.name) {
          setDoctor(prev => ({ ...prev, ...cloudDoc }));
          try {
            localStorage.setItem('amar_rx_doctor', JSON.stringify(cloudDoc));
            localStorage.setItem(`amar_rx_doctor_${userPhone}`, JSON.stringify(cloudDoc));
          } catch (e) {}
        }
      }).catch(() => {});

      fetchChamberProfilesFromCloud(userPhone).then(cloudChambers => {
        if (cloudChambers && Array.isArray(cloudChambers) && cloudChambers.length > 0) {
          setChamberProfiles(cloudChambers);
          try {
            localStorage.setItem(`amar_rx_chambers_${userPhone}`, JSON.stringify(cloudChambers));
          } catch (e) {}
          const activeCh = cloudChambers.find(c => c.id === savedActiveId) || cloudChambers[0];
          if (activeCh) {
            setActiveChamberId(activeCh.id);
            setDoctor(prev => ({ ...prev, ...activeCh }));
            try {
              localStorage.setItem(`amar_rx_active_chamber_${userPhone}`, activeCh.id);
              localStorage.setItem('amar_rx_doctor', JSON.stringify(activeCh));
            } catch (e) {}
          }
        }
      }).catch(() => {});

      // Fetch cloud print settings immediately on login
      fetchPrintSettingsFromCloud(userPhone).then(cloudPrint => {
        if (cloudPrint && typeof cloudPrint === 'object') {
          setPrintSettings(prev => ({ ...prev, ...cloudPrint }));
          try {
            localStorage.setItem(`amar_rx_print_settings_${userPhone}`, JSON.stringify(cloudPrint));
            localStorage.setItem('amar_rx_print_settings', JSON.stringify(cloudPrint));
          } catch (e) {}
        }
      }).catch(() => {});
    }
  };

  const handleAdminLoginSuccess = (adminData, remember = true) => {
    const sessionAdmin = {
      ...adminData,
      role: adminData?.role === 'team' ? 'team' : 'admin',
      loginTime: Date.now(),
      expiresAt: remember ? (Date.now() + 7 * 24 * 60 * 60 * 1000) : (Date.now() + 12 * 60 * 60 * 1000)
    };
    setAdminUser(sessionAdmin);
    setIsAdminPanelOpen(true);
    try {
      localStorage.setItem('amar_rx_admin_user', JSON.stringify(sessionAdmin));
    } catch (e) {}
  };

  const handleAdminLogout = () => {
    clearAuthToken('admin');
    clearAuthToken('team');
    setAdminUser(null);
    setIsAdminPanelOpen(false);
    try {
      localStorage.removeItem('amar_rx_admin_user');
    } catch (e) {}
  };

  const handleLogout = () => {
    clearAuthToken('doctor');
    clearAuthToken('admin');
    clearAuthToken('team');
    setCurrentUser(null);
    setAdminUser(null);
    setPatientRecords([]);
    setDoctor(DEFAULT_DOCTOR);
    try {
      localStorage.removeItem('amar_rx_current_user');
      localStorage.removeItem('amar_rx_admin_user');
    } catch (e) {}
  };

  // Determine if authentication is active
  const isAuthenticated = Boolean(currentUser || adminUser);

  // If visited via QR Code scan (?rx=RX-1234) or Direct Online Booking Link (?book=017...), show patient public portal
  if (publicRxId || publicBookDoctorPhone) {
    return (
      <Suspense fallback={null}>
        <PublicPrescriptionView
          rxId={publicRxId}
          bookDoctorPhone={publicBookDoctorPhone}
          bookChamberId={publicBookChamberId}
          onBackToApp={() => {
            setPublicRxId(null);
            setPublicBookDoctorPhone(null);
            window.history.replaceState({}, '', window.location.pathname);
          }}
        />
      </Suspense>
    );
  }

  // If visited via Assistant Link (?assistant=true or ?portal=assistant), show Assistant Portal
  if (isAssistantView) {
    return (
      <Suspense fallback={null}>
        <AssistantPortal
          initialDoctorPhone={new URLSearchParams(window.location.search).get('doc') || currentUser?.phone || doctor?.phone || ''}
          onBackToDoctor={() => {
            setIsAssistantView(false);
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              url.searchParams.delete('assistant');
              url.searchParams.delete('portal');
              window.history.replaceState({}, '', url.toString());
            }
          }}
        />
      </Suspense>
    );
  }

  // Landing-page guard: this app must appear ONLY via /login (Doctor Login
  // click) or via one of the public views above. If the SPA is ever loaded
  // at / without those (e.g. local dev, or a misconfigured rewrite), do not
  // show the login gate or the workspace here — point back to the landing
  // page, which is the main page at /.
  if (!isLoginRoute) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-950 p-4">
        <div className="max-w-md w-full text-center text-slate-200">
          <h1 className="text-2xl font-bold text-white">আমার প্রেসক্রিপশন</h1>
          <p className="mt-2 text-sm text-slate-400">
            Amar Prescription — Digital Prescription Software for Doctors
          </p>
          <p className="mt-4 text-sm text-slate-300">
            The main page is the landing page. Doctors, please use Doctor Login to open the prescription workspace.
          </p>
          <p className="mt-1 text-sm text-slate-400">
            মূল পাতাটি হলো ল্যান্ডিং পেজ। ডাক্তারগণ প্রেসক্রিপশন লিখতে Doctor Login-এ ক্লিক করুন।
          </p>
          <a
            href="/login"
            className="mt-6 inline-block px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-bold"
          >
            Doctor Login / ডাক্তার লগইন
          </a>
          <div className="mt-4">
            <a href="/" className="text-xs text-teal-400 hover:underline">
              ← Back to home / হোমে ফিরুন
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={null}>
    <div className={`min-h-screen bg-slate-100/70 text-slate-800 flex flex-col font-sans ${
      viewMode === 'split' ? 'lg:h-screen lg:overflow-hidden' : ''
    }`}>
      
      {/* 1. If Admin is logged in, show dedicated Admin Panel View ONLY */}
      {adminUser ? (
        <AdminPanelModal
          isOpen={true}
          onClose={handleAdminLogout}
          adminUser={adminUser}
          onAdminLogout={handleAdminLogout}
          darkMode={darkMode}
        />
      ) : !currentUser ? (
        /* 2. STRICT SECURITY GATE: If user is not logged in, DO NOT RENDER any dashboard, editor, or prescription UI! */
        <div className="min-h-screen w-full flex items-center justify-center bg-slate-950 p-4 relative overflow-hidden">
          
          {/* Animated Medical Gradient Mesh Background */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            {/* Ambient Background Grid */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#0f172a_1px,transparent_1px),linear-gradient(to_bottom,#0f172a_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] opacity-35"></div>

            {/* Glowing Animated Blobs */}
            <div className="absolute -top-32 -left-32 w-96 h-96 bg-teal-500/20 rounded-full blur-3xl animate-blob-1"></div>
            <div className="absolute -bottom-32 -right-32 w-[28rem] h-[28rem] bg-emerald-500/15 rounded-full blur-3xl animate-blob-2"></div>
            <div className="absolute top-1/3 right-1/4 w-80 h-80 bg-cyan-500/15 rounded-full blur-3xl animate-blob-3"></div>
            <div className="absolute bottom-1/4 left-1/4 w-72 h-72 bg-teal-600/10 rounded-full blur-3xl animate-blob-1"></div>

            {/* Subtle Center Spotlight behind modal */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[34rem] h-[34rem] bg-teal-400/10 rounded-full blur-3xl"></div>
          </div>

          <AuthModal
            isOpen={true}
            onClose={() => {}}
            onLoginSuccess={handleLoginSuccess}
            onAdminLoginSuccess={handleAdminLoginSuccess}
            onOpenAssistantPortal={() => setIsAssistantView(true)}
            isForced={true}
          />
        </div>
      ) : (
        /* 3. Doctor is fully authenticated: Render doctor workspace */
        <>
          {/* Top Navbar */}
          <Navbar
            viewMode={viewMode}
            onSetViewMode={handleSetViewMode}
            onOpenDashboard={() => setIsDashboardOpen(true)}
            onOpenDoctorSettings={() => setIsDoctorModalOpen(true)}
            onOpenTemplates={() => setIsTemplatesModalOpen(true)}
            onNewPrescription={handleNewPrescription}
            onPrint={handlePrint}
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
            selectedFontId={selectedFontId}
            onSelectFontId={handleSelectFontId}
            fontPresets={FONT_PAIR_PRESETS}
            savedCount={consumedCount}
            currentUser={currentUser}
            adminUser={adminUser}
            isOnline={isOnline}
            pendingSyncCount={pendingSyncCount}
            onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
            onOpenAuth={() => setIsAuthModalOpen(true)}
            onLogout={handleLogout}
            doctor={doctor}
            chamberProfiles={chamberProfiles}
            activeChamberId={activeChamberId}
            onSelectChamberProfile={handleSelectChamberProfile}
            onDeleteChamberProfile={handleDeleteChamberProfile}
            onAddNewChamber={handleAddNewChamber}
            onEditChamberProfile={handleEditChamberProfile}
            onRestoreMainChamber={handleRestoreMainChamber}
            onOpenPricing={() => setIsPricingModalOpen(true)}
            onOpenAssistantModal={() => setIsDoctorAssistantModalOpen(true)}
            waitingCount={todayQueue.filter(i => i.status === 'waiting' || i.status === 'in_consultation').length}
            hasUnreadUpdates={appUpdates.length > 0 && appUpdates[0]?.id !== lastSeenUpdateId}
            onOpenUpdates={() => {
              setIsUpdatesModalOpen(true);
              if (appUpdates[0]?.id) {
                setLastSeenUpdateId(appUpdates[0].id);
                try {
                  localStorage.setItem('amar_rx_last_seen_update_id', appUpdates[0].id);
                } catch {}
              }
            }}
          />
          <div className="h-14 sm:h-15 shrink-0 no-print" />

      {/* Main Content Area. Split-mode overflow-hidden is lg-only: on mobile
          it would make <main> the scroll container for the sticky tab bar,
          whose top-14 offset then double-counts the fixed header height and
          leaves a large empty gap under the header. */}
      <main className={`w-full mx-auto p-2 sm:p-4 md:p-5 lg:p-6 ${
        viewMode === 'split' 
          ? 'max-w-[1600px] flex-1 flex flex-col min-h-0 lg:overflow-hidden' 
          : 'flex-1 max-w-7xl'
      }`}>
        
        {/* EZ mode step indicator */}
        {viewMode === 'ez' && (
          <EzStepIndicator step={ezStep} onSelectStep={handleSetEzStep} />
        )}

        {/* Mobile Tab Navigator (visible on small screens when in editor view) */}
        {(viewMode === 'editor' || viewMode === 'split') && (
          <MobileSectionTabs
            activeTab={mobileTab}
            onSelectTab={setMobileTab}
            counts={{
              complaints: complaints.length,
              medicines: medicines.length,
              advice: adviceList.length
            }}
          />
        )}

        {/* Dynamic Responsive Layout */}
        <div className={`print:block print:w-full ${
          viewMode === 'split' 
            ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-6 flex-1 min-h-0' 
            : 'grid grid-cols-1 gap-6'
        }`}>
          
          {/* LEFT: Editor Pane (EZ: one section per step, same shared state) */}
          {(viewMode === 'editor' || viewMode === 'split' || (viewMode === 'ez' && EZ_STEPS[clampEzStep(ezStep)].id !== 'preview')) && (
            <div className={`no-print space-y-4 ${
              viewMode === 'split' 
                ? 'lg:col-span-7 xl:col-span-6 h-full overflow-y-auto pr-2' 
                : 'max-w-4xl mx-auto w-full'
            }`}>
              
              {/* Patient Demographics */}
              <div className={`transition-all ${viewMode === 'ez' ? (EZ_STEPS[clampEzStep(ezStep)].id === 'patient' ? 'block' : 'hidden') : mobileTab !== 'patient' ? 'hidden md:block' : 'block'}`}>
                <PatientInfoBar
                  patient={patient}
                  onChange={setPatient}
                  isEditing={Boolean(editingRecordId)}
                  onCancelEdit={() => setEditingRecordId(null)}
                  onReset={() => handleNewPrescription(true)}
                  queue={todayQueue}
                  onRefreshQueue={() => refreshQueueRef.current?.()}
                  isQueueRefreshing={isQueueRefreshing}
                  onSelectQueuePatient={handleLoadQueuePatient}
                  onOpenAssistantModal={() => setIsDoctorAssistantModalOpen(true)}
                />
              </div>

              {/* Clinical Symptoms, Examination & Investigations */}
              <div className={`transition-all ${viewMode === 'ez' ? (EZ_CLINICAL_STEP_IDS.includes(EZ_STEPS[clampEzStep(ezStep)].id) ? 'block' : 'hidden') : mobileTab !== 'clinical' ? 'hidden md:block' : 'block'}`}>
                <ClinicalSection
                  complaints={complaints}
                  onUpdateComplaints={setComplaints}
                  pastHistory={pastHistory}
                  onUpdatePastHistory={setPastHistory}
                  vitals={vitals}
                  onUpdateVitals={setVitals}
                  diagnosis={diagnosis}
                  onUpdateDiagnosis={setDiagnosis}
                  investigations={investigations}
                  onUpdateInvestigations={setInvestigations}
                  currentUser={currentUser}
                  onlySection={viewMode === 'ez' ? EZ_STEPS[clampEzStep(ezStep)].id : null}
                />
              </div>

              {/* Medicine Section (Fast prescribing with 1/2 Cup & Stacked Fraction) */}
              <div className={`transition-all ${viewMode === 'ez' ? (EZ_STEPS[clampEzStep(ezStep)].id === 'medicines' ? 'block' : 'hidden') : mobileTab !== 'medicines' ? 'hidden md:block' : 'block'}`}>
                <MedicineSection
                  medicines={medicines}
                  onAddMedicine={handleAddMedicine}
                  onRemoveMedicine={handleRemoveMedicine}
                  onUpdateMedicine={handleUpdateMedicine}
                  onReorderMedicines={handleReorderMedicines}
                  currentUser={currentUser}
                />
              </div>

              {/* Advice & Next Consultation Date */}
              <div className={`transition-all ${viewMode === 'ez' ? (EZ_STEPS[clampEzStep(ezStep)].id === 'advice' ? 'block' : 'hidden') : mobileTab !== 'advice' ? 'hidden md:block' : 'block'}`}>
                <AdviceSection
                  adviceList={adviceList}
                  onUpdateAdvice={setAdviceList}
                  nextVisit={nextVisit}
                  onUpdateNextVisit={setNextVisit}
                  specialNote={specialNote}
                  onUpdateSpecialNote={setSpecialNote}
                  currentUser={currentUser}
                />
              </div>

            </div>
          )}

          {/* Live Prescription Preview (WYSIWYG) - Always mounted for seamless print.
              Editor: stacked below the editor sections; Split: right pane. */}
          <div className={`${
            isLivePreviewVisible(viewMode, EZ_STEPS[clampEzStep(ezStep)].id) ? 'block' : 'hidden print:block'
          } print:w-full print:max-w-full print:block print:overflow-visible ${
            viewMode === 'split' 
              ? 'lg:col-span-5 xl:col-span-6 h-full overflow-y-auto print:overflow-visible pl-1 print:pl-0' 
              : 'max-w-[210mm] mx-auto w-full print:max-w-full'
          }`}>
            <div className="print:static">
              <PrescriptionPreview
                doctor={doctor}
                patient={patient}
                complaints={complaints}
                pastHistory={pastHistory}
                vitals={vitals}
                diagnosis={diagnosis}
                investigations={investigations}
                medicines={medicines}
                adviceList={adviceList}
                nextVisit={nextVisit}
                specialNote={specialNote}
                printSettings={printSettings}
                onUpdatePrintSettings={handleUpdatePrintSettings}
                selectedFont={selectedFont}
                onSelectFontId={handleSelectFontId}
                fontPresets={FONT_PAIR_PRESETS}
                onPrint={handlePrint}
                onSaveOnly={handleSaveOnly}
                onPreviewOnly={handlePreviewOnly}
                currentUser={currentUser}
                onOpenPricing={() => setIsPricingModalOpen(true)}
              />
            </div>
          </div>

        </div>

        {/* EZ mode big Previous / Next */}
        {viewMode === 'ez' && (
          <EzStepButtons
            step={ezStep}
            warning={ezStepWarning(ezStep, patient)}
            onPrev={() => { handleSetEzStep(prevEzStep(ezStep)); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            onNext={() => { handleSetEzStep(nextEzStep(ezStep)); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          />
        )}

      </main>

      {/* Doctor & Chamber Settings Modal */}
      <DoctorProfileModal
        isOpen={isDoctorModalOpen}
        onClose={() => setIsDoctorModalOpen(false)}
        doctor={doctor}
        onSave={handleSaveDoctor}
        currentUser={currentUser}
      />

      {/* 1-Click Clinical & Custom Templates Modal */}
      <TemplatesModal
        isOpen={isTemplatesModalOpen}
        onClose={() => setIsTemplatesModalOpen(false)}
        onSelectTemplate={handleApplyTemplate}
        currentUser={currentUser}
        currentPrescription={{
          complaints,
          pastHistory,
          vitals,
          diagnosis,
          investigations,
          medicines,
          adviceList,
          nextVisit,
          specialNote
        }}
      />

      {/* Chamber Dashboard & Patient History / Follow-up Checklist Modal */}
      <DashboardModal
        isOpen={isDashboardOpen}
        onClose={() => setIsDashboardOpen(false)}
        records={patientRecords}
        todayQueue={todayQueue}
        consumedCount={consumedCount}
        onLoadPrescription={handleLoadPrescription}
        onReprintPrescription={handleReprintPrescription}
        onDeleteRecord={handleDeleteRecord}
        onToggleFollowUpStatus={handleToggleFollowUpStatus}
        onNewPrescription={handleNewPrescription}
        darkMode={darkMode}
        activeEditingRecordId={editingRecordId}
        currentUser={currentUser}
        onOpenPricing={() => setIsPricingModalOpen(true)}
      />

      {/* Pricing & Plan Details Modal */}
      <PricingModal
        isOpen={isPricingModalOpen}
        onClose={() => setIsPricingModalOpen(false)}
        currentPlan={normalizePlanId(currentUser?.plan)}
        plansConfig={plansConfig}
      />

      {/* Dedicated Chamber Add & Edit Modal */}
      <ChamberModal
        isOpen={isChamberModalOpen}
        onClose={() => setIsChamberModalOpen(false)}
        editingChamber={editingChamberProfile}
        baseDoctor={doctor}
        onSaveChamber={handleSaveChamber}
        darkMode={darkMode}
      />

      {/* Doctor Assistant Management & Live Queue Control Modal */}
      <DoctorAssistantModal
        isOpen={isDoctorAssistantModalOpen}
        onClose={() => setIsDoctorAssistantModalOpen(false)}
        doctorPhone={currentUser?.phone || doctor?.phone}
        doctor={doctor}
        chamberProfiles={chamberProfiles}
        onLoadPatientIntoPrescription={handleLoadQueuePatient}
      />

      {/* Doctor Authentication Modal for manual re-login if already logged in */}
      {currentUser && isAuthModalOpen && (
        <AuthModal
          isOpen={true}
          onClose={() => setIsAuthModalOpen(false)}
          onLoginSuccess={handleLoginSuccess}
          onAdminLoginSuccess={handleAdminLoginSuccess}
          isForced={false}
        />
      )}

      {/* Software Updates & Bug Fix Notifications Modal */}
      {isUpdatesModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
          onClick={() => setIsUpdatesModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[82vh] flex flex-col overflow-hidden text-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-amber-50 via-white to-teal-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Software Updates &amp; Bug Fixes
                </h3>
                <p className="text-[11px] text-slate-500">
                  Latest improvements &amp; announcements from Admin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsUpdatesModalOpen(false)}
                className="px-2.5 py-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
              {appUpdates.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 italic">
                  No update notifications published yet.
                </div>
              ) : (
                appUpdates.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className={`p-3.5 rounded-xl border ${
                      idx === 0
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    } space-y-1.5`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-teal-700 text-white text-[10px] font-bold">
                          {item.version || 'Update'}
                        </span>
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          {item.title}
                        </h4>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">
                        {item.date}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 whitespace-pre-line leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setIsUpdatesModalOpen(false)}
                className="px-4 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

        </>
      )}

    </div>
    </Suspense>
  );
}

export default App;
