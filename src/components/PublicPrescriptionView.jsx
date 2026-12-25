import React, { useState, useEffect, useRef } from 'react';
import { 
  Download, Printer, FileText, CheckCircle2, AlertCircle, 
  ArrowLeft, ShieldCheck, Share2, Loader2, Check, CalendarPlus,
  User, Phone, Calendar, Clock, Building2, Stethoscope, CalendarX2
} from 'lucide-react';
// html2canvas + jsPDF are dynamically imported in the download handler
// below so patients opening a QR/booking link don't download ~500KB of
// PDF libraries unless they actually tap Download PDF.
import { fetchSinglePrescriptionForPublic, fetchChamberProfilesFromCloud, fetchAppointmentSettingFromCloud } from '../lib/supabase';
import { appointmentClosedNotice } from '../lib/appointmentSettings';
import { 
  fetchDoctorInfoForAssistant, 
  saveAppointmentToCloud, 
  getTodayDateString,
  cleanPhone
} from '../lib/assistantSync';
import { PrescriptionPreview } from './PrescriptionPreview';
import { resolveBookingParam, sendSmsNotification } from '../lib/smsClient';
import {
  getChamberDateOptions,
  normalizeChamberList,
  normalizeVisitingDays,
  formatVisitingDaysLabelBn,
  cleanVisitingHoursText,
  resolveInitialChamberId
} from '../lib/chamberSchedule';

export const PublicPrescriptionView = ({ rxId = null, bookDoctorPhone = null, bookChamberId = null, onBackToApp = null }) => {
  const [prescription, setPrescription] = useState(null);
  const [directDoctorInfo, setDirectDoctorInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [error, setError] = useState(null);
  const prescriptionContainerRef = useRef(null);

  // Mode: 'choice' (when QR scanned -> shows 2 options prominently + Rx preview), 'rx' (Download Prescription), 'appointment' (Take Appointment)
  const [activeMode, setActiveMode] = useState(bookDoctorPhone && !rxId ? 'appointment' : 'rx');

  // Online Appointment Form State
  const todayStr = getTodayDateString();
  const [apptForm, setApptForm] = useState({
    patientName: '',
    age: '',
    ageUnit: 'Y',
    gender: 'Male',
    phone: '',
    appointmentDate: todayStr
  });
  const [apptSubmitting, setApptSubmitting] = useState(false);
  const [apptError, setApptError] = useState('');
  const [bookedToken, setBookedToken] = useState(null);
  const [resolvedBookPhone, setResolvedBookPhone] = useState('');

  // Doctor's chambers (for the chamber selector on the booking page).
  // Loaded from the cloud row sys_doctor_chambers (same source the app
  // uses), with the per-doctor localStorage cache as fallback. Empty until
  // loaded — the booking page keeps showing the doctor's single chamber
  // from their profile in the meantime, so a slow/failed load never
  // breaks the form.
  const [chambers, setChambers] = useState([]);
  const [selectedChamberId, setSelectedChamberId] = useState('');
  // Once the patient picks a chamber manually, the load effect below
  // (which re-runs as doctor info settles) must not override their pick
  // with the QR/default chamber.
  const chamberManuallyPickedRef = useRef(false);
  // Patient's chosen booking date (one of the chamber date options).
  // '' = not chosen yet -> first option (today/next chamber day) is used.
  const [selectedDateStr, setSelectedDateStr] = useState('');
  // Online appointment on/off setting for this doctor. null = still
  // loading (booking form waits), otherwise { enabled, notice }.
  const [appointmentSetting, setAppointmentSetting] = useState(null);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setError(null);

      try {
        if (rxId) {
          const data = await fetchSinglePrescriptionForPublic(rxId);
          if (data) {
            setPrescription(data);
            // Pre-fill patient info into appointment form for convenience (editable by patient)
            const p = data.patient || {};
            setApptForm(prev => ({
              ...prev,
              patientName: p.name || '',
              age: p.age ? String(p.age) : '',
              ageUnit: p.ageUnit || 'Y',
              gender: p.gender || 'Male',
              phone: p.phone || ''
            }));
          } else {
            setError(`প্রেসক্রিপশনটি পাওয়া যায়নি (${rxId})। ডাক্তার প্রেসক্রিপশনটি প্রিন্ট বা সেভ করলে ক্লাউড ডেটাবেজে সংরক্ষিত হয়ে এখানে পাওয়া যাবে।`);
          }
        } else if (bookDoctorPhone) {
          const realPhone = await resolveBookingParam(bookDoctorPhone);
          const docInfo = realPhone ? await fetchDoctorInfoForAssistant(realPhone) : null;
          if (docInfo) {
            setResolvedBookPhone(realPhone);
            setDirectDoctorInfo(docInfo);
            setActiveMode('appointment');
          } else {
            setError(`এই নম্বরে (${bookDoctorPhone}) কোনো ডাক্তারের চেম্বার খুঁজে পাওয়া যায়নি।`);
          }
        } else {
          setError('প্রেসক্রিপশন আইডি বা ডাক্তারের তথ্য পাওয়া যায়নি।');
        }
      } catch (err) {
        console.error(err);
        setError('তথ্য লোড করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ চেক করুন।');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [rxId, bookDoctorPhone]);

  // Load the doctor's chamber list once their phone is known (booking link
  // or the loaded prescription). Cloud first, local cache as fallback.
  // Default selection: the chamber from the scanned QR/link
  // (?chamber=<id>) when it matches, else the doctor's active chamber
  // (amar_rx_active_chamber), else the chamber matching the profile's
  // chamber name, else the first. Unknown chamber id falls back safely.
  useEffect(() => {
    const phone = cleanPhone(
      resolvedBookPhone ||
      prescription?.doctorPhone ||
      prescription?.doctor_phone ||
      ''
    );
    if (!phone) return;
    let alive = true;
    (async () => {
      let list = null;
      try {
        list = await fetchChamberProfilesFromCloud(phone);
      } catch {}
      if (!Array.isArray(list) || list.length === 0) {
        try {
          const cached = JSON.parse(localStorage.getItem(`amar_rx_chambers_${phone}`) || '[]');
          if (Array.isArray(cached) && cached.length > 0) list = cached;
        } catch {}
      }
      if (!alive) return;
      const normalized = normalizeChamberList(list);
      setChambers(normalized);
      if (normalized.length === 0) {
        setSelectedChamberId('');
        return;
      }
      let activeId = '';
      try {
        activeId = localStorage.getItem(`amar_rx_active_chamber_${phone}`) || '';
      } catch {}
      const profileName = String(
        directDoctorInfo?.chamberName ||
        prescription?.doctor?.chamberName ||
        prescription?.doctorProfile?.chamberName ||
        ''
      ).trim();
      const byName = profileName
        ? normalized.find((c) => c.chamberName === profileName)
        : null;
      if (!chamberManuallyPickedRef.current) {
        setSelectedChamberId(
          resolveInitialChamberId(normalized, bookChamberId, [activeId, byName?.id])
        );
      }
    })();
    return () => { alive = false; };
  }, [resolvedBookPhone, prescription, directDoctorInfo, bookChamberId]);

  // Load the doctor's online appointment on/off setting. When off, the
  // appointment tab shows the doctor's notice instead of the form.
  useEffect(() => {
    const phone = cleanPhone(
      resolvedBookPhone ||
      prescription?.doctorPhone ||
      prescription?.doctor_phone ||
      directDoctorInfo?.phone ||
      ''
    );
    if (!phone) return;
    if (directDoctorInfo && typeof directDoctorInfo.onlineAppointmentEnabled === 'boolean') {
      setAppointmentSetting({
        enabled: directDoctorInfo.onlineAppointmentEnabled,
        notice: directDoctorInfo.onlineAppointmentNotice || ''
      });
      return;
    }
    let alive = true;
    fetchAppointmentSettingFromCloud(phone).then((setting) => {
      if (alive) setAppointmentSetting(setting);
    });
    return () => { alive = false; };
  }, [resolvedBookPhone, prescription, directDoctorInfo]);

  // Direct High-Resolution PDF Download to Phone/PC Storage
  const handleDownloadDirectPDF = async () => {
    if (isGeneratingPdf) return;

    const paperElement = prescriptionContainerRef.current?.querySelector('.prescription-paper');
    if (!paperElement) {
      window.print();
      return;
    }

    setIsGeneratingPdf(true);
    setDownloadSuccess(false);

    try {
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf')
      ]);
      const canvas = await html2canvas(paperElement, {
        scale: 2.5,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: paperElement.scrollWidth,
        windowHeight: paperElement.scrollHeight
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pdfWidth = 210;
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      if (pdfHeight <= 297) {
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      } else {
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, 297);
      }

      const patientName = (prescription?.patient?.name || 'Patient').replace(/[^a-zA-Z0-9_\u0980-\u09FF]/g, '_');
      const safeRxId = (prescription?.patient?.rxId || rxId || 'Rx').replace(/[^a-zA-Z0-9_-]/g, '');
      const filename = `Prescription_${patientName}_${safeRxId}.pdf`;

      pdf.save(filename);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 4000);
    } catch (err) {
      console.error('PDF generation error, falling back to browser print:', err);
      window.print();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: rxId ? `Prescription - ${prescription?.patient?.name || rxId}` : `Online Appointment - ${doctor.name}`,
        text: rxId ? `ডিজিটাল প্রেসক্রিপশন ও অনলাইন সিরিয়াল: ${doctor.name}` : `${doctor.name}-এর অনলাইন সিরিয়াল লিংক`,
        url: window.location.href
      }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(window.location.href);
      alert('লিংক কপি করা হয়েছে!');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4 text-white">
        <Loader2 className="w-10 h-10 text-teal-400 animate-spin mb-4" />
        <h2 className="text-base font-bold text-slate-200">লোড হচ্ছে...</h2>
        <p className="text-xs text-slate-400 mt-1">দয়া করে অপেক্ষা করুন</p>
      </div>
    );
  }

  if (error || (!prescription && !directDoctorInfo)) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
        <div className="bg-white p-6 sm:p-8 rounded-2xl shadow-xl max-w-md w-full text-center border border-slate-200">
          <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-800 mb-1">তথ্য পাওয়া যায়নি</h2>
          <p className="text-xs text-slate-500 mb-6">{error}</p>
          
          <div className="flex gap-2 justify-center">
            {onBackToApp ? (
              <button
                type="button"
                onClick={onBackToApp}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold cursor-pointer"
              >
                মূল অ্যাপে ফিরে যান
              </button>
            ) : (
              <a
                href="/"
                className="px-4 py-2 bg-teal-600 text-white rounded-xl text-xs font-semibold cursor-pointer"
              >
                হোম পেইজে যান
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  const patient = prescription?.patient || {};
  const rawDoctor = prescription?.doctor || prescription?.doctorProfile || directDoctorInfo || {};
  const resolvedDoctorPhone = cleanPhone(
    resolvedBookPhone ||
    prescription?.doctorPhone ||
    prescription?.doctor_phone ||
    rawDoctor.phone ||
    ''
  );

  // Selected chamber: when the doctor has chambers loaded, the selected
  // one (default = active / first) overrides the profile's single chamber
  // fields — name, address, hours and visiting days all follow the
  // selection, so the date, the serial payload and the SMS all record the
  // chamber the patient picked. With no chambers list loaded, this is
  // null and the doctor's own profile values are used unchanged.
  const selectedChamber = chambers.length > 0
    ? (chambers.find((c) => c.id === selectedChamberId) || chambers[0])
    : null;

  const doctor = {
    name: rawDoctor.name || rawDoctor.full_name || rawDoctor.doctorName || 'ডাক্তার',
    degrees: rawDoctor.degrees || rawDoctor.qualifications || '',
    specialty: rawDoctor.specialty || '',
    workplace: rawDoctor.workplace || rawDoctor.designation || '',
    bmdcReg: rawDoctor.bmdcReg || rawDoctor.bmdc_reg || rawDoctor.bmdc_reg_no || '',
    phone: resolvedDoctorPhone || rawDoctor.phone || '',
    chamberName: selectedChamber?.chamberName || rawDoctor.chamberName || rawDoctor.chamber_name || '',
    chamberAddress: selectedChamber?.chamberAddress || rawDoctor.chamberAddress || rawDoctor.chamber_address || rawDoctor.address || '',
    // Real chamber time only: stale seeded defaults ("প্রতিদিন …
    // (শুক্রবার বন্ধ)") are dropped by cleanVisitingHoursText, so the
    // header and date cards never show an invented/wrong schedule.
    visitingHours: cleanVisitingHoursText(
      selectedChamber?.visitingHours || rawDoctor.visitingHours || rawDoctor.visiting_hours || '',
      (selectedChamber && selectedChamber.visitingDays.length > 0)
        ? selectedChamber.visitingDays
        : normalizeVisitingDays(rawDoctor.visitingDays || rawDoctor.visiting_days || [])
    ),
    visitingDays: (selectedChamber && selectedChamber.visitingDays.length > 0)
      ? selectedChamber.visitingDays
      : normalizeVisitingDays(rawDoctor.visitingDays || rawDoctor.visiting_days || []),
    serialPhone: rawDoctor.serialPhone || rawDoctor.appointmentPhone || rawDoctor.chamberPhone || rawDoctor.serial_phone || rawDoctor.appointment_phone || '',
    emergencyNote: rawDoctor.emergencyNote || rawDoctor.emergency_note || '',
    show_qr: rawDoctor.show_qr !== undefined ? rawDoctor.show_qr : true,
    has_watermark: true,
    plan: rawDoctor.plan || 'enterprise'
  };

  // Bookable dates for the selected chamber: today (if it is a chamber
  // day) + the next chamber day; if today is not a chamber day, the next
  // chamber day + the one after. The patient picks one of the two cards.
  // Switching chamber re-derives the options from that chamber's days,
  // and a stale selection from another chamber falls back to option 1.
  const chamberDateOptions = getChamberDateOptions(doctor.visitingDays);
  const selectedSlot = chamberDateOptions.find((o) => o.dateStr === selectedDateStr)
    || chamberDateOptions[0]
    || null;
  const visitingDaysLabel = formatVisitingDaysLabelBn(doctor.visitingDays);
  const effectiveAppointmentDate = selectedSlot
    ? selectedSlot.dateStr
    : (apptForm.appointmentDate || todayStr);

  // Submit Online Appointment Booking
  const handleBookOnlineAppointment = async (e) => {
    e.preventDefault();
    setApptError('');

    if (!resolvedDoctorPhone) {
      setApptError('এই প্রেসক্রিপশনে ডাক্তারের আইডি/নম্বর যুক্ত নেই। চেম্বারের নম্বরে সরাসরি কল করুন।');
      return;
    }
    if (!apptForm.patientName.trim()) {
      setApptError('রোগীর নাম লিখুন।');
      return;
    }
    if (!apptForm.age.trim()) {
      setApptError('রোগীর বয়স লিখুন।');
      return;
    }
    if (!apptForm.phone.trim()) {
      setApptError('মোবাইল নম্বর লিখুন।');
      return;
    }

    setApptSubmitting(true);
    try {
      const saved = await saveAppointmentToCloud(resolvedDoctorPhone, {
        patientName: apptForm.patientName.trim(),
        age: apptForm.age.trim(),
        ageUnit: apptForm.ageUnit || 'Y',
        gender: apptForm.gender || 'Male',
        phone: apptForm.phone.trim(),
        appointmentDate: effectiveAppointmentDate,
        bookingSource: 'online',
        chamberId: selectedChamber?.id || '',
        chamberName: doctor.chamberName || '',
        notes: doctor.chamberName ? `Online Booking (${doctor.chamberName})` : 'Online Booking',
        paymentStatus: 'paid',
        // visitFee stays '' until the assistant collects it at the
        // chamber (fee > 0 is the "collected" signal that moves an
        // online booking into the live queue). The chamber's expected
        // fee rides along separately for display.
        visitFee: '',
        chamberFee: selectedChamber?.visitFee || ''
      });
      setBookedToken(saved);
      sendSmsNotification({
        doctorPhone: resolvedDoctorPhone,
        type: 'appointment',
        to: apptForm.phone.trim(),
        vars: {
          patient_name: apptForm.patientName.trim(),
          serial: saved?.serialNo,
          date: selectedSlot
            ? `${effectiveAppointmentDate} (${selectedSlot.dayInfo.fullBn})`
            : effectiveAppointmentDate,
          chamber: doctor.chamberName || ''
        }
      });
    } catch (err) {
      console.error('Online booking error:', err);
      if (err?.code === 'online_appointment_closed') {
        setAppointmentSetting({ enabled: false, notice: err.message || '' });
        setApptError('');
      } else {
        setApptError('সিরিয়াল বুক করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
      }
    } finally {
      setApptSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs px-3 sm:px-4 py-2.5 sm:py-3 no-print">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img src="/logo.png" alt="আমার প্রেসক্রিপশন" className="h-7 sm:h-8 w-auto object-contain shrink-0" />
            <div className="leading-tight truncate">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-900 truncate">
                  {rxId ? (patient.name || 'ডিজিটাল প্রেসক্রিপশন') : doctor.name}
                </span>
                {rxId && (
                  <span className="text-[10px] font-bold bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded-full shrink-0">
                    {patient.rxId || rxId}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-500 truncate">
                {doctor.chamberName || doctor.specialty || 'অনলাইন পেশেন্ট পোর্টাল'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleShare}
              className="p-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              title="শেয়ার করুন"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">শেয়ার</span>
            </button>

            {rxId && activeMode === 'rx' && (
              <button
                type="button"
                onClick={handleDownloadDirectPDF}
                disabled={isGeneratingPdf}
                className="px-3.5 sm:px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs hover:shadow-md cursor-pointer transition-all"
              >
                {isGeneratingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>PDF...</span>
                  </>
                ) : downloadSuccess ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-300" />
                    <span>ডাউনলোড সম্পন্ন!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 2-Option Selector Bar when QR Code of Prescription is Scanned */}
      {rxId && (
        <div className="max-w-4xl mx-auto w-full px-2 sm:px-4 pt-3 sm:pt-5 no-print">
          <div className="bg-white p-2 sm:p-2.5 rounded-2xl shadow-sm border border-slate-200 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveMode('rx')}
              className={`py-3 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer border ${
                activeMode === 'rx'
                  ? 'bg-teal-700 text-white border-teal-800 shadow-md'
                  : 'bg-slate-50 hover:bg-teal-50 text-slate-700 border-slate-200'
              }`}
            >
              <Download className="w-4 h-4 shrink-0" />
              <div className="text-left leading-tight">
                <span className="block">Download Prescription</span>
                <span className={`text-[10px] font-medium ${activeMode === 'rx' ? 'text-teal-100' : 'text-slate-500'}`}>
                  প্রেসক্রিপশন ডাউনলোড
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveMode('appointment')}
              className={`py-3 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer border ${
                activeMode === 'appointment'
                  ? 'bg-indigo-700 text-white border-indigo-800 shadow-md'
                  : 'bg-slate-50 hover:bg-indigo-50 text-slate-700 border-slate-200'
              }`}
            >
              <CalendarPlus className="w-4 h-4 shrink-0" />
              <div className="text-left leading-tight">
                <span className="block">Take Appointment</span>
                <span className={`text-[10px] font-medium ${activeMode === 'appointment' ? 'text-indigo-100' : 'text-slate-500'}`}>
                  অনলাইনে সিরিয়াল নিন
                </span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Main Body */}
      <main className="flex-1 py-3 sm:py-5 px-2 sm:px-4 max-w-4xl mx-auto w-full">
        {activeMode === 'rx' && prescription ? (
          <>
            <div ref={prescriptionContainerRef} className="bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden print:shadow-none print:border-none">
              <PrescriptionPreview
                doctor={doctor}
                patient={patient}
                complaints={prescription.complaints || []}
                pastHistory={prescription.pastHistory || []}
                vitals={prescription.vitals || {}}
                diagnosis={prescription.diagnosis || ''}
                investigations={prescription.investigations || []}
                medicines={prescription.medicines || []}
                adviceList={prescription.adviceList || prescription.advice || []}
                nextVisit={prescription.nextVisit || ''}
                specialNote={prescription.specialNote || ''}
                printSettings={{
                  showHeader: true,
                  headerHeightMm: 45,
                  showFooter: true,
                  footerOverrideShow: prescription.printSettings?.footerOverrideShow,
                  footerHeightMm: prescription.printSettings?.footerHeightMm ?? 25,
                  pageCount: 1,
                  paperSize: prescription.printSettings?.paperSize || 'A4',
                  scale: prescription.printSettings?.scale || 100,
                  format: prescription.format || prescription.printSettings?.format || 'format1',
                  fluidPrint: prescription.printSettings?.fluidPrint === true
                }}
                onPrint={handleDownloadDirectPDF}
                hideToolbar={true}
              />
            </div>

            <div className="text-center py-5 text-xs text-slate-500 no-print space-y-1">
              <div className="flex items-center justify-center gap-1.5 text-teal-800 font-bold">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                <span>Digital Verified & Authenticated Prescription</span>
              </div>
              <p className="text-[11px] text-slate-400">
                এই প্রেসক্রিপশনটি কিউআর কোড স্ক্যান করে ক্লাউড সার্ভার থেকে সরাসরি জেনারেট করা হয়েছে।
              </p>
            </div>
          </>
        ) : (
          /* ===================== TAKE APPOINTMENT (ONLINE SERIAL BOOKING) ===================== */
          <div className="max-w-lg mx-auto space-y-4">
            {/* Doctor & Chamber Profile Header Card */}
            <div className="bg-gradient-to-br from-teal-900 via-slate-900 to-indigo-950 text-white rounded-3xl p-5 sm:p-6 shadow-lg border border-teal-500/20">
              {/* Chamber: one chamber -> static badge as before. More than
                  one chamber -> the patient picks the chamber; the badge
                  name sits under the select control and everything below
                  (address, visiting days, serial) follows the selection. */}
              {chambers.length > 1 ? (
                <div className="mb-2.5">
                  <label htmlFor="booking-chamber-select" className="flex items-center gap-1.5 text-[11px] font-bold text-teal-200 mb-1.5">
                    <Building2 className="w-3.5 h-3.5 text-teal-300" />
                    <span>চেম্বার নির্বাচন করুন (Select Chamber)</span>
                  </label>
                  <select
                    id="booking-chamber-select"
                    value={selectedChamber?.id || ''}
                    onChange={(e) => { chamberManuallyPickedRef.current = true; setSelectedChamberId(e.target.value); }}
                    className="w-full px-3 py-2.5 bg-white/10 border border-white/25 rounded-xl text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-teal-400 cursor-pointer"
                  >
                    {chambers.map((c) => (
                      <option key={c.id} value={c.id} className="text-slate-900">
                        {c.chamberName}{c.chamberAddress ? ` — ${c.chamberAddress}` : ''}{c.visitingDays.length > 0 ? ` (${formatVisitingDaysLabelBn(c.visitingDays)})` : ''}{cleanVisitingHoursText(c.visitingHours, c.visitingDays) ? ` • 🕒 ${cleanVisitingHoursText(c.visitingHours, c.visitingDays)}` : ''}{c.visitFee ? ` • ৳${c.visitFee}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : doctor.chamberName ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-teal-200 text-[11px] font-bold mb-2.5">
                  <Building2 className="w-3.5 h-3.5 text-teal-300" />
                  <span>{doctor.chamberName}</span>
                </div>
              ) : null}
              <h1 className="text-lg sm:text-xl font-black tracking-tight leading-snug">
                {doctor.name}
              </h1>
              {doctor.degrees && (
                <p className="text-xs text-teal-100/90 mt-0.5 font-medium">{doctor.degrees}</p>
              )}
              {doctor.specialty && (
                <p className="text-xs text-amber-300 font-bold mt-1 flex items-center gap-1">
                  <Stethoscope className="w-3.5 h-3.5" />
                  <span>{doctor.specialty}</span>
                </p>
              )}
              {(doctor.chamberAddress || doctor.visitingHours) && (
                <div className="mt-3 pt-3 border-t border-white/10 text-[11px] text-slate-300 space-y-0.5">
                  {doctor.chamberAddress && <p>📍 {doctor.chamberAddress}</p>}
                  {doctor.visitingHours && <p>🕒 {doctor.visitingHours}</p>}
                </div>
              )}
            </div>

            {/* Online appointment closed notice OR confirmed token OR form */}
            {appointmentSetting && !appointmentSetting.enabled ? (
              <div className="bg-white rounded-3xl shadow-md border border-amber-200 p-6 sm:p-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
                  <CalendarX2 className="w-6 h-6" />
                </div>
                <h2 className="text-base font-black text-slate-900">Online Appointment Closed</h2>
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {appointmentClosedNotice(appointmentSetting)}
                </p>
                {doctor.chamberName && (
                  <p className="text-xs font-bold text-slate-500">{doctor.chamberName}</p>
                )}
                {rxId && (
                  <button
                    type="button"
                    onClick={() => setActiveMode('rx')}
                    className="px-4 py-2.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Back to Prescription
                  </button>
                )}
              </div>
            ) : !appointmentSetting ? (
              <div className="bg-white rounded-3xl shadow-md border border-slate-200 p-8 text-center">
                <Loader2 className="w-6 h-6 text-teal-600 animate-spin mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-500">Loading appointment...</p>
              </div>
            ) : bookedToken ? (
              <div className="bg-white rounded-3xl shadow-xl border-2 border-emerald-500 p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                    অ্যাপয়েন্টমেন্ট নিশ্চিত হয়েছে!
                  </span>
                  <h2 className="text-base font-bold text-slate-800 mt-0.5">
                    আপনার অনলাইন সিরিয়াল নম্বর
                  </h2>
                </div>

                <div className="py-4 px-6 bg-emerald-50 border border-emerald-200 rounded-2xl inline-block mx-auto">
                  <span className="block text-[11px] font-bold text-emerald-700 uppercase">Serial No</span>
                  <span className="block text-5xl font-black text-emerald-900 tracking-wider mt-0.5">
                    #{String(bookedToken.serialNo).padStart(3, '0')}
                  </span>
                </div>

                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-xs text-left space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">রোগীর নাম:</span>
                    <span className="font-bold text-slate-900">{bookedToken.patientName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">বয়স:</span>
                    <span className="font-bold text-slate-900">{bookedToken.age} {bookedToken.ageUnit}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">মোবাইল:</span>
                    <span className="font-bold font-mono text-slate-900">{bookedToken.phone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">তারিখ:</span>
                    <span className="font-bold font-mono text-indigo-700">{bookedToken.appointmentDate}{selectedSlot && bookedToken.appointmentDate === selectedSlot.dateStr ? ` (${selectedSlot.dayInfo.fullBn})` : ''}</span>
                  </div>
                  {doctor.chamberName && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 font-semibold shrink-0">চেম্বার:</span>
                      <span className="font-bold text-slate-900 text-right">{doctor.chamberName}</span>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-500">
                  চেম্বারে এসে এই সিরিয়াল নম্বরটি বলুন অথবা স্ক্রিনশট রেখে দিন।
                </p>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBookedToken(null)}
                    className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    আরেকটি সিরিয়াল নিন
                  </button>
                  {rxId && (
                    <button
                      type="button"
                      onClick={() => setActiveMode('rx')}
                      className="flex-1 py-2.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      প্রেসক্রিপশনে ফিরে যান
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-3xl shadow-md border border-slate-200 p-5 sm:p-6">
                <div className="mb-4 pb-3 border-b border-slate-100">
                  <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <CalendarPlus className="w-5 h-5 text-indigo-600" />
                    <span>অনলাইনে সিরিয়াল নিন (Take Appointment)</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    নাম, বয়স ও মোবাইল নম্বর দিয়ে আপনার পছন্দের তারিখে সিরিয়াল বুক করুন
                  </p>
                </div>

                {apptError && (
                  <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{apptError}</span>
                  </div>
                )}

                <form onSubmit={handleBookOnlineAppointment} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                      <span>অ্যাপয়েন্টমেন্ট তারিখ (Date) *</span>
                    </label>
                    {chamberDateOptions.length > 0 ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="অ্যাপয়েন্টমেন্ট তারিখ">
                          {chamberDateOptions.map((slot) => {
                            const isSelected = selectedSlot?.dateStr === slot.dateStr;
                            return (
                              <button
                                key={slot.dateStr}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                onClick={() => setSelectedDateStr(slot.dateStr)}
                                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-indigo-50 border-indigo-600 shadow-sm'
                                    : 'bg-white border-slate-200 hover:border-indigo-300'
                                }`}
                              >
                                <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold mb-1.5 ${
                                  isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                                }`}>
                                  {slot.labelBn}
                                </span>
                                <span className="block text-sm font-black text-indigo-950 font-mono">
                                  {slot.dateStr}
                                </span>
                                <span className="block text-xs font-bold text-indigo-800">
                                  {slot.dayInfo.fullBn} / {slot.dayInfo.fullEn}
                                </span>
                                {doctor.visitingHours && (
                                  <span className="block text-[11px] text-slate-500 font-semibold mt-0.5">
                                    🕒 {doctor.visitingHours}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {visitingDaysLabel && (
                          <p className="text-[11px] text-indigo-900/90 font-semibold">
                            {doctor.chamberName ? `${doctor.chamberName} — ` : ''}রোগী দেখার বার: {visitingDaysLabel}
                            {selectedChamber?.visitFee ? ` • ভিজিট ফি: ৳${selectedChamber.visitFee}` : ''}
                          </p>
                        )}
                        <p className="text-[10.5px] text-slate-600">
                          আজকের চেম্বার অথবা পরবর্তী চেম্বার দিন — যেকোনো একটি তারিখ সিলেক্ট করে সিরিয়াল নিন।
                        </p>
                      </div>
                    ) : (
                      <input
                        type="date"
                        required
                        min={todayStr}
                        value={apptForm.appointmentDate}
                        onChange={(e) => setApptForm({ ...apptForm, appointmentDate: e.target.value })}
                        className="w-full px-3.5 py-2.5 bg-indigo-50/50 border border-indigo-200 rounded-xl text-sm font-bold text-indigo-950 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-teal-600" />
                      <span>রোগীর নাম (Patient Name) *</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={apptForm.patientName}
                      onChange={(e) => setApptForm({ ...apptForm, patientName: e.target.value })}
                      placeholder="রোগীর পূর্ণ নাম লিখুন"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        বয়স (Age) *
                      </label>
                      <div className="flex rounded-xl border border-slate-300 bg-slate-50 overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500 focus-within:bg-white">
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          value={apptForm.age}
                          onChange={(e) => setApptForm({ ...apptForm, age: e.target.value.replace(/[^0-9]/g, '') })}
                          placeholder=""
                          className="w-full px-3 py-2.5 bg-transparent text-sm font-bold text-slate-900 focus:outline-hidden min-w-0"
                        />
                        <select
                          value={apptForm.ageUnit}
                          onChange={(e) => setApptForm({ ...apptForm, ageUnit: e.target.value })}
                          className="bg-slate-100 border-l border-slate-300 px-2 py-2.5 text-xs font-bold text-slate-700 focus:outline-hidden"
                        >
                          <option value="Y">বছর</option>
                          <option value="M">মাস</option>
                          <option value="D">দিন</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        লিঙ্গ (Gender)
                      </label>
                      <select
                        value={apptForm.gender}
                        onChange={(e) => setApptForm({ ...apptForm, gender: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="Male">পুরুষ (Male)</option>
                        <option value="Female">মহিলা (Female)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-teal-600" />
                      <span>মোবাইল নম্বর (Phone Number) *</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      value={apptForm.phone}
                      onChange={(e) => setApptForm({ ...apptForm, phone: e.target.value })}
                      placeholder=""
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={apptSubmitting}
                    className="w-full py-3.5 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white font-black rounded-xl text-sm shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
                  >
                    {apptSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>সিরিয়াল বুক হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <CalendarPlus className="w-4 h-4" />
                        <span>সিরিয়াল নিশ্চিত করুন (Confirm Serial)</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default PublicPrescriptionView;
