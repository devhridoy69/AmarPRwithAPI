import React, { useState, useMemo, useEffect } from 'react';
import { 
  LayoutDashboard, History, CalendarCheck, Search, Eye, 
  Printer, Trash2, ArrowUpRight, User, Clock, CheckCircle2, 
  AlertCircle, FileText, ChevronRight, X, Phone, Plus, Filter,
  TrendingUp, Activity, Check, RefreshCw, Calendar, RotateCcw, Edit3, Crown, Sparkles, Building, Download, Loader2, QrCode, Copy, Send
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { getPlanPermissions } from '../data/plansConfig';
import { exportUserBackupZip } from '../lib/userBackupZip';
import {
  getBookingCode,
  buildBookingUrl,
  resolveRecordFollowUpDueDate,
  addDaysIso,
  formatDateDdMmYyyy,
  getFollowupSmsStatus,
  sendBulkFollowupSms
} from '../lib/smsClient';
import SmsSettingsPanel from './SmsSettingsPanel';
import { getTodayDateString } from '../lib/assistantSync';

export const DashboardModal = ({ 
  isOpen, 
  onClose, 
  records = [], 
  todayQueue = [],
  consumedCount = 0,
  onLoadPrescription, 
  onReprintPrescription,
  onDeleteRecord,
  onToggleFollowUpStatus,
  onNewPrescription,
  darkMode = false,
  activeEditingRecordId = null,
  currentUser = null,
  onOpenPricing = () => {}
}) => {
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'history' | 'followups'
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'completed' | 'today'
  const [isBackingUpZip, setIsBackingUpZip] = useState(false);
  const [copiedQrLink, setCopiedQrLink] = useState(false);
  const [followUpFromDate, setFollowUpFromDate] = useState('');
  const [followUpToDate, setFollowUpToDate] = useState('');
  const [selectedFollowUpIds, setSelectedFollowUpIds] = useState([]);
  const [followupSmsStatus, setFollowupSmsStatus] = useState({ configured: false, autoEnabled: false, sendHour: 8, sentKeys: [] });
  const [sendingBulkSms, setSendingBulkSms] = useState(false);
  const [bulkSmsResult, setBulkSmsResult] = useState(null);

  const [bookingCode, setBookingCode] = useState('');
  useEffect(() => {
    const rawPhone = String(currentUser?.phone || currentUser?.doctor_profile?.phone || '').trim();
    if (!isOpen || !rawPhone) return;
    let alive = true;
    getBookingCode(rawPhone).then((c) => { if (alive && c) setBookingCode(c); });
    getFollowupSmsStatus(rawPhone)
      .then((st) => {
        if (alive && st) setFollowupSmsStatus(st);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [isOpen, currentUser, activeTab]);

  const permanentBookingUrl = useMemo(
    () => (bookingCode ? buildBookingUrl(bookingCode) : ''),
    [bookingCode]
  );

  const handleDownloadPermanentQr = () => {
    const svgEl = document.getElementById('doctor-permanent-appt-qr');
    if (!svgEl) return;
    const svgData = new XMLSerializer().serializeToString(svgEl);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 760;
      const ctx = canvas.getContext('2d');

      // White card background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Top teal header bar
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(0, 0, canvas.width, 110);

      // Header title
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 26px Arial, sans-serif';
      ctx.fillText('Online Appointment Portal', canvas.width / 2, 52);
      ctx.font = '18px Arial, sans-serif';
      ctx.fillStyle = '#ccfbf1';
      ctx.fillText('QR কোড স্ক্যান করে অনলাইনে সিরিয়াল নিন', canvas.width / 2, 86);

      // Doctor & Chamber Name
      const docName = currentUser?.doctor_profile?.name || currentUser?.full_name || 'Doctor';
      const chamberName = currentUser?.doctor_profile?.chamberName || '';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 24px Arial, sans-serif';
      ctx.fillText(docName, canvas.width / 2, 160);
      if (chamberName) {
        ctx.fillStyle = '#475569';
        ctx.font = '16px Arial, sans-serif';
        ctx.fillText(chamberName, canvas.width / 2, 190);
      }

      // Draw QR code centered
      const qrSize = 380;
      const qrX = (canvas.width - qrSize) / 2;
      const qrY = 220;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.strokeRect(qrX - 12, qrY - 12, qrSize + 24, qrSize + 24);
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      // Footer
      ctx.fillStyle = '#0f766e';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText('Permanent Online Serial QR Code', canvas.width / 2, 660);
      ctx.fillStyle = '#64748b';
      ctx.font = '14px Arial, sans-serif';
      ctx.fillText('Powered by AmarPrescription.top', canvas.width / 2, 700);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      const safePhone = String(currentUser?.phone || 'doctor').replace(/[^a-zA-Z0-9_-]/g, '');
      a.download = `Online-Appointment-QR-${safePhone}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const todayStr = useMemo(() => getTodayDateString(), []);
  const tomorrowStr = useMemo(() => addDaysIso(todayStr, 1), [todayStr]);
  const next7EndStr = useMemo(() => addDaysIso(todayStr, 7), [todayStr]);

  // Date selection state: default is todayStr
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [filterByDate, setFilterByDate] = useState(true); // true = filter by selectedDate, false = all dates

  // Sort all records descending: latest prescriptions first (by timestamp/created_at, date, or numeric rxId)
  const sortedRecords = useMemo(() => {
    return [...records].sort((a, b) => {
      // 1. Compare timestamp / created_at if available
      const timeA = new Date(a.timestamp || a.created_at || a.updated_at || a.date || a.patient?.date || 0).getTime();
      const timeB = new Date(b.timestamp || b.created_at || b.updated_at || b.date || b.patient?.date || 0).getTime();
      if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
        return timeB - timeA;
      }

      // 2. Fallback to date string comparison
      const dateA = String(a.date || a.patient?.date || '');
      const dateB = String(b.date || b.patient?.date || '');
      if (dateA !== dateB) {
        return dateB.localeCompare(dateA);
      }

      // 3. Fallback to Rx ID numeric value descending (e.g. RX-4087 vs RX-4086)
      const numA = parseInt(String(a.patient?.rxId || a.rxId || '').replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(String(b.patient?.rxId || b.rxId || '').replace(/\D/g, ''), 10) || 0;
      if (numA !== numB) {
        return numB - numA;
      }

      return 0;
    });
  }, [records]);

  // Follow-ups logic (parses "৭ দিন পর", "14 Days", "১ মাস পর", explicit dates, etc.)
  const followUpRecords = useMemo(() => {
    return sortedRecords.filter(r => {
      return Boolean(r.nextVisit || r.followUpDate);
    }).map(r => {
      const dueDate = resolveRecordFollowUpDueDate(r);
      return {
        ...r,
        dueDate,
        isCompleted: Boolean(r.isFollowUpDone),
        isToday: dueDate === todayStr,
        isTomorrow: dueDate === tomorrowStr
      };
    });
  }, [sortedRecords, todayStr, tomorrowStr]);

  // Filtered Patient History based on Search + Date Filter
  const filteredRecords = useMemo(() => {
    return sortedRecords.filter(rec => {
      const recDate = rec.date || rec.patient?.date;
      if (filterByDate && selectedDate && recDate !== selectedDate) {
        return false;
      }

      const pName = (rec.patient?.name || '').toLowerCase();
      const pPhone = (rec.patient?.phone || '').toLowerCase();
      const rxId = (rec.patient?.rxId || rec.rxId || '').toLowerCase();
      const diag = (rec.diagnosis || '').toLowerCase();
      const query = searchTerm.toLowerCase();

      return pName.includes(query) || pPhone.includes(query) || rxId.includes(query) || diag.includes(query);
    });
  }, [sortedRecords, searchTerm, filterByDate, selectedDate]);

  // Overview quick filtered recent records based on search term
  const overviewRecentRecords = useMemo(() => {
    if (!searchTerm.trim()) {
      return sortedRecords.slice(0, 5);
    }
    const query = searchTerm.toLowerCase();
    return sortedRecords.filter(rec => {
      const pName = (rec.patient?.name || '').toLowerCase();
      const pPhone = (rec.patient?.phone || '').toLowerCase();
      const rxId = (rec.patient?.rxId || rec.rxId || '').toLowerCase();
      const diag = (rec.diagnosis || '').toLowerCase();
      return pName.includes(query) || pPhone.includes(query) || rxId.includes(query) || diag.includes(query);
    }).slice(0, 10);
  }, [sortedRecords, searchTerm]);

  // Filtered Follow-up List
  const filteredFollowUps = useMemo(() => {
    return followUpRecords.filter(item => {
      const q = searchTerm.toLowerCase();
      const matchSearch = 
        (item.patient?.name || '').toLowerCase().includes(q) ||
        (item.patient?.phone || '').toLowerCase().includes(q) ||
        (item.patient?.rxId || item.rxId || '').toLowerCase().includes(q);

      if (!matchSearch) return false;

      if (followUpFromDate || followUpToDate) {
        if (!item.dueDate) return false;
        if (followUpFromDate && item.dueDate < followUpFromDate) return false;
        if (followUpToDate && item.dueDate > followUpToDate) return false;
      }

      if (statusFilter === 'pending') return !item.isCompleted;
      if (statusFilter === 'completed') return item.isCompleted;
      if (statusFilter === 'today') return item.isToday && !item.isCompleted;
      return true;
    });
  }, [followUpRecords, searchTerm, statusFilter, followUpFromDate, followUpToDate]);

  const selectableFollowUps = useMemo(
    () => filteredFollowUps.filter((i) => String(i.patient?.phone || '').trim()),
    [filteredFollowUps]
  );

  const handleSendBulkFollowupSms = async () => {
    const docPhone = String(currentUser?.phone || currentUser?.doctor_profile?.phone || '').trim();
    const targets = selectableFollowUps.filter((i) => selectedFollowUpIds.includes(i.id));
    if (!docPhone || targets.length === 0) return;

    setSendingBulkSms(true);
    setBulkSmsResult(null);
    try {
      const payloadItems = targets.map((item) => ({
        id: item.id,
        rxId: item.patient?.rxId || item.rxId || '',
        patientName: item.patient?.name || '',
        phone: item.patient?.phone || '',
        dueDate: item.dueDate || '',
        nextVisit: item.nextVisit || '',
        chamber: item.doctor?.chamberName || currentUser?.doctor_profile?.chamberName || ''
      }));
      const res = await sendBulkFollowupSms({
        doctorPhone: docPhone,
        doctorUserId: currentUser?.id || '',
        items: payloadItems
      });
      if (Array.isArray(res.sentKeys)) {
        setFollowupSmsStatus((prev) => ({ ...prev, sentKeys: res.sentKeys }));
      }
      setBulkSmsResult({
        type: res.sent > 0 ? 'ok' : 'error',
        text:
          res.sent > 0
            ? `সফলভাবে ${res.sent} জন রোগীর ফোনে ফলো-আপ SMS পাঠানো হয়েছে।${res.failed ? ` (${res.failed}টি ব্যর্থ)` : ''}`
            : 'কোনো SMS পাঠানো যায়নি। রোগীর মোবাইল নম্বর ও SMS API সেটিংস যাচাই করুন।'
      });
      if (res.sent > 0) setSelectedFollowUpIds([]);
    } catch (err) {
      setBulkSmsResult({
        type: 'error',
        text: err.message || 'SMS পাঠানো সম্ভব হয়নি।'
      });
    } finally {
      setSendingBulkSms(false);
    }
  };

  // Early return AFTER all hooks have run
  if (!isOpen) return null;

  // Calculated Stats
  const recordDateOf = (r) => r.date || r.patient?.date || '';
  const totalPatients = records.length;
  const todayPatients = records.filter(r => recordDateOf(r) === todayStr).length;
  const selectedDatePatients = records.filter(r => recordDateOf(r) === selectedDate).length;
  const pendingFollowUps = followUpRecords.filter(f => !f.isCompleted).length;
  const todayFollowUps = followUpRecords.filter(f => f.isToday && !f.isCompleted).length;

  // Helper to resolve per-patient payment info (prescription record OR matched todayQueue entry)
  const getPatientPaymentInfo = (rec) => {
    const recDate = rec.date || rec.patient?.date;
    const directStatus = rec.patient?.paymentStatus || rec.paymentStatus;
    const directFeeRaw = rec.patient?.visitFee ?? rec.visitFee;

    if (directStatus === 'free') {
      return { isFree: true, amount: 0 };
    }
    if (directFeeRaw !== undefined && directFeeRaw !== null && String(directFeeRaw).trim() !== '') {
      return { isFree: false, amount: Number(directFeeRaw) || 0 };
    }

    const rPhone = String(rec.patient?.phone || '').trim();
    const rName = String(rec.patient?.name || '').trim().toLowerCase();
    const matchedQ = todayQueue.find(q => {
      const qDate = q.appointmentDate || q.date || todayStr;
      if (recDate && qDate !== recDate && recDate !== todayStr) return false;
      const qPhone = String(q.phone || '').trim();
      const qName = String(q.patientName || '').trim().toLowerCase();
      return (rPhone && qPhone && rPhone === qPhone) || (rName && qName && rName === qName);
    });

    if (matchedQ) {
      if (matchedQ.paymentStatus === 'free') {
        return { isFree: true, amount: 0 };
      }
      return { isFree: false, amount: Number(matchedQ.visitFee) || 0 };
    }

    return { isFree: false, amount: 0 };
  };

  // Compute combined collection stats for a given list of records, plus
  // today's unmatched serial/queue fees when includeTodayQueue is set.
  // Today's Collection and Total Collection both go through this one
  // helper over the same records, so the two cards can never drift:
  // deleting a record from any date minuses Total, deleting today's
  // record minuses both. queueMatchList is the record list a serial is
  // matched against to decide it is "unmatched" — always today's
  // records, even for Total: a patient seen 3 days ago who takes a
  // serial today has paid today, so that fee belongs in BOTH cards
  // until today's prescription is written, after which the record
  // carries it and the serial is matched out (counted once).
  // Previous days' serials never join Total: a serial's fee is entered
  // at booking time with paymentStatus defaulting to 'paid', so a stale
  // serial may be a no-show that never actually paid.
  const computeCollectionStats = (recordList, includeTodayQueue = true, queueMatchList = null) => {
    let total = 0;
    let paidCount = 0;
    let freeCount = 0;

    // Remember BOTH phone and name for every counted patient: a record may
    // have no phone (key = name) while its queue entry has one (key =
    // phone), and keying on only one of them counted the same patient
    // twice (record fee + queue fee), inflating Today's Collection.
    const identityKeys = (phone, name) => [
      String(phone || '').trim().toLowerCase(),
      String(name || '').trim().toLowerCase()
    ].filter(Boolean);

    recordList.forEach(rec => {
      const pay = getPatientPaymentInfo(rec);
      if (pay.isFree) {
        freeCount += 1;
      } else if (pay.amount > 0) {
        paidCount += 1;
        total += pay.amount;
      }
    });

    if (includeTodayQueue) {
      const countedKeys = new Set();
      (queueMatchList || recordList).forEach(rec => {
        const pay = getPatientPaymentInfo(rec);
        if (!pay.isFree && !(pay.amount > 0)) return;
        identityKeys(rec.patient?.phone, rec.patient?.name).forEach(k => countedKeys.add(k));
      });
      todayQueue.forEach(item => {
        // Only today's serials can be part of today's collection.
        const qDate = item.appointmentDate || item.date || todayStr;
        if (qDate !== todayStr) return;
        if (item.status === 'cancelled' || item.status === 'canceled') return;
        const keys = identityKeys(item.phone, item.patientName);
        if (keys.some(k => countedKeys.has(k))) return;
        if (item.paymentStatus === 'free') {
          freeCount += 1;
        } else if (Number(item.visitFee) > 0) {
          paidCount += 1;
          total += Number(item.visitFee) || 0;
        }
      });
    }

    return { total, paidCount, freeCount };
  };

  const todayRecords = records.filter(r => recordDateOf(r) === todayStr);
  const todayCollection = computeCollectionStats(todayRecords, true);
  // Total = every record ever (same records, appt_* serial rows already
  // excluded at fetch) + today's unmatched serial fees, matched against
  // today's records only — see computeCollectionStats.
  const totalCollection = computeCollectionStats(records, true, todayRecords);
  // The history list's collection pill must agree with the cards above:
  // in the default view it is exactly Total Collection, and on today's
  // date filter exactly Today's Collection — so today's serials are
  // matched against today's records only (matching against all records
  // dropped a returning patient's serial fee here while the Total card
  // counted it). While searching, the pill is just the shown records.
  const filteredCollection = computeCollectionStats(
    filteredRecords,
    (!filterByDate || selectedDate === todayStr) && !searchTerm.trim(),
    todayRecords
  );

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white text-slate-800 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Header - Ember / Admin style */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-600 flex items-center justify-center shadow-xs">
              <LayoutDashboard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                  Chamber Dashboard & Patient Records
                </h2>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 font-mono border border-slate-200">
                  v2.0
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Patient History, Reprint & Follow-up Tracking Management
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={isBackingUpZip}
              onClick={async () => {
                if (isBackingUpZip) return;
                setIsBackingUpZip(true);
                try {
                  const { blob, filename, manifest } = await exportUserBackupZip(currentUser, records);
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = filename;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  alert(`ব্যাকআপ ডাউনলোড সম্পন্ন (${manifest.counts.prescriptions} প্রেসক্রিপশন, ${manifest.counts.chambers} চেম্বার, ${manifest.counts.customTemplates} টেমপ্লেট)।`);
                } catch (err) {
                  console.error('User ZIP backup error:', err);
                  alert('ব্যাকআপ তৈরি করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
                } finally {
                  setIsBackingUpZip(false);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              title="১-ক্লিকে আপনার সকল প্রেসক্রিপশন, চেম্বার, টেমপ্লেট ও ফেভারিট মেডিসিনের ZIP ব্যাকআপ ডাউনলোড করুন"
            >
              {isBackingUpZip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>{isBackingUpZip ? 'Creating ZIP...' : '1-Click Backup (.zip)'}</span>
            </button>

            <button
              onClick={() => {
                onNewPrescription();
                onClose();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-black rounded-xl text-xs font-semibold transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Prescription</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-xl transition-all cursor-pointer"
              title="Close Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs - Clean Underline / Active Pills */}
        <div className="px-5 pt-2 border-b border-slate-200 flex items-center gap-1 bg-slate-50 overflow-x-auto">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'overview'
                ? 'border-teal-400 text-teal-700 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-t-lg'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Overview & Stats</span>
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'history'
                ? 'border-teal-400 text-teal-700 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-t-lg'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Patient Records & Reprint ({filterByDate ? selectedDatePatients : totalPatients})</span>
          </button>

          <button
            onClick={() => setActiveTab('followups')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'followups'
                ? 'border-teal-400 text-teal-700 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-t-lg'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Follow-up Checklist ({pendingFollowUps})</span>
            {todayFollowUps > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px] font-bold font-mono">
                Today {todayFollowUps}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('sms')}
            className={`flex items-center gap-2 px-4 py-2.5 border-b-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'sms'
                ? 'border-teal-400 text-teal-700 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-t-lg'
            }`}
          >
            <span>SMS Setup</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          
          {activeTab === 'sms' && <SmsSettingsPanel currentUser={currentUser} />}
          {/* ===================== TAB 1: OVERVIEW ===================== */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              
              {/* Subscription Plan & Usage Limit Status Banner */}
              {(() => {
                const perms = getPlanPermissions(currentUser?.plan, currentUser);
                const limit = perms.prescriptionLimit;
                const isUnlimited = limit === Infinity;
                const currentUsage = consumedCount > 0 ? consumedCount : totalPatients;
                const percentage = isUnlimited ? 100 : Math.min(100, Math.round((currentUsage / limit) * 100));
                const padTitle = perms.canRemoveWatermark ? 'Clean Pad' : 'Standard Pad';

                return (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-slate-800 shadow-xs relative overflow-hidden">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                            perms.id === 'enterprise' || perms.color === 'amber'
                              ? 'bg-amber-400/10 text-amber-300 border border-amber-400/20'
                              : perms.id !== 'free'
                                ? 'bg-teal-500/10 text-teal-700 border border-teal-500/20' 
                                : 'bg-slate-200 text-slate-600 border border-slate-200'
                          }`}>
                            <Crown className="w-3.5 h-3.5" />
                            {perms.badge || perms.name}
                          </span>
                          <span className="text-[11px] text-teal-700 font-medium">
                            {isUnlimited 
                              ? `${padTitle} & Unlimited Rx Limit` 
                              : `${padTitle} & ${limit} Rx Limit`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {perms.canRemoveWatermark
                            ? `Branding-free clean pad and ${isUnlimited ? 'unlimited' : limit} prescriptions save & print active.`
                            : `Free plan includes default watermark and ${limit} prescriptions per month.`}
                        </p>
                      </div>

                      {/* Right: Usage Meter & Upgrade CTA */}
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <span className="text-[10px] text-slate-500 font-semibold block uppercase tracking-wider">
                            Prescription Usage Limit
                          </span>
                          <span className="text-base font-bold font-mono text-teal-700">
                            {isUnlimited ? `${currentUsage} / ∞ (Unlimited)` : `${currentUsage} / ${limit}`}
                          </span>
                        </div>

                        {!isUnlimited && (
                          <button
                            type="button"
                            onClick={onOpenPricing}
                            className="px-3.5 py-1.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                          >
                            <Crown className="w-3.5 h-3.5" />
                            <span>Upgrade</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Progress Bar for Non-Unlimited */}
                    {!isUnlimited && (
                      <div className="mt-3 pt-3 border-t border-slate-200">
                        <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1 font-mono">
                          <span>Usage: {percentage}%</span>
                          <span>Remaining: {Math.max(0, limit - currentUsage)}</span>
                        </div>
                        <div className="w-full h-1.5 bg-white rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-500 ${
                              percentage >= 90 ? 'bg-rose-500' : percentage >= 70 ? 'bg-amber-400' : 'bg-teal-400'
                            }`}
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Permanent Online Appointment QR Code Card */}
              {permanentBookingUrl && (
                <div className="bg-gradient-to-r from-indigo-50 via-white to-teal-50 p-4 rounded-2xl border border-indigo-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="p-2 bg-white rounded-xl border border-slate-200 shadow-xs shrink-0">
                      <QRCodeSVG
                        id="doctor-permanent-appt-qr"
                        value={permanentBookingUrl}
                        size={96}
                        level="M"
                        includeMargin={true}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-indigo-700" />
                        <h3 className="text-sm font-black text-slate-900">
                          Permanent Online Appointment QR Code
                        </h3>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed max-w-md">
                        এই স্থায়ী QR কোডটি ডাউনলোড করে চেম্বারের রিসিপশন, ভিজিটিং কার্ড বা ফেসবুক পেজে ব্যবহার করুন। রোগীরা স্ক্যান করে সরাসরি অনলাইনে সিরিয়াল নিতে পারবে।
                      </p>
                      <p className="text-[11px] font-mono text-indigo-700 break-all">
                        {permanentBookingUrl}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(permanentBookingUrl);
                        setCopiedQrLink(true);
                        setTimeout(() => setCopiedQrLink(false), 2000);
                      }}
                      className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {copiedQrLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedQrLink ? 'Copied!' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPermanentQr}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download QR (PNG)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Ember-style Stat Cards Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                
                {/* Today's Collection (Visit Fee) */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-emerald-500/20 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-xs text-slate-500 font-medium">Today's Collection</span>
                    <div className="text-2xl font-bold font-mono text-emerald-600 tracking-tight">
                      ৳ {todayCollection.total.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-semibold">
                      {todayCollection.paidCount} paid • {todayCollection.freeCount} free
                    </div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 flex items-center justify-center font-black text-base">
                    ৳
                  </div>
                </div>

                {/* Total Collection (all dates, synced with Today's) */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-emerald-500/20 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-xs text-slate-500 font-medium">Total Collection</span>
                    <div className="text-2xl font-bold font-mono text-emerald-600 tracking-tight">
                      ৳ {totalCollection.total.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-semibold">
                      {totalCollection.paidCount} paid • {totalCollection.freeCount} free
                    </div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 flex items-center justify-center font-black text-base">
                    ৳
                  </div>
                </div>
                
                {/* Total Patients */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-xs text-slate-500 font-medium">Total Patients</span>
                    <div className="text-2xl font-bold font-mono text-slate-900 tracking-tight">
                      {totalPatients}
                    </div>
                    <div className="text-[11px] text-teal-600 font-medium">Saved in History</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-600 flex items-center justify-center">
                    <User className="w-5 h-5" />
                  </div>
                </div>

                {/* Today's Patients */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-xs text-slate-500 font-medium">Today's Patients</span>
                    <div className="text-2xl font-bold font-mono text-emerald-600 tracking-tight">
                      {todayPatients}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">{todayStr}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 flex items-center justify-center">
                    <Activity className="w-5 h-5" />
                  </div>
                </div>

                {/* Pending Follow-ups */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-xs text-slate-500 font-medium">Pending Follow-ups</span>
                    <div className="text-2xl font-bold font-mono text-amber-600 tracking-tight">
                      {pendingFollowUps}
                    </div>
                    <div className="text-[11px] text-slate-500">Awaiting next visit</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 flex items-center justify-center">
                    <CalendarCheck className="w-5 h-5" />
                  </div>
                </div>

                {/* Today's Follow-ups */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-xs text-slate-500 font-medium">Today's Follow-ups</span>
                    <div className="text-2xl font-bold font-mono text-sky-600 tracking-tight">
                      {todayFollowUps}
                    </div>
                    <div className="text-[11px] text-slate-500">Scheduled for today</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-600 flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                </div>

              </div>

              {/* Quick Search in Overview */}
              <div className="bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
                <div className="relative">
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      if (e.target.value.trim() && activeTab !== 'history') {
                        setFilterByDate(false);
                      }
                    }}
                    placeholder="Search by patient name, phone, Rx ID, or diagnosis..."
                    className="w-full pl-9 pr-24 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-white/20 transition-all"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  {searchTerm ? (
                    <button 
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span className="absolute right-3 top-2 text-[10px] text-teal-600 font-semibold bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                      Quick Search
                    </span>
                  )}
                </div>
              </div>

              {/* Recent 5 Patients Quick List */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-teal-600" />
                    <span>Recent Prescribed Patients</span>
                  </h3>
                  <button
                    onClick={() => setActiveTab('history')}
                    className="text-xs font-semibold text-teal-600 hover:text-teal-700 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>View All</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {overviewRecentRecords.length === 0 ? (
                  <div className="py-12 text-center text-slate-500 text-xs border border-dashed border-slate-200 rounded-xl">
                    {searchTerm ? 'No matching patients found.' : 'No prescriptions saved yet. Prescriptions printed or saved will appear here.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {overviewRecentRecords.map((rec, idx) => {
                      const pay = getPatientPaymentInfo(rec);
                      return (
                      <div 
                        key={rec.id || idx}
                        className="bg-white p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 hover:border-slate-300 transition-all text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="font-mono text-xs font-bold text-teal-700 bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20 shrink-0">
                            {rec.patient?.rxId || rec.rxId || 'RX-0000'}
                          </span>
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 block truncate">
                              {rec.patient?.name || 'Unnamed Patient'}
                            </span>
                            <span className="text-[11px] text-slate-500 block truncate">
                              {rec.patient?.age ? `${rec.patient.age} ${rec.patient.ageUnit || 'Y'}` : ''} • {rec.patient?.gender || 'Male'}
                              {rec.patient?.phone && (
                                <span className="font-mono text-teal-700"> • {rec.patient.phone}</span>
                              )}
                              <span> • {rec.diagnosis || 'Diagnosis N/A'}</span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                          {/* Visit Fee Pill (Right side of patient row, circled location) */}
                          <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono border whitespace-nowrap ${
                            pay.isFree
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : pay.amount > 0
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}>
                            {pay.isFree ? 'Free (৳ 0)' : `Visit Fee: ৳ ${pay.amount.toLocaleString()}`}
                          </span>

                          <span className="text-[11px] text-slate-500 font-mono">
                            {rec.date || rec.patient?.date}
                          </span>
                          <button
                            onClick={() => {
                              onLoadPrescription(rec);
                              onClose();
                            }}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                              activeEditingRecordId === rec.id
                                ? 'bg-teal-600 text-white shadow-xs font-semibold'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                            }`}
                            title="Open and edit this prescription"
                          >
                            <Edit3 className="w-3 h-3 text-slate-500" />
                            <span>{activeEditingRecordId === rec.id ? 'Editing Now' : 'Edit'}</span>
                          </button>
                          <button
                            onClick={() => onReprintPrescription(rec)}
                            className="p-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs transition-all cursor-pointer shadow-xs"
                            title="Instant 1-Click Reprint"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          )}

          {/* ===================== TAB 2: PATIENTS HISTORY & REPRINT ===================== */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              
              {/* Date Filter & Search Row */}
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                
                {/* Search Bar */}
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by patient name, phone, Rx ID, or diagnosis..."
                    className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-white/20 transition-all"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  {searchTerm && (
                    <button 
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Date Picker Selector */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 bg-white border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs">
                    <Calendar className="w-3.5 h-3.5 text-teal-600" />
                    <span className="font-semibold text-slate-500 text-[11px]">Date:</span>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => {
                        setSelectedDate(e.target.value);
                        setFilterByDate(true);
                      }}
                      className="bg-transparent border-none text-xs font-bold text-slate-900 focus:outline-hidden cursor-pointer"
                    />
                  </div>

                  {/* Filter Toggle Buttons */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(todayStr);
                      setFilterByDate(true);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
                      filterByDate && selectedDate === todayStr
                        ? 'bg-teal-600 text-white border-teal-500 shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200'
                    }`}
                  >
                    Today ({todayPatients})
                  </button>

                  <button
                    type="button"
                    onClick={() => setFilterByDate(false)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
                      !filterByDate
                        ? 'bg-teal-600 text-white border-teal-500 shadow-xs font-bold'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200'
                    }`}
                  >
                    All Records ({totalPatients})
                  </button>
                </div>

              </div>

              {/* History Table / Cards */}
              {filteredRecords.length === 0 ? (
                <div className="py-16 text-center text-slate-500 text-xs border border-dashed border-slate-200 rounded-2xl">
                  {filterByDate 
                    ? `No prescriptions found for ${selectedDate}. Click "All Records" to view full history.`
                    : 'No prescription history found.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 px-1">
                    <span>
                      {filterByDate ? `List for ${selectedDate}` : 'Total Saved Records'} : <strong className="text-slate-900">{filteredRecords.length} patients found</strong>
                    </span>
                    <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1 rounded-xl font-bold text-xs shadow-2xs">
                      <span>{filterByDate ? `${selectedDate} Total Collection:` : 'Total Collection:'}</span>
                      <span className="font-mono font-black text-emerald-700">৳ {filteredCollection.total.toLocaleString()}</span>
                      <span className="text-[10px] font-semibold text-emerald-600">({filteredCollection.paidCount} paid)</span>
                    </div>
                  </div>

                  {filteredRecords.map((rec, idx) => {
                    const pay = getPatientPaymentInfo(rec);
                    return (
                    <div 
                      key={rec.id || idx}
                      className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 hover:border-slate-200 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-teal-700 bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
                            {rec.patient?.rxId || rec.rxId}
                          </span>
                          <span className="font-bold text-sm text-slate-900">
                            {rec.patient?.name || 'Unnamed Patient'}
                          </span>
                          <span className="text-xs text-slate-500">
                            ({rec.patient?.age ? `${rec.patient.age} ${rec.patient.ageUnit || 'Y'}` : '—'}, {rec.patient?.gender})
                          </span>
                          {rec.patient?.phone && (
                            <span className="text-xs font-mono text-teal-700 flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                              <Phone className="w-3 h-3 text-slate-500" />
                              {rec.patient.phone}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          {rec.diagnosis && (
                            <span>
                              Diagnosis: <strong className="text-slate-700">{rec.diagnosis}</strong>
                            </span>
                          )}
                          <span>•</span>
                          <span>Date: <strong className="text-slate-600 font-mono">{rec.date || rec.patient?.date}</strong></span>
                          {rec.medicines?.length > 0 && (
                            <>
                              <span>•</span>
                              <span>Medicines: <strong className="text-slate-600">{rec.medicines.length} items</strong></span>
                            </>
                          )}
                          {rec.nextVisit && (
                            <>
                              <span>•</span>
                              <span className="text-amber-600">Follow-up: {rec.nextVisit}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Middle-Right Visit Fee + Action Buttons: Edit, Reprint, Delete */}
                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0 flex-wrap">
                        <span className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold font-mono border whitespace-nowrap ${
                          pay.isFree
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : pay.amount > 0
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-white text-slate-500 border-slate-200'
                        }`}>
                          {pay.isFree ? 'Free (৳ 0)' : `Visit Fee: ৳ ${pay.amount.toLocaleString()}`}
                        </span>

                        <button
                          onClick={() => {
                            onLoadPrescription(rec);
                            onClose();
                          }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                            activeEditingRecordId === rec.id
                              ? 'bg-teal-600 text-white shadow-xs font-semibold'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                          }`}
                          title="Open and edit this prescription"
                        >
                          <Edit3 className="w-3 h-3 text-slate-500" />
                          <span>{activeEditingRecordId === rec.id ? 'Editing Now' : 'Edit'}</span>
                        </button>

                        <button
                          onClick={() => onReprintPrescription(rec)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold transition-all shadow-xs cursor-pointer"
                          title="Reprint prescription"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Reprint</span>
                        </button>

                        <button
                          onClick={() => {
                            if (window.confirm(`Are you sure you want to delete the prescription for "${rec.patient?.name || rec.patient?.rxId || 'this patient'}"?`)) {
                              onDeleteRecord(rec.id);
                            }
                          }}
                          className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          title="Delete from database and history"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                    </div>
                    );
                  })}
                </div>
              )}

            </div>
          )}

          {/* ===================== TAB 3: PATIENT FOLLOW-UP CHECKLIST ===================== */}
          {activeTab === 'followups' && (
            <div className="space-y-4">
              
              {/* Filter Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 p-1 rounded-xl text-xs font-medium">
                  <button
                    onClick={() => setStatusFilter('all')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      statusFilter === 'all'
                        ? 'bg-white text-slate-900 border border-slate-200 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    All Follow-ups ({followUpRecords.length})
                  </button>
                  <button
                    onClick={() => setStatusFilter('pending')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      statusFilter === 'pending'
                        ? 'bg-white text-slate-900 border border-slate-200 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Pending ({pendingFollowUps})
                  </button>
                  <button
                    onClick={() => setStatusFilter('today')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      statusFilter === 'today'
                        ? 'bg-white text-rose-600 border border-slate-200 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Today's Visit ({todayFollowUps})
                  </button>
                  <button
                    onClick={() => setStatusFilter('completed')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      statusFilter === 'completed'
                        ? 'bg-white text-emerald-600 border border-slate-200 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Completed ({followUpRecords.length - pendingFollowUps})
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <span className={`px-2.5 py-1 rounded-lg border ${
                    followupSmsStatus.autoEnabled
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}>
                    {followupSmsStatus.autoEnabled
                      ? `Auto Follow-up SMS: ON (${followupSmsStatus.sendHour < 12 ? `${followupSmsStatus.sendHour}:00 AM` : followupSmsStatus.sendHour === 12 ? '12:00 PM' : `${followupSmsStatus.sendHour - 12}:00 PM`})`
                      : 'Auto Follow-up SMS: OFF (Manual Send)'}
                  </span>
                </div>
              </div>

              {/* Date Range Selector & Bulk Follow-up SMS Action Bar */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-700 mr-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-teal-700" />
                      Follow-up Date:
                    </span>
                    <button
                      type="button"
                      onClick={() => { setFollowUpFromDate(''); setFollowUpToDate(''); setSelectedFollowUpIds([]); }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        !followUpFromDate && !followUpToDate
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      All Dates
                    </button>
                    <button
                      type="button"
                      onClick={() => { setFollowUpFromDate(todayStr); setFollowUpToDate(todayStr); setSelectedFollowUpIds([]); }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        followUpFromDate === todayStr && followUpToDate === todayStr
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => { setFollowUpFromDate(tomorrowStr); setFollowUpToDate(tomorrowStr); setSelectedFollowUpIds([]); }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        followUpFromDate === tomorrowStr && followUpToDate === tomorrowStr
                          ? 'bg-indigo-700 text-white border-indigo-700'
                          : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                      }`}
                    >
                      Tomorrow (১ দিন আগে)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setFollowUpFromDate(todayStr); setFollowUpToDate(next7EndStr); setSelectedFollowUpIds([]); }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        followUpFromDate === todayStr && followUpToDate === next7EndStr
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Next 7 Days
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-600">From:</span>
                    <input
                      type="date"
                      value={followUpFromDate}
                      onChange={(e) => {
                        const v = e.target.value;
                        setFollowUpFromDate(v);
                        if (!v) {
                          setFollowUpToDate('');
                        } else if (!followUpToDate || followUpToDate < v) {
                          setFollowUpToDate(v);
                        }
                        setSelectedFollowUpIds([]);
                      }}
                      className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-900 outline-none"
                    />
                    <span className="text-[11px] font-semibold text-slate-600">To:</span>
                    <input
                      type="date"
                      value={followUpToDate}
                      onChange={(e) => {
                        setFollowUpToDate(e.target.value);
                        setSelectedFollowUpIds([]);
                      }}
                      className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-900 outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={
                          selectableFollowUps.length > 0 &&
                          selectableFollowUps.every((i) => selectedFollowUpIds.includes(i.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedFollowUpIds(selectableFollowUps.map((i) => i.id));
                          } else {
                            setSelectedFollowUpIds([]);
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-teal-700 cursor-pointer"
                      />
                      <span>Select All ({selectableFollowUps.length})</span>
                    </label>
                    <span className="text-[11px] text-slate-500">
                      সিলেক্টেড: <strong className="text-slate-800">{selectedFollowUpIds.length}</strong> জন
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={sendingBulkSms || selectedFollowUpIds.length === 0}
                    onClick={handleSendBulkFollowupSms}
                    className="px-3.5 py-1.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-45 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                  >
                    {sendingBulkSms ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>Send Follow-up SMS ({selectedFollowUpIds.length})</span>
                  </button>
                </div>
              </div>

              {bulkSmsResult && (
                <div className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                  bulkSmsResult.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}>
                  {bulkSmsResult.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                  <span>{bulkSmsResult.text}</span>
                </div>
              )}

              {/* Follow-up Checklist Items */}
              {filteredFollowUps.length === 0 ? (
                <div className="py-16 text-center text-slate-500 text-xs border border-dashed border-slate-200 rounded-2xl">
                  No follow-up records found.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredFollowUps.map((item, idx) => {
                    const hasPhone = Boolean(String(item.patient?.phone || '').trim());
                    const sentKey = `${item.id}:${item.dueDate || 'manual'}`;
                    const isSmsSent = Array.isArray(followupSmsStatus.sentKeys) && followupSmsStatus.sentKeys.includes(sentKey);
                    return (
                    <div
                      key={item.id || idx}
                      className={`p-3.5 rounded-xl border transition-all flex flex-wrap items-center justify-between gap-3 text-xs ${
                        item.isCompleted 
                          ? 'bg-slate-50 border-slate-200 opacity-60' 
                          : item.isToday 
                            ? 'bg-amber-50 border-amber-500/30'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {/* SMS Selection Checkbox */}
                        <input
                          type="checkbox"
                          disabled={!hasPhone}
                          checked={selectedFollowUpIds.includes(item.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedFollowUpIds((prev) => [...prev, item.id]);
                            } else {
                              setSelectedFollowUpIds((prev) => prev.filter((id) => id !== item.id));
                            }
                          }}
                          title={hasPhone ? 'SMS পাঠাতে সিলেক্ট করুন' : 'মোবাইল নম্বর নেই'}
                          className="w-4 h-4 rounded border-slate-300 text-teal-700 cursor-pointer disabled:opacity-30 shrink-0"
                        />
                        {/* Checkbox to mark complete */}
                        <button
                          type="button"
                          onClick={() => onToggleFollowUpStatus(item.id)}
                          className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all cursor-pointer ${
                            item.isCompleted
                              ? 'bg-emerald-600 border-emerald-500 text-white'
                              : 'border-slate-200 hover:border-teal-400 bg-white'
                          }`}
                          title={item.isCompleted ? 'Unmark completed' : 'Mark as completed'}
                        >
                          {item.isCompleted && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>

                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`font-bold text-xs ${item.isCompleted ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                              {item.patient?.name || 'Unnamed Patient'}
                            </span>
                            <span className="font-mono text-[10px] text-teal-700 bg-teal-500/10 px-1.5 py-0.5 rounded border border-teal-500/20">
                              {item.patient?.rxId || item.rxId}
                            </span>
                            {item.dueDate && (
                              <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded border font-bold ${
                                item.isToday
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : item.isTomorrow
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    : 'bg-white text-slate-700 border-slate-200'
                              }`}>
                                Due: {formatDateDdMmYyyy(item.dueDate)}
                              </span>
                            )}
                            {isSmsSent && (
                              <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                                SMS Sent ✓
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                            <span>📞 {hasPhone ? item.patient.phone : 'নম্বর নেই'}</span>
                            <span>•</span>
                            <span>Rx: {formatDateDdMmYyyy(item.patient?.date || item.date)}</span>
                            <span>•</span>
                            <span>Follow-up: <strong className="text-teal-700">{item.nextVisit || 'Not specified'}</strong></span>
                            {item.diagnosis && (
                              <>
                                <span>•</span>
                                <span>Dx: <strong className="text-slate-700">{item.diagnosis}</strong></span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            onLoadPrescription(item);
                            onClose();
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                          title="Open and edit prescription"
                        >
                          <Edit3 className="w-3 h-3 text-slate-500" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => onReprintPrescription(item)}
                          className="p-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg transition-colors cursor-pointer shadow-xs"
                          title="Reprint"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Are you sure you want to delete the prescription for "${item.patient?.name || item.patient?.rxId || 'this patient'}"?`)) {
                              onDeleteRecord(item.id);
                            }
                          }}
                          className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                    </div>
                    );
                  })}
                </div>
              )}

            </div>
          )}

        </div>

        {/* Modal Footer - Dark Charcoal / Bordered */}
        <div className="px-6 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>Amar Prescription Suite • All data securely saved</span>
          <button
            onClick={onClose}
            className="px-3.5 py-1 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg text-xs font-medium transition-all cursor-pointer"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};

export default DashboardModal;
