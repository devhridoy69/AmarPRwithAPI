import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  getBookingCode,
  buildBookingUrl,
  addDaysIso,
  formatDateDdMmYyyy,
  fetchDoctorFollowUpRecords,
  getFollowupSmsStatus,
  sendBulkFollowupSms,
  triggerAutoFollowupCheck
} from '../lib/smsClient';
import { 
  User, Phone, Calendar, Clock, Hash, Scale, HeartPulse, 
  CheckCircle2, Plus, Search, RefreshCw, Printer, AlertCircle, 
  LogOut, Shield, ChevronRight, Check, X, Sparkles, Building, 
  Share2, ArrowRight, CalendarPlus, ListOrdered, Megaphone,
  Smartphone, Tablet, ExternalLink, Download, Edit3, Globe, Copy, Type, Send, Loader2, MessageSquare
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { 
  verifyAssistantLogin, 
  fetchDoctorInfoForAssistant,
  fetchAppointmentsFromCloud, 
  fetchUpcomingAppointmentsFromCloud,
  saveAppointmentToCloud, 
  updateAppointmentInCloud,
  updateAppointmentStatusInCloud, 
  deleteAppointmentFromCloud, 
  getTodayDateString 
} from '../lib/assistantSync';
import {
  isPendingOnlineBooking,
  planCollectVisit,
  afterCollectAction,
  paidBadgeLabel,
  printOutcome
} from '../lib/collectVisit';

// Assistant portal UI language (EN default, BN optional, persisted)
const ASSISTANT_LANG_KEY = 'amar_rx_assistant_lang';
const ASSISTANT_STRINGS = {
  en: {
    portalTitle: 'Chamber Assistant Portal',
    portalSub: 'Patient Entry & Live Queue System',
    doctorMobile: 'Doctor\'s Mobile Number *',
    assistantPin: 'Assistant PIN Code *',
    yourNameOpt: 'Your Name (Optional)',
    verifying: 'Verifying...',
    enterChamber: 'Enter Chamber (Login)',
    doctorLogin: '← Doctor Login',
    assistantPortal: 'Assistant Portal',
    chamberSerialMgmt: 'Chamber Serial Management',
    assistant: 'Assistant',
    refresh: 'Refresh',
    refreshData: 'Refresh Data',
    doctorMode: 'Doctor Mode',
    logout: 'Logout',
    today: 'Today',
    total: 'Total',
    waiting: 'Waiting',
    inChamber: 'In Chamber',
    completed: 'Completed',
    todaySerial: 'Today\'s Serial',
    advanceOnline: 'Advance & Online Serial',
    followupSms: 'Follow-up SMS',
    adsOffers: 'Ads & Offers',
    newPatientEntry: 'New Patient Entry',
    serial: 'Serial',
    list: 'List',
    patientName: 'Patient Name *',
    patientNamePh: '',
    age: 'Age',
    yrs: 'Yrs',
    mos: 'Mos',
    days: 'Days',
    gender: 'Gender',
    male: 'Male',
    female: 'Female',
    weight: 'Weight',
    bp: 'Blood Pressure (BP)',
    visitFee: 'Visit Fee / Payment',
    paid: 'Paid (৳)',
    free: 'Free',
    freeConsult: '✓ Free Consultation (৳ 0)',
    feePh: '',
    mobileOpt: 'Mobile Number (Optional)',
    problemNote: 'Main Problem / Note (Optional)',
    problemPh: '',
    saving: 'Saving...',
    confirmSerial: 'Confirm Serial (Add to Queue)',
    todayQueueTitle: 'Today\'s Chamber Serial List',
    todayQueueSub: 'The doctor can call patients from this list in one click from the chamber',
    entryUp: '+ Entry ↑',
    searchPh: 'Search name, phone or serial...',
    noSerialToday: 'No serial found for today. Add a new patient from the form.',
    online: 'Online',
    pending: 'Pending',
    pendingTitle: 'Pending (waiting for doctor)',
    prescribing: 'Prescribing',
    prescribingTitle: 'Doctor is prescribing this patient',
    completedBadge: '✓ Completed',
    note: 'Note',
    editPatientTitle: 'Edit patient info',
    printTokenTitle: 'Print serial token',
    cancelSerialTitle: 'Cancel / delete serial',
    apptByDate: 'Total Appointments by Date',
    apptByDateSub: 'Advance patient booking and list for any specific date',
    selectDate: 'Select Date:',
    totalBooking: 'Total Bookings',
    patients: 'patients',
    onlineLinkTitle: 'Patient Online Serial Booking Link & List',
    onlineLinkSub: 'Patients who book a serial by scanning the prescription QR code or opening the link below will automatically be added to that date\'s serial list.',
    linkCopied: 'Link copied!',
    copyOnlineLink: 'Copy Online Serial Link',
    noOnlineBooking: 'There are no online serial bookings right now.',
    collectVisit: 'Collect Visit',
    collectAndPrint: 'Collect & Print',
    visitCollectedPaid: 'Visit collected — PAID',
    alreadyCollected: 'This visit fee is already collected.',
    printPopupBlocked: 'Print popup did not open. Tap Print below.',
    collectSaveFailed: 'Could not save. Check internet and tap Collect & Print again.',
    viewTodaySerial: 'View in today\'s serial',
    viewDateList: 'View in {date} list',
    advanceForm: 'Advance Patient Booking Form',
    apptDate: 'Appointment Date *',
    patientNamePlain: 'Patient Name',
    enterPatientName: 'Enter patient name',
    agePh: '',
    mobile: 'Mobile Number',
    timeSlot: 'Time / Slot (Optional)',
    timePh: '',
    confirmAppt: 'Confirm Appointment ➔',
    bookingListFor: 'Bookings for {date}',
    noBookingOn: 'No bookings on {date}.',
    sponsored: 'Sponsored Partnership & Digital Service',
    adTitle: 'AmarPrescription • Complete Digital Chamber Automation',
    adSub: 'Assistant Queue Management, Instant QR Code Prescription Download, Unlimited Cloud Records, and Premium Branding Solutions for Doctors.',
    helpdesk: 'Helpdesk',
    learnMore: 'Learn More',
    followupTitle: 'Follow-up Patient List & SMS Sending',
    followupSub: 'Select a date or range and send follow-up reminder SMS together (you can SMS tomorrow\'s patients 1 day ahead).',
    refreshTitle: 'Refresh',
    tomorrow: 'Tomorrow (1 day before)',
    todayBtn: 'Today',
    next7: 'Next 7 Days',
    allDates: 'All Dates',
    from: 'From:',
    to: 'To:',
    followupSearchPh: 'Name, phone or Rx ID...',
    selectAll: 'Select All',
    selected: 'Selected:',
    sendFollowupSms: 'Send Follow-up SMS',
    followupLoading: 'Loading follow-up list...',
    noFollowup: 'No follow-up patients found for the selected date.',
    unnamedPatient: 'Unnamed Patient',
    followup: 'Follow-up',
    smsSent: 'SMS Sent ✓',
    noMobile: 'No mobile number',
    consultation: 'Consultation',
    officialAds: 'Official Ads & Support',
    digitalRxAutomation: 'Digital Prescription & Chamber Automation',
    poweredBy: 'Powered by',
    adTagline: 'The fastest prescription and serial software for modern doctors in Bangladesh.',
    smartSerial: 'Smart Serial',
    smartSerialSub: 'When the assistant enters a patient outside, it appears automatically on the doctor\'s screen.',
    qrRx: 'QR Code Prescription',
    qrRxSub: 'Patients can download the original colour prescription by scanning the QR code on their phone.',
    liveCloud: 'Live Cloud Backup',
    liveCloudSub: 'Real-time data sync in moments on any device — laptop, tablet or mobile.',
    emergencyHelpdesk: 'Emergency Helpdesk & Customer Care:',
    editPatientInfo: 'Edit Patient Info',
    updateDetails: 'Update details & payment status',
    mobileShort: 'Mobile',
    weightKg: 'Weight (kg)',
    cancel: 'Cancel',
    saveChanges: 'Save Changes',
    tokenSlip: 'Serial Token Slip (Thermal Receipt)',
    serialNo: 'Serial Number',
    visitFeeShort: 'Visit Fee',
    date: 'Date',
    bookingTime: 'Booking Time',
    receiptFont: 'Receipt Font:',
    back: 'Back',
    print: 'Print',
    download: 'Download',
    printThermalTitle: 'Print on thermal printer (58mm/80mm)',
    downloadTokenTitle: 'Download token',
    gram: 'g',
    kgUnit: 'kg',
    freePlain: 'Free',
    errDoctorMobile: 'Please enter the doctor\'s mobile number.',
    errPin: 'Please enter the Assistant PIN code.',
    errLoginFailed: 'Login failed. Please check the information.',
    errServer: 'Could not connect to the server.',
    errPatientName: 'Patient name is required.',
    serialAdded: 'Serial #{no} added successfully!',
    errSave: 'Save failed. Please try again.',
    confirmDelete: 'Do you want to cancel and delete this serial?',
    patientUpdated: 'Patient info updated successfully!',
    smsSentCount: 'Follow-up SMS sent successfully to {sent} patients!{failed}',
    smsFailedCount: ' ({n} failed)',
    smsNoneSent: 'No SMS could be sent. Check patient mobile numbers and the doctor\'s SMS API settings.',
    smsFailed: 'SMS could not be sent.',
    errNoDoctorProfile: 'No doctor profile found for this phone number.',
    errWrongPin: 'Wrong Assistant PIN! Please get the correct PIN from the doctor.',
    autoSmsOn: 'Auto SMS: ON',
    autoSmsOff: 'Auto SMS: OFF',
  },
  bn: {
    portalTitle: 'চেম্বার সহকারী পোর্টাল',
    portalSub: 'রোগী এন্ট্রি ও লাইভ সিরিয়াল ব্যবস্থা',
    doctorMobile: 'ডাক্তারের মোবাইল নম্বর *',
    assistantPin: 'সহকারী পিন কোড *',
    yourNameOpt: 'আপনার নাম (ঐচ্ছিক)',
    verifying: 'যাচাই করা হচ্ছে...',
    enterChamber: 'চেম্বারে প্রবেশ করুন (লগইন)',
    doctorLogin: '← ডাক্তার লগইন',
    assistantPortal: 'সহকারী পোর্টাল',
    chamberSerialMgmt: 'চেম্বার সিরিয়াল ম্যানেজমেন্ট',
    assistant: 'সহকারী',
    refresh: 'রিফ্রেশ',
    refreshData: 'তথ্য রিফ্রেশ করুন',
    doctorMode: 'ডাক্তার মোড',
    logout: 'লগআউট',
    today: 'আজ',
    total: 'মোট',
    waiting: 'অপেক্ষমান',
    inChamber: 'চেম্বারে',
    completed: 'সম্পন্ন',
    todaySerial: 'আজকের সিরিয়াল',
    advanceOnline: 'অগ্রিম ও অনলাইন সিরিয়াল',
    followupSms: 'ফলো-আপ SMS',
    adsOffers: 'বিজ্ঞাপন ও অফার',
    newPatientEntry: 'নতুন রোগী এন্ট্রি',
    serial: 'সিরিয়াল',
    list: 'তালিকা',
    patientName: 'রোগীর নাম *',
    patientNamePh: '',
    age: 'বয়স',
    yrs: 'বছর',
    mos: 'মাস',
    days: 'দিন',
    gender: 'লিঙ্গ',
    male: 'পুরুষ',
    female: 'মহিলা',
    weight: 'ওজন',
    bp: 'রক্তচাপ (BP)',
    visitFee: 'ভিজিট ফি / পেমেন্ট',
    paid: 'পেইড (৳)',
    free: 'ফ্রি',
    freeConsult: '✓ ফ্রি পরামর্শ (৳ ০)',
    feePh: '',
    mobileOpt: 'মোবাইল নম্বর (ঐচ্ছিক)',
    problemNote: 'প্রধান সমস্যা / নোট (ঐচ্ছিক)',
    problemPh: '',
    saving: 'সংরক্ষণ হচ্ছে...',
    confirmSerial: 'সিরিয়াল নিশ্চিত করুন (তালিকায় যোগ করুন)',
    todayQueueTitle: 'আজকের চেম্বার সিরিয়াল তালিকা',
    todayQueueSub: 'ডাক্তার চেম্বারে বসে এই তালিকা থেকে ১-ক্লিকে রোগী কল করতে পারবেন',
    entryUp: '+ এন্ট্রি ↑',
    searchPh: 'নাম, ফোন বা সিরিয়াল খুঁজুন...',
    noSerialToday: 'আজকের কোনো সিরিয়াল পাওয়া যায়নি। ফর্ম থেকে নতুন রোগী যুক্ত করুন।',
    online: 'অনলাইন',
    pending: 'অপেক্ষমান',
    pendingTitle: 'অপেক্ষমান (ডাক্তারের জন্য অপেক্ষা)',
    prescribing: 'প্রেসক্রিপশন চলছে',
    prescribingTitle: 'ডাক্তার এই রোগীর প্রেসক্রিপশন লিখছেন',
    completedBadge: '✓ সম্পন্ন',
    note: 'নোট',
    editPatientTitle: 'রোগীর তথ্য এডিট করুন',
    printTokenTitle: 'সিরিয়াল টোকেন প্রিন্ট করুন',
    cancelSerialTitle: 'সিরিয়াল বাতিল / ডিলিট',
    apptByDate: 'তারিখ অনুযায়ী মোট অ্যাপয়েন্টমেন্ট',
    apptByDateSub: 'যেকোনো নির্দিষ্ট তারিখের অগ্রিম রোগী বুকিং ও তালিকা',
    selectDate: 'তারিখ নির্বাচন:',
    totalBooking: 'মোট বুকিং',
    patients: 'জন',
    onlineLinkTitle: 'রোগীর অনলাইন সিরিয়াল বুকিং লিংক ও তালিকা',
    onlineLinkSub: 'প্রেসক্রিপশনের QR কোড স্ক্যান করে অথবা নিচের লিংকে ঢুকে রোগীরা যে তারিখে সিরিয়াল নেবে, সেই তারিখে অটোমেটিক আজকের সিরিয়ালে যুক্ত হয়ে যাবে।',
    linkCopied: 'লিংক কপি হয়েছে!',
    copyOnlineLink: 'অনলাইন সিরিয়াল লিংক কপি করুন',
    noOnlineBooking: 'বর্তমানে কোনো অনলাইন সিরিয়াল বুকিং নেই।',
    collectVisit: 'Collect Visit',
    collectAndPrint: 'Collect & Print',
    visitCollectedPaid: 'Visit collected — PAID',
    alreadyCollected: 'This visit fee is already collected.',
    printPopupBlocked: 'Print popup did not open. Tap Print below.',
    collectSaveFailed: 'Could not save. Check internet and tap Collect & Print again.',
    viewTodaySerial: 'আজকের সিরিয়ালে দেখুন',
    viewDateList: '{date} তারিখের তালিকায় দেখুন',
    advanceForm: 'অগ্রিম রোগী বুকিং ফর্ম',
    apptDate: 'অ্যাপয়েন্টমেন্ট তারিখ *',
    patientNamePlain: 'রোগীর নাম',
    enterPatientName: 'রোগীর নাম লিখুন',
    agePh: '',
    mobile: 'মোবাইল নম্বর',
    timeSlot: 'সময় / স্লট (ঐচ্ছিক)',
    timePh: '',
    confirmAppt: 'অ্যাপয়েন্টমেন্ট নিশ্চিত করুন ➔',
    bookingListFor: '{date}-এর বুকিং তালিকা',
    noBookingOn: '{date} তারিখে কোনো বুকিং নেই।',
    sponsored: 'স্পন্সরড পার্টনারশিপ ও ডিজিটাল সার্ভিস',
    adTitle: 'আমার প্রেসক্রিপশন • সম্পূর্ণ ডিজিটাল চেম্বার অটোমেশন',
    adSub: 'সহকারী সিরিয়াল ব্যবস্থাপনা, QR কোড স্ক্যানে তাৎক্ষণিক প্রেসক্রিপশন ডাউনলোড, সীমাহীন ক্লাউড রেকর্ড এবং ডাক্তারদের জন্য প্রিমিয়াম ব্র্যান্ডিং সলিউশন।',
    helpdesk: 'হেল্পডেস্ক',
    learnMore: 'আরও জানুন',
    followupTitle: 'ফলো-আপ রোগীর তালিকা ও SMS পাঠানো',
    followupSub: 'তারিখ বা রেঞ্জ সিলেক্ট করে একসাথে ফলো-আপ রিমাইন্ডার SMS পাঠান (আগামীকালের রোগীদের ১ দিন আগেই SMS দিতে পারবেন)।',
    refreshTitle: 'রিফ্রেশ করুন',
    tomorrow: 'আগামীকাল (১ দিন আগে)',
    todayBtn: 'আজকে',
    next7: 'পরবর্তী ৭ দিন',
    allDates: 'সব তারিখ',
    from: 'থেকে:',
    to: 'পর্যন্ত:',
    followupSearchPh: 'নাম, ফোন বা Rx ID...',
    selectAll: 'সব সিলেক্ট করুন',
    selected: 'সিলেক্টেড:',
    sendFollowupSms: 'ফলো-আপ SMS পাঠান',
    followupLoading: 'ফলো-আপ তালিকা লোড হচ্ছে...',
    noFollowup: 'নির্বাচিত তারিখে কোনো ফলো-আপ রোগী পাওয়া যায়নি।',
    unnamedPatient: 'নামহীন রোগী',
    followup: 'ফলো-আপ',
    smsSent: 'SMS পাঠানো হয়েছে ✓',
    noMobile: 'মোবাইল নম্বর নেই',
    consultation: 'পরামর্শ',
    officialAds: 'অফিশিয়াল বিজ্ঞাপন ও সাপোর্ট',
    digitalRxAutomation: 'ডিজিটাল প্রেসক্রিপশন ও চেম্বার অটোমেশন',
    poweredBy: 'পরিচালনায়',
    adTagline: 'বাংলাদেশের আধুনিক ডাক্তারদের জন্য সবচেয়ে দ্রুতগতির প্রেসক্রিপশন ও সিরিয়াল সফটওয়্যার।',
    smartSerial: 'স্মার্ট সিরিয়াল',
    smartSerialSub: 'বাইরে সহকারী রোগী এন্ট্রি করলেই ডাক্তারের স্ক্রিনে স্বয়ংক্রিয়ভাবে ভেসে উঠবে।',
    qrRx: 'কিউআর কোড প্রেসক্রিপশন',
    qrRxSub: 'রোগী মোবাইলে কিউআর কোড স্ক্যান করলেই অরিজিনাল কালার প্রেসক্রিপশন ডাউনলোড হবে।',
    liveCloud: 'লাইভ ক্লাউড ব্যাকআপ',
    liveCloudSub: 'ল্যাপটপ, ট্যাবলেট বা মোবাইল—যেকোনো ডিভাইসে মুহূর্তের মধ্যে রিয়েল-টাইম ডেটা সিঙ্ক।',
    emergencyHelpdesk: 'জরুরী হেল্পডেস্ক ও কাস্টমার কেয়ার:',
    editPatientInfo: 'রোগীর তথ্য এডিট করুন',
    updateDetails: 'তথ্য ও পেমেন্টের অবস্থা আপডেট করুন',
    mobileShort: 'মোবাইল',
    weightKg: 'ওজন (kg)',
    cancel: 'বাতিল',
    saveChanges: 'পরিবর্তন সংরক্ষণ করুন',
    tokenSlip: 'সিরিয়াল টোকেন স্লিপ (থার্মাল রিসিপ্ট)',
    serialNo: 'সিরিয়াল নম্বর',
    visitFeeShort: 'ভিজিট ফি',
    date: 'তারিখ',
    bookingTime: 'বুকিংয়ের সময়',
    receiptFont: 'রিসিপ্ট ফন্ট:',
    back: 'ফিরে যান',
    print: 'প্রিন্ট',
    download: 'ডাউনলোড',
    printThermalTitle: 'থার্মাল প্রিন্টারে প্রিন্ট করুন (58mm/80mm)',
    downloadTokenTitle: 'টোকেন ডাউনলোড করুন',
    gram: 'গ্রাম',
    kgUnit: 'কেজি',
    freePlain: 'ফ্রি',
    errDoctorMobile: 'ডাক্তারের মোবাইল নম্বর প্রদান করুন।',
    errPin: 'সহকারী পিন (PIN) কোড দিন।',
    errLoginFailed: 'লগইন ব্যর্থ হয়েছে। তথ্য যাচাই করুন।',
    errServer: 'সার্ভারে সংযোগ করা সম্ভব হয়নি।',
    errPatientName: 'রোগীর নাম অবশ্যই লিখুন।',
    serialAdded: 'সিরিয়াল #{no} সফলভাবে যুক্ত হয়েছে!',
    errSave: 'সংরক্ষণ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।',
    confirmDelete: 'আপনি কি এই সিরিয়ালটি বাতিল ও মুছে ফেলতে চান?',
    patientUpdated: 'রোগীর তথ্য সফলভাবে আপডেট হয়েছে!',
    smsSentCount: 'সফলভাবে {sent} জন রোগীর ফোনে ফলো-আপ SMS পাঠানো হয়েছে!{failed}',
    smsFailedCount: ' ({n}টি ব্যর্থ)',
    smsNoneSent: 'কোনো SMS পাঠানো যায়নি। রোগীর মোবাইল নম্বর ও ডাক্তারের SMS API সেটিংস দেখুন।',
    smsFailed: 'SMS পাঠানো সম্ভব হয়নি।',
    errNoDoctorProfile: 'এই ফোন নম্বরে কোনো ডাক্তার প্রোফাইল পাওয়া যায়নি।',
    errWrongPin: 'ভুল সহকারী পিন (PIN)! ডাক্তারের কাছ থেকে সঠিক পিন জেনে নিন।',
    autoSmsOn: 'অটো SMS: চালু',
    autoSmsOff: 'অটো SMS: বন্ধ',
  },
};

const THERMAL_FONT_STORAGE_KEY = 'amar_rx_thermal_font';

const THERMAL_FONT_PRESETS = [
  { id: 'kalpurush', label: 'Kalpurush (Default)', family: "'Kalpurush', 'Tiro Bangla', Arial, Helvetica, sans-serif" },
  { id: 'tiro-bangla', label: 'Tiro Bangla', family: "'Tiro Bangla', 'Hind Siliguri', Arial, Helvetica, sans-serif" },
  { id: 'hind-siliguri', label: 'Hind Siliguri (Clean)', family: "'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif" },
  { id: 'noto-sans-bengali', label: 'Noto Sans Bengali', family: "'Noto Sans Bengali', 'Hind Siliguri', Arial, Helvetica, sans-serif" },
  { id: 'baloo-da-2', label: 'Baloo Da 2 (Bold)', family: "'Baloo Da 2', 'Hind Siliguri', Arial, Helvetica, sans-serif" },
  { id: 'inter-sans', label: 'Inter / Clean Sans', family: "'Inter', 'Hind Siliguri', Arial, Helvetica, sans-serif" },
  { id: 'system-mono', label: 'Thermal Mono (Receipt)', family: "'Courier New', Courier, 'Hind Siliguri', monospace" }
];

// Helper: Convert English digits to Bengali digits
const toBengaliDigits = (val) => {
  if (val === null || val === undefined) return '';
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(val).replace(/[0-9]/g, d => bn[d]);
};

// Helper: Format date to English DD/MM/YYYY
const formatTokenDate = (dateStr) => {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

// Helper: Format timestamp to "19 Nov 2026 01:37 PM" with standard English digits
const formatTokenTime = (timeVal) => {
  try {
    const d = timeVal ? new Date(timeVal) : new Date();
    const day = String(d.getDate()).padStart(2, '0');
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = monthNames[d.getMonth()];
    const year = d.getFullYear();
    let hours = d.getHours();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const hoursStr = String(hours).padStart(2, '0');
    const minutesStr = String(d.getMinutes()).padStart(2, '0');
    return `${day} ${month} ${year} ${hoursStr}:${minutesStr} ${ampm}`;
  } catch {
    return '';
  }
};

// Helper: Generate clean 6-digit PNR code
const getPatientPNR = (patient) => {
  if (!patient) return '0A1A1A';
  if (patient.pnr) return String(patient.pnr).toUpperCase();
  if (patient.rxId) return String(patient.rxId).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
  if (patient.id) {
    const clean = String(patient.id).replace(/[^a-zA-Z0-9]/g, '');
    return clean.slice(-6).toUpperCase();
  }
  return '0A1A1A';
};

export const AssistantPortal = ({ onBackToDoctor = null, initialDoctorPhone = '' }) => {
  const [session, setSession] = useState(() => {
    try {
      const saved = localStorage.getItem('amar_rx_assistant_session');
      const baseSession = saved ? JSON.parse(saved) : null;
      if (baseSession) {
        try {
          const curDoc = JSON.parse(localStorage.getItem('amar_rx_doctor') || '{}');
          if (curDoc) {
            return {
              ...baseSession,
              doctorDegrees: baseSession.doctorDegrees || curDoc.degrees || curDoc.degree || '',
              doctorDesignation: baseSession.doctorDesignation || curDoc.designation || '',
              doctorHospital: baseSession.doctorHospital || curDoc.hospital || '',
              doctorSpecialty: baseSession.doctorSpecialty || curDoc.specialty || '',
              chamberPhone: baseSession.chamberPhone || curDoc.phone || baseSession.doctorPhone || ''
            };
          }
        } catch {}
      }
      return baseSession;
    } catch {
      return null;
    }
  });

  const [lang, setLangState] = useState(() => {
    try { return localStorage.getItem(ASSISTANT_LANG_KEY) === 'bn' ? 'bn' : 'en'; } catch { return 'en'; }
  });
  const setLang = (next) => {
    setLangState(next);
    try { localStorage.setItem(ASSISTANT_LANG_KEY, next); } catch {}
  };
  const t = (key, vars) => {
    let str = (ASSISTANT_STRINGS[lang] && ASSISTANT_STRINGS[lang][key]) || ASSISTANT_STRINGS.en[key] || key;
    if (vars) Object.entries(vars).forEach(([k, v]) => { str = str.split(`{${k}}`).join(String(v)); });
    return str;
  };
  const digits = (v) => (lang === 'bn' ? toBengaliDigits(v) : String(v ?? ''));
  const ageUnitLabel = (unit) => {
    const u = String(unit || 'Y').trim().toUpperCase();
    if (u === 'M' || u === 'MO' || u === 'MOS' || u === 'MONTH' || u === 'MONTHS') return t('mos');
    if (u === 'D' || u === 'DAY' || u === 'DAYS') return t('days');
    return t('yrs');
  };
  const translateAssistantError = (msg) => {
    if (!msg) return '';
    const map = {
      'ডাক্তারের মোবাইল নম্বর দিন।': 'errDoctorMobile',
      'সহকারী পিন (PIN) কোড প্রদান করুন।': 'errPin',
      'এই ফোন নম্বরে কোনো ডাক্তার প্রোফাইল পাওয়া যায়নি।': 'errNoDoctorProfile',
      'ভুল সহকারী পিন (PIN)! ডাক্তারের কাছ থেকে সঠিক পিন জেনে নিন।': 'errWrongPin',
    };
    return map[msg] ? t(map[msg]) : msg;
  };
  const langSwitch = (
    <div className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-full p-0.5 text-[11px] font-bold shrink-0" role="group" aria-label="Language">
      <button type="button" onClick={() => setLang('en')} className={`px-2.5 py-1 rounded-full cursor-pointer ${lang === 'en' ? 'bg-teal-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>English</button>
      <button type="button" onClick={() => setLang('bn')} className={`px-2.5 py-1 rounded-full cursor-pointer ${lang === 'bn' ? 'bg-teal-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>বাংলা</button>
    </div>
  );

  // Login form state
  const [loginPhone, setLoginPhone] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      return p.get('doc') || initialDoctorPhone || '';
    }
    return initialDoctorPhone || '';
  });
  const [loginPin, setLoginPin] = useState('');
  const [assistantName, setAssistantName] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // Portal Navigation Tabs
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'appointments' | 'followups' | 'ad'
  const todayStr = useMemo(() => getTodayDateString(), []);
  const tomorrowStr = useMemo(() => addDaysIso(todayStr, 1), [todayStr]);
  const next7EndStr = useMemo(() => addDaysIso(todayStr, 7), [todayStr]);
  const [selectedApptDate, setSelectedApptDate] = useState(todayStr);

  // Follow-up SMS state (defaults to Tomorrow so assistant can easily send 1-day-before reminders)
  const [followUpRecords, setFollowUpRecords] = useState([]);
  const [loadingFollowUps, setLoadingFollowUps] = useState(false);
  const [followUpFromDate, setFollowUpFromDate] = useState(() => addDaysIso(getTodayDateString(), 1));
  const [followUpToDate, setFollowUpToDate] = useState(() => addDaysIso(getTodayDateString(), 1));
  const [followUpSearch, setFollowUpSearch] = useState('');
  const [selectedFollowUpIds, setSelectedFollowUpIds] = useState([]);
  const [followupSmsStatus, setFollowupSmsStatus] = useState({ configured: false, autoEnabled: false, sendHour: 8, sentKeys: [] });
  const [sendingBulkSms, setSendingBulkSms] = useState(false);
  const [bulkSmsNotice, setBulkSmsNotice] = useState(null);

  // Live Queue & Appointments state
  const [todayQueue, setTodayQueue] = useState([]);
  const [apptList, setApptList] = useState([]);
  const [upcomingOnlineList, setUpcomingOnlineList] = useState([]);
  const [copiedOnlineLink, setCopiedOnlineLink] = useState(false);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [tokenSlipPatient, setTokenSlipPatient] = useState(null);
  // After a Collect Visit: auto-open print, then (today's bookings)
  // move to Today's Serial. Holds { goToTodaySerial } while pending.
  const afterCollectRef = useRef(null);
  const [autoPrintSlip, setAutoPrintSlip] = useState(false);
  // True when the auto print popup was suppressed by the browser —
  // the slip then stays open with a manual Print button.
  const [printPopupBlocked, setPrintPopupBlocked] = useState(false);
  const printEngagedRef = useRef(false);
  const autoPrintAttemptedRef = useRef(null);
  const [thermalFontId, setThermalFontId] = useState(() => {
    try {
      return localStorage.getItem(THERMAL_FONT_STORAGE_KEY) || 'kalpurush';
    } catch {
      return 'kalpurush';
    }
  });

  const handleThermalFontChange = (nextId) => {
    setThermalFontId(nextId);
    try {
      localStorage.setItem(THERMAL_FONT_STORAGE_KEY, nextId);
    } catch {
      // Ignore storage quota errors
    }
  };

  const thermalFontFamily = useMemo(() => {
    const matched = THERMAL_FONT_PRESETS.find((f) => f.id === thermalFontId);
    return matched ? matched.family : THERMAL_FONT_PRESETS[0].family;
  }, [thermalFontId]);

  // New Patient Form state
  const [patientForm, setPatientForm] = useState({
    name: '',
    age: '',
    ageUnit: 'Y',
    gender: 'Male',
    phone: '',
    weight: '',
    weightUnit: 'kg',
    bp: '',
    paymentStatus: 'paid',
    visitFee: '',
    notes: '',
    appointmentDate: todayStr,
    appointmentTime: ''
  });
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successToast, setSuccessToast] = useState('');
  const [editingPatient, setEditingPatient] = useState(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Auto-calculated next serial number for today
  const nextSerial = useMemo(() => {
    if (todayQueue.length === 0) return 1;
    const max = todayQueue.reduce((m, item) => Math.max(m, Number(item.serialNo) || 0), 0);
    return max + 1;
  }, [todayQueue]);

  // Load appointments (Today's normal serial queue + selected date + all upcoming online bookings).
  // Background polls (options.poll) use the server cache/hash fast path,
  // skip the loading spinner, and only re-render on real change.
  // The 15s poll includes the upcoming scan; includeUpcoming=false can
  // skip it, and every action refreshes the advance list immediately.
  const queueJsonRef = useRef({});
  const loadQueueData = async (phone, dateStr, options = {}) => {
    if (!phone) return;
    if (!options.poll) setLoadingQueue(true);
    try {
      const fetchOpts = options.poll ? { poll: true } : {};
      const [todayList, selectedList, allUpcoming] = await Promise.all([
        fetchAppointmentsFromCloud(phone, todayStr, fetchOpts),
        dateStr === todayStr ? Promise.resolve(null) : fetchAppointmentsFromCloud(phone, dateStr, fetchOpts),
        options.includeUpcoming === false
          ? Promise.resolve(null)
          : fetchUpcomingAppointmentsFromCloud(phone, fetchOpts)
      ]);
      const setIfChanged = (key, value, setter) => {
        const json = JSON.stringify(value);
        if (queueJsonRef.current[key] === json) return;
        queueJsonRef.current[key] = json;
        setter(value);
      };
      setIfChanged('today', todayList, setTodayQueue);
      setIfChanged('appt', dateStr === todayStr ? todayList : (selectedList || []), setApptList);
      if (allUpcoming !== null) {
        const onlineOnly = (allUpcoming || []).filter(
          item => item.bookingSource === 'online' || String(item.notes || '').toLowerCase().includes('online')
        );
        setIfChanged('upcoming', onlineOnly, setUpcomingOnlineList);
      }
    } catch (e) {
    } finally {
      if (!options.poll) setLoadingQueue(false);
    }
  };

  const loadFollowUpData = async (phone) => {
    if (!phone) return;
    setLoadingFollowUps(true);
    try {
      const [records, status] = await Promise.all([
        fetchDoctorFollowUpRecords(phone),
        getFollowupSmsStatus(phone).catch(() => null)
      ]);
      setFollowUpRecords(Array.isArray(records) ? records : []);
      if (status) setFollowupSmsStatus(status);
    } catch {
    } finally {
      setLoadingFollowUps(false);
    }
  };

  // Login Handler
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    if (!loginPhone.trim()) {
      setLoginError(t('errDoctorMobile'));
      return;
    }
    if (!loginPin.trim()) {
      setLoginError(t('errPin'));
      return;
    }

    setLoginLoading(true);
    try {
      const res = await verifyAssistantLogin(loginPhone, loginPin);
      if (res.success && res.doctor) {
        const newSession = {
          doctorPhone: res.doctor.phone,
          doctorName: res.doctor.name,
          doctorDegrees: res.doctor.degrees || '',
          doctorDesignation: res.doctor.designation || '',
          doctorHospital: res.doctor.hospital || '',
          doctorSpecialty: res.doctor.specialty || '',
          chamberName: res.doctor.chamberName || '',
          chamberAddress: res.doctor.chamberAddress || '',
          chamberPhone: res.doctor.chamberPhone || res.doctor.phone || '',
          assistantName: assistantName.trim() || t('assistant'),
          loginAt: Date.now()
        };
        setSession(newSession);
        try {
          localStorage.setItem('amar_rx_assistant_session', JSON.stringify(newSession));
        } catch {}
        loadQueueData(newSession.doctorPhone, todayStr);
      } else {
        setLoginError(translateAssistantError(res.error) || t('errLoginFailed'));
      }
    } catch (err) {
      setLoginError(t('errServer'));
    } finally {
      setLoginLoading(false);
    }
  };

  // Logout Handler
  const handleLogout = () => {
    setSession(null);
    try {
      localStorage.removeItem('amar_rx_assistant_session');
    } catch {}
  };

  // Auto-fetch and background poll for live multi-device sync:
  // queue every 5s (smart cache/hash), upcoming every 15s,
  // doctor details every 60s (they rarely change).
  useEffect(() => {
    if (!session?.doctorPhone) return;

    const syncDoctorDetails = () => {
      fetchDoctorInfoForAssistant(session.doctorPhone).then((latestDoc) => {
        if (!latestDoc) return;
        setSession((prev) => {
          if (!prev) return prev;
          const updated = {
            ...prev,
            doctorName: latestDoc.name || prev.doctorName,
            doctorDegrees: latestDoc.degrees ?? prev.doctorDegrees,
            doctorDesignation: latestDoc.designation ?? prev.doctorDesignation,
            doctorHospital: latestDoc.hospital ?? prev.doctorHospital,
            doctorSpecialty: latestDoc.specialty ?? prev.doctorSpecialty,
            chamberName: latestDoc.chamberName ?? prev.chamberName,
            chamberAddress: latestDoc.chamberAddress ?? prev.chamberAddress,
            chamberPhone: latestDoc.chamberPhone || prev.chamberPhone
          };
          try {
            localStorage.setItem('amar_rx_assistant_session', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      });
    };

    syncDoctorDetails();
    loadQueueData(session.doctorPhone, activeTab === 'appointments' ? selectedApptDate : todayStr);
    loadFollowUpData(session.doctorPhone);
    triggerAutoFollowupCheck(session.doctorPhone);

    // 15s smart queue poll (upcoming scan rides each poll, keeping
    // its 15s cadence), paused while the tab is hidden; returning
    // to the tab or a queue event refreshes fresh immediately.
    const pollNow = () => {
      loadQueueData(
        session.doctorPhone,
        activeTab === 'appointments' ? selectedApptDate : todayStr,
        { poll: true, includeUpcoming: true }
      );
    };
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') pollNow();
    }, 15000);
    const doctorInterval = setInterval(() => {
      if (document.visibilityState === 'visible') syncDoctorDetails();
    }, 60000);
    const handleVisiblePoll = () => {
      if (document.visibilityState === 'visible') {
        loadQueueData(session.doctorPhone, activeTab === 'appointments' ? selectedApptDate : todayStr);
      }
    };
    document.addEventListener('visibilitychange', handleVisiblePoll);

    const autoSmsInterval = setInterval(() => {
      triggerAutoFollowupCheck(session.doctorPhone);
    }, 15 * 60 * 1000);

    const handleQueueEvent = (e) => {
      if (e.detail && e.detail.doctorPhone === session.doctorPhone) {
        loadQueueData(session.doctorPhone, activeTab === 'appointments' ? selectedApptDate : todayStr);
      }
    };
    window.addEventListener('amar_rx_queue_updated', handleQueueEvent);

    return () => {
      clearInterval(interval);
      clearInterval(doctorInterval);
      clearInterval(autoSmsInterval);
      window.removeEventListener('amar_rx_queue_updated', handleQueueEvent);
      document.removeEventListener('visibilitychange', handleVisiblePoll);
    };
  }, [session?.doctorPhone, activeTab, selectedApptDate, todayStr]);

  // Handle Add New Patient
  const handleAddPatient = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!patientForm.name.trim()) {
      setFormError(t('errPatientName'));
      return;
    }

    setIsSubmitting(true);
    try {
      const targetDate = activeTab === 'appointments' ? selectedApptDate : todayStr;
      const newRecord = await saveAppointmentToCloud(session.doctorPhone, {
        patientName: patientForm.name.trim(),
        age: patientForm.age.trim(),
        ageUnit: patientForm.ageUnit,
        gender: patientForm.gender,
        phone: patientForm.phone.trim(),
        weight: patientForm.weight.trim(),
        weightUnit: patientForm.weightUnit,
        bp: patientForm.bp.trim(),
        paymentStatus: patientForm.paymentStatus || 'paid',
        visitFee: patientForm.paymentStatus === 'free' ? '0' : String(patientForm.visitFee || '').trim(),
        notes: patientForm.notes.trim(),
        appointmentDate: targetDate,
        appointmentTime: patientForm.appointmentTime
      });

      // Sync latest switched chamber & doctor info right before showing token slip
      try {
        const latestDoc = await fetchDoctorInfoForAssistant(session.doctorPhone);
        if (latestDoc) {
          setSession((prev) => {
            if (!prev) return prev;
            const updated = {
              ...prev,
              doctorName: latestDoc.name || prev.doctorName,
              doctorDegrees: latestDoc.degrees ?? prev.doctorDegrees,
              doctorDesignation: latestDoc.designation ?? prev.doctorDesignation,
              doctorHospital: latestDoc.hospital ?? prev.doctorHospital,
              doctorSpecialty: latestDoc.specialty ?? prev.doctorSpecialty,
              chamberName: latestDoc.chamberName ?? prev.chamberName,
              chamberAddress: latestDoc.chamberAddress ?? prev.chamberAddress,
              chamberPhone: latestDoc.chamberPhone || prev.chamberPhone
            };
            try {
              localStorage.setItem('amar_rx_assistant_session', JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      } catch {}

      // Show toast
      setSuccessToast(t('serialAdded', { no: newRecord.serialNo }));
      setTimeout(() => setSuccessToast(''), 4000);

      // Offer token slip print
      setTokenSlipPatient(newRecord);

      // Reset form
      setPatientForm({
        name: '',
        age: '',
        ageUnit: 'Y',
        gender: 'Male',
        phone: '',
        weight: '',
        weightUnit: 'kg',
        bp: '',
        paymentStatus: 'paid',
        visitFee: '',
        notes: '',
        appointmentDate: targetDate,
        appointmentTime: ''
      });

      loadQueueData(session.doctorPhone, targetDate);
    } catch (err) {
      setFormError(t('errSave'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Status Change (waiting -> in_consultation -> completed -> cancelled)
  const handleStatusChange = async (id, newStatus) => {
    const targetDate = activeTab === 'appointments' ? selectedApptDate : todayStr;
    await updateAppointmentStatusInCloud(id, newStatus, session.doctorPhone, targetDate);
    loadQueueData(session.doctorPhone, targetDate);
  };

  // Delete Patient from queue
  const handleDelete = async (id) => {
    if (!window.confirm(t('confirmDelete'))) return;
    const targetDate = activeTab === 'appointments' ? selectedApptDate : todayStr;
    await deleteAppointmentFromCloud(id, session.doctorPhone, targetDate);
    loadQueueData(session.doctorPhone, targetDate);
  };

  // Close the token slip; after a Collect Visit this also moves to
  // Today's Serial when the booking is for today.
  const closeTokenSlip = () => {
    setTokenSlipPatient(null);
    setAutoPrintSlip(false);
    setPrintPopupBlocked(false);
    printEngagedRef.current = false;
    autoPrintAttemptedRef.current = null;
    const pending = afterCollectRef.current;
    afterCollectRef.current = null;
    if (pending?.goToTodaySerial) {
      setActiveTab('queue');
      loadQueueData(session.doctorPhone, todayStr);
    }
  };

  // Auto-open the print dialog right after a Collect Visit, and move
  // on when the dialog closes (printed or cancelled — the visit fee
  // stays collected either way).
  useEffect(() => {
    if (!tokenSlipPatient || !autoPrintSlip) return;
    let fallbackTimer = null;
    const onBeforePrint = () => { printEngagedRef.current = true; };
    const onAfterPrint = () => {
      // A suppressed print popup can still fire afterprint. Only a
      // real dialog (beforeprint fired) closes the slip and moves to
      // Today's Serial; otherwise keep the slip open for manual Print.
      if (printOutcome({ beforePrintFired: printEngagedRef.current }) === 'close-slip') {
        closeTokenSlip();
      } else {
        setPrintPopupBlocked(true);
      }
    };
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);

    // Auto-open print once per collected slip, after the slip is
    // actually rendered (double rAF), not on a blind timer.
    const attemptKey = `${tokenSlipPatient.id || ''}:${tokenSlipPatient.serialNo || ''}:${tokenSlipPatient.visitFee || ''}`;
    if (autoPrintAttemptedRef.current !== attemptKey) {
      autoPrintAttemptedRef.current = attemptKey;
      printEngagedRef.current = false;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!document.getElementById('thermal-printable-token')) {
          setPrintPopupBlocked(true);
          return;
        }
        // If neither beforeprint nor afterprint engages (print
        // silently ignored), surface the manual Print button. On
        // desktop window.print() blocks, so this timer cannot fire
        // while a real dialog is open.
        fallbackTimer = setTimeout(() => {
          if (!printEngagedRef.current) setPrintPopupBlocked(true);
        }, 1500);
        try {
          window.print();
        } catch {
          setPrintPopupBlocked(true);
        }
      }));
    }
    return () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenSlipPatient, autoPrintSlip]);

  // Save edited patient details. When opened via Collect Visit on an
  // online booking, saving collects the visit fee (marks PAID), then
  // auto-opens the token slip print option; after printing, today's
  // bookings land in Today's Serial.
  const handleSaveEditPatient = async (e) => {
    e.preventDefault();
    if (!editingPatient || !editingPatient.patientName?.trim() || isSavingEdit) return;

    const isCollect = Boolean(editingPatient._collectOnline);
    let paymentPatch = {
      paymentStatus: editingPatient.paymentStatus || 'paid',
      visitFee: editingPatient.paymentStatus === 'free' ? '0' : String(editingPatient.visitFee || '').trim()
    };
    if (isCollect) {
      // Double-collect guard: re-check the freshest list copy.
      const fresh = [...upcomingOnlineList, ...todayQueue, ...apptList]
        .find((item) => item.id === editingPatient.id) || editingPatient;
      const plan = planCollectVisit(fresh, paymentPatch);
      if (!plan.ok) {
        setSuccessToast(plan.alreadyCollected ? t('alreadyCollected') : plan.error);
        setTimeout(() => setSuccessToast(''), 3500);
        if (plan.alreadyCollected) setEditingPatient(null);
        return;
      }
      paymentPatch = plan.patch;
    }

    setIsSavingEdit(true);
    try {
      const targetDate = editingPatient.appointmentDate || (activeTab === 'appointments' ? selectedApptDate : todayStr);
      const updatedFields = {
        patientName: editingPatient.patientName.trim(),
        age: String(editingPatient.age || '').trim(),
        ageUnit: editingPatient.ageUnit || 'Y',
        gender: editingPatient.gender || 'Male',
        phone: String(editingPatient.phone || '').trim(),
        weight: String(editingPatient.weight || '').trim(),
        bp: String(editingPatient.bp || '').trim(),
        paymentStatus: paymentPatch.paymentStatus,
        visitFee: paymentPatch.visitFee,
        notes: String(editingPatient.notes || '').trim()
      };
      await updateAppointmentInCloud(editingPatient.id, updatedFields, session.doctorPhone, targetDate);
      const collectedPatient = { ...editingPatient, ...updatedFields };
      delete collectedPatient._collectOnline;
      setEditingPatient(null);

      if (isCollect) {
        // Show PAID immediately in every list (collection counts the
        // recorded fee once — see Dashboard collection matching).
        const markPaid = (list) => list.map((item) =>
          item.id === collectedPatient.id ? { ...item, ...paymentPatch } : item
        );
        setUpcomingOnlineList(markPaid);
        setTodayQueue(markPaid);
        setApptList(markPaid);
        setSuccessToast(`${t('visitCollectedPaid')}${paymentPatch.paymentStatus === 'paid' ? ` ৳${paymentPatch.visitFee}` : ''}`);
        setTimeout(() => setSuccessToast(''), 4000);
        const action = afterCollectAction(collectedPatient, todayStr);
        afterCollectRef.current = action;
        setTokenSlipPatient(collectedPatient);
        setAutoPrintSlip(action.showPrintSlip);
        loadQueueData(session.doctorPhone, targetDate);
      } else {
        setSuccessToast(t('patientUpdated'));
        setTimeout(() => setSuccessToast(''), 3500);
        loadQueueData(session.doctorPhone, targetDate);
      }
    } catch {
      // Keep the collect form open so it can be retried; do not show
      // a PAID slip for a fee that was not saved.
      setSuccessToast(t('collectSaveFailed'));
      setTimeout(() => setSuccessToast(''), 4500);
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Print Token Slip
  const handlePrintSlip = () => {
    window.print();
  };

  // Filtered Queue list
  // Online bookings stay in the Advance/Online tab until the visit fee is collected
  const isPendingOnline = (item) => isPendingOnlineBooking(item);
  const queueList = useMemo(() => todayQueue.filter(i => !isPendingOnline(i)), [todayQueue]);
  const currentList = activeTab === 'appointments' ? apptList : queueList;
  const filteredList = useMemo(() => {
    if (!searchTerm.trim()) return currentList;
    const q = searchTerm.toLowerCase();
    return currentList.filter(item => 
      (item.patientName || '').toLowerCase().includes(q) ||
      (item.phone || '').includes(q) ||
      String(item.serialNo).includes(q)
    );
  }, [currentList, searchTerm]);

  // Statistics
  const stats = useMemo(() => {
    const total = queueList.length;
    const waiting = queueList.filter(i => i.status === 'waiting').length;
    const inChamber = queueList.filter(i => i.status === 'in_consultation').length;
    const completed = queueList.filter(i => i.status === 'completed').length;
    return { total, waiting, inChamber, completed };
  }, [queueList]);

  const tomorrowFollowUpCount = useMemo(
    () => followUpRecords.filter((r) => !r.isFollowUpDone && r.dueDate === tomorrowStr).length,
    [followUpRecords, tomorrowStr]
  );

  const filteredFollowUps = useMemo(() => {
    const q = followUpSearch.trim().toLowerCase();
    return followUpRecords.filter((item) => {
      if (item.isFollowUpDone) return false;
      if (followUpFromDate || followUpToDate) {
        if (!item.dueDate) return false;
        if (followUpFromDate && item.dueDate < followUpFromDate) return false;
        if (followUpToDate && item.dueDate > followUpToDate) return false;
      }
      if (q) {
        const name = (item.patient?.name || '').toLowerCase();
        const phone = (item.patient?.phone || '').toLowerCase();
        const rxId = (item.patient?.rxId || item.rxId || '').toLowerCase();
        if (!name.includes(q) && !phone.includes(q) && !rxId.includes(q)) return false;
      }
      return true;
    });
  }, [followUpRecords, followUpFromDate, followUpToDate, followUpSearch]);

  const selectableFollowUps = useMemo(
    () => filteredFollowUps.filter((i) => String(i.patient?.phone || '').trim()),
    [filteredFollowUps]
  );

  const handleSendBulkFollowupSms = async () => {
    if (!session?.doctorPhone || selectedFollowUpIds.length === 0) return;
    const targets = selectableFollowUps.filter((i) => selectedFollowUpIds.includes(i.id));
    if (targets.length === 0) return;

    setSendingBulkSms(true);
    setBulkSmsNotice(null);
    try {
      const res = await sendBulkFollowupSms({
        doctorPhone: session.doctorPhone,
        items: targets.map((item) => ({
          id: item.id,
          rxId: item.patient?.rxId || item.rxId || '',
          patientName: item.patient?.name || '',
          phone: item.patient?.phone || '',
          dueDate: item.dueDate || '',
          nextVisit: item.nextVisit || '',
          chamber: session.chamberName || ''
        }))
      });
      if (Array.isArray(res.sentKeys)) {
        setFollowupSmsStatus((prev) => ({ ...prev, sentKeys: res.sentKeys }));
      }
      setBulkSmsNotice({
        type: res.sent > 0 ? 'ok' : 'error',
        text:
          res.sent > 0
            ? t('smsSentCount', { sent: res.sent, failed: res.failed ? t('smsFailedCount', { n: res.failed }) : '' })
            : t('smsNoneSent')
      });
      if (res.sent > 0) setSelectedFollowUpIds([]);
    } catch (err) {
      setBulkSmsNotice({
        type: 'error',
        text: err.message || t('smsFailed')
      });
    } finally {
      setSendingBulkSms(false);
    }
  };

  // ==========================================
  // RENDER: Assistant Login Screen
  // ==========================================
  if (!session) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 flex items-center justify-center p-3 sm:p-6 text-slate-100">
        <div className="w-full max-w-md bg-white/95 backdrop-blur-xl text-slate-900 rounded-3xl shadow-2xl border border-white/20 p-6 sm:p-8">
          
          <div className="flex justify-end mb-2">{langSwitch}</div>
          {/* Logo & Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center p-2.5 bg-teal-50 border border-teal-200/80 rounded-2xl mb-3 shadow-xs">
              <img src="/logo.png" alt="Amar Prescription" className="h-10 w-auto object-contain" />
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {t('portalTitle')}
            </h1>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              {t('portalSub')}
            </p>
          </div>

          {loginError && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4 text-left">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('doctorMobile')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="tel"
                  value={loginPhone}
                  onChange={e => setLoginPhone(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                  required
                />
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('assistantPin')}
              </label>
              <div className="relative">
                <input
                  type="password"
                  inputMode="numeric"
                  value={loginPin}
                  onChange={e => setLoginPin(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 tracking-widest focus:bg-white focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                  required
                />
                <Shield className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('yourNameOpt')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={assistantName}
                  onChange={e => setAssistantName(e.target.value)}
                  className="w-full pl-10 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none"
                />
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-bold rounded-xl text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loginLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{t('verifying')}</span>
                </>
              ) : (
                <>
                  <span>{t('enterChamber')}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Footer Back Link */}
          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            {onBackToDoctor && (
              <button
                type="button"
                onClick={onBackToDoctor}
                className="text-teal-700 hover:text-teal-900 font-semibold cursor-pointer underline"
              >
                {t('doctorLogin')}
              </button>
            )}
            <span className="text-[11px] font-mono text-slate-400">v2.5 • Ayan Tech</span>
          </div>

        </div>
      </div>
    );
  }

  // ==========================================
  // RENDER: Logged-in Assistant Portal (Tablet & Mobile Optimized)
  // ==========================================
  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col font-sans">
      
      {/* SUCCESS TOAST */}
      {successToast && (
        <div className="fixed top-4 right-4 z-50 bg-emerald-700 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-top-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          <span>{successToast}</span>
        </div>
      )}

      {/* TOP HEADER: Doctor & Chamber Info + Live Clock */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs px-3 sm:px-6 py-2.5 sm:py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          
          {/* Doctor Title */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              Rx
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight leading-tight">
                  {session.doctorName}
                </h1>
                <span className="hidden sm:inline-block text-[10px] bg-teal-100 text-teal-800 font-bold px-2 py-0.5 rounded-full">
                  {t('assistantPortal')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate max-w-[200px] sm:max-w-md">
                {session.chamberName || t('chamberSerialMgmt')} • {t('assistant')}: <span className="font-semibold text-slate-700">{['সহকারী','Assistant'].includes(session.assistantName) ? t('assistant') : session.assistantName}</span>
              </p>
            </div>
          </div>

          {/* Action pills & Logout */}
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {langSwitch}
            <button
              type="button"
              onClick={() => loadQueueData(session.doctorPhone, activeTab === 'appointments' ? selectedApptDate : todayStr)}
              className="p-2 text-slate-600 hover:text-teal-700 hover:bg-slate-100 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200"
              title={t('refreshData')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingQueue ? 'animate-spin text-teal-600' : ''}`} />
              <span className="hidden sm:inline">{t('refresh')}</span>
            </button>

            {onBackToDoctor && (
              <button
                type="button"
                onClick={onBackToDoctor}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                {t('doctorMode')}
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-bold transition-colors cursor-pointer border border-rose-100"
              title={t('logout')}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

        </div>

        {/* Realtime Live Counter Bar */}
        <div className="max-w-7xl mx-auto mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs overflow-x-auto gap-2">
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {t('today')}: {todayStr}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0 font-bold text-[11px]">
            <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-lg">
              {t('total')}: {stats.total}
            </span>
            <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
              {t('waiting')}: {stats.waiting}
            </span>
            <span className="px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded-lg">
              {t('inChamber')}: {stats.inChamber}
            </span>
            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg">
              {t('completed')}: {stats.completed}
            </span>
          </div>
        </div>
      </header>

      {/* PORTAL NAVIGATION TABS (Horizontally scrollable on narrow phones, full on tablets) */}
      <div className="bg-white border-b border-slate-200 px-2 sm:px-6 sticky top-[88px] sm:top-[102px] z-20">
        <div className="max-w-7xl mx-auto flex items-center gap-1 sm:gap-2 overflow-x-auto whitespace-nowrap scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeTab === 'queue'
                ? 'border-teal-600 text-teal-800 bg-teal-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListOrdered className="w-4 h-4 text-teal-600" />
            <span>{t('todaySerial')} ({todayQueue.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('appointments')}
            className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeTab === 'appointments'
                ? 'border-teal-600 text-teal-800 bg-teal-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarPlus className="w-4 h-4 text-indigo-600" />
            <span>{t('advanceOnline')}</span>
            {upcomingOnlineList.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                🌐 {upcomingOnlineList.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('followups');
              loadFollowUpData(session.doctorPhone);
            }}
            className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeTab === 'followups'
                ? 'border-teal-600 text-teal-800 bg-teal-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-teal-600" />
            <span>{t('followupSms')}</span>
            {tomorrowFollowUpCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-teal-700 text-white text-[10px] font-bold">
                {tomorrowFollowUpCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ad')}
            className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeTab === 'ad'
                ? 'border-amber-500 text-amber-900 bg-amber-50/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Megaphone className="w-4 h-4 text-amber-600" />
            <span>{t('adsOffers')}</span>
            <span className="text-[9px] bg-amber-400 text-slate-950 px-1 py-0.2 rounded font-black">AD</span>
          </button>
        </div>
      </div>

      {/* MAIN BODY: Responsive 2-column on Tablet (md+) & Desktop, stacked with quick jump on Mobile */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-2.5 sm:p-4 md:p-5">
        
        {/* ========================================================
            TAB 1: TODAY'S LIVE QUEUE & PATIENT ENTRY
            ======================================================== */}
        {activeTab === 'queue' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-4 items-start">
            
            {/* LEFT COLUMN: Fast Patient Entry Form (Optimized for Android Phone & Tablet touch) */}
            <div id="assistant-entry-card" className="md:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-3.5 sm:p-5">
              
              <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2.5 gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0">
                    +{nextSerial}
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 leading-tight">
                      {t('newPatientEntry')}
                    </h2>
                    <span className="text-[10px] text-slate-500">
                      {t('serial')}: <span className="font-bold text-teal-700">#{nextSerial}</span> • {t('today')}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => document.getElementById('assistant-queue-card')?.scrollIntoView({ behavior: 'smooth' })}
                  className="md:hidden text-[11px] bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer shrink-0"
                >
                  {t('list')} ({queueList.length}) ↓
                </button>
              </div>

              {formError && (
                <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleAddPatient} className="space-y-3">
                {/* Patient Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t('patientName')}
                  </label>
                  <input
                    type="text"
                    value={patientForm.name}
                    onChange={e => setPatientForm({ ...patientForm, name: e.target.value })}
                    placeholder={t('patientNamePh')}
                    className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:ring-2 focus:ring-teal-500 outline-none"
                    autoFocus
                    required
                  />
                </div>

                {/* Age & Gender Row */}
                <div className="grid grid-cols-12 gap-2">
                  {/* Age */}
                  <div className="col-span-6">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t('age')}
                    </label>
                    <div className="flex rounded-xl border border-slate-300 bg-slate-50 overflow-hidden focus-within:ring-2 focus-within:ring-teal-500">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={patientForm.age}
                        onChange={e => setPatientForm({ ...patientForm, age: e.target.value })}
                        placeholder=""
                        className="w-full px-2.5 py-2 text-center text-sm font-bold text-slate-900 bg-transparent outline-none"
                      />
                      <select
                        value={patientForm.ageUnit}
                        onChange={e => setPatientForm({ ...patientForm, ageUnit: e.target.value })}
                        className="bg-slate-200/80 px-2 text-xs font-bold text-slate-700 outline-none cursor-pointer"
                      >
                        <option value="Y">{t('yrs')}</option>
                        <option value="M">{t('mos')}</option>
                        <option value="D">{t('days')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Gender Big 1-tap buttons */}
                  <div className="col-span-6">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t('gender')}
                    </label>
                    <div className="grid grid-cols-2 gap-1 h-[42px] p-0.5 bg-slate-100 rounded-xl border border-slate-300">
                      <button
                        type="button"
                        onClick={() => setPatientForm({ ...patientForm, gender: 'Male' })}
                        className={`text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                          patientForm.gender === 'Male'
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t('male')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPatientForm({ ...patientForm, gender: 'Female' })}
                        className={`text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                          patientForm.gender === 'Female'
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t('female')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Weight & Blood Pressure (BP) */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('weight')}
                    </label>
                    <div className="flex rounded-xl border border-slate-300 bg-slate-50 overflow-hidden focus-within:ring-2 focus-within:ring-teal-500">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={patientForm.weight}
                        onChange={e => setPatientForm({ ...patientForm, weight: e.target.value })}
                        placeholder=""
                        className="w-full px-2.5 py-2 text-center text-xs font-bold text-slate-900 bg-transparent outline-none"
                      />
                      <span className="bg-slate-200/80 px-2 py-2 text-[11px] font-bold text-slate-700 flex items-center">
                        kg
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('bp')}
                    </label>
                    <input
                      type="text"
                      value={patientForm.bp}
                      onChange={e => setPatientForm({ ...patientForm, bp: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 text-center focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                </div>

                {/* Payment Type (Paid / Free) & Visit Fee (৳) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700">
                      {t('visitFee')}
                    </label>
                    <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPatientForm({ ...patientForm, paymentStatus: 'paid' })}
                        className={`px-2.5 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                          patientForm.paymentStatus !== 'free'
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t('paid')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPatientForm({ ...patientForm, paymentStatus: 'free', visitFee: '0' })}
                        className={`px-2.5 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                          patientForm.paymentStatus === 'free'
                            ? 'bg-sky-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t('free')}
                      </button>
                    </div>
                  </div>
                  {patientForm.paymentStatus !== 'free' ? (
                    <div className="space-y-1.5">
                      <div className="flex rounded-xl border border-slate-300 bg-slate-50 overflow-hidden focus-within:ring-2 focus-within:ring-teal-500">
                        <span className="bg-slate-200/80 px-3 py-2.5 text-xs font-bold text-slate-700 flex items-center">
                          ৳
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          value={patientForm.visitFee}
                          onChange={e => setPatientForm({ ...patientForm, visitFee: e.target.value })}
                          placeholder={t('feePh')}
                          className="w-full px-3 py-2.5 text-base sm:text-xs font-bold text-slate-900 bg-transparent outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[300, 500, 700, 1000].map(fee => (
                          <button
                            key={fee}
                            type="button"
                            onClick={() => setPatientForm({ ...patientForm, paymentStatus: 'paid', visitFee: String(fee) })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                              String(patientForm.visitFee) === String(fee)
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            ৳{fee}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="px-3 py-2 bg-sky-50 border border-sky-200 rounded-xl text-xs font-bold text-sky-800 text-center">
                      {t('freeConsult')}
                    </div>
                  )}
                </div>

                {/* Patient Phone */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('mobileOpt')}
                  </label>
                  <input
                    type="text"
                    inputMode="tel"
                    value={patientForm.phone}
                    onChange={e => setPatientForm({ ...patientForm, phone: e.target.value })}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>

                {/* Problem / Symptoms / Notes */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('problemNote')}
                  </label>
                  <input
                    type="text"
                    value={patientForm.notes}
                    onChange={e => setPatientForm({ ...patientForm, notes: e.target.value })}
                    placeholder={t('problemPh')}
                    className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-2"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>{t('saving')}</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>{t('confirmSerial')}</span>
                    </>
                  )}
                </button>
              </form>

            </div>

            {/* RIGHT COLUMN: Live Queue List (Realtime for Doctor & Assistant) */}
            <div id="assistant-queue-card" className="md:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-3.5 sm:p-5">
              
              {/* Header with Search */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-slate-100 pb-2.5">
                <div className="flex items-center justify-between w-full sm:w-auto gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 leading-tight">
                      {t('todayQueueTitle')}
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {t('todayQueueSub')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => document.getElementById('assistant-entry-card')?.scrollIntoView({ behavior: 'smooth' })}
                    className="md:hidden text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer shrink-0"
                  >
                    {t('entryUp')}
                  </button>
                </div>

                <div className="relative w-full sm:w-56">
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder={t('searchPh')}
                    className="w-full pl-8 pr-3 py-2 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs font-medium text-slate-900 focus:bg-white outline-none"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-3 sm:top-2.5" />
                </div>
              </div>

              {/* Patient Queue Cards */}
              {filteredList.length === 0 ? (
                <div className="py-12 text-center text-slate-400 italic text-xs">
                  {t('noSerialToday')}
                </div>
              ) : (
                <div className="space-y-2.5 md:max-h-[calc(100vh-220px)] md:overflow-y-auto md:pr-1">
                  {filteredList.map((item) => {
                    const isWaiting = item.status === 'waiting';
                    const isInChamber = item.status === 'in_consultation';
                    const isCompleted = item.status === 'completed';

                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border transition-all flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                          isInChamber 
                            ? 'bg-teal-50/70 border-teal-300 ring-1 ring-teal-400/50' 
                            : isCompleted
                              ? 'bg-slate-50/60 border-slate-200 opacity-75'
                              : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-xs'
                        }`}
                      >
                        {/* Serial & Patient Info */}
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Large Serial Badge */}
                          <div className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center font-black shrink-0 ${
                            isInChamber 
                              ? 'bg-teal-700 text-white shadow-xs' 
                              : isCompleted
                                ? 'bg-slate-200 text-slate-600'
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                          }`}>
                            <span className="text-[9px] uppercase font-bold leading-none">SL</span>
                            <span className="text-base leading-none">#{item.serialNo}</span>
                          </div>

                          {/* Details */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                {item.patientName}
                              </h3>
                              <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded font-semibold">
                                {item.age ? `${item.age} ${item.ageUnit || 'Y'}` : ''} • {item.gender === 'Female' ? 'F' : 'M'}
                              </span>
                              {(item.bookingSource === 'online' || String(item.notes || '').toLowerCase().includes('online')) && (
                                <span className="text-[10px] bg-indigo-100 text-indigo-800 border border-indigo-200 px-1.5 py-0.2 rounded font-bold flex items-center gap-0.5">
                                  <Globe className="w-2.5 h-2.5" /> {t('online')}
                                </span>
                              )}
                              {item.chamberName && (
                                <span className="text-[10px] bg-teal-50 text-teal-800 border border-teal-200 px-1.5 py-0.2 rounded font-bold">
                                  🏥 {item.chamberName}
                                </span>
                              )}
                            </div>

                            {/* Vitals, Phone & Payment info */}
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                              {item.phone && <span>📞 {item.phone}</span>}
                              {item.chamberFee && !(Number(item.visitFee) > 0) && item.paymentStatus !== 'free' && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[10px]">
                                  {t('visitFee')}: ৳{item.chamberFee}
                                </span>
                              )}
                              {item.weight && <span>⚖️ {item.weight} kg</span>}
                              {item.bp && <span className="font-semibold text-rose-700">BP: {item.bp}</span>}
                              {item.paymentStatus === 'free' ? (
                                <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 font-bold text-[10px]">
                                  {t('free')}
                                </span>
                              ) : Number(item.visitFee) > 0 ? (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px]">
                                  {t('paid').replace(' (৳)','')} ৳{item.visitFee}
                                </span>
                              ) : null}
                            </div>

                            {item.notes && (
                              <p className="text-[10px] text-slate-600 italic mt-0.5 line-clamp-1">
                                {t('note')}: {item.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Status & Actions (Touch-friendly sizing for Tablet & Mobile) */}
                        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end border-t sm:border-t-0 pt-2.5 sm:pt-0">
                          
                          {/* {t('editPatientInfo')} Button */}
                          <button
                            type="button"
                            onClick={() => setEditingPatient({ ...item, paymentStatus: item.paymentStatus || 'paid', visitFee: item.visitFee || '' })}
                            className="p-2 sm:p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer border border-slate-200"
                            title={t('editPatientTitle')}
                          >
                            <Edit3 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>

                          {/* Print Token Slip Button */}
                          <button
                            type="button"
                            onClick={() => setTokenSlipPatient(item)}
                            className="p-2 sm:p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors cursor-pointer border border-slate-200"
                            title={t('printTokenTitle')}
                          >
                            <Printer className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>

                          {/* Status Badges */}
                          {isWaiting && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(item.id, 'in_consultation')}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-900 border border-slate-300 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                              title={t('pendingTitle')}
                            >
                              {t('pending')}
                            </button>
                          )}

                          {isInChamber && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(item.id, 'completed')}
                              className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                              title={t('prescribingTitle')}
                            >
                              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                              <span>{t('prescribing')}</span>
                            </button>
                          )}

                          {isCompleted && (
                            <span className="text-[11px] text-emerald-700 font-bold px-2.5 py-1 bg-emerald-50 border border-emerald-200 rounded-lg">
                              {t('completedBadge')}
                            </span>
                          )}

                          {/* Delete / Cancel button */}
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            className="p-1 text-slate-300 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title={t('cancelSerialTitle')}
                          >
                            <X className="w-3.5 h-3.5" />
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

        {/* ========================================================
            TAB 2: ADVANCE APPOINTMENTS BOOKING
            ======================================================== */}
        {activeTab === 'appointments' && (
          <div className="space-y-4">
            
            {/* Date Selector & Total Appointments Bar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2">
                <CalendarPlus className="w-5 h-5 text-indigo-600 shrink-0" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900 leading-tight">
                    {t('apptByDate')}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {t('apptByDateSub')}
                  </p>
                </div>
              </div>

              {/* Date Input */}
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-700">{t('selectDate')}</label>
                <input
                  type="date"
                  value={selectedApptDate}
                  onChange={e => setSelectedApptDate(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <span className="text-xs font-bold px-2.5 py-1 bg-indigo-50 text-indigo-900 border border-indigo-200 rounded-xl">
                  {t('totalBooking')}: {apptList.length} {t('patients')}
                </span>
              </div>
            </div>

            {/* Online Booking Link & Live Online Serials Feed */}
            <div className="bg-gradient-to-r from-indigo-50 via-white to-teal-50 rounded-2xl border border-indigo-200 p-4 space-y-3 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-indigo-100">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-indigo-950 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-indigo-600" />
                    <span>{t('onlineLinkTitle')}</span>
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {t('onlineLinkSub')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const code = await getBookingCode(session.doctorPhone);
                    if (!code) return;
                    const link = buildBookingUrl(code);
                    navigator.clipboard?.writeText(link);
                    setCopiedOnlineLink(true);
                    setTimeout(() => setCopiedOnlineLink(false), 2500);
                  }}
                  className="px-3 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
                >
                  {copiedOnlineLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedOnlineLink ? t('linkCopied') : t('copyOnlineLink')}</span>
                </button>
              </div>

              {upcomingOnlineList.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-1">
                  {t('noOnlineBooking')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                  {upcomingOnlineList.map((item) => {
                    const isTodayItem = item.appointmentDate === todayStr;
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (isPendingOnline(item)) {
                            setEditingPatient({
                              ...item,
                              paymentStatus: 'paid',
                              visitFee: item.chamberFee || '',
                              _collectOnline: true
                            });
                          } else if (isTodayItem) {
                            setActiveTab('queue');
                          } else {
                            setSelectedApptDate(item.appointmentDate);
                          }
                        }}
                        className="p-2.5 bg-white hover:bg-indigo-50/60 rounded-xl border border-indigo-200/80 flex items-center justify-between gap-2 cursor-pointer transition-colors text-xs"
                        title={isTodayItem ? t('viewTodaySerial') : t('viewDateList', { date: item.appointmentDate })}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-black flex items-center justify-center shrink-0">
                            #{item.serialNo}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{item.patientName}</p>
                            <p className="text-[10.5px] text-slate-500 truncate">
                              {item.age ? `${item.age}${item.ageUnit || 'Y'} • ` : ''}📞 {item.phone || 'N/A'}
                            </p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold font-mono shrink-0 ${
                          !isPendingOnline(item) && paidBadgeLabel(item)
                            ? 'bg-emerald-600 text-white border border-emerald-700'
                            : isTodayItem
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                        }`}>
                          {isPendingOnline(item)
                            ? t('collectVisit')
                            : paidBadgeLabel(item) || (isTodayItem ? t('todayBtn') : item.appointmentDate)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Advance Booking Grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              
              {/* Left: Quick Booking Form */}
              <div className="md:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3 pb-2 border-b border-slate-100 flex items-center justify-between">
                  <span>{t('advanceForm')}</span>
                  <span className="text-indigo-600 font-mono text-[11px]">{selectedApptDate}</span>
                </h3>

                <form onSubmit={handleAddPatient} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">{t('apptDate')}</label>
                    <input
                      type="date"
                      value={selectedApptDate}
                      onChange={e => setSelectedApptDate(e.target.value)}
                      min={todayStr}
                      className="w-full px-3 py-2 bg-indigo-50/50 border border-indigo-200 rounded-xl text-base sm:text-xs font-bold text-indigo-950 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">{t('patientName')}</label>
                    <input
                      type="text"
                      value={patientForm.name}
                      onChange={e => setPatientForm({ ...patientForm, name: e.target.value })}
                      placeholder={t('enterPatientName')}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-base sm:text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">{t('age')}</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={patientForm.age}
                        onChange={e => setPatientForm({ ...patientForm, age: e.target.value })}
                        placeholder={t('agePh')}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-base sm:text-xs font-bold text-slate-900 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">{t('gender')}</label>
                      <select
                        value={patientForm.gender}
                        onChange={e => setPatientForm({ ...patientForm, gender: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-base sm:text-xs font-bold text-slate-900 outline-none"
                      >
                        <option value="Male">{t('male')}</option>
                        <option value="Female">{t('female')}</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{t('mobile')}</label>
                    <input
                      type="text"
                      inputMode="tel"
                      value={patientForm.phone}
                      onChange={e => setPatientForm({ ...patientForm, phone: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-base sm:text-xs font-medium text-slate-900 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{t('timeSlot')}</label>
                    <input
                      type="text"
                      value={patientForm.appointmentTime}
                      onChange={e => setPatientForm({ ...patientForm, appointmentTime: e.target.value })}
                      placeholder={t('timePh')}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-base sm:text-xs font-medium text-slate-900 outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3 sm:py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white font-bold rounded-xl text-sm sm:text-xs shadow-md transition-all cursor-pointer"
                  >
                    {t('confirmAppt')}
                  </button>
                </form>
              </div>

              {/* Right: Appointment List for Selected Date */}
              <div className="md:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    {t('bookingListFor', { date: selectedApptDate })} ({apptList.length})
                  </h3>
                </div>

                {apptList.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 italic text-xs">
                    {t('noBookingOn', { date: selectedApptDate })}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[500px] overflow-y-auto">
                    {apptList.map((item, idx) => (
                      <div key={item.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5">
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
                            <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-bold border border-indigo-200">
                              🕒 {item.appointmentTime}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>

            {/* ADVERTISEMENT IN APPOINTMENT PORTAL (Requested by user) */}
            <div className="mt-6 bg-gradient-to-r from-teal-900 via-slate-900 to-indigo-950 text-white rounded-3xl p-5 sm:p-7 shadow-xl border border-teal-500/20 relative overflow-hidden">
              <div className="absolute right-0 top-0 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none"></div>
              
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5 max-w-xl">
                  <div className="inline-flex items-center gap-1.5 bg-amber-400 text-slate-950 font-black text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider">
                    <Sparkles className="w-3 h-3 fill-slate-950" />
                    <span>{t('sponsored')}</span>
                  </div>
                  <h3 className="text-base sm:text-xl font-black tracking-tight text-white">
                    {t('adTitle')}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {t('adSub')}
                  </p>
                  <div className="flex items-center gap-4 text-xs font-semibold text-teal-300 pt-1">
                    <span>📞 {t('helpdesk')}: 01780-960370</span>
                    <span>🌐 www.amarprescription.top</span>
                  </div>
                </div>

                <div className="shrink-0">
                  <a
                    href="https://www.amarprescription.top"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-2xl text-xs shadow-lg transition-transform hover:scale-105 cursor-pointer"
                  >
                    <span>{t('learnMore')}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ========================================================
            TAB: FOLLOW-UP SMS REMINDERS (Date Range + Select All)
            ======================================================== */}
        {activeTab === 'followups' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-teal-700" />
                    <span>{t('followupTitle')}</span>
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {t('followupSub')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                    followupSmsStatus.autoEnabled
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}>
                    {followupSmsStatus.autoEnabled
                      ? `${t('autoSmsOn')} (${followupSmsStatus.sendHour < 12 ? `${followupSmsStatus.sendHour}:00 AM` : followupSmsStatus.sendHour === 12 ? '12:00 PM' : `${followupSmsStatus.sendHour - 12}:00 PM`})`
                      : t('autoSmsOff')}
                  </span>
                  <button
                    type="button"
                    onClick={() => loadFollowUpData(session.doctorPhone)}
                    className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 cursor-pointer"
                    title={t('refreshTitle')}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingFollowUps ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Date Pills + From/To Date Range + Search */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setFollowUpFromDate(tomorrowStr); setFollowUpToDate(tomorrowStr); setSelectedFollowUpIds([]); }}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                      followUpFromDate === tomorrowStr && followUpToDate === tomorrowStr
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                    }`}
                  >
                    {t('tomorrow')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFollowUpFromDate(todayStr); setFollowUpToDate(todayStr); setSelectedFollowUpIds([]); }}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                      followUpFromDate === todayStr && followUpToDate === todayStr
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {t('todayBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFollowUpFromDate(todayStr); setFollowUpToDate(next7EndStr); setSelectedFollowUpIds([]); }}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                      followUpFromDate === todayStr && followUpToDate === next7EndStr
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {t('next7')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFollowUpFromDate(''); setFollowUpToDate(''); setSelectedFollowUpIds([]); }}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                      !followUpFromDate && !followUpToDate
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {t('allDates')}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">{t('from')}</span>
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
                    className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                  />
                  <span className="text-[11px] font-semibold text-slate-600">{t('to')}</span>
                  <input
                    type="date"
                    value={followUpToDate}
                    onChange={(e) => {
                      setFollowUpToDate(e.target.value);
                      setSelectedFollowUpIds([]);
                    }}
                    className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                  />
                  <input
                    type="text"
                    value={followUpSearch}
                    onChange={(e) => setFollowUpSearch(e.target.value)}
                    placeholder={t('followupSearchPh')}
                    className="px-3 py-1 bg-slate-50 border border-slate-300 rounded-xl text-xs outline-none w-44"
                  />
                </div>
              </div>

              {/* Select All + Send Button */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                <div className="flex items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 font-bold text-slate-800 cursor-pointer select-none">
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
                    <span>{t('selectAll')} ({selectableFollowUps.length})</span>
                  </label>
                  <span className="text-[11px] text-slate-500">
                    {t('selected')} <strong className="text-slate-800">{selectedFollowUpIds.length}</strong> {t('patients')}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={sendingBulkSms || selectedFollowUpIds.length === 0}
                  onClick={handleSendBulkFollowupSms}
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-45 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {sendingBulkSms ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{t('sendFollowupSms')} ({selectedFollowUpIds.length})</span>
                </button>
              </div>

              {bulkSmsNotice && (
                <div className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                  bulkSmsNotice.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}>
                  {bulkSmsNotice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                  <span>{bulkSmsNotice.text}</span>
                </div>
              )}
            </div>

            {/* Follow-up Patient List */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              {loadingFollowUps ? (
                <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                  <span>{t('followupLoading')}</span>
                </div>
              ) : filteredFollowUps.length === 0 ? (
                <div className="py-12 text-center text-slate-400 italic text-xs">
                  {t('noFollowup')}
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
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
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
                            className="w-4 h-4 rounded border-slate-300 text-teal-700 cursor-pointer disabled:opacity-30 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900">{item.patient?.name || t('unnamedPatient')}</span>
                              <span className="font-mono text-[10px] text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                                {item.patient?.rxId || item.rxId}
                              </span>
                              {item.dueDate && (
                                <span className="font-mono text-[10px] bg-indigo-50 text-indigo-800 border border-indigo-200 px-1.5 py-0.5 rounded font-bold">
                                  {t('followup')}: {formatDateDdMmYyyy(item.dueDate)}
                                </span>
                              )}
                              {isSmsSent && (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                                  {t('smsSent')}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              📞 {hasPhone ? item.patient.phone : t('noMobile')} • {t('consultation')}: <strong className="text-slate-700">{item.nextVisit}</strong>
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 3: ADVERTISEMENT & NOTICE BOARD (Requested by user)
            ======================================================== */}
        {activeTab === 'ad' && (
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
              <div className="bg-gradient-to-r from-teal-800 via-teal-900 to-slate-900 text-white p-6 sm:p-8">
                <div className="inline-flex items-center gap-1.5 bg-amber-400 text-slate-950 font-black text-xs px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-3">
                  <span>{t('officialAds')}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                  {t('digitalRxAutomation')}
                </h2>
                <p className="text-xs sm:text-sm text-teal-100 mt-1.5 leading-relaxed max-w-2xl">
                  {t('poweredBy')} <span className="font-bold text-white">Ayan Technology</span> • {t('adTagline')}
                </p>
              </div>

              <div className="p-6 sm:p-8 space-y-4 text-xs text-slate-700">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 bg-teal-50/70 border border-teal-100 rounded-2xl">
                    <h4 className="font-bold text-teal-950 text-sm mb-1">{t('smartSerial')}</h4>
                    <p className="text-[11px] text-slate-600">{t('smartSerialSub')}</p>
                  </div>

                  <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-2xl">
                    <h4 className="font-bold text-indigo-950 text-sm mb-1">{t('qrRx')}</h4>
                    <p className="text-[11px] text-slate-600">{t('qrRxSub')}</p>
                  </div>

                  <div className="p-4 bg-amber-50/70 border border-amber-100 rounded-2xl">
                    <h4 className="font-bold text-amber-950 text-sm mb-1">{t('liveCloud')}</h4>
                    <p className="text-[11px] text-slate-600">{t('liveCloudSub')}</p>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-slate-600">
                    <span className="font-bold text-slate-900">{t('emergencyHelpdesk')}</span> 01780-960370
                  </div>
                  <a
                    href="https://www.amarprescription.top"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 bg-teal-800 hover:bg-teal-900 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <span>www.amarprescription.top</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* ========================================================
          MODAL: EDIT PATIENT INFO & VISIT FEE
          ======================================================== */}
      {editingPatient && (
        <div className="no-print fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-5 border border-slate-200 my-auto text-slate-800">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-black text-xs border border-indigo-200">
                  #{editingPatient.serialNo}
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{t('editPatientInfo')}</h3>
                  <p className="text-[11px] text-slate-500">{t('updateDetails')}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingPatient(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditPatient} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">{t('patientName')}</label>
                <input
                  type="text"
                  value={editingPatient.patientName || ''}
                  onChange={e => setEditingPatient({ ...editingPatient, patientName: e.target.value })}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-6">
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('age')}</label>
                  <div className="flex rounded-xl border border-slate-300 bg-slate-50 overflow-hidden">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editingPatient.age || ''}
                      onChange={e => setEditingPatient({ ...editingPatient, age: e.target.value })}
                      className="w-full px-2 py-2 text-center text-xs font-bold text-slate-900 bg-transparent outline-none"
                    />
                    <select
                      value={editingPatient.ageUnit || 'Y'}
                      onChange={e => setEditingPatient({ ...editingPatient, ageUnit: e.target.value })}
                      className="bg-slate-200/80 px-2 text-xs font-bold text-slate-700 outline-none"
                    >
                      <option value="Y">{t('yrs')}</option>
                      <option value="M">{t('mos')}</option>
                      <option value="D">{t('days')}</option>
                    </select>
                  </div>
                </div>

                <div className="col-span-6">
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('gender')}</label>
                  <div className="grid grid-cols-2 gap-1 h-[36px] p-0.5 bg-slate-100 rounded-xl border border-slate-300">
                    <button
                      type="button"
                      onClick={() => setEditingPatient({ ...editingPatient, gender: 'Male' })}
                      className={`text-xs font-bold rounded-lg cursor-pointer ${editingPatient.gender !== 'Female' ? 'bg-teal-700 text-white' : 'text-slate-600'}`}
                    >
                      {t('male')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPatient({ ...editingPatient, gender: 'Female' })}
                      className={`text-xs font-bold rounded-lg cursor-pointer ${editingPatient.gender === 'Female' ? 'bg-teal-700 text-white' : 'text-slate-600'}`}
                    >
                      {t('female')}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('mobileShort')}</label>
                  <input
                    type="tel"
                    value={editingPatient.phone || ''}
                    onChange={e => setEditingPatient({ ...editingPatient, phone: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('weightKg')}</label>
                  <input
                    type="text"
                    value={editingPatient.weight || ''}
                    onChange={e => setEditingPatient({ ...editingPatient, weight: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">BP</label>
                  <input
                    type="text"
                    value={editingPatient.bp || ''}
                    onChange={e => setEditingPatient({ ...editingPatient, bp: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700">{t('visitFee')}</label>
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setEditingPatient({ ...editingPatient, paymentStatus: 'paid' })}
                      className={`px-2.5 py-0.5 rounded-md font-bold cursor-pointer ${editingPatient.paymentStatus !== 'free' ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}
                    >
                      {t('paid')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPatient({ ...editingPatient, paymentStatus: 'free', visitFee: '0' })}
                      className={`px-2.5 py-0.5 rounded-md font-bold cursor-pointer ${editingPatient.paymentStatus === 'free' ? 'bg-sky-600 text-white' : 'text-slate-600'}`}
                    >
                      {t('free')}
                    </button>
                  </div>
                </div>
                {editingPatient.paymentStatus !== 'free' ? (
                  <div className="flex rounded-xl border border-slate-300 bg-slate-50 overflow-hidden">
                    <span className="bg-slate-200/80 px-3 py-2 text-xs font-bold text-slate-700">৳</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={editingPatient.visitFee || ''}
                      onChange={e => setEditingPatient({ ...editingPatient, visitFee: e.target.value })}
                      placeholder={t('feePh')}
                      className="w-full px-3 py-2 text-xs font-bold text-slate-900 bg-transparent outline-none"
                    />
                  </div>
                ) : (
                  <div className="px-3 py-2 bg-sky-50 border border-sky-200 rounded-xl text-xs font-bold text-sky-800 text-center">
                    {t('freeConsult')}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingPatient(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl text-xs cursor-pointer disabled:opacity-50"
                >
                  {isSavingEdit ? t('saving') : (editingPatient._collectOnline ? t('collectAndPrint') : t('saveChanges'))}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: THERMAL PRINTER FRIENDLY APPOINTMENT TOKEN SLIP
          (Matches Exact Bissoy / Chamber Token Slip Sample)
          ======================================================== */}
      {tokenSlipPatient && createPortal(
        <>
          {/* Thermal Print Injected Stylesheet: ONLY prints #thermal-printable-token */}
          <style dangerouslySetInnerHTML={{ __html: `
            #thermal-printable-token {
              font-family: ${thermalFontFamily} !important;
            }
            #thermal-printable-token * {
              font-family: inherit !important;
            }
            @media print {
              @page {
                size: 80mm auto;
                margin: 0mm !important;
              }
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              #root {
                display: none !important;
              }
              .thermal-overlay, .thermal-card {
                position: static !important;
                display: block !important;
                background: #fff !important;
                padding: 0 !important;
                margin: 0 !important;
                border: none !important;
                box-shadow: none !important;
                max-width: none !important;
                width: auto !important;
                overflow: visible !important;
              }
              #thermal-printable-token, #thermal-printable-token * {
                visibility: visible !important;
                color: #000000 !important;
                -webkit-font-smoothing: none !important;
                font-smooth: never !important;
                text-shadow: none !important;
              }
              #thermal-printable-token p,
              #thermal-printable-token span {
                font-weight: 600 !important;
              }
              #thermal-printable-token h2,
              #thermal-printable-token .font-bold,
              #thermal-printable-token .font-extrabold,
              #thermal-printable-token .font-black {
                font-weight: 800 !important;
              }
              #thermal-printable-token {
                position: static !important;
                width: 76mm !important;
                max-width: 80mm !important;
                min-width: 58mm !important;
                margin: 0 auto !important;
                padding: 4mm 2mm !important;
                background: #ffffff !important;
                color: #000000 !important;
                border: none !important;
                box-shadow: none !important;
                display: block !important;
                font-family: 'Kalpurush', Arial, Helvetica, sans-serif !important;
                z-index: 999999 !important;
              }
              .no-print {
                display: none !important;
              }
            }
          `}} />

          {/* Screen Modal Overlay */}
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto animate-in fade-in thermal-overlay">
            <div className="thermal-card bg-slate-100 rounded-3xl shadow-2xl max-w-sm w-full p-4 border border-slate-300 my-auto text-slate-800 print:bg-transparent print:border-none print:shadow-none print:p-0">
              
              {/* Screen Top Bar */}
              <div className="no-print flex items-center justify-between pb-2 mb-3 border-b border-slate-200">
                <div className="flex items-center gap-1.5 text-xs font-bold text-teal-800">
                  <Printer className="w-4 h-4 text-teal-600" />
                  <span>{t('tokenSlip')}</span>
                </div>
                <button
                  type="button"
                  onClick={closeTokenSlip}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {printPopupBlocked && (
                <div className="no-print mb-3 px-3 py-2 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-900 text-center">
                  {t('printPopupBlocked')}
                </div>
              )}

              {/* Exact Token Slip Paper (Printed directly to 58mm / 80mm Thermal Printer) */}
              <div 
                id="thermal-printable-token"
                className="bg-white border border-slate-300 rounded-xl p-4 shadow-sm text-black text-center mx-auto"
                style={{ 
                  width: '100%', 
                  maxWidth: '330px',
                  fontFamily: thermalFontFamily
                }}
              >
                {/* 1. Hospital / Chamber Name at Very Top */}
                {session.chamberName && (
                  <>
                    <p className="text-sm font-black text-black leading-tight tracking-tight">
                      {session.chamberName}
                    </p>
                    <div className="border-t border-black my-2" />
                  </>
                )}

                {/* 2. Doctor Header (Centered) */}
                <div className="space-y-0.5">
                  <h2 className="text-base font-extrabold text-black tracking-tight leading-tight">
                    {session.doctorName || ''}
                  </h2>
                  {session.doctorDegrees && (
                    <p className="text-[11px] text-black font-medium leading-tight">
                      {session.doctorDegrees}
                    </p>
                  )}
                  {session.doctorDesignation && (
                    <p className="text-[10px] text-black leading-tight">
                      {session.doctorDesignation}
                    </p>
                  )}
                  {session.doctorHospital && (
                    <p className="text-[10px] text-black leading-tight">
                      {session.doctorHospital}
                    </p>
                  )}
                  {session.doctorSpecialty && (
                    <p className="text-[11px] text-black font-semibold leading-tight">
                      {session.doctorSpecialty}
                    </p>
                  )}
                </div>

                {/* Divider 2 */}
                <div className="border-t border-black my-2.5" />

                {/* 3. Serial Number */}
                <div className="text-center py-1">
                  <span className="block text-[11px] font-bold text-black">
                    {t('serialNo')}
                  </span>
                  <span className="block text-4xl sm:text-5xl font-black text-black tracking-widest leading-none my-1">
                    {digits(String(tokenSlipPatient.serialNo || 1).padStart(3, '0'))}
                  </span>
                </div>

                {/* Divider 3 */}
                <div className="border-t border-black my-2.5" />

                {/* 4. Patient Information Table */}
                <div className="text-xs text-black font-medium space-y-1.5 px-0.5 text-left">
                  <div className="flex justify-between items-baseline border-b border-dotted border-black/30 pb-0.5">
                    <span className="text-[11px] font-bold">{t('patientNamePlain')}</span>
                    <span className="font-bold text-right text-xs truncate max-w-[190px]">
                      {tokenSlipPatient.patientName}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline border-b border-dotted border-black/30 pb-0.5">
                    <span className="text-[11px] font-bold">{t('age')}</span>
                    <span className="text-right">
                      {tokenSlipPatient.age ? `${digits(tokenSlipPatient.age)} ${ageUnitLabel(tokenSlipPatient.ageUnit)}` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline border-b border-dotted border-black/30 pb-0.5">
                    <span className="text-[11px] font-bold">{t('weight')}</span>
                    <span className="text-right">
                      {tokenSlipPatient.weight ? `${digits(tokenSlipPatient.weight)} ${tokenSlipPatient.weightUnit === 'gm' ? t('gram') : t('kgUnit')}` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline border-b border-dotted border-black/30 pb-0.5">
                    <span className="text-[11px] font-bold">{t('mobileShort')}</span>
                    <span className="text-right font-mono text-[11px]">
                      {tokenSlipPatient.phone || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline border-b border-dotted border-black/30 pb-0.5">
                    <span className="text-[11px] font-bold">{t('visitFeeShort')}</span>
                    <span className="text-right font-bold text-[11px]">
                      {tokenSlipPatient.paymentStatus === 'free'
                        ? t('freePlain')
                        : Number(tokenSlipPatient.visitFee) > 0
                          ? `৳ ${digits(tokenSlipPatient.visitFee)}`
                          : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline border-b border-dotted border-black/30 pb-0.5">
                    <span className="text-[11px] font-bold">{t('date')}</span>
                    <span className="text-right">
                      {formatTokenDate(tokenSlipPatient.appointmentDate || todayStr)}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline">
                    <span className="text-[11px] font-bold">{t('bookingTime')}</span>
                    <span className="text-right text-[11px]">
                      {formatTokenTime(tokenSlipPatient.createdAt || tokenSlipPatient.timestamp)}
                    </span>
                  </div>
                </div>

                {paidBadgeLabel(tokenSlipPatient) && (
                  <div className="mt-2">
                    <span className="inline-block px-3 py-1 border-2 border-black rounded-md text-xs font-black tracking-widest">
                      {paidBadgeLabel(tokenSlipPatient)}
                    </span>
                  </div>
                )}

                {/* Divider 4 */}
                <div className="border-t border-black my-2.5" />

                {/* 5. Footer Branding */}
                <div className="text-center pt-0.5 space-y-0.5">
                  <p className="text-[10px] text-black font-semibold tracking-tight">
                    {t('poweredBy')} AmarPrescription.top
                  </p>
                  <p className="text-[9.5px] text-black font-medium tracking-tight">
                    {t('helpdesk')}: <span className="font-bold">01780-960370</span>
                  </p>
                </div>
              </div>

              {/* Thermal Printer Font Selector (Hidden during printing) */}
              <div className="no-print mt-3 px-2.5 py-2 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                <label htmlFor="thermal-font-select" className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 shrink-0">
                  <Type className="w-3.5 h-3.5 text-teal-700" />
                  <span>{t('receiptFont')}</span>
                </label>
                <select
                  id="thermal-font-select"
                  value={thermalFontId}
                  onChange={(e) => handleThermalFontChange(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-1 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
                >
                  {THERMAL_FONT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Action Buttons: Back, Print, Download (Hidden during thermal printing) */}
              <div className="no-print mt-3.5 flex items-center justify-center gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeTokenSlip}
                  className="px-4 py-2 bg-white hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs border border-slate-300 transition-colors cursor-pointer"
                >
                  {autoPrintSlip && tokenSlipPatient.appointmentDate === todayStr ? t('todaySerial') : t('back')}
                </button>
                <button
                  type="button"
                  onClick={() => { printEngagedRef.current = false; setPrintPopupBlocked(false); window.print(); }}
                  className={`flex-1 py-2 ${printPopupBlocked ? 'bg-emerald-600 hover:bg-emerald-700 animate-pulse' : 'bg-teal-800 hover:bg-teal-900'} text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all`}
                  title={t('printThermalTitle')}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('print')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tokenText = `
========================================
       ${session.chamberName || ''}
----------------------------------------
       ${session.doctorName || ''}
       ${session.doctorDegrees || ''}
       ${session.doctorSpecialty || ''}
----------------------------------------
       ${t('serialNo')}: #${digits(String(tokenSlipPatient.serialNo || 1).padStart(3, '0'))}
----------------------------------------
${t('patientNamePlain')}: ${tokenSlipPatient.patientName}
${t('age')}: ${tokenSlipPatient.age ? `${digits(tokenSlipPatient.age)} ${ageUnitLabel(tokenSlipPatient.ageUnit)}` : '—'}
${t('weight')}: ${tokenSlipPatient.weight ? `${digits(tokenSlipPatient.weight)} ${tokenSlipPatient.weightUnit === 'gm' ? t('gram') : t('kgUnit')}` : '—'}
${t('mobileShort')}: ${tokenSlipPatient.phone || '—'}
${t('visitFeeShort')}: ${tokenSlipPatient.paymentStatus === 'free' ? t('freePlain') : Number(tokenSlipPatient.visitFee) > 0 ? `৳ ${digits(tokenSlipPatient.visitFee)}` : '—'}
${t('date')}: ${tokenSlipPatient.appointmentDate || todayStr}
${t('bookingTime')}: ${formatTokenTime(tokenSlipPatient.createdAt || tokenSlipPatient.timestamp)}
----------------------------------------
       {t('poweredBy')} AmarPrescription.top
       ${t('helpdesk')}: 01780-960370
========================================
                    `.trim();

                    const blob = new Blob([tokenText], { type: 'text/plain;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `Token_${tokenSlipPatient.serialNo || '001'}_${tokenSlipPatient.patientName}.txt`;
                    link.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-3.5 py-2 bg-white hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs border border-slate-300 flex items-center gap-1 cursor-pointer transition-colors"
                  title={t('downloadTokenTitle')}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('download')}</span>
                </button>
              </div>

            </div>
          </div>
        </>,
        document.body
      )}

    </div>
  );
};
