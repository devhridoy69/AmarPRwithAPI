import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  ShieldAlert, ShieldCheck, Users, Clock, CheckCircle2, Check,
  XCircle, Ban, Trash2, Calendar, Search, RefreshCw, 
  X, Phone, Award, Stethoscope, AlertTriangle, Key, LogOut,
  Menu, Sliders, UserCheck, UserX, FileText, ChevronRight, Edit3, Save, Sparkles, Building, Lock, UserPlus, QrCode, Crown, Settings2, Plus,
  FileCheck, Activity, Download, Eye, EyeOff, ExternalLink, BarChart3, Database, UserMinus, RotateCcw, Megaphone, Upload, Sun, Moon
} from 'lucide-react';
import { 
  adminFetchAllUsers, 
  adminUpdateUserStatus, 
  adminUpdateUserFullDetails, 
  adminDeleteUser,
  updateAdminMasterPassword,
  adminCreateUser,
  adminFetchPrescriptionsStats,
  savePlansConfigToCloud,
  fetchAllDoctorUsageMapFromCloud,
  resetDoctorUsageCountInCloud,
  fetchAppUpdatesFromCloud,
  saveAppUpdatesToCloud,
  fetchLandingDoctorsDataFromCloud,
  saveLandingDoctorsToCloud,
  saveLandingDoctorsDataToCloud,
  fetchLandingPricingFromCloud,
  saveLandingPricingToCloud,
  exportAllTablesAsCsv
} from '../lib/supabase';
import { parseUserBackupZip, importUserBackupToCloud } from '../lib/userBackupZip';
import {
  FULL_DB_TABLES,
  exportFullDatabaseZip,
  parseFullDatabaseZip,
  importFullDatabaseZip
} from '../lib/fullDatabaseBackup';
import { getPlansConfig, savePlansConfig, getPlanPermissions, normalizePlanId } from '../data/plansConfig';
import { DEFAULT_LANDING_DOCTORS, LANDING_DOCTOR_CATEGORIES, BUILTIN_LANDING_CATEGORY_IDS, LANDING_WEEKDAYS, normalizeLandingCategories, normalizeLandingDoctors, slugifyCategoryId, sanitizeAppointmentLink, formatChamberSessionsToHoursText, parseHoursTextToChamberSessions, groupChamberSessionsByDay, normalizeChamberSessions, normalizeTreatments, doctorProfilePath } from '../data/landingDoctors';
import { DEFAULT_LANDING_PRICING, normalizeLandingPricing, newLandingPlan } from '../data/landingPricing';
import { getBookingCode, buildBookingUrl } from '../lib/smsClient';
import { TeamManagementModal } from './TeamManagement';
import { adminCan, isMainAdmin, adminScopeId, scopeDoctorRecords, canViewAllDoctors } from '../lib/teamPermissions';

export const AdminPanelModal = ({ 
  isOpen, 
  onClose, 
  adminUser, 
  onAdminLogout,
  darkMode = false 
}) => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);

  // Full Database Plug & Play (ZIP Export / Restore) Modal state
  const [isFullDbModalOpen, setIsFullDbModalOpen] = useState(false);
  const [fullDbExporting, setFullDbExporting] = useState(false);
  const [fullDbImporting, setFullDbImporting] = useState(false);
  const [fullDbStatusMsg, setFullDbStatusMsg] = useState('');
  const [fullDbPreview, setFullDbPreview] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [planFilter, setPlanFilter] = useState('all');
  const [expiryFilter, setExpiryFilter] = useState('all'); // 'all' | 'expiring' | 'expired'
  const [doctorSort, setDoctorSort] = useState('newest'); // 'newest' | 'name' | 'expiry' | 'usage'
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  // Sidebar section view: only the clicked section shows in main content.
  // 'doctors' | 'landing' | 'pricing' | 'updates' | 'team'
  // (updates/team open their modal over the panel; closing returns here.)
  const [activeSection, setActiveSection] = useState(() =>
    (adminCan(adminUser, 'doctors.view') || adminCan(adminUser, 'dashboard.view') || adminCan(adminUser, 'reports.view')) ? 'doctors'
    : (adminCan(adminUser, 'landing_doctors.view') || adminCan(adminUser, 'categories.view')) ? 'landing'
    : adminCan(adminUser, 'pricing.view') ? 'pricing' : 'doctors');
  const prevSectionRef = useRef('doctors');
  const openSectionModal = (section, openFn) => {
    prevSectionRef.current = ['doctors','landing','pricing'].includes(activeSection) ? activeSection : 'doctors';
    setActiveSection(section);
    openFn(true);
    setIsMobileSidebarOpen(false);
  };
  const can = (perm) => adminCan(adminUser, perm);
  const mainAdmin = isMainAdmin(adminUser);

  // Admin panel theme: 'dark' (deep-teal shell, default) or 'light'.
  // Panel-scoped: saved under amar_rx_admin_theme, else device preference.
  const [adminTheme, setAdminTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('amar_rx_admin_theme');
      if (saved === 'light' || saved === 'dark') return saved;
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('amar_rx_admin_theme', adminTheme);
    } catch {}
  }, [adminTheme]);
  const [notification, setNotification] = useState(null);

  // Modal Sub-state: Edit Doctor Details
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [editFormData, setEditFormData] = useState({});

  // Modal Sub-state: App Update & Bug Fix Notifications
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [appUpdates, setAppUpdates] = useState([]);
  const [updateForm, setUpdateForm] = useState({ version: '', title: '', message: '' });
  const [isPublishingUpdate, setIsPublishingUpdate] = useState(false);

  // Modal Sub-state: Admin Change Password
  const [isAdminPassModalOpen, setIsAdminPassModalOpen] = useState(false);
  const [adminPassForm, setAdminPassForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showAdminPasswords, setShowAdminPasswords] = useState({
    current: false,
    new: false,
    confirm: false
  });
  const [adminPassLoading, setAdminPassLoading] = useState(false);
  const [adminPassError, setAdminPassError] = useState('');

  // Plans & Pricing Config State
  const [plansConfig, setPlansConfig] = useState(getPlansConfig);
  const [isPlanSettingsModalOpen, setIsPlanSettingsModalOpen] = useState(false);
  const [isBackingUpDb, setIsBackingUpDb] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importTargetPhone, setImportTargetPhone] = useState('');
  const [importPreview, setImportPreview] = useState(null);
  const [importProgress, setImportProgress] = useState('');
  const [isImportingZip, setIsImportingZip] = useState(false);
  const [editPlanConfig, setEditPlanConfig] = useState(getPlansConfig);

  // Landing-page "Our Doctors" State (managed here, shown on the site root)
  const [landingDoctors, setLandingDoctors] = useState(DEFAULT_LANDING_DOCTORS);
  // Doctor categories: the built-in three plus any custom categories the
  // admin adds. Saved in the same sys_landing_doctors cloud row as the
  // doctors, so the landing-page filter can offer them too.
  const [landingCategories, setLandingCategories] = useState(LANDING_DOCTOR_CATEGORIES);
  const [landingDoctorsLoading, setLandingDoctorsLoading] = useState(false);
  const [isLandingDoctorModalOpen, setIsLandingDoctorModalOpen] = useState(false);
  const [editingLandingDoctorId, setEditingLandingDoctorId] = useState(null);
  // When the admin picks "+ Add new category…" in the Category dropdown,
  // these two fields appear and a new category is created on save.
  const [newCategory, setNewCategory] = useState({ label: '', labelBn: '' });
  // "Select existing doctor" at the top of the add/edit modal: '__new__'
  // means a blank form; a doctor-account phone autofills the form from
  // that account (and from the matching landing doctor, if there is one).
  const [landingDoctorSource, setLandingDoctorSource] = useState('__new__');
  // Easy chamber day/time picker state: one entry per selected day, each
  // day holding one or more sessions, e.g. Friday morning 10:00–14:00
  // plus Friday evening 18:00–20:00. The hours text fields below the
  // picker are auto-generated from these sessions on every picker
  // change, but stay editable by hand afterwards.
  const [landingHoursPicker, setLandingHoursPicker] = useState({ entries: [{ day: 'Friday', sessions: [{ start: '20:00', end: '00:00' }] }] });
  // Appointment-link auto-set: `landingLinkTouched` is true once Hridoy
  // types/pastes in the Appointment Link field himself — his own link
  // then always wins and auto-set never overwrites it. `landingLinkAuto`
  // remembers the last auto-generated link, so a later auto-set only
  // replaces the field when it still holds that generated value (or is
  // empty); a hand-typed link is never replaced.
  // Whether Hridoy has typed/pasted his own Appointment Link in this
  // modal session. Kept in a ref (no UI renders from it) so handlers
  // called in the same render — e.g. opening the modal, then auto-
  // setting the link — see the fresh value.
  const landingLinkTouchedRef = useRef(false);
  const setLandingLinkTouchedBoth = (value) => {
    landingLinkTouchedRef.current = value;
  };
  // Last auto-generated appointment link. A hand-typed link is never
  // stored here.
  const landingLinkAutoRef = useRef('');
  const setLandingLinkAutoBoth = (value) => {
    landingLinkAutoRef.current = value;
  };
  const [landingDoctorForm, setLandingDoctorForm] = useState({
    name: '',
    specialty: '',
    specialtyBn: '',
    category: 'child',
    hours: '',
    hoursBn: '',
    fee: '',
    photoUrl: '',
    appointmentLink: '',
    // Doctor profile page fields (shown on /doctor/<name>-<shortid>):
    degrees: '',
    treatments: '',
    chamberName: '',
    chamberAddress: '',
    bio: '',
    phone: ''
  });

  // Landing-page "Pricing" State (managed here, shown on the site root).
  // This is LANDING-PAGE pricing only — it never touches the app's doctor
  // subscription plans (plansConfig). Saved to its own cloud row
  // (sys_landing_pricing), so the landing page picks it up without a
  // code edit.
  const [landingPricing, setLandingPricing] = useState(DEFAULT_LANDING_PRICING);
  const [landingPricingLoading, setLandingPricingLoading] = useState(false);
  const [isLandingPlanModalOpen, setIsLandingPlanModalOpen] = useState(false);
  const [editingLandingPlanId, setEditingLandingPlanId] = useState(null);
  // priceMode: 'number' = fixed ৳ price (+ suffix), 'text' = custom
  // price text (e.g. "Please contact for more information").
  // features is one input per line, with + / × per line.
  const [landingPlanForm, setLandingPlanForm] = useState({
    name: '',
    tagline: '',
    priceMode: 'number',
    price: '',
    priceText: '',
    priceSuffix: '/ month',
    prescriptionsPerDay: '',
    badge: '',
    features: [],
    note: '',
    ctaLabel: 'Call 01780-960370'
  });

  // Modal Sub-state: Create New Doctor by Admin
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
  const [createUserForm, setCreateUserForm] = useState({
    fullName: '',
    phone: '',
    password: '',
    degrees: 'MBBS',
    specialty: 'General Physician',
    bmdcReg: '',
    status: 'approved',
    validityDays: '30'
  });
  const [createUserLoading, setCreateUserLoading] = useState(false);
  const [createUserError, setCreateUserError] = useState('');

  // Prescription Stats & Usage Tracking State
  const [rxStats, setRxStats] = useState({ totalCount: 0, countsByDoctor: {}, prescriptions: [] });
  const [rxStatsLoading, setRxStatsLoading] = useState(false);
  const [usageMap, setUsageMap] = useState({});
  const [selectedDoctorRxModal, setSelectedDoctorRxModal] = useState(null); // Doctor object for viewing prescription ledger

  const loadPrescriptionsStats = async () => {
    setRxStatsLoading(true);
    try {
      const [stats, cloudUsage] = await Promise.all([
        adminFetchPrescriptionsStats(),
        fetchAllDoctorUsageMapFromCloud()
      ]);
      if (mainAdmin) {
        setRxStats(stats);
        setUsageMap(cloudUsage || {});
      } else {
        // Team scope: progress numbers only for own doctors (server
        // filters too; this drops local-cache counts of other doctors).
        const ownPhones = new Set(
          scopeDoctorRecords(adminUser, await adminFetchAllUsers())
            .map((u) => String(u.phone || '').trim().replace(/\s+/g, ''))
        );
        const countsByDoctor = {};
        for (const [phone, count] of Object.entries(stats.countsByDoctor || {})) {
          if (ownPhones.has(phone)) countsByDoctor[phone] = count;
        }
        const prescriptions = (stats.prescriptions || []).filter((r) => ownPhones.has(r.doctorPhone));
        setRxStats({
          totalCount: Object.values(countsByDoctor).reduce((a, b) => a + b, 0),
          countsByDoctor,
          prescriptions
        });
        const usage = {};
        for (const [phone, count] of Object.entries(cloudUsage || {})) {
          if (ownPhones.has(phone)) usage[phone] = count;
        }
        setUsageMap(usage);
      }
    } catch (e) {
      console.warn('Failed to load rx stats:', e);
    } finally {
      setRxStatsLoading(false);
    }
  };

  const loadUsers = async () => {
    setLoading(true);
    try {
      const data = await adminFetchAllUsers();
      // Team members only see doctors they added (server enforces too;
      // this also drops foreign doctors merged from local cache).
      setUsers(scopeDoctorRecords(adminUser, data));
    } catch (err) {
      console.error('Failed to load users for admin:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadLandingDoctors = async () => {
    setLandingDoctorsLoading(true);
    try {
      const data = await fetchLandingDoctorsDataFromCloud();
      if (data && Array.isArray(data.doctors)) {
        // An empty array is a real saved state (admin removed all doctors);
        // only a null return (no cloud row / cache yet) keeps the seed list.
        const categories = normalizeLandingCategories(data.categories);
        setLandingCategories(categories);
        setLandingDoctors(scopeDoctorRecords(adminUser, normalizeLandingDoctors(data.doctors, categories)));
      }
      // No cloud row yet: keep the empty DEFAULT_LANDING_DOCTORS until
      // the admin saves a list for the first time (never seed demo doctors).
    } catch (e) {
      console.warn('Failed to load landing doctors:', e);
    } finally {
      setLandingDoctorsLoading(false);
    }
  };

  const loadLandingPricing = async () => {
    setLandingPricingLoading(true);
    try {
      const data = await fetchLandingPricingFromCloud();
      if (data && Array.isArray(data)) {
        // An empty array is a real saved state (admin removed all plans);
        // only a null return (no cloud row / cache yet) keeps the seed list.
        setLandingPricing(normalizeLandingPricing(data));
      }
      // No cloud row yet: keep DEFAULT_LANDING_PRICING until the admin
      // saves a list for the first time.
    } catch (e) {
      console.warn('Failed to load landing pricing:', e);
    } finally {
      setLandingPricingLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (adminCan(adminUser, 'doctors.view') || adminCan(adminUser, 'dashboard.view') || adminCan(adminUser, 'reports.view')) loadUsers();
      if (adminCan(adminUser, 'reports.view') || adminCan(adminUser, 'dashboard.view') || adminCan(adminUser, 'doctors.view_prescriptions')) loadPrescriptionsStats();
      if (adminCan(adminUser, 'updates.view') || adminCan(adminUser, 'dashboard.view')) {
        fetchAppUpdatesFromCloud().then(list => {
          if (Array.isArray(list)) setAppUpdates(list);
        });
      }
      if (adminCan(adminUser, 'landing_doctors.view') || adminCan(adminUser, 'categories.view') || adminCan(adminUser, 'dashboard.view')) loadLandingDoctors();
      if (adminCan(adminUser, 'pricing.view') || adminCan(adminUser, 'dashboard.view')) loadLandingPricing();
    }
  }, [isOpen, adminUser]);

  const handlePublishUpdate = async (e) => {
    e.preventDefault();
    if (!updateForm.title.trim() || !updateForm.message.trim()) return;
    setIsPublishingUpdate(true);
    try {
      const newEntry = {
        id: 'upd_' + Date.now(),
        version: updateForm.version.trim() || 'New Update',
        title: updateForm.title.trim(),
        message: updateForm.message.trim(),
        date: new Date().toISOString().split('T')[0],
        createdAt: new Date().toISOString()
      };
      const nextList = [newEntry, ...appUpdates];
      setAppUpdates(nextList);
      await saveAppUpdatesToCloud(nextList);
      setUpdateForm({ version: '', title: '', message: '' });
      showToast('Update notification published to all users!');
    } finally {
      setIsPublishingUpdate(false);
    }
  };

  const handleDeleteUpdate = async (id) => {
    const nextList = appUpdates.filter(u => u.id !== id);
    setAppUpdates(nextList);
    await saveAppUpdatesToCloud(nextList);
    showToast('Update removed.');
  };

  const showToast = (msg, type = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3500);
  };

  // Sync active logged-in doctor session if updated by admin
  const syncActiveUserIfMatches = (phone, updates) => {
    try {
      const raw = localStorage.getItem('amar_rx_current_user');
      if (raw) {
        const active = JSON.parse(raw);
        if (active.phone === phone) {
          const updated = { ...active, ...updates };
          localStorage.setItem('amar_rx_current_user', JSON.stringify(updated));
          window.dispatchEvent(new CustomEvent('amar_rx_user_updated', { detail: updated }));
        }
      }
      const docRaw = localStorage.getItem('amar_rx_doctor');
      if (docRaw) {
        const doc = JSON.parse(docRaw);
        if (doc.phone === phone) {
          const padPatch = {};
          if (updates.full_name !== undefined) padPatch.name = updates.full_name;
          if (updates.bmdc_reg !== undefined) padPatch.bmdcReg = updates.bmdc_reg;
          if (updates.chamber_name !== undefined) padPatch.chamberName = updates.chamber_name;
          if (updates.chamber_address !== undefined) padPatch.chamberAddress = updates.chamber_address;
          if (updates.visiting_hours !== undefined) padPatch.visitingHours = updates.visiting_hours;
          if (updates.appointment_phone !== undefined) padPatch.appointmentPhone = updates.appointment_phone;
          const updatedDoc = { ...doc, ...updates, ...padPatch };
          localStorage.setItem('amar_rx_doctor', JSON.stringify(updatedDoc));
          localStorage.setItem('amar_rx_doctor_' + phone, JSON.stringify(updatedDoc));
        }
      }
    } catch (e) {}
  };

  // Approval with days and default watermark option
  const handleApprove = async (user, days = 30, withWatermark = true) => {
    const validUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    await adminUpdateUserStatus(user.id, user.phone, 'approved', validUntil, withWatermark);
    showToast(`ডাক্তার "${user.full_name}"-কে অনুমোদন দেওয়া হয়েছে (${days} দিন, Watermark: ${withWatermark ? 'On' : 'Off'})।`);
    await loadUsers();
  };

  const handleToggleWatermark = async (user) => {
    const currentVal = user.has_watermark !== false; // Default true if not set
    const newVal = !currentVal;
    const updates = { has_watermark: newVal };
    setUsers(prev => prev.map(u => (u.phone === user.phone ? { ...u, ...updates } : u)));
    await adminUpdateUserFullDetails(user.id, user.phone, updates);
    syncActiveUserIfMatches(user.phone, updates);
    showToast(`"${user.full_name}"-এর প্রেসক্রিপশনে Watermark ${newVal ? 'যুক্ত করা হয়েছে' : 'মুছে ফেলা হয়েছে (Clean Paper)'}।`);
    await loadUsers();
  };

  const handleToggleFooter = async (user) => {
    const currentVal = user.show_footer !== false; // Default true if not set
    const newVal = !currentVal;
    const updates = { show_footer: newVal };
    setUsers(prev => prev.map(u => (u.phone === user.phone ? { ...u, ...updates } : u)));
    await adminUpdateUserFullDetails(user.id, user.phone, updates);
    syncActiveUserIfMatches(user.phone, updates);
    showToast(`"${user.full_name}"-এর প্রেসক্রিপশনে Footer ${newVal ? 'সক্রিয় করা হয়েছে (Show Footer)' : 'মুছে ফেলা হয়েছে (Footer Removed)'}।`);
    await loadUsers();
  };

  const handleToggleQrCode = async (user) => {
    const currentVal = user.show_qr !== false; // Default true if not set
    const newVal = !currentVal;
    const updates = { show_qr: newVal };
    setUsers(prev => prev.map(u => (u.phone === user.phone ? { ...u, ...updates } : u)));
    await adminUpdateUserFullDetails(user.id, user.phone, updates);
    syncActiveUserIfMatches(user.phone, updates);
    showToast(`"${user.full_name}"-এর প্রেসক্রিপশনে QR Code ${newVal ? 'অন (Active)' : 'বন্ধ (Disabled)'} করা হয়েছে।`);
    await loadUsers();
  };

  const handleToggleChambers = async (user) => {
    const currentVal = (user.can_switch_chambers !== undefined && user.can_switch_chambers !== null)
      ? Boolean(user.can_switch_chambers)
      : getPlanPermissions(user.plan, user).canSwitchChambers;
    const newVal = !currentVal;
    const updates = { can_switch_chambers: newVal };
    setUsers(prev => prev.map(u => (u.phone === user.phone ? { ...u, ...updates } : u)));
    await adminUpdateUserFullDetails(user.id, user.phone, updates);
    syncActiveUserIfMatches(user.phone, updates);
    showToast(`"${user.full_name}"-এর জন্য Chamber Management ${newVal ? 'সক্রিয় (Unlocked)' : 'বন্ধ (Locked)'} করা হয়েছে।`);
    await loadUsers();
  };

  const handleUpdateDoctorPlan = async (user, newPlan) => {
    const updates = { plan: newPlan };
    if (newPlan === 'free') {
      updates.has_watermark = true;
      updates.show_qr = false;
      updates.can_switch_chambers = Boolean(plansConfig?.freePlan?.canSwitchChambers);
    } else {
      const perms = getPlanPermissions(newPlan);
      updates.has_watermark = true;
      updates.show_qr = perms.canUseQrCode;
      updates.can_switch_chambers = Boolean(perms.canSwitchChambers);
    }
    setUsers(prev => prev.map(u => (u.phone === user.phone ? { ...u, ...updates } : u)));
    await adminUpdateUserFullDetails(user.id, user.phone, updates);
    syncActiveUserIfMatches(user.phone, updates);
    showToast(`"${user.full_name}"-কে ${newPlan} প্ল্যান সফলভাবে অ্যাসাইন করা হয়েছে।`);
    await loadUsers();
  };

  const handleSavePlanConfig = (e) => {
    e.preventDefault();
    savePlansConfig(editPlanConfig);
    setPlansConfig(editPlanConfig);
    savePlansConfigToCloud(editPlanConfig);
    setIsPlanSettingsModalOpen(false);
    showToast('প্যাকেজ ও প্রাইসিং কনফিগ সফলভাবে আপডেট ও ক্লাউডে সিঙ্ক করা হয়েছে!');
    window.dispatchEvent(new Event('amar_rx_plans_updated'));
  };

  const handleReject = async (user) => {
    if (!window.confirm(`আপনি কি "${user.full_name}"-এর রেজিস্ট্রেশন আবেদন বাতিল করতে চান?`)) return;
    await adminUpdateUserStatus(user.id, user.phone, 'rejected');
    showToast(`"${user.full_name}"-এর আবেদন বাতিল করা হয়েছে।`, 'warning');
    loadUsers();
  };

  const handleSuspend = async (user) => {
    const newStatus = user.status === 'suspended' ? 'approved' : 'suspended';
    await adminUpdateUserStatus(user.id, user.phone, newStatus);
    showToast(newStatus === 'suspended' ? `"${user.full_name}"-এর অ্যাকাউন্ট সাসপেন্ড করা হয়েছে।` : `"${user.full_name}"-এর অ্যাকাউন্ট সক্রিয় করা হয়েছে।`);
    loadUsers();
  };

  const handleDelete = async (user) => {
    if (!window.confirm(`⚠️ চূড়ান্ত সতর্কতা: আপনি কি ডাক্তার "${user.full_name}" (${user.phone})-এর অ্যাকাউন্ট এবং তার সংরক্ষিত সকল প্রেসক্রিপশন ডাটাবেস থেকে স্থায়ীভাবে মুছে ফেলতে চান?`)) return;
    await adminDeleteUser(user.id, user.phone);
    showToast(`"${user.full_name}"-এর অ্যাকাউন্ট ও সকল সংরক্ষিত প্রেসক্রিপশন সফলভাবে মুছে ফেলা হয়েছে।`);
    await loadUsers();
    await loadPrescriptionsStats();
  };

  const handleFullDatabaseBackup = async () => {
    if (isBackingUpDb) return;
    setIsBackingUpDb(true);
    try {
      const { summary, csvTables } = await exportAllTablesAsCsv();
      const dateTag = new Date().toISOString().split('T')[0];
      const entries = Object.entries(csvTables).filter(([, info]) => info.count > 0 && info.csv);

      entries.forEach(([tableName, info], idx) => {
        setTimeout(() => {
          const blob = new Blob([info.csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${tableName}_${dateTag}.csv`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, idx * 300);
      });

      showToast(
        `CSV ব্যাকআপ ডাউনলোড শুরু হয়েছে (${entries.length} টি টেবিল: ${summary.doctor_users} ডাক্তার, ${summary.prescriptions} প্রেসক্রিপশন, ${summary.Medicine_Database} মেডিসিন)।`
      );
    } catch (err) {
      console.error('Full DB Backup failed:', err);
      showToast('ডাটাবেজ ব্যাকআপ নিতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করুন।', 'warning');
    } finally {
      setIsBackingUpDb(false);
    }
  };

  const handleOpenEditModal = (user) => {
    setEditingDoctor(user);
    setEditFormData({
      full_name: user.full_name || '',
      phone: user.phone || '',
      password_hash: user.password_hash || '',
      degrees: user.degrees || '',
      specialty: user.specialty || '',
      bmdc_reg: user.bmdc_reg || '',
      workplace: user.workplace || '',
      chamber_name: user.chamber_name || '',
      chamber_address: user.chamber_address || '',
      visiting_hours: user.visiting_hours || '',
      appointment_phone: user.appointment_phone || '',
      valid_until: user.valid_until || '',
      has_watermark: user.has_watermark !== false,
      show_footer: user.show_footer !== false,
      show_qr: user.show_qr !== false,
      can_switch_chambers: (user.can_switch_chambers !== undefined && user.can_switch_chambers !== null)
        ? Boolean(user.can_switch_chambers)
        : getPlanPermissions(user.plan, user).canSwitchChambers,
      plan: user.plan || 'free',
      custom_rx_limit: user.custom_rx_limit !== undefined && user.custom_rx_limit !== null ? user.custom_rx_limit : '',
      status: user.status || 'approved'
    });
  };

  const handleQuickAdjustDoctorLimit = async (user, delta) => {
    const docPerms = getPlanPermissions(user.plan, user);
    const baseLimit = docPerms.prescriptionLimit === Infinity ? 500 : docPerms.prescriptionLimit;
    const newLimit = Math.max(0, baseLimit + delta);
    const updates = { custom_rx_limit: newLimit };
    setUsers(prev => prev.map(u => (u.phone === user.phone ? { ...u, ...updates } : u)));
    await adminUpdateUserFullDetails(user.id, user.phone, updates);
    syncActiveUserIfMatches(user.phone, updates);
    showToast(`"${user.full_name}"-এর প্রেসক্রিপশন লিমিট পরিবর্তিত হয়েছে: ${newLimit} টি।`);
    await loadUsers();
  };

  const handleResetDoctorUsage = async (user) => {
    const cleanPhone = String(user.phone || '').trim().replace(/\s+/g, '');
    const currentUsage = usageMap[cleanPhone] ?? (rxStats.countsByDoctor[cleanPhone] || 0);

    const confirmed = window.confirm(
      `আপনি কি ডাক্তার "${user.full_name || 'Doctor'}" (${user.phone})-এর বর্তমান প্রেসক্রিপশন ব্যবহার (${currentUsage}টি) রিসেট করে ০ (শূন্য) করতে চান?\n\nরিসেট করার পর ডাক্তার আবার তার সম্পূর্ণ প্যাকেজ লিমিট অনুযায়ী প্রেসক্রিপশন তৈরি ও সেভ করতে পারবেন।`
    );
    if (!confirmed) return;

    try {
      await resetDoctorUsageCountInCloud(cleanPhone, 0);
      setUsageMap(prev => ({ ...prev, [cleanPhone]: 0 }));
      window.dispatchEvent(new CustomEvent('amar_rx_usage_updated', {
        detail: { phone: cleanPhone, count: 0 }
      }));
      showToast(`ডাক্তার "${user.full_name}"-এর প্রেসক্রিপশন ব্যবহার সফলভাবে রিসেট করে ০ করা হয়েছে!`);
      loadPrescriptionsStats();
    } catch (err) {
      showToast('ব্যবহার রিসেট করতে সমস্যা হয়েছে।', 'error');
    }
  };

  const handleSaveDoctorEdit = async (e) => {
    e.preventDefault();
    if (!editingDoctor) return;
    const cleanData = { ...editFormData };
    if (cleanData.custom_rx_limit !== '' && cleanData.custom_rx_limit !== undefined && cleanData.custom_rx_limit !== null) {
      cleanData.custom_rx_limit = Number(cleanData.custom_rx_limit);
    } else {
      cleanData.custom_rx_limit = null;
    }
    await adminUpdateUserFullDetails(editingDoctor.id, editingDoctor.phone, cleanData, editingDoctor);
    syncActiveUserIfMatches(editingDoctor.phone, cleanData);
    showToast(`ডাক্তার "${editFormData.full_name}"-এর সকল তথ্য সফলভাবে আপডেট করা হয়েছে।`);
    setEditingDoctor(null);
    loadUsers();
  };

  const handleAdminPasswordSubmit = async (e) => {
    e.preventDefault();
    setAdminPassError('');

    if (!adminPassForm.currentPassword) {
      setAdminPassError('অনুগ্রহ করে বর্তমান এডমিন পাসওয়ার্ড দিন।');
      return;
    }
    if (!adminPassForm.newPassword || adminPassForm.newPassword.length < 8) {
      setAdminPassError('নিরাপত্তার জন্য নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।');
      return;
    }
    if (adminPassForm.newPassword === 'admin') {
      setAdminPassError('নিরাপত্তার স্বার্থে ডিফল্ট "admin" পাসওয়ার্ডটি পুনরায় ব্যবহার করা যাবে না। অন্য কোনো শক্তিশালী পাসওয়ার্ড দিন।');
      return;
    }
    if (adminPassForm.newPassword !== adminPassForm.confirmPassword) {
      setAdminPassError('নতুন পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না!');
      return;
    }

    setAdminPassLoading(true);
    try {
      const res = await updateAdminMasterPassword(adminPassForm.currentPassword, adminPassForm.newPassword);
      if (res.success) {
        showToast('এডমিন পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে এবং ক্লাউডে সংরক্ষিত হয়েছে!');
        setIsAdminPassModalOpen(false);
        setAdminPassForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        setShowAdminPasswords({ current: false, new: false, confirm: false });
      } else {
        setAdminPassError(res.error || 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।');
      }
    } catch (err) {
      setAdminPassError('একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setAdminPassLoading(false);
    }
  };

  const handleCreateUserSubmit = async (e) => {
    e.preventDefault();
    setCreateUserError('');

    if (!createUserForm.phone || !createUserForm.password) {
      setCreateUserError('ফোন নম্বর ও পাসওয়ার্ড আবশ্যক।');
      return;
    }
    if (createUserForm.password.length < 8) {
      setCreateUserError('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।');
      return;
    }

    setCreateUserLoading(true);
    try {
      const res = await adminCreateUser(createUserForm);
      if (res.success) {
        showToast(`ডাক্তার "${res.data.full_name}" সফলভাবে যুক্ত করা হয়েছে!`);
        setIsCreateUserModalOpen(false);
        setCreateUserForm({
          fullName: '',
          phone: '',
          password: '',
          degrees: 'MBBS',
          specialty: 'General Physician',
          bmdcReg: '',
          status: 'approved',
          validityDays: '30'
        });
        loadUsers();
      } else {
        setCreateUserError(res.error || 'ইউজার তৈরি ব্যর্থ হয়েছে।');
      }
    } catch (err) {
      setCreateUserError('ইউজার তৈরিতে সমস্যা দেখা দিয়েছে।');
    } finally {
      setCreateUserLoading(false);
    }
  };

  // ---- Chamber day/time picker helpers (Landing Doctors modal) ----
  // The picker holds one entry per selected day; each day holds one or
  // more sessions, so a doctor can chamber twice a day (e.g. Friday
  // morning 10:00 AM–2:00 PM and Friday evening 6:00 PM–8:00 PM).
  // The hours text is generated from the sessions, so nobody has to
  // type it by hand. Weekday names come from landingDoctors.js.
  const DEFAULT_LANDING_HOURS_PICKER = { entries: [{ day: 'Friday', sessions: [{ start: '20:00', end: '00:00' }] }] };
  // Flatten the per-day picker entries into a session list.
  const pickerToSessions = (picker) => {
    const entries = Array.isArray(picker?.entries) ? picker.entries : [];
    const sessions = [];
    for (const entry of entries) {
      for (const s of (entry?.sessions || [])) sessions.push({ day: entry.day, start: s.start, end: s.end });
    }
    return normalizeChamberSessions(sessions);
  };
  // "Friday · 10:00 AM – 2:00 PM, 6:00 PM – 8:00 PM" /
  // "শুক্রবার · সকাল ১০:০০ – দুপুর ২:০০, সন্ধ্যা ৬:০০ – রাত ৮:০০"
  const generateHoursText = (picker) => formatChamberSessionsToHoursText(pickerToSessions(picker));
  // Parse a saved hours value back into the picker — understands the
  // generated multi-session text as well as the old single-session
  // text ("Friday · 8:00 PM – 12:00 AM"). Returns null when it cannot
  // be parsed — the caller then keeps the default picker and leaves
  // the text untouched.
  const parseHoursToPicker = (hoursEn, sessions) => {
    const list = normalizeChamberSessions(sessions);
    const parsed = list.length > 0 ? list : parseHoursTextToChamberSessions(hoursEn);
    if (parsed.length === 0) return null;
    return { entries: groupChamberSessionsByDay(parsed) };
  };
  // Apply a new picker value: update the picker and regenerate the hours
  // text fields from it. Called only when the admin changes a picker, so
  // hand-edited text is never overwritten on open.
  const applyLandingHoursPicker = (next) => {
    setLandingHoursPicker(next);
    const generated = generateHoursText(next);
    setLandingDoctorForm((prev) => ({ ...prev, hours: generated.en, hoursBn: generated.bn }));
  };
  // Toggle one weekday in the picker (never allow zero days).
  const toggleLandingPickerDay = (dayEn) => {
    const entries = [...(landingHoursPicker.entries || [])];
    const idx = entries.findIndex((e) => e.day === dayEn);
    if (idx >= 0) {
      if (entries.length <= 1) return;
      entries.splice(idx, 1);
    } else {
      entries.push({ day: dayEn, sessions: [{ start: '20:00', end: '00:00' }] });
    }
    entries.sort((a, b) => LANDING_WEEKDAYS.findIndex((w) => w.en === a.day) - LANDING_WEEKDAYS.findIndex((w) => w.en === b.day));
    applyLandingHoursPicker({ entries });
  };
  // Update one session's start/end time inside a day entry.
  const updateLandingPickerSession = (dayEn, sessionIdx, patch) => {
    const entries = (landingHoursPicker.entries || []).map((e) => (
      e.day === dayEn
        ? { ...e, sessions: e.sessions.map((s, i) => (i === sessionIdx ? { ...s, ...patch } : s)) }
        : e
    ));
    applyLandingHoursPicker({ entries });
  };
  // Add another session to a day (e.g. an evening session after the
  // morning one). The new session defaults to 6:00 PM–8:00 PM.
  const addLandingPickerSession = (dayEn) => {
    const entries = (landingHoursPicker.entries || []).map((e) => (
      e.day === dayEn ? { ...e, sessions: [...e.sessions, { start: '18:00', end: '20:00' }] } : e
    ));
    applyLandingHoursPicker({ entries });
  };
  const removeLandingPickerSession = (dayEn, sessionIdx) => {
    const entries = (landingHoursPicker.entries || []).map((e) => {
      if (e.day !== dayEn || e.sessions.length <= 1) return e;
      return { ...e, sessions: e.sessions.filter((_, i) => i !== sessionIdx) };
    });
    applyLandingHoursPicker({ entries });
  };

  // ---- Appointment-link auto-set (Landing Doctors modal) ----
  // The app's own booking view is reached at /login?book=<doctorPhone>
  // (App.jsx reads ?book= / ?appointment= and PublicPrescriptionView
  // resolves it with resolveBookingParam in smsClient.js, which accepts
  // a phone number directly). The nicer permanent link uses the
  // doctor's booking code: buildBookingUrl(code) -> "/?book=<code>",
  // which the landing page redirects to /login?book=<code> — the same
  // canonical link DashboardModal / DoctorAssistantModal show doctors.
  const cleanPhoneDigits = (p) => String(p || '').replace(/[^\d+]/g, '').trim();
  const phoneBasedAppointmentLink = (phone) => {
    const p = cleanPhoneDigits(phone);
    if (!p || !/^\+?\d{6,}$/.test(p)) return '';
    if (typeof window === 'undefined' || !window.location?.origin) return '';
    return window.location.origin + '/login?book=' + encodeURIComponent(p);
  };
  // Auto-set the Appointment Link field for a doctor, unless Hridoy
  // already typed his own link (landingLinkTouched) or the field holds
  // a different hand-typed value. Priority: the doctor's saved link
  // (landing record) first; otherwise a generated link from the
  // doctor's phone — synchronously the /login?book=<phone> link, then
  // upgraded to the permanent booking-code link when the code service
  // answers (getBookingCode caches the code in localStorage).
  const autoSetAppointmentLink = (savedLink, phone) => {
    const saved = sanitizeAppointmentLink(savedLink);
    if (saved) {
      if (!landingLinkTouchedRef.current) {
        setLandingLinkAutoBoth('');
        setLandingDoctorForm((prev) => ({ ...prev, appointmentLink: saved }));
      }
      return;
    }
    if (landingLinkTouchedRef.current) return;
    const generated = phoneBasedAppointmentLink(phone);
    if (!generated) return;
    setLandingLinkAutoBoth(generated);
    setLandingDoctorForm((prev) => {
      const current = String(prev.appointmentLink || '').trim();
      if (current && current !== landingLinkAutoRef.current && current !== generated) return prev; // hand-typed: keep it
      return { ...prev, appointmentLink: generated };
    });
    // Upgrade to the permanent booking-code link when available — but
    // only if the field still holds the generated link and Hridoy has
    // not typed his own since.
    const phoneDigits = cleanPhoneDigits(phone);
    if (phoneDigits) {
      getBookingCode(phoneDigits).then((code) => {
        if (!code) return;
        const codeLink = buildBookingUrl(code);
        if (!codeLink) return;
        setLandingDoctorForm((prev) => {
          const current = String(prev.appointmentLink || '').trim();
          if (current !== generated && current !== landingLinkAutoRef.current) return prev; // edited since: keep it
          setLandingLinkAutoBoth(codeLink);
          return { ...prev, appointmentLink: codeLink };
        });
      }).catch(() => {});
    }
  };
  // Manual edit of the Appointment Link field: Hridoy's own link wins.
  const handleAppointmentLinkManualChange = (value) => {
    setLandingLinkTouchedBoth(true);
    setLandingLinkAutoBoth('');
    setLandingDoctorForm((prev) => ({ ...prev, appointmentLink: value }));
  };
  // Name typed by hand: when the name matches a doctor account already
  // in the system, auto-set that doctor's appointment link (saved link
  // first, otherwise the generated booking link) — same as picking the
  // doctor from the dropdown.
  const handleLandingDoctorNameChange = (value) => {
    setLandingDoctorForm((prev) => ({ ...prev, name: value }));
    const match = users.find((u) => (u.full_name || '').trim().toLowerCase() === String(value || '').trim().toLowerCase());
    if (!match) return;
    const existing = landingDoctors.find(
      (d) => (d.name || '').trim().toLowerCase() === (match.full_name || '').trim().toLowerCase()
    );
    autoSetAppointmentLink(existing?.appointmentLink || existing?.appointmentUrl || '', match.appointment_phone || match.phone);
  };
  // Guess a landing category from a specialty string, e.g. a doctor
  // account's specialty ("Child Disease Specialist" -> 'child').
  const guessLandingCategory = (specialty) => {
    const s = String(specialty || '').toLowerCase();
    if (/child|paediatr|pediatr|শিশু/.test(s)) return 'child';
    if (/skin|sexual|allergy|dermat|চর্ম|যৌন|এলার্জি/.test(s)) return 'skin';
    if (/surg|oncolog|cancer|ল্যাপারো|সার্জন|ক্যান্সার/.test(s)) return 'surgery';
    return null;
  };

  // Landing-page "Our Doctors": add / edit / remove a doctor shown on the
  // landing page. Saved to the shared cloud row (sys_landing_doctors) and to
  // the local cache, so the landing page picks it up without a code edit.
  const handleOpenLandingDoctorModal = (doc = null) => {
    setNewCategory({ label: '', labelBn: '' });
    setLandingLinkTouchedBoth(false);
    setLandingLinkAutoBoth('');
    // Restore the day/time picker from the doctor's saved sessions (or
    // hours text when it can be parsed); otherwise keep the default
    // (Friday 8pm–12am) and leave the old free-text hours untouched.
    const parsed = doc ? parseHoursToPicker(doc.hours, doc.chamberSessions) : null;
    setLandingHoursPicker(parsed || DEFAULT_LANDING_HOURS_PICKER);
    // Preselect the matching doctor account in the "Select existing doctor"
    // dropdown when the doctor's name matches an account, else "new doctor".
    const matchedAccount = doc
      ? users.find((u) => (u.full_name || '').trim().toLowerCase() === (doc.name || '').trim().toLowerCase())
      : null;
    setLandingDoctorSource(matchedAccount ? String(matchedAccount.phone || matchedAccount.id || '') : '__new__');
    if (doc) {
      setEditingLandingDoctorId(doc.id);
      setLandingDoctorForm({
        name: doc.name || '',
        specialty: doc.specialty || '',
        specialtyBn: doc.specialtyBn || '',
        category: doc.category || 'child',
        hours: doc.hours || '',
        hoursBn: doc.hoursBn || '',
        fee: doc.fee !== undefined && doc.fee !== null ? String(doc.fee) : '',
        photoUrl: doc.photoUrl || '',
        appointmentLink: doc.appointmentLink || doc.appointmentUrl || '',
        degrees: doc.degrees || '',
        treatments: normalizeTreatments(doc.treatments).join(', '),
        chamberName: doc.chamberName || doc.chamber || '',
        chamberAddress: doc.chamberAddress || doc.address || '',
        bio: doc.bio || doc.about || '',
        phone: doc.phone || ''
      });
      // No saved link yet? Auto-set one — from the doctor's account
      // phone when there is one, else from the phone saved on the
      // doctor's own landing record (a saved link wins when there is
      // one; see autoSetAppointmentLink). This is what makes Book open
      // the appointment portal for a doctor added by hand (no account
      // match), once his phone is in the form.
      if (!doc.appointmentLink && !doc.appointmentUrl) {
        autoSetAppointmentLink(
          '',
          matchedAccount
            ? (matchedAccount.appointment_phone || matchedAccount.phone)
            : (doc.phone || '')
        );
      }
    } else {
      setEditingLandingDoctorId(null);
      setLandingDoctorForm({
        name: '',
        specialty: '',
        specialtyBn: '',
        category: 'child',
        hours: '',
        hoursBn: '',
        fee: '',
        photoUrl: '',
        appointmentLink: '',
        degrees: '',
        treatments: '',
        chamberName: '',
        chamberAddress: '',
        bio: '',
        phone: ''
      });
    }
    setIsLandingDoctorModalOpen(true);
  };

  // "Select existing doctor": autofill the form from a doctor account
  // already in the system (Doctor Accounts ledger). Name + specialty come
  // from the account; if that doctor is already a landing doctor, all of
  // their landing fields (category, fee, hours, photo, appointment link)
  // are copied too. Everything stays editable after autofill. Picking
  // "Add new doctor" clears the form to a blank one.
  const handleLandingDoctorSourceChange = (value) => {
    setLandingDoctorSource(value);
    setLandingLinkTouchedBoth(false);
    setLandingLinkAutoBoth('');
    if (value === '__new__') {
      setEditingLandingDoctorId(null);
      setLandingDoctorForm({
        name: '', specialty: '', specialtyBn: '', category: 'child',
        hours: '', hoursBn: '', fee: '', photoUrl: '', appointmentLink: '',
        degrees: '', treatments: '', chamberName: '', chamberAddress: '', bio: '', phone: ''
      });
      setLandingHoursPicker(DEFAULT_LANDING_HOURS_PICKER);
      return;
    }
    const user = users.find((u) => String(u.phone || u.id || '') === value);
    if (!user) return;
    const existing = landingDoctors.find(
      (d) => (d.name || '').trim().toLowerCase() === (user.full_name || '').trim().toLowerCase()
    );
    const parsed = existing ? parseHoursToPicker(existing.hours, existing.chamberSessions) : null;
    if (parsed) setLandingHoursPicker(parsed);
    setLandingDoctorForm((prev) => ({
      ...prev,
      name: user.full_name || prev.name,
      specialty: user.specialty || prev.specialty,
      specialtyBn: existing ? existing.specialtyBn || '' : prev.specialtyBn,
      category: existing ? existing.category : (guessLandingCategory(user.specialty) || prev.category),
      fee: existing && existing.fee !== undefined && existing.fee !== null ? String(existing.fee) : prev.fee,
      hours: existing ? existing.hours || '' : prev.hours,
      hoursBn: existing ? existing.hoursBn || '' : prev.hoursBn,
      photoUrl: existing ? existing.photoUrl || '' : prev.photoUrl,
      appointmentLink: existing ? existing.appointmentLink || existing.appointmentUrl || '' : '',
      // Profile fields: from the existing landing record first, then the
      // doctor account (degrees + phone live on the account).
      degrees: existing ? existing.degrees || '' : (user.degrees || prev.degrees),
      treatments: existing ? normalizeTreatments(existing.treatments).join(', ') : prev.treatments,
      chamberName: existing ? existing.chamberName || existing.chamber || '' : prev.chamberName,
      chamberAddress: existing ? existing.chamberAddress || existing.address || '' : prev.chamberAddress,
      bio: existing ? existing.bio || existing.about || '' : prev.bio,
      phone: existing && existing.phone ? existing.phone : (user.appointment_phone || user.phone || prev.phone),
    }));
    // Appointment link auto-set: the doctor's saved link first; if none,
    // a generated booking link from the doctor's phone (appointment
    // phone preferred). A link Hridoy typed himself is never replaced.
    autoSetAppointmentLink(
      existing ? existing.appointmentLink || existing.appointmentUrl || '' : '',
      user.appointment_phone || user.phone
    );
    // Keep editing the same landing record when the picked account is the
    // doctor already being edited; otherwise this becomes a new record.
    if (!existing) setEditingLandingDoctorId(null);
    else setEditingLandingDoctorId(existing.id);
  };

  const handleSaveLandingDoctor = async (e) => {
    e.preventDefault();
    const name = landingDoctorForm.name.trim();
    const specialty = landingDoctorForm.specialty.trim();
    if (!name || !specialty) {
      showToast('ডাক্তারের নাম ও বিশেষজ্ঞতা (Specialty) আবশ্যক।', 'warning');
      return;
    }
    // "Add new category…" was picked: create the category first (English
    // name required, Bangla optional — it falls back to the English name).
    // The new category id is slugified from the English name and made
    // unique if a category with that id already exists.
    let nextCategories = landingCategories;
    let category = landingDoctorForm.category || 'child';
    if (category === '__new__') {
      const label = newCategory.label.trim();
      if (!label) {
        showToast('নতুন ক্যাটাগরির নাম (English) লিখুন।', 'warning');
        return;
      }
      let id = slugifyCategoryId(label);
      if (!id) {
        showToast('নতুন ক্যাটাগরির নামে ইংরেজি অক্ষর থাকতে হবে।', 'warning');
        return;
      }
      let suffix = 2;
      const taken = new Set(nextCategories.map((c) => c.id));
      while (taken.has(id)) id = slugifyCategoryId(label) + '-' + suffix++;
      const created = { id, label, labelBn: newCategory.labelBn.trim() || label };
      nextCategories = [...landingCategories, created];
      category = id;
      setLandingCategories(nextCategories);
    }
    const fee = Math.max(0, Number(landingDoctorForm.fee) || 0);
    // Appointment link (optional): the doctor's main appointment tab link.
    // Only http(s) links are kept — anything else is rejected with a toast.
    const appointmentLinkRaw = landingDoctorForm.appointmentLink.trim();
    if (appointmentLinkRaw && !sanitizeAppointmentLink(appointmentLinkRaw)) {
      showToast('অ্যাপয়েন্টমেন্ট লিংকটি সঠিক নয় — https:// দিয়ে শুরু হওয়া লিংক দিন, অথবা খালি রাখুন।', 'warning');
      return;
    }
    // If the Appointment Link field is still empty at save time but a
    // phone is known, fill the generated booking link rather than
    // saving a blank one — unless Hridoy cleared it himself. The
    // phone comes from the form first (this is how a hand-added doctor
    // with no account still gets a portal link), else the matched
    // account's phone.
    let finalAppointmentLink = sanitizeAppointmentLink(appointmentLinkRaw);
    if (!finalAppointmentLink && !landingLinkTouchedRef.current) {
      const matchedAccount = users.find((u) => (u.full_name || '').trim().toLowerCase() === name.toLowerCase());
      const savePhone = landingDoctorForm.phone.trim() ||
        (matchedAccount ? (matchedAccount.appointment_phone || matchedAccount.phone) : '');
      const generated = savePhone ? phoneBasedAppointmentLink(savePhone) : '';
      if (generated) finalAppointmentLink = generated;
    }
    const record = {
      id: editingLandingDoctorId || ('doc_' + Date.now()),
      name,
      specialty,
      specialtyBn: landingDoctorForm.specialtyBn.trim() || specialty,
      category,
      hours: landingDoctorForm.hours.trim(),
      hoursBn: landingDoctorForm.hoursBn.trim() || landingDoctorForm.hours.trim(),
      chamberSessions: pickerToSessions(landingHoursPicker),
      fee,
      photoUrl: landingDoctorForm.photoUrl.trim(),
      appointmentLink: finalAppointmentLink,
      // Doctor profile page fields (edited below in this modal, shown on
      // the public profile page /doctor/<name>-<shortid>).
      degrees: landingDoctorForm.degrees.trim(),
      treatments: normalizeTreatments(landingDoctorForm.treatments),
      chamberName: landingDoctorForm.chamberName.trim(),
      chamberAddress: landingDoctorForm.chamberAddress.trim(),
      bio: landingDoctorForm.bio.trim(),
      phone: landingDoctorForm.phone.trim(),
      // Creator scope: editing keeps the original creator; a new doctor
      // belongs to whoever added them (server stamps authoritatively).
      createdBy: editingLandingDoctorId
        ? (landingDoctors.find((d) => d.id === editingLandingDoctorId)?.createdBy || adminScopeId(adminUser))
        : adminScopeId(adminUser),
      createdByName: editingLandingDoctorId
        ? (landingDoctors.find((d) => d.id === editingLandingDoctorId)?.createdByName || adminUser?.full_name || '')
        : (adminUser?.full_name || '')
    };
    const nextList = editingLandingDoctorId
      ? landingDoctors.map((d) => (d.id === editingLandingDoctorId ? record : d))
      : [...landingDoctors, record];
    const normalized = normalizeLandingDoctors(nextList, nextCategories);
    setLandingDoctors(normalized);
    const ok = await saveLandingDoctorsDataToCloud(normalized, nextCategories);
    setIsLandingDoctorModalOpen(false);
    setEditingLandingDoctorId(null);
    setNewCategory({ label: '', labelBn: '' });
    showToast(
      ok
        ? `"${name}" ল্যান্ডিং পেজের Our Doctors তালিকায় ${editingLandingDoctorId ? 'আপডেট' : 'যোগ'} করা হয়েছে।`
        : `"${name}" স্থানীয়ভাবে সেভ হয়েছে, কিন্তু ক্লাউডে সিঙ্ক হয়নি — ইন্টারনেট সংযোগ পরীক্ষা করুন।`,
      ok ? 'success' : 'warning'
    );
  };

  const handleRemoveLandingDoctor = async (doc) => {
    if (!window.confirm(`আপনি কি "${doc.name}"-কে ল্যান্ডিং পেজের Our Doctors তালিকা থেকে সরাতে চান? (ডাক্তারের অ্যাকাউন্ট মুছবে না — শুধু ল্যান্ডিং পেজ থেকে সরবে।)`)) return;
    const nextList = landingDoctors.filter((d) => d.id !== doc.id);
    setLandingDoctors(nextList);
    const ok = await saveLandingDoctorsToCloud(nextList, landingCategories);
    showToast(
      ok
        ? `"${doc.name}" ল্যান্ডিং পেজ থেকে সরানো হয়েছে।`
        : `"${doc.name}" স্থানীয়ভাবে সরানো হয়েছে, কিন্তু ক্লাউডে সিঙ্ক হয়নি — ইন্টারনেট সংযোগ পরীক্ষা করুন।`,
      ok ? 'success' : 'warning'
    );
  };

  // Delete a custom category. Built-in categories (Child / Skin / Surgery)
  // can never be deleted. Doctors in the deleted category are moved back
  // to Child Specialist so no doctor is left without a category.
  const handleDeleteLandingCategory = async (cat) => {
    if (BUILTIN_LANDING_CATEGORY_IDS.includes(cat.id)) return;
    const usersInCategory = landingDoctors.filter((d) => d.category === cat.id);
    if (!window.confirm(
      usersInCategory.length > 0
        ? `"${cat.label}" ক্যাটাগরিটি মুছবেন? এই ক্যাটাগরির ${usersInCategory.length} জন ডাক্তার Child Specialist-এ চলে যাবে।`
        : `"${cat.label}" ক্যাটাগরিটি মুছবেন?`
    )) return;
    const nextCategories = landingCategories.filter((c) => c.id !== cat.id);
    const nextList = landingDoctors.map((d) =>
      d.category === cat.id ? { ...d, category: 'child' } : d
    );
    setLandingCategories(nextCategories);
    setLandingDoctors(nextList);
    const ok = await saveLandingDoctorsDataToCloud(nextList, nextCategories);
    showToast(
      ok ? `"${cat.label}" ক্যাটাগরি মোছা হয়েছে।` : 'ক্যাটাগরি স্থানীয়ভাবে মোছা হয়েছে, কিন্তু ক্লাউডে সিঙ্ক হয়নি।',
      ok ? 'success' : 'warning'
    );
  };

  // Landing-page "Pricing": add / edit / remove a plan shown on the
  // landing page. Saved to its own cloud row (sys_landing_pricing), so
  // the landing page picks it up without a code edit. Removing a plan
  // only affects the landing page — never a doctor's account or app plan.
  const planFormFromPlan = (plan) => ({
    name: plan.name || '',
    tagline: plan.tagline || '',
    priceMode: plan.price !== null && plan.price !== undefined ? 'number' : 'text',
    price: plan.price !== null && plan.price !== undefined ? String(plan.price) : '',
    priceText: plan.priceText || '',
    priceSuffix: plan.priceSuffix || '/ month',
    prescriptionsPerDay:
      plan.prescriptionsPerDay !== null && plan.prescriptionsPerDay !== undefined
        ? String(plan.prescriptionsPerDay)
        : '',
    badge: plan.badge || '',
    features: Array.isArray(plan.features) ? [...plan.features] : [],
    note: plan.note || '',
    ctaLabel: plan.ctaLabel || 'Call 01780-960370'
  });

  const handleOpenLandingPlanModal = (plan = null) => {
    if (plan) {
      setEditingLandingPlanId(plan.id);
      setLandingPlanForm(planFormFromPlan(plan));
    } else {
      setEditingLandingPlanId(null);
      setLandingPlanForm(planFormFromPlan(newLandingPlan()));
    }
    setIsLandingPlanModalOpen(true);
  };

  const handleSaveLandingPlan = async (e) => {
    e.preventDefault();
    const name = landingPlanForm.name.trim();
    if (!name) return;
    const priceMode = landingPlanForm.priceMode === 'text' ? 'text' : 'number';
    const record = {
      id: editingLandingPlanId || ('plan_' + Date.now()),
      name,
      tagline: landingPlanForm.tagline.trim(),
      price: priceMode === 'number' ? (landingPlanForm.price === '' ? null : Math.max(0, Number(landingPlanForm.price) || 0)) : null,
      priceText: priceMode === 'text' ? landingPlanForm.priceText.trim() : '',
      priceSuffix: priceMode === 'number' ? (landingPlanForm.priceSuffix.trim() || '/ month') : '',
      prescriptionsPerDay:
        landingPlanForm.prescriptionsPerDay === '' ? null : Math.max(0, Math.floor(Number(landingPlanForm.prescriptionsPerDay) || 0)),
      badge: landingPlanForm.badge.trim(),
      features: (landingPlanForm.features || []).map((f) => String(f || '').trim()).filter(Boolean),
      note: landingPlanForm.note.trim(),
      ctaLabel: landingPlanForm.ctaLabel.trim() || 'Call 01780-960370'
    };
    const nextList = editingLandingPlanId
      ? landingPricing.map((p) => (p.id === editingLandingPlanId ? record : p))
      : [...landingPricing, record];
    const normalized = normalizeLandingPricing(nextList);
    setLandingPricing(normalized);
    const ok = await saveLandingPricingToCloud(normalized);
    setIsLandingPlanModalOpen(false);
    setEditingLandingPlanId(null);
    showToast(
      ok
        ? `"${name}" প্রাইসিং প্ল্যান ${editingLandingPlanId ? 'আপডেট' : 'যোগ'} করা হয়েছে — ল্যান্ডিং পেজে দেখাবে।`
        : `"${name}" স্থানীয়ভাবে সেভ হয়েছে, কিন্তু ক্লাউডে সিঙ্ক হয়নি — ইন্টারনেট সংযোগ পরীক্ষা করুন।`,
      ok ? 'success' : 'warning'
    );
  };

  const handleRemoveLandingPlan = async (plan) => {
    if (!window.confirm(`আপনি কি "${plan.name}" প্ল্যানটি ল্যান্ডিং পেজের প্রাইসিং থেকে সরাতে চান? (কোনো ডাক্তারের অ্যাকাউন্ট বা অ্যাপের প্ল্যান মুছবে না — শুধু ল্যান্ডিং পেজ থেকে সরবে।)`)) return;
    const nextList = landingPricing.filter((p) => p.id !== plan.id);
    setLandingPricing(nextList);
    const ok = await saveLandingPricingToCloud(nextList);
    showToast(
      ok
        ? `"${plan.name}" ল্যান্ডিং পেজের প্রাইসিং থেকে সরানো হয়েছে।`
        : `"${plan.name}" স্থানীয়ভাবে সরানো হয়েছে, কিন্তু ক্লাউডে সিঙ্ক হয়নি — ইন্টারনেট সংযোগ পরীক্ষা করুন।`,
      ok ? 'success' : 'warning'
    );
  };

  const filteredUsers = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const soonStr = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const list = users.filter(u => {
      const q = searchTerm.toLowerCase();
      const matchSearch =
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.phone || '').includes(q) ||
        (u.bmdc_reg || '').toLowerCase().includes(q) ||
        (u.specialty || '').toLowerCase().includes(q) ||
        (u.chamber_name || '').toLowerCase().includes(q) ||
        (u.workplace || '').toLowerCase().includes(q);

      if (!matchSearch) return false;
      const matchStatus = statusFilter === 'all' || u.status === statusFilter;
      const matchPlan = planFilter === 'all' || normalizePlanId(u.plan) === planFilter;
      const matchExpiry = expiryFilter === 'all' ||
        (expiryFilter === 'expired' && u.valid_until && u.valid_until < todayStr) ||
        (expiryFilter === 'expiring' && u.valid_until && u.valid_until >= todayStr && u.valid_until <= soonStr);
      return matchStatus && matchPlan && matchExpiry;
    });
    const usageOf = (u) => usageMap[String(u.phone || '').replace(/\s+/g, '')] ??
      (rxStats.countsByDoctor[String(u.phone || '').replace(/\s+/g, '')] || 0);
    return [...list].sort((a, b) => {
      if (doctorSort === 'name') return String(a.full_name || '').localeCompare(String(b.full_name || ''));
      if (doctorSort === 'expiry') return String(a.valid_until || '9999').localeCompare(String(b.valid_until || '9999'));
      if (doctorSort === 'usage') return usageOf(b) - usageOf(a);
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
  }, [users, searchTerm, statusFilter, planFilter, expiryFilter, doctorSort, usageMap, rxStats]);

  // Export the currently filtered doctor list as CSV (never passwords).
  const handleExportDoctorsCsv = () => {
    const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [
      ['Name', 'Phone', 'Specialty', 'Degrees', 'BMDC', 'Workplace', 'Chamber', 'Chamber Address', 'Plan', 'Status', 'Valid Until', 'Prescriptions'].join(','),
      ...filteredUsers.map(u => [
        u.full_name, u.phone, u.specialty, u.degrees, u.bmdc_reg, u.workplace,
        u.chamber_name, u.chamber_address, u.plan, u.status, u.valid_until,
        rxStats.countsByDoctor[String(u.phone || '').replace(/\s+/g, '')] || 0
      ].map(esc).join(','))
    ];
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'doctors-' + new Date().toISOString().split('T')[0] + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  const totalUsers = users.length;
  const pendingUsers = users.filter(u => u.status === 'pending').length;
  const approvedUsers = users.filter(u => u.status === 'approved').length;
  const rejectedUsers = users.filter(u => u.status === 'rejected' || u.status === 'suspended').length;
  // Permission-safe effective section: never show a section the member
  // cannot access; fall back to the first allowed one.
  const allowedSections = [
    ...((can('doctors.view') || can('dashboard.view') || can('reports.view')) ? ['doctors'] : []),
    ...((can('landing_doctors.view') || can('categories.view')) ? ['landing'] : []),
    ...(can('pricing.view') ? ['pricing'] : []),
  ];
  const effectiveSection = allowedSections.includes(activeSection)
    ? activeSection
    : (allowedSections[0] || 'none');
  const sectionTitle = { doctors: 'Doctor Accounts', landing: 'Landing Doctors', pricing: 'Pricing Plans', updates: 'Update Alerts', team: 'Team' }[activeSection] || 'Doctor Accounts';

  return (
      /* translate="no" on the root div below: browser auto-translation
         (Chrome Translate) rewrites text nodes inside React-managed
         elements; React then throws "NotFoundError: removeChild" when it
         next updates/removes one. The panel is Bengali-first and must
         never be machine-translated. */
    <div translate="no" className={"notranslate admin-panel fixed inset-0 z-50 bg-[#0a3542] h-[100dvh] overflow-y-auto overflow-x-hidden md:overflow-hidden md:flex md:items-stretch md:justify-stretch " + (adminTheme === 'light' ? 'admin-light' : '')}>
      {/* Amar Prescription Admin — deep-teal shell in the logo's colours
          (#0e4e5f teal-blue, #2fa866 green). On phone/tablet the sidebar is
          a slide-over drawer opened from the top bar; on desktop it is fixed. */}
      <div className="bg-[#0d3f4d] text-slate-200 w-full min-h-full md:h-full flex flex-col md:flex-row md:overflow-hidden font-sans relative">
        
        {/* Mobile Drawer Backdrop */}
        {isMobileSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/70 md:hidden"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
        )}

        {/* ======================= LEFT SIDEBAR (Slide-over Drawer on Android/Mobile, Fixed Sidebar on Tablet/Desktop) ======================= */}
        <div className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-2xl transform transition-transform duration-200 ease-out ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:static md:translate-x-0 md:flex md:w-56 lg:w-64 md:shadow-none bg-[#0a3542] border-r border-white/5 p-4 flex flex-col justify-between shrink-0 overflow-y-auto`}>
          <div className="space-y-5">
            {/* Brand Logo & Switcher */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#2fa866] to-[#0e4e5f] flex items-center justify-center shadow-md ring-1 ring-white/20">
                  <Stethoscope className="w-4 h-4 text-white" />
                </div>
                <div className="leading-tight">
                  <span className="font-bold text-sm tracking-tight text-white block">Amar Prescription</span>
                  <span className="text-[10px] font-semibold text-teal-300 tracking-widest uppercase">Admin Panel</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/5 text-slate-400 font-mono border border-white/5">
                  v2.0
                </span>
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(false)}
                  className="md:hidden p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                  title="Close Menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search Input Box */}
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); if (e.target.value) setActiveSection('doctors'); }}
                placeholder="Search doctors..."
                className="w-full pl-8 pr-12 py-1.5 bg-[#124a5a] border border-white/5 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-white/20 transition-all font-medium"
              />
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
              <div className="absolute right-2 top-1.5 flex items-center gap-0.5 text-[9px] font-mono text-slate-500 bg-white/5 px-1.5 py-0.5 rounded border border-white/5">
                <span>⌘</span>
                <span>K</span>
              </div>
            </div>

            {/* Navigation — grouped by category */}
            <div className="space-y-4">
{(can('doctors.view') || can('dashboard.view')) && (<>
              {/* Doctors */}
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-slate-500 tracking-wider uppercase px-2 mb-2">
                  Doctors
                </div>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('all'); setActiveSection('doctors'); setIsMobileSidebarOpen(false); }}
                  className={"w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer hover:translate-x-0.5 " + (activeSection === 'doctors' && statusFilter === 'all' ? 'bg-[#1a5c6e] text-white shadow-xs font-semibold ring-1 ring-teal-300/40' : 'text-slate-400 hover:text-white hover:bg-white/5')}
                >
                  <span className="flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-slate-400" />
                    <span>All Doctors</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">{totalUsers}</span>
                </button>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('pending'); setActiveSection('doctors'); setIsMobileSidebarOpen(false); }}
                  className={"w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer hover:translate-x-0.5 " + (activeSection === 'doctors' && statusFilter === 'pending' ? 'bg-[#1a5c6e] text-white shadow-xs font-semibold ring-1 ring-teal-300/40' : 'text-slate-400 hover:text-white hover:bg-white/5')}
                >
                  <span className="flex items-center gap-2.5">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span>Pending</span>
                  </span>
                  {pendingUsers > 0 && (
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-amber-400/10 text-amber-400 border border-amber-400/20">
                      {pendingUsers}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('approved'); setActiveSection('doctors'); setIsMobileSidebarOpen(false); }}
                  className={"w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer hover:translate-x-0.5 " + (activeSection === 'doctors' && statusFilter === 'approved' ? 'bg-[#1a5c6e] text-white shadow-xs font-semibold ring-1 ring-teal-300/40' : 'text-slate-400 hover:text-white hover:bg-white/5')}
                >
                  <span className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Approved</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">{approvedUsers}</span>
                </button>
              </div>

</>)}
{(can('landing_doctors.view') || can('categories.view') || can('pricing.view')) && (<>
              {/* Website / Landing Page */}
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-slate-500 tracking-wider uppercase px-2 mb-2">
                  Website
                </div>

                <button
                  type="button"
                  onClick={() => { setActiveSection('landing'); setIsMobileSidebarOpen(false); }}
                  className={"w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer hover:translate-x-0.5 border " + (activeSection === 'landing' ? 'bg-[#1a5c6e] text-white font-semibold ring-1 ring-teal-300/40 border-teal-300/30' : 'text-teal-300 hover:text-teal-200 hover:bg-teal-500/10 border-teal-500/20')}
                >
                  <span className="flex items-center gap-2.5">
                    <Stethoscope className="w-4 h-4 text-teal-400" />
                    <span>Landing Doctors</span>
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-teal-500/20 text-teal-300">
                    {landingDoctors.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setActiveSection('pricing'); setIsMobileSidebarOpen(false); }}
                  className={"w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer hover:translate-x-0.5 border " + (activeSection === 'pricing' ? 'bg-[#1a5c6e] text-white font-semibold ring-1 ring-teal-300/40 border-teal-300/30' : 'text-teal-300 hover:text-teal-200 hover:bg-teal-500/10 border-teal-500/20')}
                >
                  <span className="flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-teal-400" />
                    <span>Pricing Plans</span>
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-teal-500/20 text-teal-300">
                    {landingPricing.length}
                  </span>
                </button>
              </div>

</>)}
{(can('updates.view') || mainAdmin) && (<>
              {/* System */}
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-slate-500 tracking-wider uppercase px-2 mb-2">
                  System
                </div>

                {can('updates.view') && (
<button
                  type="button"
                  onClick={() => openSectionModal('updates', setIsUpdateModalOpen)}
                  className={"w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer hover:translate-x-0.5 border " + (activeSection === 'updates' ? 'bg-[#1a5c6e] text-white font-semibold ring-1 ring-amber-300/40 border-amber-300/30' : 'text-amber-300 hover:text-amber-200 hover:bg-amber-500/10 border-amber-500/20')}
                >
                  <span className="flex items-center gap-2.5">
                    <Megaphone className="w-4 h-4 text-amber-400" />
                    <span>Update Alerts</span>
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300">
                    {appUpdates.length}
                  </span>
                </button>
                )}
                {mainAdmin && (
                  <button
                    type="button"
                    onClick={() => openSectionModal('team', setIsTeamModalOpen)}
                    className={"w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer hover:translate-x-0.5 border " + (activeSection === 'team' ? 'bg-[#1a5c6e] text-white font-semibold ring-1 ring-teal-300/40 border-teal-300/30' : 'text-teal-300 hover:text-teal-200 hover:bg-teal-500/10 border-teal-500/20')}
                  >
                    <span className="flex items-center gap-2.5">
                      <Users className="w-4 h-4 text-teal-400" />
                      <span>Team</span>
                    </span>
                  </button>
                )}
              </div>
</>)}
            </div>

{(can('doctor_plans.view') || can('dashboard.view')) && (<>
            {/* Plans Breakdown Section (Like Ember Plans list) */}
            <div className="pt-3 border-t border-white/5 space-y-1">
              <div className="flex items-center justify-between px-2 mb-2">
                <span className="text-[10px] font-semibold text-slate-500 tracking-wider uppercase">
                  Plans
                </span>
                {can('doctor_plans.edit_plan_config') && (
                <button
                  type="button"
                  onClick={() => {
                    setEditPlanConfig(getPlansConfig());
                    setIsPlanSettingsModalOpen(true);
                  }}
                  className="text-[10px] text-teal-400 hover:underline cursor-pointer"
                >
                  Manage
                </button>
                )}
              </div>

              {(() => {
                const plans = plansConfig?.plans || [
                  { id: 'enterprise', name: 'Enterprise VIP' },
                  { id: 'standard', name: 'Standard Pro' },
                  { id: 'free', name: 'Free Plan' }
                ];

                const colorDots = {
                  enterprise: 'bg-amber-400',
                  standard: 'bg-teal-400',
                  free: 'bg-purple-400'
                };

                return plans.map((p) => {
                  const count = users.filter(u => normalizePlanId(u.plan) === p.id).length;
                  const isSelected = activeSection === 'doctors' && planFilter === p.id;
                  return (
                    <button 
                      key={p.id}
                      type="button"
                      onClick={() => { setPlanFilter(isSelected ? 'all' : p.id); setActiveSection('doctors'); setIsMobileSidebarOpen(false); }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                        isSelected 
                          ? 'bg-[#1a5c6e] text-white font-semibold shadow-xs ring-1 ring-white/10' 
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className={"w-2 h-2 rounded-full shrink-0 " + (colorDots[p.id] || 'bg-slate-500')}></span>
                        <span className="truncate">{p.name}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        {isSelected && <span className="text-[9px] px-1 py-0.2 rounded bg-white/10 text-teal-300">Active</span>}
                        <span className="text-[11px] font-mono text-slate-400">{count}</span>
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
</>)}
          </div>

          {/* Bottom Admin User Pill */}
          <div className="pt-4 border-t border-white/5 space-y-2">
            <div className="flex items-center justify-between px-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-white truncate text-xs">{adminUser?.full_name || 'System Admin'}</p>
                <p className="text-[10px] text-slate-500 font-mono truncate">{adminUser?.phone || 'admin'}</p>
              </div>
              <button
                type="button"
                onClick={onAdminLogout}
                className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                title="Logout"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* ======================= RIGHT MAIN CONTENT ======================= */}
        <div className="flex-1 flex flex-col bg-[#0d3f4d] min-w-0 md:min-h-0 md:overflow-hidden">
          
          {/* Top Bar Header — sticky on phone/tablet so the menu and
              actions stay reachable while scrolling the ledger. */}
          <div className="sticky top-0 z-30 px-3 sm:px-6 py-3 sm:py-4 border-b border-teal-300/15 flex flex-wrap items-center justify-between gap-2 sm:gap-3 bg-[#0d3f4d]/95 backdrop-blur">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
                className="md:hidden p-2 rounded-xl bg-[#155263] hover:bg-[#1a5c6e] text-slate-300 border border-white/5 cursor-pointer"
                title="Toggle Menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-400">Master Terminal</span>
                  <span className="text-slate-600">/</span>
                  <span className="text-xs font-bold text-white">{sectionTitle}</span>
                </div>
                <h1 className="text-lg sm:text-2xl font-bold text-white tracking-tight mt-0.5">
                  Overview <span className="text-slate-500 font-normal text-base sm:text-lg">2026</span>
                </h1>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:flex-wrap w-full sm:w-auto">
              {(can('system.import_database')) && (
<button
                type="button"
                onClick={() => {
                  setImportTargetPhone(users[0]?.phone || '');
                  setImportPreview(null);
                  setImportProgress('');
                  setIsImportModalOpen(true);
                }}
                className="w-full sm:w-auto justify-center flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 bg-[#0e4e5f] hover:bg-[#12617a] text-white rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-xs ring-1 ring-teal-300/30"
                title="Select a doctor and upload their .zip backup to auto-import into Supabase"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import User ZIP</span>
              </button>
              )}

              {(can('system.export_database') || can('system.import_database')) && (
<button
                type="button"
                onClick={() => {
                  setFullDbPreview(null);
                  setFullDbStatusMsg('');
                  setIsFullDbModalOpen(true);
                }}
                className="w-full sm:w-auto justify-center flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 bg-[#2fa866] hover:bg-[#279a5c] text-white rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-xs"
                title="1-Click Full Supabase Database Backup & Plug-and-Play Restore (.zip)"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Full DB Plug &amp; Play</span>
              </button>
              )}

              {(can('doctors.create')) && (
<button
                onClick={() => {
                  setCreateUserError('');
                  setCreateUserForm({
                    fullName: '',
                    phone: '',
                    password: '',
                    degrees: 'MBBS',
                    specialty: 'General Physician',
                    bmdcReg: '',
                    status: 'approved',
                    validityDays: '30'
                  });
                  setIsCreateUserModalOpen(true);
                }}
                className="w-full sm:w-auto justify-center flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 bg-[#2fa866] hover:bg-[#279a5c] text-white rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-xs"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Doctor</span>
              </button>
              )}

              <button
                type="button"
                onClick={() => setAdminTheme(adminTheme === 'dark' ? 'light' : 'dark')}
                className="p-2 bg-[#155263] hover:bg-[#1a5c6e] text-slate-300 border border-white/5 rounded-xl transition-all cursor-pointer"
                title={adminTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label={adminTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                <span className="flex items-center gap-1.5">{adminTheme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}<span className="text-xs font-semibold">{adminTheme === 'dark' ? 'Light' : 'Dark'}</span></span>
              </button>

              {(mainAdmin) && (
<button
                onClick={() => {
                  setAdminPassError('');
                  setAdminPassForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                  setIsAdminPassModalOpen(true);
                }}
                className="p-2 bg-[#155263] hover:bg-[#1a5c6e] text-slate-300 border border-white/5 rounded-xl transition-all cursor-pointer"
                title="Admin Security Key"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
              )}

              <button
                onClick={() => {
                  loadUsers();
                  loadPrescriptionsStats();
                }}
                className="p-2 bg-[#155263] hover:bg-[#1a5c6e] text-slate-300 border border-white/5 rounded-xl transition-all cursor-pointer"
                title="Refresh users and prescription statistics"
              >
                <RefreshCw className={"w-3.5 h-3.5 " + (loading || rxStatsLoading ? 'animate-spin' : '')} />
              </button>

              <button
                onClick={onClose}
                className="p-2 bg-[#155263] hover:bg-[#1a5c6e] text-slate-400 hover:text-white border border-white/5 rounded-xl transition-all cursor-pointer ml-1"
                title="Close Modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Ember-style Top Stat Cards Row */}
          {can('dashboard.view') && effectiveSection === 'doctors' && (
          <div className="admin-fade-in grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 p-3 sm:p-5 border-b border-white/5">
            
            {/* Card 1: Total Doctors with Card Graphics */}
            <div className="bg-[#124a5a] p-4 rounded-2xl border border-white/5 flex items-center justify-between relative overflow-hidden">
              <div className="space-y-1">
                <span className="text-xs text-slate-400 font-medium">Registered Doctors</span>
                <div className="text-2xl font-bold font-mono text-white tracking-tight">
                  {totalUsers}
                </div>
                <div className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                  <span>+100%</span>
                  <span className="text-slate-500 font-normal">cloud synchronized</span>
                </div>
              </div>
              
              {/* Subtle credit card visual graphic like Ember */}
              <div className="w-14 h-10 rounded-lg bg-gradient-to-br from-slate-700 to-slate-900 border border-white/10 shadow-lg p-1.5 flex flex-col justify-between shrink-0 opacity-80">
                <div className="w-2.5 h-2 rounded bg-amber-400/80"></div>
                <div className="font-mono text-[7px] text-slate-400">•••• 2026</div>
              </div>
            </div>

            {/* Card 2: Total Prescriptions Saved */}
            <div className="bg-[#124a5a] p-4 rounded-2xl border border-white/5 flex items-center justify-between relative overflow-hidden">
              <div className="space-y-1">
                <span className="text-xs text-slate-400 font-medium">Saved Prescriptions</span>
                <div className="text-2xl font-bold font-mono text-teal-400 tracking-tight flex items-center gap-1.5">
                  <span>{rxStats.totalCount || 0}</span>
                  {rxStatsLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-500" />}
                </div>
                <div className="text-[11px] text-slate-500">
                  Across all doctor accounts
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center">
                <FileCheck className="w-5 h-5" />
              </div>
            </div>

            {/* Card 3: Active & Approved */}
            <div className="bg-[#124a5a] p-4 rounded-2xl border border-white/5 flex items-center justify-between">
              <div className="space-y-1">
                <span className="text-xs text-slate-400 font-medium">Active Approved</span>
                <div className="text-2xl font-bold font-mono text-emerald-400 tracking-tight">
                  {approvedUsers}
                </div>
                <div className="text-[11px] text-slate-500">
                  Practicing on platform
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            {/* Card 4: Pending Approval */}
            <div className="bg-[#124a5a] p-4 rounded-2xl border border-white/5 flex items-center justify-between">
              <div className="space-y-1">
                <span className="text-xs text-slate-400 font-medium">Pending Review</span>
                <div className="text-2xl font-bold font-mono text-amber-400 tracking-tight">
                  {pendingUsers}
                </div>
                <div className="text-[11px] text-slate-500">
                  Awaiting license check
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </div>

          </div>
          )}

          {/* Toast Notification */}
          {notification && (
            <div className={"mx-5 mt-3 p-2.5 rounded-xl text-xs font-medium flex items-center justify-between " + (notification.type === 'warning' ? 'bg-amber-950/40 text-amber-300 border border-amber-800/60' : 'bg-emerald-950/40 text-emerald-300 border border-emerald-800/60')}>
              <span>{notification.msg}</span>
              <button onClick={() => setNotification(null)} className="text-slate-400 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
          )}

          {/* Doctor Accounts Ledger List */}
          <div className="admin-fade-in md:flex-1 md:overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {effectiveSection === 'none' && (
            <div className="py-16 text-center text-slate-400 text-sm border border-dashed border-white/10 rounded-2xl">
              No section is available for your permissions. Ask the main admin to grant access.
            </div>
          )}
{effectiveSection === 'landing' && (can('landing_doctors.view') || can('categories.view')) && (<>
            {/* ================= Our Doctors — Landing Page ================= */}
            <div id="landing-doctors-section" className="p-4 rounded-2xl border border-teal-500/20 bg-teal-500/5 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Stethoscope className="w-4 h-4 text-teal-400" />
                    <span>Our Doctors — Landing Page</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30">
                      {landingDoctors.length} জন
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-1">
                    ল্যান্ডিং পেজে কোন ডাক্তাররা দেখাবে তা এখান থেকে যোগ / সরান। পরিবর্তন ক্লাউডে সেভ হয় — কোড এডিট ছাড়াই ল্যান্ডিং পেজ আপডেট হবে।
                    {landingDoctorsLoading && ' (লোড হচ্ছে...)'}
                  </p>
                  {/* Categories: built-in three + any custom ones. Custom
                      categories can be removed here; their doctors move to
                      Child Specialist. New categories are added from the
                      doctor form — pick "+ Add new category…" there. */}
                  <div className="flex items-center gap-1.5 flex-wrap mt-2">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mr-1">ক্যাটাগরি:</span>
                    {landingCategories.map((c) => {
                      const isBuiltin = BUILTIN_LANDING_CATEGORY_IDS.includes(c.id);
                      const count = landingDoctors.filter((d) => d.category === c.id).length;
                      return (
                        <span key={c.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold bg-teal-500/10 text-teal-200 border border-teal-500/25">
                          {c.label} ({count})
                          {!isBuiltin && can('categories.delete') && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLandingCategory(c)}
                              className="ml-0.5 w-4 h-4 rounded-full bg-rose-500/20 text-rose-300 hover:bg-rose-500/40 flex items-center justify-center cursor-pointer"
                              title={`"${c.label}" ক্যাটাগরি মুছুন`}
                              aria-label={`Delete category ${c.label}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
                {can('landing_doctors.create') && (
                <button
                  type="button"
                  onClick={() => handleOpenLandingDoctorModal(null)}
                  className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Doctor</span>
                </button>
                )}
              </div>

              {landingDoctors.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-xs border border-dashed border-white/10 rounded-xl">
                  ল্যান্ডিং পেজে কোনো ডাক্তার নেই। Add Doctor দিয়ে প্রথম ডাক্তার যোগ করুন।
                </div>
              ) : (
                landingDoctors.map((doc) => {
                  const category = landingCategories.find((c) => c.id === doc.category);
                  return (
                    <div
                      key={doc.id}
                      className="p-3 rounded-xl bg-[#124a5a] border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-white">{doc.name}</span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-teal-500/10 text-teal-300 border border-teal-500/20">
                            {category ? category.label : doc.category}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-white/5 text-slate-300 border border-white/10">
                            ৳{doc.fee}
                          </span>
                          {(mainAdmin || canViewAllDoctors(adminUser)) && doc.createdByName ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                              Added by: {doc.createdByName}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-slate-400">{doc.specialty}</div>
                        {doc.degrees ? (
                          <div className="text-[11px] text-slate-500">{doc.degrees}</div>
                        ) : null}
                        {normalizeTreatments(doc.treatments).length > 0 ? (
                          <div className="text-[11px] text-slate-500">🩺 {normalizeTreatments(doc.treatments).join(', ')}</div>
                        ) : null}
                        {doc.chamberName ? (
                          <div className="text-[11px] text-slate-500">🏥 {doc.chamberName}</div>
                        ) : null}
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-slate-500" />
                          <span>{doc.hours || '—'}</span>
                        </div>
                        <div className="text-[11px] text-teal-300 flex items-center gap-1.5 min-w-0">
                          <span aria-hidden="true">👤</span>
                          <a href={doctorProfilePath(doc)} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" title={doctorProfilePath(doc)}>
                            {doctorProfilePath(doc)}
                          </a>
                        </div>
                        {doc.appointmentLink ? (
                          <div className="text-[11px] text-teal-300 flex items-center gap-1.5 min-w-0">
                            <span aria-hidden="true">🔗</span>
                            <a href={doc.appointmentLink} target="_blank" rel="noopener noreferrer" className="truncate hover:underline" title={doc.appointmentLink}>
                              {doc.appointmentLink.length > 42 ? doc.appointmentLink.slice(0, 42) + '…' : doc.appointmentLink}
                            </a>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-600">অ্যাপয়েন্টমেন্ট লিংক নেই — WhatsApp-এ সিরিয়াল বুক হবে</div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(can('landing_doctors.edit') || can('landing_doctors.edit_appointment_link')) && (
                        <button
                          type="button"
                          onClick={() => handleOpenLandingDoctorModal(doc)}
                          className="px-2.5 py-1.5 bg-[#1a5c6e] hover:bg-[#1e6a80] text-slate-200 border border-white/5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3 text-slate-400" />
                          <span>Edit</span>
                        </button>
                        )}
                        {can('landing_doctors.delete') && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLandingDoctor(doc)}
                          className="px-2.5 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

</>)}
{effectiveSection === 'pricing' && (can('pricing.view')) && (<>
            {/* ================= Pricing Plans — Landing Page ================= */}
            <div id="landing-pricing-section" className="p-4 rounded-2xl border border-teal-500/20 bg-teal-500/5 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-teal-400" />
                    <span>Pricing Plans — Landing Page</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30">
                      {landingPricing.length} টি
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-1">
                    ল্যান্ডিং পেজের Pricing সেকশনের প্ল্যানগুলো এখান থেকে এডিট / যোগ / সরান। পরিবর্তন ক্লাউডে সেভ হয় — কোড এডিট ছাড়াই ল্যান্ডিং পেজ আপডেট হবে।
                    {landingPricingLoading && ' (লোড হচ্ছে...)'}
                  </p>
                  <p className="text-[11px] text-amber-300/90 mt-1">
                    ⚠️ এটা শুধু ল্যান্ডিং পেজের প্রাইসিং — ডাক্তারদের অ্যাপের সাবস্ক্রিপশন প্ল্যান (Enterprise / Standard / Free) এখানে বদলাবে না, সেটা আলাদা "Manage" প্ল্যান সেটিংসে থাকে।
                  </p>
                </div>
                {can('pricing.create') && (
                <button
                  type="button"
                  onClick={() => handleOpenLandingPlanModal(null)}
                  className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Plan</span>
                </button>
                )}
              </div>

              {landingPricing.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-xs border border-dashed border-white/10 rounded-xl">
                  ল্যান্ডিং পেজে কোনো প্রাইসিং প্ল্যান নেই। Add Plan দিয়ে প্রথম প্ল্যান যোগ করুন।
                </div>
              ) : (
                landingPricing.map((plan) => (
                  <div
                    key={plan.id}
                    className="p-3 rounded-xl bg-[#124a5a] border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-white">{plan.name}</span>
                        {plan.badge ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            {plan.badge}
                          </span>
                        ) : null}
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-white/5 text-slate-300 border border-white/10">
                          {plan.price !== null && plan.price !== undefined
                            ? '৳' + plan.price + (plan.priceSuffix ? ' ' + plan.priceSuffix : '')
                            : (plan.priceText || '—')}
                        </span>
                        {plan.prescriptionsPerDay !== null && plan.prescriptionsPerDay !== undefined && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-teal-500/10 text-teal-300 border border-teal-500/20">
                            {plan.prescriptionsPerDay} / দিন
                          </span>
                        )}
                      </div>
                      {plan.tagline ? (
                        <div className="text-slate-400">{plan.tagline}</div>
                      ) : null}
                      {Array.isArray(plan.features) && plan.features.length > 0 && (
                        <div className="text-[11px] text-slate-500">
                          ✓ {plan.features.slice(0, 3).join(' · ')}
                          {plan.features.length > 3 ? ` · +${plan.features.length - 3} আরও` : ''}
                        </div>
                      )}
                      {plan.note ? (
                        <div className="text-[11px] text-slate-500">{plan.note}</div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {can('pricing.edit') && (
                      <button
                        type="button"
                        onClick={() => handleOpenLandingPlanModal(plan)}
                        className="px-2.5 py-1.5 bg-[#1a5c6e] hover:bg-[#1e6a80] text-slate-200 border border-white/5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3 text-slate-400" />
                        <span>Edit</span>
                      </button>
                      )}
                      {can('pricing.delete') && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLandingPlan(plan)}
                        className="px-2.5 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

</>)}
{effectiveSection === 'doctors' && (can('doctors.view') || can('dashboard.view') || can('reports.view')) && (<>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-white">{filteredUsers.length} doctor{filteredUsers.length === 1 ? '' : 's'}</span>
              <select value={expiryFilter} onChange={(e) => setExpiryFilter(e.target.value)} aria-label="Expiry filter"
                className="px-2.5 py-1.5 bg-[#124a5a] border border-white/10 rounded-lg text-xs text-slate-200 cursor-pointer">
                <option value="all">All expiry</option>
                <option value="expiring">Expiring in 7 days</option>
                <option value="expired">Expired</option>
              </select>
              <select value={doctorSort} onChange={(e) => setDoctorSort(e.target.value)} aria-label="Sort doctors"
                className="px-2.5 py-1.5 bg-[#124a5a] border border-white/10 rounded-lg text-xs text-slate-200 cursor-pointer">
                <option value="newest">Sort: Newest</option>
                <option value="name">Sort: Name</option>
                <option value="expiry">Sort: Expiry soon</option>
                <option value="usage">Sort: Most prescriptions</option>
              </select>
              <button type="button" onClick={handleExportDoctorsCsv}
                className="px-2.5 py-1.5 bg-[#1a5c6e] hover:bg-[#1e6a80] text-slate-200 border border-white/5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>
            {filteredUsers.length === 0 ? (
              <div className="py-16 text-center text-slate-500 text-xs border border-dashed border-white/5 rounded-2xl">
                {searchTerm 
                  ? ('No doctors found matching "' + searchTerm + '".')
                  : 'No doctor records currently found.'}
              </div>
            ) : (
              <div key={statusFilter + '-' + planFilter} className="admin-fade-in space-y-2.5">
                {filteredUsers.map((user) => {
                const isPending = user.status === 'pending';
                const isApproved = user.status === 'approved';
                const isSuspended = user.status === 'suspended';
                const isRejected = user.status === 'rejected';
                const hasWatermark = user.has_watermark !== false;
                const showFooter = user.show_footer !== false;
                const showQr = user.show_qr !== false;

                const todayStr = new Date().toISOString().split('T')[0];
                const isExpired = user.valid_until && user.valid_until < todayStr;
                const cleanPhone = String(user.phone || '').trim().replace(/\s+/g, '');
                const userRxCount = rxStats.countsByDoctor[cleanPhone] || 0;

                return (
                  <div
                    key={user.id || user.phone}
                    className={"p-3.5 rounded-xl border transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs " + (isPending ? 'bg-[#3d2f10] border-amber-500/30' : isApproved ? 'bg-[#124a5a] border-white/5 hover:border-white/10' : 'bg-[#0f4250] border-white/5 opacity-60')}
                  >
                    
                    {/* Left: Doctor Details */}
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-white">
                          {user.full_name || 'Dr. User'}
                        </span>
                        {(mainAdmin || canViewAllDoctors(adminUser)) && user.createdByName ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                            Added by: {user.createdByName}
                          </span>
                        ) : null}

                        {/* Prescriptions Saved Badge with Click-to-view */}
                        <button
                          type="button"
                          disabled={!can('doctors.view_prescriptions')}
                          onClick={() => setSelectedDoctorRxModal(user)}
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/30 transition-all flex items-center gap-1 cursor-pointer"
                          title="Click to view all prescriptions created by this doctor"
                        >
                          <FileText className="w-2.5 h-2.5 text-teal-400" />
                          <span>{userRxCount} Rx Saved</span>
                        </button>
                        
                        {/* Status Badges */}
                        {isPending && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-400/10 text-amber-300 border border-amber-400/20">
                            Pending Review
                          </span>
                        )}
                        {isApproved && can('doctors.suspend') && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-400/10 text-emerald-300 border border-emerald-400/20 flex items-center gap-1">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            Approved
                          </span>
                        )}
                        {isSuspended && can('doctors.suspend') && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-400/10 text-rose-300 border border-rose-400/20">
                            Suspended
                          </span>
                        )}
                        {isRejected && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/5 text-slate-400 border border-white/5">
                            Rejected
                          </span>
                        )}
                        {isExpired && isApproved && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-600 text-white">
                            Expired
                          </span>
                        )}

                        {/* Watermark Toggle */}
                        <button
                          type="button"
                          disabled={!can('doctor_plans.edit_features')}
                          onClick={() => handleToggleWatermark(user)}
                          className={"px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer flex items-center gap-1 " + (hasWatermark ? 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10' : 'bg-teal-500/10 text-teal-300 border-teal-500/20 hover:bg-teal-500/20')}
                          title="Toggle watermark print visibility"
                        >
                          <span>Watermark: {hasWatermark ? 'On' : 'Off (Clean)'}</span>
                        </button>

                        {/* Footer Toggle */}
                        <button
                          type="button"
                          disabled={!can('doctor_plans.edit_features')}
                          onClick={() => handleToggleFooter(user)}
                          className={"px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer flex items-center gap-1 " + (showFooter ? 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10' : 'bg-rose-500/10 text-rose-300 border-rose-500/20 hover:bg-rose-500/20')}
                          title="Toggle prescription footer visibility (Remove Footer)"
                        >
                          <span>Footer: {showFooter ? 'Active' : 'Removed'}</span>
                        </button>

                        {/* QR Code Toggle */}
                        <button
                          type="button"
                          disabled={!can('doctor_plans.edit_features')}
                          onClick={() => handleToggleQrCode(user)}
                          className={"px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer flex items-center gap-1 " + (showQr ? 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10' : 'bg-rose-500/10 text-rose-300 border-rose-500/20 hover:bg-rose-500/20')}
                          title="Toggle QR code visibility"
                        >
                          <QrCode className="w-2.5 h-2.5 text-slate-400" />
                          <span>QR: {showQr ? 'Active' : 'Off'}</span>
                        </button>

                        {/* Chamber Management Toggle */}
                        {(() => {
                          const canManageChambers = (user.can_switch_chambers !== undefined && user.can_switch_chambers !== null)
                            ? Boolean(user.can_switch_chambers)
                            : getPlanPermissions(user.plan, user).canSwitchChambers;
                          return (
                            <button
                              type="button"
                              disabled={!can('doctor_plans.edit_features')}
                          onClick={() => handleToggleChambers(user)}
                              className={"px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer flex items-center gap-1 " + (canManageChambers ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25' : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10')}
                              title="Toggle Chamber Management (Multiple Chambers) for this doctor"
                            >
                              <Building className="w-2.5 h-2.5" />
                              <span>Chamber Mgmt: {canManageChambers ? 'On' : 'Off'}</span>
                              {canManageChambers && <Check className="w-2.5 h-2.5 text-emerald-400 stroke-[3]" />}
                            </button>
                          );
                        })()}

                        {/* Plan Selector Dropdown */}
                        <div className="flex items-center gap-1 bg-[#155263] px-2 py-0.5 rounded-md border border-white/10">
                          <Crown className="w-2.5 h-2.5 text-amber-400" />
                          <select
                            disabled={!can('doctor_plans.assign')}
                            value={normalizePlanId(user.plan)}
                            onChange={(e) => handleUpdateDoctorPlan(user, e.target.value)}
                            className="bg-transparent text-[10px] font-semibold text-slate-200 border-none outline-hidden cursor-pointer"
                          >
                            <option value="free" className="bg-[#124a5a] text-white">Free Plan</option>
                            {(plansConfig.plans || []).map((p) => (
                              <option key={p.id} value={p.id} className="bg-[#124a5a] text-white">
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Rx Limit Pill with Quick +/- Adjust */}
                        {(() => {
                          const docPerms = getPlanPermissions(user.plan, user);
                          const docLimit = docPerms.prescriptionLimit;
                          const isCustom = user.custom_rx_limit !== undefined && user.custom_rx_limit !== null && user.custom_rx_limit !== '';
                          const cleanDocPhone = String(user.phone || '').trim().replace(/\s+/g, '');
                          const currentUsed = usageMap[cleanDocPhone] ?? (rxStats.countsByDoctor[cleanDocPhone] || 0);

                          return (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {/* Limit Counter Pill */}
                              <div className="flex items-center gap-1 bg-[#155263] px-2 py-0.5 rounded-md border border-white/10" title={isCustom ? `কাস্টম লিমিট সেট করা: ${docLimit} Rx` : `প্যাকেজ ডিফল্ট লিমিট: ${docLimit} Rx`}>
                                <span className="text-[10px] text-slate-400">Limit:</span>
                                <span className={`text-[10px] font-bold font-mono ${isCustom ? 'text-amber-300' : 'text-teal-300'}`}>
                                  {docLimit === Infinity ? '∞' : `${docLimit}`}
                                </span>
                                {isCustom && (
                                  <span className="text-[9px] px-1 bg-amber-400/20 text-amber-300 rounded font-semibold">Custom</span>
                                )}
                                {can('doctor_plans.edit_rx_limit') && (
                                <div className="flex items-center ml-1 border-l border-white/10 pl-1 gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAdjustDoctorLimit(user, -50)}
                                    className="w-4 h-4 flex items-center justify-center text-[11px] font-bold text-slate-300 hover:text-white hover:bg-white/10 rounded cursor-pointer"
                                    title="প্রেসক্রিপশন লিমিট ৫০ কমান"
                                  >
                                    -
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAdjustDoctorLimit(user, 50)}
                                    className="w-4 h-4 flex items-center justify-center text-[11px] font-bold text-slate-300 hover:text-white hover:bg-white/10 rounded cursor-pointer"
                                    title="প্রেসক্রিপশন লিমিট ৫০ বাড়ান"
                                  >
                                    +
                                  </button>
                                </div>
                                )}
                              </div>

                              {/* Usage Used Counter & Reset Button */}
                              <div className="flex items-center gap-1 bg-[#1a1b20] px-2 py-0.5 rounded-md border border-white/10" title={`বর্তমান ব্যবহার: ${currentUsed} টি প্রেসক্রিপশন সংরক্ষিত`}>
                                <span className="text-[10px] text-slate-400">Used:</span>
                                <span className="text-[10px] font-bold font-mono text-amber-300">{currentUsed}</span>
                                {can('doctor_plans.reset_usage') && (
                                <button
                                  type="button"
                                  onClick={() => handleResetDoctorUsage(user)}
                                  className="ml-1 px-1.5 py-0.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded text-[9px] font-bold flex items-center gap-0.5 transition-all cursor-pointer"
                                  title="ব্যবহার লিমিট রিসেট করে ০ করুন (Reset Usage to 0)"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>Reset</span>
                                </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Doctor Credential Info */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-400">
                        <span className="font-mono text-white flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-500" />
                          {user.phone}
                        </span>
                        {user.degrees && (
                          <>
                            <span className="text-slate-600">•</span>
                            <span>{user.degrees}</span>
                          </>
                        )}
                        {user.specialty && (
                          <>
                            <span className="text-slate-600">•</span>
                            <span className="text-slate-300">{user.specialty}</span>
                          </>
                        )}
                        {user.bmdc_reg && (
                          <>
                            <span className="text-slate-600">•</span>
                            <span className="font-mono text-[11px] bg-white/5 px-1.5 py-0.5 rounded border border-white/5 text-slate-300">
                              BMDC: {user.bmdc_reg}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Dates */}
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 pt-0.5">
                        <span>Reg: <strong className="font-mono font-normal text-slate-400">{user.created_at ? user.created_at.split('T')[0] : '—'}</strong></span>
                        <span className="text-slate-700">•</span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          Valid: 
                          <strong className={"font-mono " + (isExpired ? 'text-rose-400 font-semibold' : 'text-slate-300')}>
                            {user.valid_until || 'Unlimited'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {(can('doctors.edit') || can('doctors.reset_password') || can('doctor_plans.assign') || can('doctor_plans.extend_validity') || can('doctor_plans.edit_features') || can('doctor_plans.edit_rx_limit')) && (
                      <button
                        onClick={() => handleOpenEditModal(user)}
                        className="px-2.5 py-1.5 bg-[#1a5c6e] hover:bg-[#1e6a80] text-slate-200 border border-white/5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
                        title="Edit Doctor Details"
                      >
                        <Edit3 className="w-3 h-3 text-slate-400" />
                        <span>Edit</span>
                      </button>
                      )}

                      {isPending && (can('doctors.approve') || can('doctors.reject')) && (
                        <div className="flex items-center gap-1">
                          {can('doctors.approve') && (<>
                          <button
                            onClick={() => handleApprove(user, 30, true)}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve (30d)</span>
                          </button>

                          <button
                            onClick={() => handleApprove(user, 365, false)}
                            className="px-2.5 py-1.5 bg-[#1a5c6e] hover:bg-[#1e6a80] text-slate-200 border border-white/5 rounded-lg text-xs font-medium transition-all cursor-pointer"
                          >
                            1 Year (Clean)
                          </button>
                          </>)}
                          {can('doctors.reject') && (
                          <button
                            onClick={() => handleReject(user)}
                            className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                            title="Reject"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                          )}
                        </div>
                      )}

                      {isApproved && (
                        <button
                          onClick={() => handleSuspend(user)}
                          className="p-1.5 text-slate-500 hover:text-amber-400 hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
                          title="Suspend"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isSuspended && (
                        <button
                          onClick={() => handleSuspend(user)}
                          className="px-2.5 py-1 bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/20 rounded-lg text-xs font-medium transition-all cursor-pointer"
                        >
                          Reactivate
                        </button>
                      )}

                      {can('doctors.delete') && (
                      <button
                        onClick={() => handleDelete(user)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer ml-1"
                        title="Delete Doctor"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      )}
                    </div>

                  </div>
                );
                })}
              </div>
            )}
</>)}
          </div>

          {/* Footer Bar */}
          <div className="px-3 sm:px-6 py-2.5 bg-[#0a3542] border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Doctor Verification Engine • Encrypted
            </span>
            <button
              onClick={onClose}
              className="px-3 py-1 bg-[#1c1d22] hover:bg-[#25262c] text-slate-300 border border-white/5 rounded-lg text-xs font-medium transition-all cursor-pointer"
            >
              Close
            </button>
          </div>

        </div>

      </div>

      {/* ===================== SUB-MODAL: EDIT DOCTOR FULL DETAILS ===================== */}
      {editingDoctor && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            
            <div className="px-6 py-4 bg-[#0e4e5f] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-teal-400" />
                <h3 className="text-base font-bold text-white">
                  ডাক্তার প্রোফাইল ও তথ্যাবলী এডিট করুন (Admin Master Edit)
                </h3>
              </div>
              <button
                onClick={() => setEditingDoctor(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDoctorEdit} className="p-6 overflow-y-auto space-y-4 text-xs">
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ডাক্তারের পূর্ণ নাম *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.full_name}
                    onChange={(e) => setEditFormData({ ...editFormData, full_name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মোবাইল নম্বর (Login Phone) *</label>
                  <input
                    type="tel"
                    required
                    value={editFormData.phone}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {can('doctors.reset_password') && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Key className="w-3.5 h-3.5 text-teal-600" />
                    <span>লগইন পাসওয়ার্ড (Change Password)</span>
                  </label>
                  <input
                    type="text"
                    value={editFormData.password_hash}
                    onChange={(e) => setEditFormData({ ...editFormData, password_hash: e.target.value })}
                    placeholder="পাসওয়ার্ড লিখুন"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs focus:ring-2 focus:ring-teal-500 font-bold text-teal-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">এডমিন চাইলে এখান থেকে সরাসরি ইউজারের পাসওয়ার্ড পরিবর্তন করতে পারবেন।</span>
                </div>
                )}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">BMDC Reg. No.</label>
                  <input
                    type="text"
                    value={editFormData.bmdc_reg}
                    onChange={(e) => setEditFormData({ ...editFormData, bmdc_reg: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ডিগ্রী ও পদবী (Degrees & Qualifications)</label>
                <input
                  type="text"
                  value={editFormData.degrees}
                  onChange={(e) => setEditFormData({ ...editFormData, degrees: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বিশেষজ্ঞতা (Specialty)</label>
                  <input
                    type="text"
                    value={editFormData.specialty}
                    onChange={(e) => setEditFormData({ ...editFormData, specialty: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">কর্মস্থল / হাসপাতাল (Workplace)</label>
                  <input
                    type="text"
                    value={editFormData.workplace}
                    onChange={(e) => setEditFormData({ ...editFormData, workplace: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">চেম্বারের নাম (Chamber Name)</label>
                  <input
                    type="text"
                    value={editFormData.chamber_name}
                    onChange={(e) => setEditFormData({ ...editFormData, chamber_name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">রোগী দেখার সময় (Visiting Hours)</label>
                  <input
                    type="text"
                    value={editFormData.visiting_hours}
                    onChange={(e) => setEditFormData({ ...editFormData, visiting_hours: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">সাবস্ক্রিপশন প্ল্যান (Subscription Plan)</label>
                <select
                  value={normalizePlanId(editFormData.plan)}
                  onChange={(e) => {
                    const newPlan = e.target.value;
                    const updates = { plan: newPlan };
                    if (newPlan === 'free') {
                      updates.has_watermark = true;
                      updates.show_qr = false;
                      updates.can_switch_chambers = Boolean(plansConfig?.freePlan?.canSwitchChambers);
                    } else {
                      const perms = getPlanPermissions(newPlan);
                      updates.has_watermark = true;
                      updates.show_qr = perms.canUseQrCode;
                      updates.can_switch_chambers = Boolean(perms.canSwitchChambers);
                    }
                    setEditFormData({ ...editFormData, ...updates });
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-teal-900"
                >
                  <option value="free">Free Plan</option>
                  {(plansConfig.plans || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.badgeText || p.tagline || p.period})
                    </option>
                  ))}
                </select>
              </div>

              {/* Custom Prescription Limit (Admin Control) */}
              <div className="p-3 bg-teal-500/5 rounded-2xl border border-teal-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-slate-800 text-sm">
                    কাস্টম প্রেসক্রিপশন লিমিট (Custom Prescription Limit)
                  </label>
                  <span className="text-[11px] font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                    প্যাকেজ ডিফল্ট: {getPlanPermissions(editFormData.plan).prescriptionLimit === Infinity ? 'আনলিমিটেড' : `${getPlanPermissions(editFormData.plan).prescriptionLimit} টি`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    placeholder="খালি রাখলে প্যাকেজ ডিফল্ট প্রযোজ্য হবে"
                    value={editFormData.custom_rx_limit ?? ''}
                    onChange={(e) => setEditFormData({ ...editFormData, custom_rx_limit: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-slate-800 text-sm"
                  />
                  {editFormData.custom_rx_limit !== '' && editFormData.custom_rx_limit !== null && editFormData.custom_rx_limit !== undefined && (
                    <button
                      type="button"
                      onClick={() => setEditFormData({ ...editFormData, custom_rx_limit: '' })}
                      className="px-3 py-2 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl border border-rose-200 cursor-pointer shrink-0"
                    >
                      রিসেট
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <span className="text-[11px] text-slate-500">দ্রুত সেট করুন:</span>
                  {[2, 50, 100, 300, 500, 900, 1500, 3000].map(val => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setEditFormData({ ...editFormData, custom_rx_limit: val })}
                      className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-300 rounded text-[11px] font-mono font-semibold text-slate-700 cursor-pointer"
                    >
                      {val}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const cur = Number(editFormData.custom_rx_limit || getPlanPermissions(editFormData.plan).prescriptionLimit || 100);
                      setEditFormData({ ...editFormData, custom_rx_limit: cur + 100 });
                    }}
                    className="px-2 py-0.5 bg-teal-50 hover:bg-teal-100 border border-teal-300 rounded text-[11px] font-semibold text-teal-800 cursor-pointer"
                  >
                    +100
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = Number(editFormData.custom_rx_limit || getPlanPermissions(editFormData.plan).prescriptionLimit || 100);
                      setEditFormData({ ...editFormData, custom_rx_limit: Math.max(0, cur - 100) });
                    }}
                    className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded text-[11px] font-semibold text-amber-800 cursor-pointer"
                  >
                    -100
                  </button>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-teal-500/10">
                  <p className="text-[11px] text-slate-500">
                    এডমিন হিসেবে আপনি যেকোনো ডাক্তারের প্রেসক্রিপশন লিমিট বাড়াতে বা কমাতে পারেন।
                  </p>
                  {editingDoctor && (
                    <button
                      type="button"
                      onClick={() => handleResetDoctorUsage(editingDoctor)}
                      className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-all"
                      title="ডাক্তারের বর্তমান ব্যবহার শূন্য (০) করুন"
                    >
                      <RotateCcw className="w-3 h-3 text-rose-600" />
                      <span>ব্যবহার রিসেট (Reset Usage)</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Validity Date, Watermark & QR Code Toggle */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">মেয়াদ শেষ হওয়ার তারিখ (Valid Until)</label>
                    <input
                      type="date"
                      value={editFormData.valid_until}
                      onChange={(e) => setEditFormData({ ...editFormData, valid_until: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                    />
                  </div>

                  <div className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200">
                    <div>
                      <span className="font-bold text-slate-800 block">প্রেসক্রিপশন ওয়াটারমার্ক</span>
                      <span className="text-[10px] text-slate-500">Ayan Tech Software Branding</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editFormData.has_watermark}
                        onChange={(e) => setEditFormData({ ...editFormData, has_watermark: e.target.checked })}
                        className="sr-only peer"
                      />
                      <span className="w-9 h-5 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-teal-600"></span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200">
                  <div>
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <QrCode className="w-3.5 h-3.5 text-blue-600" />
                      <span>প্রেসক্রিপশন QR কোড (Prescription QR Code)</span>
                    </span>
                    <span className="text-[10px] text-slate-500">রোগীর স্ক্যান করে প্রেসক্রিপশন ডাউনলোড ও ভেরিফিকেশন QR কোড</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editFormData.show_qr}
                      onChange={(e) => setEditFormData({ ...editFormData, show_qr: e.target.checked })}
                      className="sr-only peer"
                    />
                    <span className="w-9 h-5 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></span>
                  </label>
                </div>

                <div className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200">
                  <div>
                    <span className="font-bold text-slate-800 block">প্রেসক্রিপশন ফুটার (Prescription Footer)</span>
                    <span className="text-[10px] text-slate-500">জরুরি নির্দেশনা ও সফটওয়্যার ব্র্যান্ডিং ফুটার দেখানো হবে কি না</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editFormData.show_footer}
                      onChange={(e) => setEditFormData({ ...editFormData, show_footer: e.target.checked })}
                      className="sr-only peer"
                    />
                    <span className="w-9 h-5 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-teal-600"></span>
                  </label>
                </div>

                <div className="flex items-center justify-between p-2 bg-white rounded-xl border border-emerald-200">
                  <div>
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5 text-emerald-600" />
                      <span>চেম্বার ম্যানেজমেন্ট (Chamber Management)</span>
                    </span>
                    <span className="text-[10px] text-slate-500">একাধিক চেম্বার যোগ করা, এডিট ও সুইচ করার সুবিধা সক্রিয়/বন্ধ করুন</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editFormData.can_switch_chambers)}
                      onChange={(e) => setEditFormData({ ...editFormData, can_switch_chambers: e.target.checked })}
                      className="sr-only peer"
                    />
                    <span className="w-9 h-5 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></span>
                  </label>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingDoctor(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>তথ্য সংরক্ষণ করুন</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* Admin Change Password Modal */}
      {isAdminPassModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#0e4e5f] text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center border border-teal-500/30">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">এডমিন পাসওয়ার্ড পরিবর্তন</h3>
                  <p className="text-[11px] text-slate-400">Master Super Admin Security Key</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAdminPassModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleAdminPasswordSubmit} className="p-6 space-y-4">
              {adminPassError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{adminPassError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  বর্তমান এডমিন পাসওয়ার্ড (Current Password) *
                </label>
                <div className="relative">
                  <input
                    type={showAdminPasswords.current ? "text" : "password"}
                    required
                    value={adminPassForm.currentPassword}
                    onChange={(e) => setAdminPassForm({ ...adminPassForm, currentPassword: e.target.value })}
                    placeholder="বর্তমান পাসওয়ার্ড লিখুন (ডিফল্ট: admin)"
                    className="w-full pl-9 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <button
                    type="button"
                    onClick={() => setShowAdminPasswords(prev => ({ ...prev, current: !prev.current }))}
                    className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAdminPasswords.current ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  নতুন পাসওয়ার্ড (New Password) *
                </label>
                <div className="relative">
                  <input
                    type={showAdminPasswords.new ? "text" : "password"}
                    required
                    minLength={8}
                    value={adminPassForm.newPassword}
                    onChange={(e) => setAdminPassForm({ ...adminPassForm, newPassword: e.target.value })}
                    placeholder="কমপক্ষে ৮ অক্ষরের নতুন শক্তিশালী পাসওয়ার্ড দিন"
                    className="w-full pl-9 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                  <Key className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <button
                    type="button"
                    onClick={() => setShowAdminPasswords(prev => ({ ...prev, new: !prev.new }))}
                    className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAdminPasswords.new ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[10px] text-teal-600 mt-1">পাসওয়ার্ড পরিবর্তন করলে ডিফল্ট 'admin' পাসওয়ার্ড আর কখনোই কাজ করবে না।</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  কনফার্ম নতুন পাসওয়ার্ড (Confirm New Password) *
                </label>
                <div className="relative">
                  <input
                    type={showAdminPasswords.confirm ? "text" : "password"}
                    required
                    minLength={8}
                    value={adminPassForm.confirmPassword}
                    onChange={(e) => setAdminPassForm({ ...adminPassForm, confirmPassword: e.target.value })}
                    placeholder="নতুন পাসওয়ার্ডটি পুনরায় লিখুন"
                    className="w-full pl-9 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                  <Key className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <button
                    type="button"
                    onClick={() => setShowAdminPasswords(prev => ({ ...prev, confirm: !prev.confirm }))}
                    className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAdminPasswords.confirm ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAdminPassModalOpen(false)}
                  disabled={adminPassLoading}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  disabled={adminPassLoading}
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {adminPassLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{adminPassLoading ? 'সংরক্ষণ হচ্ছে...' : 'পাসওয়ার্ড পরিবর্তন করুন'}</span>
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* Admin Create New Doctor User Modal */}
      {isCreateUserModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#0e4e5f] text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center border border-teal-500/30">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">নতুন ডাক্তার ইউজার তৈরি</h3>
                  <p className="text-[11px] text-slate-400">এডমিন থেকে সরাসরি অ্যাকাউন্ট তৈরি ও সক্রিয়করণ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateUserModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateUserSubmit} className="p-6 space-y-3.5 text-xs">
              {createUserError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{createUserError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    ডাক্তারের নাম (Full Name) *
                  </label>
                  <input
                    type="text"
                    required
                    value={createUserForm.fullName}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, fullName: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    মোবাইল নম্বর (Login Phone) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={createUserForm.phone}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, phone: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    লগইন পাসওয়ার্ড (Password) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={8}
                    value={createUserForm.password}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, password: e.target.value })}
                    placeholder="পাসওয়ার্ড লিখুন"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ডিগ্রি (Degrees)
                  </label>
                  <input
                    type="text"
                    value={createUserForm.degrees}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, degrees: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    বিশেষজ্ঞতা (Specialty)
                  </label>
                  <input
                    type="text"
                    value={createUserForm.specialty}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, specialty: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    BMDC Reg No
                  </label>
                  <input
                    type="text"
                    value={createUserForm.bmdcReg}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, bmdcReg: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ভ্যালিডিটি মেয়াদ (Days)
                  </label>
                  <select
                    value={createUserForm.validityDays}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, validityDays: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  >
                    <option value="7">৭ দিন (ট্রায়াল)</option>
                    <option value="30">৩০ দিন (১ মাস)</option>
                    <option value="90">৯০ দিন (৩ মাস)</option>
                    <option value="180">১৮০ দিন (৬ মাস)</option>
                    <option value="365">৩৬৫ দিন (১ বছর)</option>
                    <option value="1825">৫ বছর</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateUserModalOpen(false)}
                  disabled={createUserLoading}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  disabled={createUserLoading}
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold shadow-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {createUserLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  <span>{createUserLoading ? 'তৈরি হচ্ছে...' : 'অ্যাকাউন্ট তৈরি ও অনুমোদন'}</span>
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* Dynamic Plans & Pricing Settings Modal */}
      {isPlanSettingsModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200">
            
            <div className="px-6 py-4 bg-[#0e4e5f] text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shadow-xs">
                  <Crown className="w-4 h-4 fill-slate-950" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">প্যাকেজ, প্রেসক্রিপশন লিমিট ও প্রাইসিং কনফিগারেশন</h3>
                  <p className="text-[11px] text-teal-300">এডমিন প্যানেল থেকে প্যাকেজ লিমিট (৫০০ থেকে ১০০০), ফিচার ও মূল্য নিয়ন্ত্রণ করুন</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPlanSettingsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlanConfig} className="p-6 overflow-y-auto space-y-6 text-xs">
              
              {/* Free Plan Policy & Limit Editor */}
              <div className="p-4 bg-slate-100 rounded-2xl border border-slate-300 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-slate-800 text-white rounded-md text-[10px] font-black uppercase">
                      ডিফল্ট মোড
                    </span>
                    <span className="font-black text-sm text-slate-900">Free Plan (ফ্রি মোড পলিসি ও লিমিট)</span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-semibold hidden sm:inline">
                    নতুন রেজিস্টার করা সকল ডাক্তার এই পলিসিতে থাকবেন
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white p-3 rounded-xl border border-slate-200">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      ফ্রি প্রেসক্রিপশন লিমিট (Rx Limit)
                    </label>
                    <input
                      type="number"
                      value={editPlanConfig.freePlan?.prescriptionLimit ?? 100}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 100;
                        setEditPlanConfig({
                          ...editPlanConfig,
                          freePlan: { ...(editPlanConfig.freePlan || {}), prescriptionLimit: val }
                        });
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold font-mono text-teal-900"
                    />
                    <span className="text-[10px] text-slate-500 mt-0.5 block">
                      প্রতি মাসে সর্বোচ্চ সেভ ও প্রিন্ট সীমা
                    </span>
                  </div>

                  <div className="flex flex-col justify-center">
                    <span className="text-xs font-bold text-slate-700">Watermark:</span>
                    <span className="text-[11px] text-teal-800 font-bold">অন (ব্র্যান্ডিংযুক্ত)</span>
                    <span className="text-[10px] text-slate-500">এডমিন চাইলে টগল করতে পারেন</span>
                  </div>

                  <div className="flex flex-col justify-center">
                    <span className="text-xs font-bold text-slate-700">Smart QR Code:</span>
                    <span className="text-[11px] text-rose-700 font-bold">লকড (🔒 বন্ধ)</span>
                    <span className="text-[10px] text-slate-500">স্ক্রিনে লকড ব্যাজ দেখাবে</span>
                  </div>

                  <div className="flex flex-col justify-center">
                    <span className="text-xs font-bold text-slate-700 mb-1">Chamber Management:</span>
                    <button
                      type="button"
                      onClick={() => {
                        const curr = Boolean(editPlanConfig.freePlan?.canSwitchChambers);
                        setEditPlanConfig({
                          ...editPlanConfig,
                          freePlan: { ...(editPlanConfig.freePlan || {}), canSwitchChambers: !curr }
                        });
                      }}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                        editPlanConfig.freePlan?.canSwitchChambers
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        editPlanConfig.freePlan?.canSwitchChambers
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-300 text-transparent'
                      }`}>
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                      <span className="text-[11px] font-bold">
                        {editPlanConfig.freePlan?.canSwitchChambers ? 'Active (সক্রিয়)' : 'Locked (লকড)'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Header: Dynamic Plans List */}
              <div className="flex items-center justify-between bg-slate-50 p-3 rounded-2xl border border-slate-200">
                <div>
                  <span className="font-bold text-slate-800 text-sm block">প্যাকেজ তালিকা ({editPlanConfig.plans?.length || 0} টি প্যাক)</span>
                  <span className="text-[10px] text-slate-500">এডমিন প্যানেল থেকে যেকোনো নতুন প্ল্যান তৈরি করুন অথবা এডিট / ডিলিট করুন</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newId = 'plan_' + Date.now();
                    const newPlan = {
                      id: newId,
                      name: 'নতুন প্যাকেজ',
                      tagline: 'প্যাকেজের সংক্ষিপ্ত বিবরণ',
                      badgeText: 'প্যাকেজ হাইলাইট টেক্সট',
                      price: '৭৯৯',
                      period: 'মাসিক',
                      badge: 'Pro',
                      popular: false,
                      color: 'teal',
                      features: [
                        'Watermark Remove (ক্লিন প্যাড প্রিন্টিং)',
                        '১০০০টি প্রেসক্রিপশন সেভ ও প্রিন্ট',
                        'Daily Cloud Backup'
                      ],
                      permissions: {
                        removeWatermark: true,
                        qrCode: false,
                        multipleChambers: false,
                        prescriptionLimit: 1000
                      }
                    };
                    setEditPlanConfig({
                      ...editPlanConfig,
                      plans: [...(editPlanConfig.plans || []), newPlan]
                    });
                  }}
                  className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ নতুন প্ল্যান যোগ করুন</span>
                </button>
              </div>

              {/* Dynamic Plans List Editor */}
              <div className="space-y-4">
                {(editPlanConfig.plans || []).map((p, pIdx) => (
                  <div 
                    key={p.id || pIdx}
                    className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3 relative group"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center text-[10px] font-bold">
                          {pIdx + 1}
                        </span>
                        <span className="font-black text-sm text-slate-900">{p.name || 'প্যাকেজ'}</span>
                        <label className="flex items-center gap-1 text-[11px] font-bold text-amber-700 cursor-pointer ml-2">
                          <input
                            type="checkbox"
                            checked={Boolean(p.popular)}
                            onChange={(e) => {
                              const updated = [...editPlanConfig.plans];
                              updated[pIdx] = { ...updated[pIdx], popular: e.target.checked };
                              setEditPlanConfig({ ...editPlanConfig, plans: updated });
                            }}
                            className="rounded text-amber-600 focus:ring-amber-500"
                          />
                          <span>Most Popular Badge</span>
                        </label>
                      </div>

                      {editPlanConfig.plans.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`আপনি কি "${p.name}" প্যাকেজটি ডিলিট করতে চান?`)) {
                              const updated = editPlanConfig.plans.filter((_, idx) => idx !== pIdx);
                              setEditPlanConfig({ ...editPlanConfig, plans: updated });
                            }
                          }}
                          className="text-rose-500 hover:text-rose-700 p-1 rounded-lg hover:bg-rose-50 flex items-center gap-1 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>মুছে ফেলুন</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">প্যাকেজের নাম</label>
                        <input
                          type="text"
                          value={p.name}
                          onChange={(e) => {
                            const updated = [...editPlanConfig.plans];
                            updated[pIdx] = { ...updated[pIdx], name: e.target.value };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">মূল্য (Price in BDT)</label>
                        <input
                          type="text"
                          value={p.price}
                          onChange={(e) => {
                            const updated = [...editPlanConfig.plans];
                            updated[pIdx] = { ...updated[pIdx], price: e.target.value };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold font-mono"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">বিলিং মেয়াদ (Period)</label>
                        <input
                          type="text"
                          value={p.period}
                          onChange={(e) => {
                            const updated = [...editPlanConfig.plans];
                            updated[pIdx] = { ...updated[pIdx], period: e.target.value };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ব্যাজ নাম (যেমন: Pro, VIP)</label>
                        <input
                          type="text"
                          value={p.badge || ''}
                          onChange={(e) => {
                            const updated = [...editPlanConfig.plans];
                            updated[pIdx] = { ...updated[pIdx], badge: e.target.value };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ট্যাগলাইন (সংক্ষিপ্ত বর্ণনা)</label>
                        <input
                          type="text"
                          value={p.tagline || ''}
                          onChange={(e) => {
                            const updated = [...editPlanConfig.plans];
                            updated[pIdx] = { ...updated[pIdx], tagline: e.target.value };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          হাইলাইট পিল টেক্সট (যেমন: Watermark Remove + 30 Days Cloud Backup)
                        </label>
                        <input
                          type="text"
                          value={p.badgeText || ''}
                          onChange={(e) => {
                            const updated = [...editPlanConfig.plans];
                            updated[pIdx] = { ...updated[pIdx], badgeText: e.target.value };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          placeholder=""
                          className="w-full px-3 py-2 bg-white border border-teal-300 rounded-xl font-semibold text-teal-900"
                        />
                      </div>
                    </div>

                    {/* Permissions & Dynamic Limits Controls */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white p-3 rounded-xl border border-slate-200">
                      <div>
                        <label className="block font-bold text-slate-800 mb-1">
                          প্রেসক্রিপশন লিমিট (Rx Limit)
                        </label>
                        <input
                          type="text"
                          value={p.permissions?.prescriptionLimit === Infinity ? '' : (p.permissions?.prescriptionLimit ?? '')}
                          placeholder="খালি রাখলে আনলিমিটেড (∞)"
                          onChange={(e) => {
                            const valStr = e.target.value.trim();
                            const val = valStr === '' ? Infinity : Number(valStr);
                            const updated = [...editPlanConfig.plans];
                            const currPerms = updated[pIdx].permissions || {};
                            updated[pIdx] = { 
                              ...updated[pIdx], 
                              permissions: { ...currPerms, prescriptionLimit: val } 
                            };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold font-mono text-teal-900"
                        />
                        <span className="text-[10px] text-slate-500 mt-0.5 block">
                          {p.permissions?.prescriptionLimit === Infinity || !p.permissions?.prescriptionLimit ? 'আনলিমিটেড (∞)' : `${p.permissions.prescriptionLimit} টি`}
                        </span>
                      </div>

                      <div className="flex flex-col justify-center">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={p.permissions?.removeWatermark !== false}
                            onChange={(e) => {
                              const updated = [...editPlanConfig.plans];
                              const currPerms = updated[pIdx].permissions || {};
                              updated[pIdx] = {
                                ...updated[pIdx],
                                permissions: { ...currPerms, removeWatermark: e.target.checked }
                              };
                              setEditPlanConfig({ ...editPlanConfig, plans: updated });
                            }}
                            className="rounded text-teal-600 focus:ring-teal-500 w-4 h-4"
                          />
                          <span>Clean Pad (Watermark Remove)</span>
                        </label>
                        <span className="text-[10px] text-slate-500 pl-6">ক্লিন প্যাড প্রিন্টিং</span>
                      </div>

                      <div className="flex flex-col justify-center">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={Boolean(p.permissions?.qrCode)}
                            onChange={(e) => {
                              const updated = [...editPlanConfig.plans];
                              const currPerms = updated[pIdx].permissions || {};
                              updated[pIdx] = {
                                ...updated[pIdx],
                                permissions: { ...currPerms, qrCode: e.target.checked }
                              };
                              setEditPlanConfig({ ...editPlanConfig, plans: updated });
                            }}
                            className="rounded text-teal-600 focus:ring-teal-500 w-4 h-4"
                          />
                          <span>Smart QR Code</span>
                        </label>
                        <span className="text-[10px] text-slate-500 pl-6">অনলাইনে রোগী ভেরিফিকেশন</span>
                      </div>

                      <div className="flex flex-col justify-center">
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...editPlanConfig.plans];
                            const currPerms = updated[pIdx].permissions || {};
                            const nextVal = !Boolean(currPerms.multipleChambers);
                            updated[pIdx] = {
                              ...updated[pIdx],
                              permissions: { ...currPerms, multipleChambers: nextVal }
                            };
                            setEditPlanConfig({ ...editPlanConfig, plans: updated });
                          }}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                            Boolean(p.permissions?.multipleChambers)
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-950 shadow-2xs'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                            Boolean(p.permissions?.multipleChambers)
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}>
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                          <span className="block min-w-0">
                            <span className="font-bold text-slate-800 block leading-tight">Chamber Management</span>
                            <span className="text-[10px] text-slate-500 block">একাধিক চেম্বার ও সুইচিং</span>
                          </span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        ফিচারসমূহ (প্রতি লাইনে একটি করে ফিচার লিখুন)
                      </label>
                      <textarea
                        rows={4}
                        value={(p.features || []).join('\n')}
                        onChange={(e) => {
                          const updated = [...editPlanConfig.plans];
                          updated[pIdx] = { 
                            ...updated[pIdx], 
                            features: e.target.value.split('\n') 
                          };
                          setEditPlanConfig({ ...editPlanConfig, plans: updated });
                        }}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Payment & Contact Info */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">WhatsApp Support Number</label>
                  <input
                    type="text"
                    value={editPlanConfig.contact.whatsapp}
                    onChange={(e) => setEditPlanConfig({
                      ...editPlanConfig,
                      contact: { ...editPlanConfig.contact, whatsapp: e.target.value }
                    })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">bKash / Nagad Number Info</label>
                  <input
                    type="text"
                    value={editPlanConfig.contact.bkash}
                    onChange={(e) => setEditPlanConfig({
                      ...editPlanConfig,
                      contact: { ...editPlanConfig.contact, bkash: e.target.value, nagad: e.target.value }
                    })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsPlanSettingsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl font-black shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>প্যাকেজ সেটিংস সেভ করুন</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* ===================== SUB-MODAL: DOCTOR SAVED PRESCRIPTIONS LEDGER ===================== */}
      {selectedDoctorRxModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#124a5a] border border-white/10 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-slate-200">
            
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#1f2026]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{selectedDoctorRxModal.full_name || 'Dr. User'}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-300 border border-teal-500/20 font-mono">
                      {selectedDoctorRxModal.phone}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    সংরক্ষিত প্রেসক্রিপশন হিস্ট্রি ও পেশেন্ট অডিট লেজার
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoctorRxModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub-header / Stats */}
            {(() => {
              const cleanDocPhone = String(selectedDoctorRxModal.phone || '').trim().replace(/\s+/g, '');
              const docPrescriptions = (rxStats.prescriptions || []).filter(r => r.doctorPhone === cleanDocPhone);
              const totalSaved = docPrescriptions.length;

              return (
                <>
                  <div className="px-6 py-3 bg-[#0d3f4d] border-b border-white/5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400">মোট প্রেসক্রিপশন:</span>
                      <span className="font-mono font-bold text-teal-400 text-sm">{totalSaved} টি</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {selectedDoctorRxModal.specialty || selectedDoctorRxModal.degrees || 'General Physician'} • BMDC: {selectedDoctorRxModal.bmdc_reg || 'N/A'}
                    </div>
                  </div>

                  {/* Prescriptions List */}
                  <div className="flex-1 overflow-y-auto p-6 space-y-3">
                    {totalSaved === 0 ? (
                      <div className="py-16 text-center text-slate-500 text-xs border border-dashed border-white/5 rounded-xl">
                        এই ডাক্তারের এখনো কোনো সংরক্ষিত প্রেসক্রিপশন পাওয়া যায়নি।
                      </div>
                    ) : (
                      docPrescriptions.map((rx, idx) => (
                        <div
                          key={rx.id || idx}
                          className="p-3.5 rounded-xl bg-[#1f2026]/70 border border-white/5 hover:border-white/15 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white text-sm">{rx.patientName}</span>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 border border-white/5">
                                {rx.rxId}
                              </span>
                            </div>
                            {rx.diagnosis && (
                              <div className="text-slate-300 text-[11px] line-clamp-1">
                                <span className="text-slate-500 font-medium">Diagnosis:</span> {rx.diagnosis}
                              </div>
                            )}
                            <div className="flex items-center gap-3 text-[10px] text-slate-500 font-mono">
                              <span>তারিখ: {rx.date}</span>
                              {rx.nextVisit && <span>পরবর্তী পরামর্শের তারিখ: {rx.nextVisit}</span>}
                              <span>ওষুধ সংখ্যা: {rx.medicinesCount}</span>
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center gap-2">
                            <span className="text-[10px] font-mono px-2 py-0.8 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                              Cloud Synced
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              );
            })()}

            {/* Footer */}
            <div className="px-6 py-3 bg-[#0a3542] border-t border-white/5 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setSelectedDoctorRxModal(null)}
                className="px-4 py-1.5 bg-[#1c1d22] hover:bg-[#25262c] text-slate-300 border border-white/5 rounded-xl text-xs font-semibold cursor-pointer"
              >
                বন্ধ করুন (Close)
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: PUBLISH SOFTWARE UPDATE & BUG FIX NOTIFICATIONS
          ======================================================== */}
      {isUpdateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-[#0d3f4d] border border-white/10 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden text-slate-200 my-auto">
            <div className="px-5 py-4 border-b border-white/10 bg-[#124a5a] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Publish Update & Bug Fix Alerts</h3>
                  <p className="text-[11px] text-slate-400">Visible to all doctors in the top bar Updates bell</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setIsUpdateModalOpen(false); setActiveSection(prevSectionRef.current); }}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {can('updates.publish') && (
              <form onSubmit={handlePublishUpdate} className="space-y-3 bg-[#124a5a] p-4 rounded-xl border border-white/5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Version / Tag</label>
                    <input
                      type="text"
                      value={updateForm.version}
                      onChange={e => setUpdateForm({ ...updateForm, version: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-[#0d3f4d] border border-white/10 rounded-xl text-xs text-white outline-none focus:border-amber-500/50"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Update Title *</label>
                    <input
                      type="text"
                      value={updateForm.title}
                      onChange={e => setUpdateForm({ ...updateForm, title: e.target.value })}
                      placeholder=""
                      required
                      className="w-full px-3 py-2 bg-[#0d3f4d] border border-white/10 rounded-xl text-xs font-semibold text-white outline-none focus:border-amber-500/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Message / What's Updated *</label>
                  <textarea
                    rows={4}
                    value={updateForm.message}
                    onChange={e => setUpdateForm({ ...updateForm, message: e.target.value })}
                    placeholder={"* Doctor Assistant Portal & Serial Management Automation\n* Advance Appointment Option\n* Token Print System With Thermal Printer"}
                    required
                    className="w-full px-3 py-2 bg-[#0d3f4d] border border-white/10 rounded-xl text-xs text-slate-200 outline-none focus:border-amber-500/50 resize-y"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isPublishingUpdate}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs cursor-pointer transition-all disabled:opacity-50"
                  >
                    {isPublishingUpdate ? 'Publishing...' : 'Publish Update Notification'}
                  </button>
                </div>
              </form>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Published Updates ({appUpdates.length})
                </h4>
                {appUpdates.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4 text-center">No updates published yet.</p>
                ) : (
                  appUpdates.map(item => (
                    <div key={item.id} className="p-3.5 bg-[#124a5a] border border-white/5 rounded-xl flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                            {item.version}
                          </span>
                          <span className="text-xs font-bold text-white">{item.title}</span>
                          <span className="text-[10px] font-mono text-slate-500">{item.date}</span>
                        </div>
                        <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                          {item.message}
                        </p>
                      </div>
                      {can('updates.delete') && (
                      <button
                        type="button"
                        onClick={() => handleDeleteUpdate(item.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg cursor-pointer shrink-0"
                        title="Delete update"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Import User Database ZIP Modal */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden text-slate-800">
            <div className="px-6 py-4 bg-[#0e4e5f] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="text-sm font-bold">Import User Backup (.zip)</h3>
                  <p className="text-[11px] text-slate-400">Select target doctor & upload ZIP backup to restore into database</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isImportingZip && setIsImportModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">1. Select Target User (Doctor) *</label>
                <select
                  value={importTargetPhone}
                  onChange={(e) => setImportTargetPhone(e.target.value)}
                  disabled={isImportingZip}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900"
                >
                  <option value="">-- ডাক্তার সিলেক্ট করুন --</option>
                  {users.map((u) => (
                    <option key={u.phone} value={u.phone}>
                      {u.full_name} ({u.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">2. Upload Backup ZIP File *</label>
                <input
                  type="file"
                  accept=".zip"
                  disabled={isImportingZip}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const parsed = await parseUserBackupZip(file);
                      setImportPreview(parsed);
                      const zipPhone = parsed?.manifest?.doctorPhone;
                      if (zipPhone && users.some(u => u.phone === zipPhone)) {
                        setImportTargetPhone(zipPhone);
                      }
                    } catch (err) {
                      alert('সঠিক Amar Prescription .zip ব্যাকআপ ফাইল সিলেক্ট করুন।');
                      setImportPreview(null);
                    }
                  }}
                  className="w-full px-3 py-2 bg-indigo-50/50 border border-dashed border-indigo-300 rounded-xl text-xs font-semibold text-indigo-950 cursor-pointer"
                />
              </div>

              {importPreview && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between font-bold text-slate-800 border-b border-slate-200 pb-1.5">
                    <span>Backup Contents Preview</span>
                    {importPreview.manifest?.doctorName && (
                      <span className="text-[11px] text-teal-700">{importPreview.manifest.doctorName}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-slate-500 block">Prescriptions</span>
                      <strong className="text-sm text-teal-700">{importPreview.manifest?.counts?.prescriptions || 0}</strong>
                    </div>
                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-slate-500 block">Chambers</span>
                      <strong className="text-sm text-indigo-700">{importPreview.manifest?.counts?.chambers || 0}</strong>
                    </div>
                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-slate-500 block">Templates</span>
                      <strong className="text-sm text-amber-700">{importPreview.manifest?.counts?.customTemplates || 0}</strong>
                    </div>
                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-slate-500 block">Custom Drugs</span>
                      <strong className="text-sm text-emerald-700">{importPreview.manifest?.counts?.customDrugs || 0}</strong>
                    </div>
                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-slate-500 block">Favorite Meds</span>
                      <strong className="text-sm text-rose-700">{importPreview.manifest?.counts?.favoriteMedicines || 0}</strong>
                    </div>
                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-slate-500 block">Serials/Appts</span>
                      <strong className="text-sm text-sky-700">{importPreview.manifest?.counts?.appointments || 0}</strong>
                    </div>
                  </div>
                </div>
              )}

              {importProgress && (
                <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-indigo-800 font-semibold text-center">
                  {importProgress}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isImportingZip}
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isImportingZip || !importTargetPhone || !importPreview}
                  onClick={async () => {
                    if (!importTargetPhone || !importPreview) return;
                    setIsImportingZip(true);
                    try {
                      const res = await importUserBackupToCloud(importTargetPhone, importPreview.data, setImportProgress);
                      showToast(
                        `সফলভাবে ইমপোর্ট সম্পন্ন (${res.importedPrescriptions} প্রেসক্রিপশন, ${res.importedChambers} চেম্বার, ${res.importedTemplates} টেমপ্লেট)।`
                      );
                      setIsImportModalOpen(false);
                      await loadUsers();
                      await loadPrescriptionsStats();
                    } catch (err) {
                      console.error('ZIP import failed:', err);
                      showToast('ডাটাবেজ ইমপোর্ট করতে সমস্যা হয়েছে।', 'warning');
                    } finally {
                      setIsImportingZip(false);
                      setImportProgress('');
                    }
                  }}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isImportingZip ? 'Importing...' : 'Auto Import to Database'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Database Plug & Play (Export / Restore ZIP) Modal */}
      {isFullDbModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden text-slate-800">
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-900 to-teal-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-emerald-300" />
                <div>
                  <h3 className="text-sm font-black tracking-tight">Full Database Plug &amp; Play (ZIP)</h3>
                  <p className="text-[11px] text-emerald-200">
                    ১ ক্লিকে পুরো ডাটাবেস ব্যাকআপ নিন এবং অন্য যেকোনো Supabase / Local সার্ভারে রিস্টোর করুন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !fullDbExporting && !fullDbImporting && setIsFullDbModalOpen(false)}
                className="p-1.5 text-emerald-200 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[78vh] overflow-y-auto">
              {/* Section 1: 1-Click Export */}
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-black text-emerald-950 text-xs">১) 1-Click Full Database Export (.zip)</h4>
                    <p className="text-[11px] text-emerald-800/90 mt-0.5 leading-relaxed">
                      সব টেবিল (<span className="font-mono">doctor_users, prescriptions, chamber_appointments, Medicine_Database, investigationchart</span>) + <span className="font-mono font-bold">schema.sql</span> একটি .zip ফাইলে ডাউনলোড হবে।
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={fullDbExporting || fullDbImporting}
                    onClick={async () => {
                      setFullDbExporting(true);
                      setFullDbStatusMsg('ডাটাবেস এক্সপোর্ট শুরু হচ্ছে...');
                      try {
                        const res = await exportFullDatabaseZip({ onProgress: setFullDbStatusMsg });
                        showToast(`Full DB Backup সম্পন্ন! মোট ${res.totalRows} রো (${res.fileName}) ডাউনলোড হয়েছে।`);
                        setFullDbStatusMsg(`সম্পন্ন: ${res.fileName} (${res.totalRows} rows)`);
                      } catch (err) {
                        console.error('Full DB export failed:', err);
                        showToast('Full DB Backup ব্যর্থ হয়েছে।', 'warning');
                        setFullDbStatusMsg('Export failed: ' + (err?.message || 'Unknown error'));
                      } finally {
                        setFullDbExporting(false);
                      }
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Download className={`w-3.5 h-3.5 ${fullDbExporting ? 'animate-bounce' : ''}`} />
                    <span>{fullDbExporting ? 'Exporting Full DB...' : 'Download Full DB Backup (.zip)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBackingUpDb || fullDbExporting || fullDbImporting}
                    onClick={handleFullDatabaseBackup}
                    className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-xl text-xs cursor-pointer"
                  >
                    {isBackingUpDb ? 'Exporting CSV...' : 'Legacy CSV Backup'}
                  </button>
                </div>
              </div>

              {/* Section 2: 1-Click Import / Restore */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div>
                  <h4 className="font-black text-slate-900 text-xs">২) 1-Click Full Database Restore / Import (.zip)</h4>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                    নতুন Supabase বা Local সার্ভারে <span className="font-mono font-bold">schema.sql</span> একবার Run করে এখানে ব্যাকআপ <span className="font-mono">.zip</span> ফাইলটি আপলোড করলেই সব টেবিল অটোমেটিক রিস্টোর হয়ে যাবে।
                  </p>
                </div>

                <label className="block border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl p-4 text-center cursor-pointer bg-white transition-colors">
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    disabled={fullDbImporting || fullDbExporting}
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setFullDbStatusMsg('ZIP ফাইল যাচাই করা হচ্ছে...');
                      try {
                        const parsed = await parseFullDatabaseZip(file);
                        setFullDbPreview(parsed);
                        setFullDbStatusMsg(`প্রস্তুত: ${parsed.fileName} (মোট ${parsed.totalRows} রো পাওয়া গেছে)`);
                      } catch (err) {
                        setFullDbPreview(null);
                        setFullDbStatusMsg(err?.message || 'ভুল ZIP ফাইল।');
                        showToast(err?.message || 'ভুল ZIP ফাইল।', 'warning');
                      } finally {
                        e.target.value = '';
                      }
                    }}
                  />
                  <Upload className="w-5 h-5 text-teal-600 mx-auto mb-1" />
                  <span className="block font-bold text-slate-700">
                    {fullDbPreview ? fullDbPreview.fileName : 'Full DB Backup (.zip) ফাইল সিলেক্ট করুন'}
                  </span>
                  <span className="block text-[10px] text-slate-400 mt-0.5">
                    AmarPrescription-Full-DB-Backup-YYYY-MM-DD.zip
                  </span>
                </label>

                {fullDbPreview && (
                  <div className="p-3 bg-white border border-teal-200 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-teal-900 border-b border-slate-100 pb-1">
                      <span>পাওয়া গেছে (মোট {fullDbPreview.totalRows} রো)</span>
                      {fullDbPreview.manifest?.exportedAt && (
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(fullDbPreview.manifest.exportedAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                      {FULL_DB_TABLES.map((tbl) => (
                        <div key={tbl.name} className="flex items-center justify-between bg-slate-50 px-2 py-1 rounded-md">
                          <span className="font-mono text-slate-700 truncate">{tbl.name}</span>
                          <span className="font-bold text-teal-700 ml-2">
                            {fullDbPreview.tables?.[tbl.name]?.length || 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {fullDbStatusMsg && (
                <div className="px-3 py-2 bg-teal-50 border border-teal-200 text-teal-900 rounded-xl text-[11px] font-semibold">
                  {fullDbStatusMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={fullDbExporting || fullDbImporting}
                  onClick={() => setIsFullDbModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={fullDbImporting || fullDbExporting || !fullDbPreview}
                  onClick={async () => {
                    if (!fullDbPreview) return;
                    setFullDbImporting(true);
                    try {
                      const res = await importFullDatabaseZip(fullDbPreview, { onProgress: setFullDbStatusMsg });
                      if (res.errors.length > 0) {
                        showToast(`রিস্টোর সম্পন্ন (${res.totalImported} রো), তবে ${res.errors.length}টি ব্যাচে ত্রুটি ছিল।`, 'warning');
                        setFullDbStatusMsg(`Restored ${res.totalImported} rows (${res.errors.length} warnings)`);
                      } else {
                        showToast(`পুরো ডাটাবেস সফলভাবে রিস্টোর হয়েছে! (মোট ${res.totalImported} রো)`);
                        setFullDbStatusMsg(`সম্পন্ন! মোট ${res.totalImported} রো রিস্টোর হয়েছে।`);
                      }
                      await loadUsers();
                      await loadPrescriptionsStats();
                    } catch (err) {
                      console.error('Full DB restore failed:', err);
                      showToast('Full DB রিস্টোর করতে সমস্যা হয়েছে।', 'warning');
                      setFullDbStatusMsg('Restore failed: ' + (err?.message || 'Unknown error'));
                    } finally {
                      setFullDbImporting(false);
                    }
                  }}
                  className="px-5 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{fullDbImporting ? 'Restoring...' : 'Restore Full Database'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== SUB-MODAL: ADD / EDIT LANDING-PAGE DOCTOR ===================== */}
      {isLandingDoctorModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-[#0e4e5f] text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center border border-teal-500/30">
                  <Stethoscope className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">
                    {editingLandingDoctorId ? 'ল্যান্ডিং পেজের ডাক্তার এডিট করুন' : 'ল্যান্ডিং পেজে নতুন ডাক্তার যোগ করুন'}
                  </h3>
                  <p className="text-[11px] text-slate-400">এই ডাক্তার ল্যান্ডিং পেজের Our Doctors সেকশনে দেখাবে</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLandingDoctorModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLandingDoctor} className="p-6 space-y-3.5 text-xs overflow-y-auto max-h-[75vh]">
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-200">
                <label className="block font-bold text-slate-700 mb-1">আগে থেকে থাকা ডাক্তার বেছে নিন (Select existing doctor)</label>
                <select
                  value={landingDoctorSource}
                  onChange={(e) => handleLandingDoctorSourceChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold focus:ring-2 focus:ring-teal-500"
                >
                  <option value="__new__">＋ Add new doctor — নতুন ডাক্তার (খালি ফর্ম)</option>
                  {users.length === 0 && (
                    <option value="" disabled>ডাক্তার অ্যাকাউন্ট এখনো লোড হয়নি</option>
                  )}
                  {users.map((u) => (
                    <option key={String(u.phone || u.id)} value={String(u.phone || u.id)}>
                      {u.full_name || 'Dr. User'}{u.specialty ? ' — ' + u.specialty : ''}{u.status && u.status !== 'approved' ? ' (' + u.status + ')' : ''}
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-slate-500 mt-0.5 block">ডাক্তার বেছে নিলে নাম, বিশেষজ্ঞতা ও অ্যাপয়েন্টমেন্ট লিংক নিজে থেকেই বসে যাবে — তারপর যা দরকার এডিট করে নিন।</span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ডাক্তারের নাম (Name) *</label>
                <input
                  type="text"
                  required
                  value={landingDoctorForm.name}
                  onChange={(e) => handleLandingDoctorNameChange(e.target.value)}
                  placeholder=""
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বিশেষজ্ঞতা — English *</label>
                  <input
                    type="text"
                    required
                    value={landingDoctorForm.specialty}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, specialty: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বিশেষজ্ঞতা — বাংলা</label>
                  <input
                    type="text"
                    value={landingDoctorForm.specialtyBn}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, specialtyBn: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্যাটাগরি (Category) *</label>
                  <select
                    value={landingDoctorForm.category}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  >
                    {landingCategories.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                    <option value="__new__">＋ Add new category… (নতুন ক্যাটাগরি যোগ করুন)</option>
                  </select>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">নতুন ক্যাটাগরি দরকার হলে “Add new category…” বেছে নিন — সেটি ল্যান্ডিং পেজের ফিল্টারেও দেখাবে।</span>
                </div>
                {landingDoctorForm.category === '__new__' && (
                  <div className="sm:col-span-2 p-3 rounded-xl bg-teal-50 border border-teal-200 space-y-3">
                    <p className="text-[11px] font-bold text-teal-800">নতুন ক্যাটাগরি যোগ করুন — সেভ করলে এই ডাক্তার এই ক্যাটাগরিতে যাবে, আর ক্যাটাগরিটি পরের ডাক্তারদের জন্যও থাকবে।</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ক্যাটাগরির নাম — English *</label>
                        <input
                          type="text"
                          value={newCategory.label}
                          onChange={(e) => setNewCategory({ ...newCategory, label: e.target.value })}
                          placeholder=""
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ক্যাটাগরির নাম — বাংলা</label>
                        <input
                          type="text"
                          value={newCategory.labelBn}
                          onChange={(e) => setNewCategory({ ...newCategory, labelBn: e.target.value })}
                          placeholder=""
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ফি — টাকা (Fee ৳) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={landingDoctorForm.fee}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, fee: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold font-mono focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
              </div>

              {/* Doctor profile page fields — shown on the public profile
                  page (/doctor/<name>-<shortid>) that opens when a patient clicks the
                  doctor's name on the landing page. All optional. */}
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 space-y-3">
                <div className="font-bold text-teal-800 text-[11px]">ডাক্তারের প্রোফাইল (Profile page — নামে ক্লিক করলে এই তথ্যগুলো দেখাবে)</div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ডিগ্রি (Degrees — ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={landingDoctorForm.degrees}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, degrees: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">যেসব রোগের চিকিৎসা দেন (Diseases / Conditions Treated — ঐচ্ছিক)</label>
                  <textarea
                    rows={2}
                    value={landingDoctorForm.treatments}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, treatments: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 resize-y"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">প্রতিটি রোগ কমা (,) দিয়ে আলাদা করে লিখুন — ডাক্তারের প্রোফাইল পেজে আলাদা আলাদা ট্যাগ হিসেবে দেখাবে। খালি রাখলে প্রোফাইলে এই অংশটি দেখাবে না।</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">চেম্বারের নাম (Chamber name — ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={landingDoctorForm.chamberName}
                      onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, chamberName: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">ফোন (Phone — ঐচ্ছিক)</label>
                    <input
                      type="tel"
                      value={landingDoctorForm.phone}
                      onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, phone: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">ডাক্তারের ফোন নম্বর দিলে ল্যান্ডিং পেজের Book বোতামটি সরাসরি ডাক্তারের অ্যাপয়েন্টমেন্ট পোর্টালে যাবে — ফোন না থাকলে আর অ্যাপয়েন্টমেন্ট লিংকও না থাকলে Book WhatsApp-এ যাবে।</span>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">চেম্বারের ঠিকানা (Chamber address — ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={landingDoctorForm.chamberAddress}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, chamberAddress: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">সংক্ষিপ্ত পরিচয় (Bio / About — ঐচ্ছিক)</label>
                  <textarea
                    rows={3}
                    value={landingDoctorForm.bio}
                    onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, bio: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 resize-y"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">চেম্বারের দিন (Chamber days — এক বা একাধিক দিন বেছে নিন)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {LANDING_WEEKDAYS.map((w) => {
                      const on = (landingHoursPicker.entries || []).some((e) => e.day === w.en);
                      return (
                        <button
                          key={w.en}
                          type="button"
                          onClick={() => toggleLandingPickerDay(w.en)}
                          aria-pressed={on}
                          className={
                            'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ' +
                            (on
                              ? 'bg-[#0e4e5f] text-white border-[#0e4e5f]'
                              : 'bg-white text-slate-600 border-slate-300 hover:border-teal-500')
                          }
                        >
                          {w.en.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {(landingHoursPicker.entries || []).map((e) => (LANDING_WEEKDAYS.find((w) => w.en === e.day) || { bn: e.day }).bn).join(', ')}
                  </span>
                </div>
                {/* One block per selected day: each day can have several
                    sessions (morning + evening), added/removed below. */}
                {(landingHoursPicker.entries || []).map((entry) => {
                  const dayBn = (LANDING_WEEKDAYS.find((w) => w.en === entry.day) || { bn: entry.day }).bn;
                  return (
                    <div key={entry.day} className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2">
                      <div className="font-bold text-slate-700">{entry.day} <span className="text-slate-400 font-semibold">({dayBn})</span></div>
                      {entry.sessions.map((session, si) => (
                        <div key={si} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                          <div>
                            <label className="block font-bold text-slate-600 mb-1 text-[11px]">
                              {entry.sessions.length > 1 ? 'Session ' + (si + 1) + ' — শুরু (Start)' : 'শুরুর সময় (Start time)'}
                            </label>
                            <input
                              type="time"
                              value={session.start}
                              onChange={(e) => e.target.value && updateLandingPickerSession(entry.day, si, { start: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-slate-600 mb-1 text-[11px]">
                              {entry.sessions.length > 1 ? 'Session ' + (si + 1) + ' — শেষ (End)' : 'শেষের সময় (End time)'}
                            </label>
                            <input
                              type="time"
                              value={session.end}
                              onChange={(e) => e.target.value && updateLandingPickerSession(entry.day, si, { end: e.target.value })}
                              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removeLandingPickerSession(entry.day, si)}
                            disabled={entry.sessions.length <= 1}
                            title="এই সময়টি সরান (Remove this session)"
                            className="px-2 py-2 rounded-xl border border-slate-300 text-slate-500 font-bold hover:bg-red-50 hover:text-red-600 hover:border-red-300 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addLandingPickerSession(entry.day)}
                        className="w-full px-3 py-2 rounded-xl border-2 border-dashed border-teal-400 text-[#0e4e5f] font-bold hover:bg-teal-50 cursor-pointer"
                      >
                        ＋ আরেকটি সময় যোগ করুন (Add another session — যেমন সকালে + সন্ধ্যায়)
                      </button>
                    </div>
                  );
                })}
                <span className="text-[10px] text-slate-400 block">একদিনে দুই বেলা চেম্বার হলে “আরেকটি সময় যোগ করুন” চাপুন — যেমন সকাল ১০:০০–২:০০, আবার সন্ধ্যা ৬:০০–৮:০০। দিন/সময় বদলালে নিচের লেখা দুটো নিজে থেকেই তৈরি হবে — চাইলে হাতে এডিটও করতে পারবেন।</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">সময় — English (auto-generated, editable)</label>
                    <input
                      type="text"
                      value={landingDoctorForm.hours}
                      onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, hours: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">সময় — বাংলা (auto-generated, editable)</label>
                    <input
                      type="text"
                      value={landingDoctorForm.hoursBn}
                      onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, hoursBn: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ছবির লিংক (Photo URL — ঐচ্ছিক)</label>
                <input
                  type="url"
                  value={landingDoctorForm.photoUrl}
                  onChange={(e) => setLandingDoctorForm({ ...landingDoctorForm, photoUrl: e.target.value })}
                  placeholder="https://... (খালি রাখলে আগের ছবি / নামের প্রথম অক্ষর দেখাবে)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">খালি রাখলে: আগে থেকে থাকা ডাক্তারের আগের ছবি থাকবে, নতুন ডাক্তারের ক্ষেত্রে নামের প্রথম অক্ষরের টাইল দেখাবে।</span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">অ্যাপয়েন্টমেন্ট লিংক (Appointment Link — ঐচ্ছিক)</label>
                <input
                  type="url"
                  value={landingDoctorForm.appointmentLink}
                  onChange={(e) => handleAppointmentLinkManualChange(e.target.value)}
                  placeholder="https://... (ডাক্তারের মূল অ্যাপয়েন্টমেন্ট ট্যাব / পেজের লিংক)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">ডাক্তার বেছে নিলে বা নাম লিখলে এই লিংকটি নিজে থেকেই বসে যায় (অ্যাপের বুকিং পেজের লিংক) — চাইলে নিজের লিংক লিখে বদলে নিতে পারেন। লিংক দিলে ল্যান্ডিং পেজের Book বোতাম এখানেই যাবে; ডাক্তারের নামে ক্লিক করলে ডাক্তারের প্রোফাইল পেজ খুলবে। খালি রাখলে: ফোন নম্বর থাকলে Book বোতামটি ডাক্তারের অ্যাপয়েন্টমেন্ট পোর্টালে (/login?book=ফোন) যাবে; ফোনও না থাকলে তবেই Book WhatsApp-এ যাবে।</span>
              </div>

              <div className="pt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsLandingDoctorModalOpen(false)}
                  className="w-full sm:w-auto px-4 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 bg-[#2fa866] hover:bg-[#279a5c] text-white rounded-xl font-bold shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{editingLandingDoctorId ? 'আপডেট করুন' : 'ডাক্তার যোগ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== SUB-MODAL: ADD / EDIT LANDING-PAGE PRICING PLAN ===================== */}
      {isLandingPlanModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-[#0e4e5f] text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center border border-teal-500/30">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">
                    {editingLandingPlanId ? 'প্রাইসিং প্ল্যান এডিট করুন' : 'ল্যান্ডিং পেজে নতুন প্রাইসিং প্ল্যান যোগ করুন'}
                  </h3>
                  <p className="text-[11px] text-slate-400">এই প্ল্যান ল্যান্ডিং পেজের Pricing সেকশনে দেখাবে (ডাক্তারের অ্যাপের প্ল্যান নয়)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLandingPlanModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLandingPlan} className="p-6 space-y-3.5 text-xs overflow-y-auto max-h-[75vh]">
              <div>
                <label className="block font-bold text-slate-700 mb-1">প্ল্যানের নাম (Name) *</label>
                <input
                  type="text"
                  required
                  value={landingPlanForm.name}
                  onChange={(e) => setLandingPlanForm({ ...landingPlanForm, name: e.target.value })}
                  placeholder=""
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ট্যাগলাইন (Tagline)</label>
                <input
                  type="text"
                  value={landingPlanForm.tagline}
                  onChange={(e) => setLandingPlanForm({ ...landingPlanForm, tagline: e.target.value })}
                  placeholder=""
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">দাম (Price)</label>
                <select
                  value={landingPlanForm.priceMode}
                  onChange={(e) => setLandingPlanForm({ ...landingPlanForm, priceMode: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold focus:ring-2 focus:ring-teal-500 focus:bg-white mb-2"
                >
                  <option value="number">নির্দিষ্ট দাম (৳ — e.g. 499)</option>
                  <option value="text">নিজের লেখা দাম (e.g. Please contact for more information)</option>
                </select>
                {landingPlanForm.priceMode === 'number' ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">দাম — ৳</label>
                      <input
                        type="number"
                        min="0"
                        value={landingPlanForm.price}
                        onChange={(e) => setLandingPlanForm({ ...landingPlanForm, price: e.target.value })}
                        placeholder=""
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">দামের পাশে (Suffix)</label>
                      <input
                        type="text"
                        value={landingPlanForm.priceSuffix}
                        onChange={(e) => setLandingPlanForm({ ...landingPlanForm, priceSuffix: e.target.value })}
                        placeholder=""
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">দামের লেখা (Price text)</label>
                    <input
                      type="text"
                      value={landingPlanForm.priceText}
                      onChange={(e) => setLandingPlanForm({ ...landingPlanForm, priceText: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">দিনে কয়টি প্রেসক্রিপশন (ঐচ্ছিক)</label>
                  <input
                    type="number"
                    min="0"
                    value={landingPlanForm.prescriptionsPerDay}
                    onChange={(e) => setLandingPlanForm({ ...landingPlanForm, prescriptionsPerDay: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ব্যাজ (Badge — ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={landingPlanForm.badge}
                    onChange={(e) => setLandingPlanForm({ ...landingPlanForm, badge: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">ব্যাজ দিলে কার্ডটি হাইলাইট (গাঢ়) রঙে দেখাবে।</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">নোট বাক্স (Note — ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={landingPlanForm.note}
                  onChange={(e) => setLandingPlanForm({ ...landingPlanForm, note: e.target.value })}
                  placeholder=""
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">বোতামের লেখা (Call button label)</label>
                <input
                  type="text"
                  value={landingPlanForm.ctaLabel}
                  onChange={(e) => setLandingPlanForm({ ...landingPlanForm, ctaLabel: e.target.value })}
                  placeholder=""
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">বোতামটি সবসময় 01780-960370 নম্বরে কল করবে।</span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">সুবিধার তালিকা (Features — প্রতিটি লাইনে একটি করে)</label>
                <div className="space-y-2">
                  {(landingPlanForm.features || []).map((feat, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-teal-600 font-bold">✓</span>
                      <input
                        type="text"
                        value={feat}
                        onChange={(e) => {
                          const next = [...(landingPlanForm.features || [])];
                          next[idx] = e.target.value;
                          setLandingPlanForm({ ...landingPlanForm, features: next });
                        }}
                        placeholder=""
                        className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (landingPlanForm.features || []).filter((_, i) => i !== idx);
                          setLandingPlanForm({ ...landingPlanForm, features: next });
                        }}
                        className="w-8 h-8 shrink-0 rounded-lg bg-rose-50 text-rose-500 border border-rose-200 hover:bg-rose-100 flex items-center justify-center cursor-pointer"
                        title="এই লাইনটি মুছুন"
                        aria-label="Remove feature"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setLandingPlanForm({ ...landingPlanForm, features: [...(landingPlanForm.features || []), ''] })}
                  className="mt-2 px-3 py-2 bg-teal-50 text-teal-700 border border-teal-200 rounded-xl font-bold hover:bg-teal-100 cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>＋ Add feature</span>
                </button>
              </div>

              <div className="pt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsLandingPlanModalOpen(false)}
                  className="w-full sm:w-auto px-4 py-2.5 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 bg-[#2fa866] hover:bg-[#279a5c] text-white rounded-xl font-bold shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{editingLandingPlanId ? 'আপডেট করুন' : 'প্ল্যান যোগ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <TeamManagementModal isOpen={isTeamModalOpen} onClose={() => { setIsTeamModalOpen(false); setActiveSection(prevSectionRef.current); }} showToast={showToast} />
    </div>
  );
};

export default AdminPanelModal;
