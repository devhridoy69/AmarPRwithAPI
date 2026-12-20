import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, Users, Key, Link as LinkIcon, QrCode, Copy, Check, 
  Calendar, Clock, Phone, UserCheck, RefreshCw, AlertCircle, 
  Trash2, ExternalLink, CalendarPlus, CheckCircle2, ChevronRight
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { getBookingCode, buildBookingUrl } from '../lib/smsClient';
import { fetchAppointmentSettingFromCloud, saveAppointmentSettingToCloud } from '../lib/supabase';
import { DEFAULT_APPOINTMENT_CLOSED_NOTICE, MAX_APPOINTMENT_NOTICE_LENGTH } from '../lib/appointmentSettings';
import { 
  getDoctorAssistantPin, 
  setDoctorAssistantPin, 
  fetchAppointmentsFromCloud, 
  updateAppointmentStatusInCloud, 
  deleteAppointmentFromCloud,
  getTodayDateString 
} from '../lib/assistantSync';

export const DoctorAssistantModal = ({
  isOpen,
  onClose,
  doctorPhone = '',
  doctor = null,
  chamberProfiles = [],
  onLoadPatientIntoPrescription = null
}) => {
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'settings' | 'all'
  const todayStr = useMemo(() => getTodayDateString(), []);
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const [assistantPin, setAssistantPin] = useState('1234');
  const [pinEditing, setPinEditing] = useState(false);
  const [newPinInput, setNewPinInput] = useState('1234');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPatientLink, setCopiedPatientLink] = useState(false);
  const [copiedChamberLinkId, setCopiedChamberLinkId] = useState('');

  // Online appointment on/off + patient notice (English UI)
  const [onlineApptEnabled, setOnlineApptEnabled] = useState(true);
  const [onlineApptNotice, setOnlineApptNotice] = useState('');
  const [onlineApptLoaded, setOnlineApptLoaded] = useState(false);
  const [onlineApptSaving, setOnlineApptSaving] = useState(false);
  const [onlineApptSaved, setOnlineApptSaved] = useState(false);

  const [queueList, setQueueList] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Assistant Portal Direct URL
  const portalUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.amarprescription.top';
    const cleanPhone = String(doctorPhone || doctor?.phone || '').trim().replace(/\s+/g, '');
    return `${origin}/?assistant=true&doc=${encodeURIComponent(cleanPhone)}`;
  }, [doctorPhone, doctor]);

  // Patient Public Online Serial Booking Direct URL (uses a permanent unique code, never the phone number)
  const [bookingCode, setBookingCode] = useState('');
  useEffect(() => {
    const phone = String(doctorPhone || doctor?.phone || '').trim();
    if (!isOpen || !phone) return;
    let alive = true;
    getBookingCode(phone).then((code) => { if (alive && code) setBookingCode(code); });
    return () => { alive = false; };
  }, [isOpen, doctorPhone, doctor]);

  const patientBookingUrl = useMemo(
    () => (bookingCode ? buildBookingUrl(bookingCode) : ''),
    [bookingCode]
  );
  // Permanent QR URL (always the public domain, so a printed QR never points to localhost)
  const bookingQrUrl = useMemo(() => {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const isLocal = !host || host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.');
    if (!bookingCode) return '';
    return isLocal ? buildBookingUrl(bookingCode, 'https://www.amarprescription.top') : patientBookingUrl;
  }, [patientBookingUrl, bookingCode]);

  // Per-chamber booking link/QR: scanning a chamber's QR opens the
  // booking page with that chamber auto-selected (&chamber=<id>).
  const chamberBookingUrl = (chamberId) => {
    if (!bookingCode || !chamberId) return '';
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const isLocal = !host || host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.');
    return isLocal
      ? buildBookingUrl(bookingCode, 'https://www.amarprescription.top', chamberId)
      : buildBookingUrl(bookingCode, undefined, chamberId);
  };
  const namedChambers = (Array.isArray(chamberProfiles) ? chamberProfiles : [])
    .filter((c) => c && c.id && String(c.chamberName || '').trim());

  const downloadBookingQr = (svgId = 'permanent-booking-qr', filename = 'Online-Appointment-QR.png') => {
    const svg = document.getElementById(svgId);
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const size = 600;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 20, 20, size - 40, size - 40);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = filename;
      a.click();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  };
  useEffect(() => {
    if (!isOpen) return;
    const phone = doctorPhone || doctor?.phone;
    if (phone) {
      getDoctorAssistantPin(phone).then(pin => {
        setAssistantPin(pin);
        setNewPinInput(pin);
      });
      loadData(phone, selectedDate);
      fetchAppointmentSettingFromCloud(phone).then((setting) => {
        setOnlineApptEnabled(setting.enabled);
        setOnlineApptNotice(setting.notice);
        setOnlineApptLoaded(true);
      });
    }
  }, [isOpen, doctorPhone, doctor, selectedDate]);

  const handleSaveOnlineAppointmentSetting = async () => {
    const phone = doctorPhone || doctor?.phone;
    if (!phone) return;
    setOnlineApptSaving(true);
    setOnlineApptSaved(false);
    const ok = await saveAppointmentSettingToCloud(phone, {
      enabled: onlineApptEnabled,
      notice: onlineApptNotice.trim()
    });
    setOnlineApptSaving(false);
    if (ok) {
      setOnlineApptSaved(true);
      setTimeout(() => setOnlineApptSaved(false), 3000);
    } else {
      alert('Could not save the online appointment setting. Please check your internet connection and try again.');
    }
  };

  const loadData = async (phone, dateStr) => {
    if (!phone) return;
    setLoadingQueue(true);
    try {
      const data = await fetchAppointmentsFromCloud(phone, dateStr);
      setQueueList(data);
    } catch (e) {
    } finally {
      setLoadingQueue(false);
    }
  };

  // Copy Portal link
  const handleCopyLink = () => {
    navigator.clipboard.writeText(portalUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Save new PIN
  const handleSavePin = async () => {
    const clean = newPinInput.trim();
    if (!clean || clean.length < 4) {
      alert('PIN must be at least 4 digits.');
      return;
    }
    const phone = doctorPhone || doctor?.phone;
    await setDoctorAssistantPin(phone, clean);
    setAssistantPin(clean);
    setPinEditing(false);
    alert('Assistant PIN has been successfully updated!');
  };

  // Call / Load Patient into doctor's prescription
  const handleCallPatient = (patientRecord) => {
    if (onLoadPatientIntoPrescription) {
      onLoadPatientIntoPrescription(patientRecord);
      // Update status to in_consultation
      const phone = doctorPhone || doctor?.phone;
      updateAppointmentStatusInCloud(patientRecord.id, 'in_consultation', phone, selectedDate);
      loadData(phone, selectedDate);
      onClose();
    }
  };

  // Filtered Queue
  const filteredQueue = useMemo(() => {
    if (!searchTerm.trim()) return queueList;
    const q = searchTerm.toLowerCase();
    return queueList.filter(item => 
      (item.patientName || '').toLowerCase().includes(q) ||
      (item.phone || '').includes(q) ||
      String(item.serialNo).includes(q)
    );
  }, [queueList, searchTerm]);

  // Summary counts
  const stats = useMemo(() => {
    const total = queueList.length;
    const waiting = queueList.filter(i => i.status === 'waiting').length;
    const inChamber = queueList.filter(i => i.status === 'in_consultation').length;
    const completed = queueList.filter(i => i.status === 'completed').length;
    return { total, waiting, inChamber, completed };
  }, [queueList]);

  if (!isOpen) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden text-slate-800">
        
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/90 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center font-bold shadow-xs">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight leading-tight">
                Assistant Portal & Queue Control
              </h2>
              <p className="text-xs text-slate-500">
                Doctor Assistant Queue & Patient Appointments Management
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Tabs Bar */}
        <div className="px-5 border-b border-slate-200 flex items-center justify-between gap-2 overflow-x-auto shrink-0 bg-white">
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className={`py-3 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'queue'
                  ? 'border-teal-600 text-teal-800 bg-teal-50/50'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Today's Serial Queue</span>
              <span className="text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded-full font-bold">
                {stats.waiting} Waiting
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`py-3 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'settings'
                  ? 'border-teal-600 text-teal-800 bg-teal-50/50'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Key className="w-3.5 h-3.5 text-amber-600" />
              <span>Assistant PIN & Link</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`py-3 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'all'
                  ? 'border-teal-600 text-teal-800 bg-teal-50/50'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarPlus className="w-3.5 h-3.5 text-indigo-600" />
              <span>Appointments History</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadData(doctorPhone || doctor?.phone, selectedDate)}
            className="p-1.5 text-slate-500 hover:text-teal-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingQueue ? 'animate-spin text-teal-600' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {/* Modal Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          
          {/* ========================================================
              TAB 1: TODAY'S LIVE QUEUE
              ======================================================== */}
          {activeTab === 'queue' && (
            <div className="space-y-4">
              
              {/* Stats Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Total Patients Today</span>
                  <p className="text-xl font-black text-slate-900">{stats.total}</p>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl">
                  <span className="text-[10px] font-bold uppercase text-amber-700">Waiting in Queue</span>
                  <p className="text-xl font-black text-amber-900">{stats.waiting}</p>
                </div>

                <div className="p-3 bg-teal-50 border border-teal-200 rounded-2xl">
                  <span className="text-[10px] font-bold uppercase text-teal-700">In Chamber</span>
                  <p className="text-xl font-black text-teal-900">{stats.inChamber}</p>
                </div>

                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl">
                  <span className="text-[10px] font-bold uppercase text-emerald-700">Completed</span>
                  <p className="text-xl font-black text-emerald-900">{stats.completed}</p>
                </div>
              </div>

              {/* Instructions banner */}
              <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-2xl flex items-center justify-between text-xs text-teal-950 gap-2">
                <p>
                  💡 <span className="font-bold">1-Click Auto-Fill:</span> Click <span className="font-bold underline">"Load to Prescription"</span> next to any patient below to instantly populate their name, age, weight, and blood pressure into your prescription form.
                </p>
              </div>

              {/* Patient List */}
              {filteredQueue.length === 0 ? (
                <div className="py-16 text-center text-slate-400 italic text-xs">
                  No queue entries for today. Patients added by your assistant will appear here in real-time.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredQueue.map((item) => {
                    const isWaiting = item.status === 'waiting';
                    const isInChamber = item.status === 'in_consultation';
                    const isCompleted = item.status === 'completed';

                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-2xl border transition-all flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                          isInChamber 
                            ? 'bg-teal-50 border-teal-400 shadow-xs' 
                            : isCompleted
                              ? 'bg-slate-50 border-slate-200 opacity-60'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                            isInChamber ? 'bg-teal-700 text-white' : isCompleted ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-900 border border-amber-300'
                          }`}>
                            #{item.serialNo}
                          </div>

                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                {item.patientName}
                              </h4>
                              <span className="text-[10px] bg-slate-100 px-1.5 py-0.2 rounded font-semibold text-slate-600">
                                {item.age ? `${item.age} ${item.ageUnit || 'Y'}` : ''} • {item.gender}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                              {item.phone && <span>📞 {item.phone}</span>}
                              {item.weight && <span>⚖️ {item.weight} kg</span>}
                              {item.bp && <span className="font-bold text-rose-700">BP: {item.bp}</span>}
                              {item.notes && <span className="italic text-slate-600">"{item.notes}"</span>}
                            </div>
                          </div>
                        </div>

                        {/* Call Action Button */}
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCallPatient(item)}
                            className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>Load to Prescription</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

            </div>
          )}

          {/* ========================================================
              TAB 2: ASSISTANT PIN & PORTAL LINK SETUP
              ======================================================== */}
          {activeTab === 'settings' && (
            <div className="max-w-xl mx-auto space-y-5">
              
              {/* Direct Link Card */}
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-3xl space-y-3">
                <div className="flex items-center gap-2 text-teal-900 font-bold text-sm">
                  <LinkIcon className="w-4 h-4 text-teal-700" />
                  <span>Assistant Portal Direct Link (Assistant URL)</span>
                </div>
                <p className="text-xs text-slate-600">
                  Copy this link and send it to your assistant via WhatsApp or SMS. Your assistant can open it on any Android mobile, tablet, or PC to manage patient tokens and appointments.
                </p>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={portalUrl}
                    className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-700 outline-none select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Online Appointment On/Off + Notice Card */}
              <div className="p-5 bg-white border border-slate-200 rounded-3xl space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                    <CalendarPlus className="w-4 h-4 text-indigo-700" />
                    <span>Online Appointment</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={onlineApptEnabled}
                    aria-label="Online appointment on or off"
                    disabled={!onlineApptLoaded}
                    onClick={() => setOnlineApptEnabled((v) => !v)}
                    className={`relative w-14 h-8 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${onlineApptEnabled ? 'bg-teal-600' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-1 w-6 h-6 bg-white rounded-full shadow transition-all ${onlineApptEnabled ? 'left-7' : 'left-1'}`} />
                  </button>
                </div>
                <p className="text-xs text-slate-600">
                  {onlineApptEnabled
                    ? 'Online appointment is ON. Patients can take a serial from your QR code and booking link.'
                    : 'Online appointment is OFF. Patients scanning your QR code or opening your booking link will see the notice below instead of the booking form. Your assistant can still add serials manually.'}
                </p>
                {!onlineApptEnabled && (
                  <div>
                    <label htmlFor="online-appt-notice" className="block text-xs font-bold text-slate-700 mb-1">
                      Notice for patients
                    </label>
                    <textarea
                      id="online-appt-notice"
                      value={onlineApptNotice}
                      onChange={(e) => setOnlineApptNotice(e.target.value.slice(0, MAX_APPOINTMENT_NOTICE_LENGTH))}
                      placeholder={DEFAULT_APPOINTMENT_CLOSED_NOTICE}
                      rows={3}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Leave empty to show the default notice: “{DEFAULT_APPOINTMENT_CLOSED_NOTICE}”
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleSaveOnlineAppointmentSetting}
                  disabled={!onlineApptLoaded || onlineApptSaving}
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {onlineApptSaving ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : onlineApptSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Saved!</span>
                    </>
                  ) : (
                    <span>Save Setting</span>
                  )}
                </button>
              </div>

              {/* Patient Direct Online Serial Booking Link Card */}
              <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <CalendarPlus className="w-4 h-4 text-indigo-700" />
                    <span>Patient Online Appointment Link (রোগীর অনলাইন সিরিয়াল লিংক)</span>
                  </span>
                  <span className="text-[10px] font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full">
                    Same as Prescription QR
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  প্রেসক্রিপশনের QR স্ক্যান করলে রোগী Download Prescription ও Take Appointment দুটো অপশনই পাবে। এছাড়া এই লিংকটি শেয়ার করলে রোগী সরাসরি অনলাইনে সিরিয়াল নিতে পারবে:
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={patientBookingUrl}
                    className="flex-1 px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-mono text-indigo-900 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(patientBookingUrl);
                      setCopiedPatientLink(true);
                      setTimeout(() => setCopiedPatientLink(false), 2500);
                    }}
                    className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedPatientLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedPatientLink ? 'Copied!' : 'Copy Booking Link'}</span>
                  </button>
                </div>

                {/* Permanent QR for online appointment */}
                <div className="flex items-center gap-4 pt-2 mt-1 border-t border-indigo-100">
                  <div className="p-2 bg-white border border-indigo-200 rounded-xl shrink-0">
                    <QRCodeSVG id="permanent-booking-qr" value={bookingQrUrl || 'https://www.amarprescription.top'} size={110} level="H" includeMargin />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <p className="text-xs font-bold text-indigo-950">Permanent Appointment QR (স্থায়ী কিউআর কোড)</p>
                    <p className="text-[11px] text-slate-600">
                      এই QR কখনো বদলাবে না। প্রিন্ট করে চেম্বারে লাগিয়ে রাখুন, রোগী স্ক্যান করলেই সরাসরি অনলাইন সিরিয়াল নিতে পারবে।
                    </p>
                    <button
                      type="button"
                      onClick={() => downloadBookingQr()}
                      className="px-3 py-1.5 bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-300 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Download QR (PNG)
                    </button>
                  </div>
                </div>

                {/* Per-chamber QR: each chamber's QR auto-selects that
                    chamber on the booking page when scanned. */}
                {namedChambers.length > 1 && (
                  <div className="pt-3 mt-1 border-t border-indigo-100 space-y-2.5">
                    <p className="text-xs font-bold text-indigo-950">Chamber-wise QR (প্রতিটি চেম্বারের আলাদা QR)</p>
                    <p className="text-[11px] text-slate-600">
                      যে চেম্বারে যে QR লাগাবেন, রোগী স্ক্যান করলে সিরিয়ালের পেজে ওই চেম্বারটাই আগে থেকে সিলেক্ট থাকবে।
                    </p>
                    {namedChambers.map((c) => {
                      const url = chamberBookingUrl(c.id);
                      const svgId = `chamber-booking-qr-${c.id}`;
                      return (
                        <div key={c.id} className="flex items-center gap-3 bg-white/70 border border-indigo-100 rounded-xl p-2.5">
                          <div className="p-1.5 bg-white border border-indigo-200 rounded-lg shrink-0">
                            <QRCodeSVG id={svgId} value={url || 'https://www.amarprescription.top'} size={72} level="H" includeMargin />
                          </div>
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <p className="text-xs font-bold text-indigo-950 truncate">{c.chamberName}</p>
                            <input
                              type="text"
                              readOnly
                              value={url}
                              className="w-full px-2 py-1.5 bg-white border border-indigo-200 rounded-lg text-[11px] font-mono text-indigo-900 outline-none"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(url);
                                  setCopiedChamberLinkId(c.id);
                                  setTimeout(() => setCopiedChamberLinkId(''), 2500);
                                }}
                                className="px-2.5 py-1 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                {copiedChamberLinkId === c.id ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedChamberLinkId === c.id ? 'Copied!' : 'Copy Link'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadBookingQr(svgId, `Appointment-QR-${String(c.chamberName).replace(/[^\w-]+/g, '-')}.png`)}
                                className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-300 rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                Download QR (PNG)
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* QR Code & PIN Code Card */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* QR Code to scan on mobile/tablet */}
                <div className="p-4 bg-white border border-slate-200 rounded-3xl text-center flex flex-col items-center justify-center">
                  <span className="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5 text-teal-700" />
                    <span>Scan on Mobile or Tablet</span>
                  </span>
                  <div className="p-2 bg-white border border-slate-300 rounded-2xl shadow-xs">
                    <QRCodeSVG value={portalUrl} size={130} level="M" />
                  </div>
                  <span className="text-[10px] text-slate-400 mt-2">
                    Scan with assistant device camera to open portal instantly
                  </span>
                </div>

                {/* Assistant PIN Control */}
                <div className="p-5 bg-white border border-slate-200 rounded-3xl flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-1">
                      <Key className="w-3.5 h-3.5 text-amber-600" />
                      <span>Assistant PIN Code</span>
                    </span>
                    <p className="text-[11px] text-slate-500 mb-3">
                      Assistant enters this PIN code to access the queue.
                    </p>

                    {pinEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={newPinInput}
                          onChange={e => setNewPinInput(e.target.value)}
                          placeholder="4 digit PIN"
                          className="w-full px-3 py-2 border border-teal-500 rounded-xl text-center text-lg font-black tracking-widest text-teal-900 outline-none"
                          maxLength={6}
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSavePin}
                            className="flex-1 py-1.5 bg-teal-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                          >
                            Save PIN
                          </button>
                          <button
                            type="button"
                            onClick={() => { setPinEditing(false); setNewPinInput(assistantPin); }}
                            className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-center">
                        <span className="block text-2xl font-black text-slate-900 tracking-widest">
                          {assistantPin}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPinEditing(true)}
                          className="text-[11px] text-teal-700 font-bold hover:underline mt-1 cursor-pointer"
                        >
                          Change PIN
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                    Doctor ID: <span className="font-bold text-slate-800 font-mono">{doctorPhone || doctor?.phone}</span>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* ========================================================
              TAB 3: TOTAL APPOINTMENTS BY DATE
              ======================================================== */}
          {activeTab === 'all' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-700">Select Date:</label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={e => setSelectedDate(e.target.value)}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
                <span className="text-xs font-bold px-3 py-1 bg-indigo-50 text-indigo-900 border border-indigo-200 rounded-xl">
                  Total Bookings: {queueList.length}
                </span>
              </div>

              {queueList.length === 0 ? (
                <div className="py-12 text-center text-slate-400 italic text-xs">
                  No appointments found for {selectedDate}.
                </div>
              ) : (
                <div className="space-y-2">
                  {queueList.map((item, idx) => (
                    <div key={item.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3">
                        <span className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-900 font-bold flex items-center justify-center shrink-0">
                          #{item.serialNo || (idx + 1)}
                        </span>
                        <div>
                          <p className="font-bold text-slate-900">{item.patientName}</p>
                          <p className="text-[11px] text-slate-500">
                            {item.age ? `${item.age} ${item.ageUnit || 'Y'}` : ''} • {item.gender} • 📞 {item.phone || 'N/A'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {item.appointmentTime && (
                          <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-bold">
                            🕒 {item.appointmentTime}
                          </span>
                        )}
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 bg-slate-200 text-slate-700 rounded">
                          {item.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>

      </div>
    </div>
  );
};
