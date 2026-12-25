import React, { useState } from 'react';
import { 
  Printer, Save, Layers, Eye, EyeOff, Sliders, ChevronDown, 
  FileText, ArrowDown, ArrowUp, CheckCircle, Info, QrCode, Lock,
  RotateCcw, LayoutTemplate
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import RxBarcode from './RxBarcode';
import { StackedFraction, renderWithFractions } from './StackedFraction';
import { getPlanPermissions } from '../data/plansConfig';
import { cleanVisitingHoursText } from '../lib/chamberSchedule';
import { isFluidPrintEnabled, buildFluidPrintCss } from '../lib/fluidPrint';
import { isAdminFooterOff, resolveShowFooter, clampFooterHeightMm } from '../lib/footerSettings';

export const PrescriptionPreview = ({ 
  doctor = {}, 
  patient = {}, 
  complaints = [], 
  pastHistory = [], 
  vitals = {}, 
  diagnosis = '', 
  investigations = [], 
  medicines = [], 
  adviceList = [], 
  nextVisit = '', 
  specialNote = '',
  printSettings = {
    showHeader: true,
    headerHeightMm: 45,
    showFooter: true,
    footerHeightMm: 25,
    pageCount: 1
  },
  onUpdatePrintSettings = () => {},
  selectedFont = null,
  onSelectFontId = () => {},
  fontPresets = [],
  onPrint = null,
  onSaveOnly = null,
  onPreviewOnly = null,
  hideToolbar = false,
  previewOnly = false,
  currentUser = null,
  onOpenPricing = () => {}
}) => {
  const [showConfig, setShowConfig] = useState(false);

  const userPlan = currentUser?.plan || doctor?.plan || 'free';
  const perms = getPlanPermissions(userPlan, currentUser || doctor);

  // Admin-synced toggles from currentUser take top priority over stale chamber/profile values
  const adminShowQr = currentUser?.show_qr !== undefined ? currentUser.show_qr : doctor.show_qr;
  const adminHasWatermark = currentUser?.has_watermark !== undefined ? currentUser.has_watermark : doctor.has_watermark;
  const adminShowFooter = currentUser?.show_footer !== undefined ? currentUser.show_footer : doctor.show_footer;

  // Smart Header QR Code logic:
  // If in public preview (hideToolbar=true) or admin/doctor has show_qr enabled or plan includes QR
  // An explicit admin show_qr=false hides the QR everywhere (workspace,
  // preview tab, public view, print); otherwise preview/public views
  // (hideToolbar) always show it and the workspace follows plan/admin.
  const canShowQr = Boolean(
    patient.rxId &&
    adminShowQr !== false &&
    (hideToolbar || adminShowQr === true || perms.canUseQrCode)
  );

  // Watermark is always kept on every prescription pad
  const shouldShowWatermark = true;

  // Safe fallback settings if props are undefined.
  // Footer: admin show_footer on/unset = printed footer always shows.
  // Admin off = blank footer space, and the doctor gets a Footer card
  // in Pad Settings (footerOverrideShow + footerHeightMm, per-doctor).
  const adminFooterOff = isAdminFooterOff(adminShowFooter);
  const effectiveShowFooter = resolveShowFooter(adminShowFooter, printSettings?.footerOverrideShow);
  const settings = {
    showHeader: printSettings?.showHeader ?? true,
    headerHeightMm: printSettings?.headerHeightMm ?? 45,
    showFooter: effectiveShowFooter,
    footerOverrideShow: printSettings?.footerOverrideShow,
    footerHeightMm: clampFooterHeightMm(printSettings?.footerHeightMm),
    pageCount: printSettings?.pageCount ?? 1,
    paperSize: printSettings?.paperSize ?? 'A4', // 'A4' (210x297mm) or 'Letter' (216x279mm)
    scale: printSettings?.scale ?? 100, // 80% to 120%
    printMode: printSettings?.printMode ?? 'color', // 'color' or 'bw' (Black & White high-contrast)
    format: printSettings?.format ?? 'format1', // 'format1' (Standard Header QR) or 'format2' (Modern Bottom QR between Advice & Signature)
    fluidPrint: isFluidPrintEnabled(printSettings) // true = auto-scale to any paper size chosen in print dialog
  };

  const handlePrint = () => {
    if (onPrint) {
      onPrint();
    } else {
      window.print();
    }
  };

  // Dimensions based on paperSize for Screen display.
  // Fluid Print: full width, height follows the A-ratio so the screen
  // preview approximates the auto-scaled print layout.
  const paperDimensions = settings.fluidPrint
    ? { maxW: '100%', minH: 'min(141vw, 297mm)', name: 'Fluid (all paper sizes)' }
    : settings.paperSize === 'Letter'
      ? { maxW: '215.9mm', minH: '279.4mm', name: 'US Letter (8.5 x 11 in)' }
      : { maxW: '210mm', minH: '297mm', name: 'A4 (210 x 297 mm)' };

  // Helper to paginate medicines if doctor has chosen 2 pages or wants auto/manual split
  const isMultiPage = settings.pageCount > 1;
  const splitIndex = 10;
  const page1Medicines = isMultiPage ? medicines.slice(0, splitIndex) : medicines;
  const page2Medicines = isMultiPage ? medicines.slice(splitIndex) : [];

  const renderSinglePage = (pageNumber, pageMeds, isLastPage) => {
    // Dynamic auto-compaction when medicine count exceeds safe limit (10)
    // Automatically scales down typography, padding and gaps so all medicines fit on 1 single page with zero overlap!
    const medCount = pageMeds.length;
    const isUltraTight = medCount >= 14;
    const isTight = medCount >= 12 && medCount < 14;
    const isCompact = medCount >= 11 && medCount < 12;
    const isAnyCompact = medCount > 10;

    return (
      <div 
        key={`page-${pageNumber}`}
        style={{
          ...(selectedFont ? { fontFamily: selectedFont.fontFamily } : {}),
          maxWidth: `min(100%, ${paperDimensions.maxW})`,
          minHeight: paperDimensions.minH,
        }}
        className={`prescription-paper ${settings.fluidPrint ? 'fluid-print' : ''} bg-white w-full shadow-xl rounded-xl border border-slate-200/80 flex flex-col justify-between text-slate-800 transition-all text-xs print:border-none print:shadow-none print:rounded-none relative ${
          isUltraTight 
            ? 'p-3.5 sm:p-4 md:p-5' 
            : isTight 
              ? 'p-4 sm:p-5 md:p-6' 
              : isCompact 
                ? 'p-5 sm:p-6 md:p-7' 
                : 'p-6 sm:p-8 md:p-9'
        } ${
          settings.printMode === 'bw' ? 'print-bw' : 'print-color'
        } ${
          !isLastPage ? 'mb-8 print:mb-0 print:page-break' : ''
        }`}
      >
        {/* TOP: Header (Doctor & Chamber Info OR Blank Space for Pre-printed Letterhead Pad) */}
        <div className="flex-1 flex flex-col min-h-0">
          <div>
            {settings.showHeader ? (
            <div className={`grid grid-cols-12 gap-4 ${isUltraTight ? 'pb-2' : isTight ? 'pb-2.5' : 'pb-4'} border-b-2 border-teal-700/80`}>
              
              {/* Left: Doctor Credentials */}
              <div className={`${(settings.format === 'format2' || settings.format === 'format4' || settings.format === 'format5') ? 'col-span-6' : 'col-span-5'} space-y-0.5`}>
                <h1 className="text-base sm:text-lg font-black text-teal-900 tracking-tight leading-tight">
                  {doctor.name || doctor.full_name || 'Dr. Md. Rafiqul Islam'}
                </h1>
                <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                  {doctor.degrees || 'MBBS, FCPS, MD'}
                </p>
                {doctor.specialty && (
                  <p className="text-[11px] text-teal-800 font-medium leading-snug">
                    {doctor.specialty}
                  </p>
                )}
                {(doctor.workplace || doctor.designation) && (
                  <p className="text-[10px] text-slate-600">
                    {doctor.workplace || doctor.designation}
                  </p>
                )}
                {(doctor.bmdcReg || doctor.bmdc_reg || doctor.bmdc_reg_no) && (
                  <p className="text-[10px] text-slate-500 font-mono">
                    BMDC Reg. No: <span className="font-bold text-slate-700">{doctor.bmdcReg || doctor.bmdc_reg || doctor.bmdc_reg_no}</span>
                  </p>
                )}
                {doctor.phone && (
                  <p className="text-[10px] text-slate-600 flex items-center gap-1">
                    <span>Tel: {doctor.phone}</span>
                  </p>
                )}
              </div>

              {/* Middle: Smart Auto QR Code - Shown in Format 1 & Format 3 (Format 2, 4 & 5 have QR at bottom) */}
              {settings.format !== 'format2' && settings.format !== 'format4' && settings.format !== 'format5' && (
                <div className="col-span-2 flex flex-col items-center justify-center text-center">
                  {canShowQr ? (
                    <div className="flex flex-col items-center">
                      <div className="p-1 bg-white border border-slate-300 rounded shadow-2xs">
                        <QRCodeSVG
                          value={`${typeof window !== 'undefined' && window.location.origin && !window.location.origin.includes('localhost') ? window.location.origin : 'https://www.amarprescription.top'}/?rx=${encodeURIComponent(patient.rxId)}`}
                          size={56}
                          level="M"
                          includeMargin={false}
                        />
                      </div>
                      <span className="text-[7px] font-bold text-teal-900 tracking-tight leading-tight text-center mt-1 max-w-[100px]">
                        প্রেসক্রিপশন এর PDF ও সিরিয়াল নিতে স্ক্যান করুন
                      </span>
                    </div>
                  ) : (
                    /* Screen-only Lock indicator when QR is locked/not enabled (no-print) */
                    <button
                      type="button"
                      onClick={onOpenPricing}
                      className={previewOnly ? 'hidden' : 'no-print group flex flex-col items-center justify-center p-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 hover:bg-amber-100 hover:border-amber-400 transition-all cursor-pointer shadow-2xs text-center'}
                      title="স্মার্ট কিউআর কোড আনলক করতে ক্লিক করুন"
                    >
                      <div className="w-8 h-8 rounded-lg bg-amber-200/90 text-amber-900 flex items-center justify-center mb-1 group-hover:scale-105 transition-transform shadow-2xs">
                        <Lock className="w-4 h-4 text-amber-800" />
                      </div>
                      <span className="text-[7.5px] font-black uppercase tracking-tight text-amber-950 flex items-center gap-0.5 whitespace-nowrap">
                        <span>Smart QR</span>
                        <span className="text-[6.5px] bg-amber-400 text-slate-950 px-1 rounded font-black">VIP</span>
                      </span>
                      <span className="text-[7px] text-amber-800 font-bold group-hover:underline mt-0.5 flex items-center gap-0.5">
                        <span>লকড • আপগ্রেড</span>
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Right: Chamber / Hospital Details */}
              <div className={`${(settings.format === 'format2' || settings.format === 'format4' || settings.format === 'format5') ? 'col-span-6' : 'col-span-5'} text-right space-y-0.5 flex flex-col justify-between`}>
                <div>
                  <h2 className="text-xs sm:text-sm font-black text-slate-900 leading-tight">
                    {doctor.chamberName || doctor.chamber_name || 'Ayan Specialized Digital Chamber'}
                  </h2>
                  <p className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                    {doctor.chamberAddress || doctor.chamber_address || doctor.address}
                  </p>
                </div>
                <div className="pt-1.5 space-y-0.5">
                  {cleanVisitingHoursText(doctor.visitingHours || doctor.visiting_hours, doctor.visitingDays || doctor.visiting_days) && (
                    <p className="text-[10px] text-slate-600">
                      <span className="font-semibold text-teal-900">সময়:</span> {cleanVisitingHoursText(doctor.visitingHours || doctor.visiting_hours, doctor.visitingDays || doctor.visiting_days)}
                    </p>
                  )}
                  {(doctor.serialPhone || doctor.appointmentPhone || doctor.serial_phone || doctor.appointment_phone) && (
                    <p className="text-[10px] font-bold text-teal-800">
                      সিরিয়াল: {doctor.serialPhone || doctor.appointmentPhone || doctor.serial_phone || doctor.appointment_phone}
                    </p>
                  )}
                </div>
              </div>

            </div>
          ) : (
            /* Blank Header Space for pre-printed letterhead pad - preserves height in print too */
            <div 
              style={{ height: `${settings.headerHeightMm}mm`, minHeight: `${settings.headerHeightMm}mm` }} 
              className="fluid-blank-header w-full border-b border-dashed border-teal-200/60 print:border-none flex items-center justify-center text-slate-400 text-[11px] bg-slate-50/50 print:bg-transparent rounded-lg mb-2 shrink-0"
            >
              <span className="flex items-center gap-1.5 font-medium no-print">
                <Info className="w-3.5 h-3.5 text-teal-600" />
                ফাঁকা হেডার স্পেস ({settings.headerHeightMm}mm) — প্রি-প্রিন্টেড প্যাডে প্রিন্ট হবে
              </span>
            </div>
          )}
          </div>

          {/* PATIENT DEMOGRAPHICS BAR */}
          <div className={`${
            isUltraTight 
              ? 'my-1 py-1 px-2.5 text-[9.5px]' 
              : isTight 
                ? 'my-1.5 py-1 px-3 text-[10px]' 
                : isCompact 
                  ? 'my-2 py-1.5 px-3 text-[10.5px]' 
                  : 'my-3 py-2 px-3 text-[11px]'
          } bg-slate-50 border border-slate-200/80 rounded-lg flex flex-wrap items-center justify-between gap-y-1 font-medium text-slate-700`}>
            <div className="flex items-center gap-1">
              <span className="text-slate-400">Name:</span>
              <span className="font-bold text-slate-900 text-xs">{patient.name || '—'}</span>
            </div>
            
            <div className="flex items-center gap-1">
              <span className="text-slate-400">Age:</span>
              <span className="font-bold text-slate-900">{patient.age ? `${patient.age} ${patient.ageUnit || 'Y'}` : '—'}</span>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-slate-400">Sex:</span>
              <span className="font-bold text-slate-900">{patient.gender || '—'}</span>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-slate-400">Date:</span>
              <span className="font-bold text-slate-900">{patient.date || new Date().toISOString().split('T')[0]}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">ID:</span>
              {patient.rxId || !previewOnly ? (
                <RxBarcode value={patient.rxId || 'RX-1001'} height={isUltraTight || isTight ? 12 : 15} />
              ) : (
                <span className="font-mono font-semibold text-slate-500 text-[8.5px]">—</span>
              )}
            </div>

            {patient.weight && (
              <div className="flex items-center gap-1">
                <span className="text-slate-400">Wt:</span>
                <span className="font-bold text-slate-900">
                  {patient.weight} {patient.weightUnit || (patient.weight.toLowerCase().includes('g') ? '' : 'kg')}
                </span>
              </div>
            )}

            {patient.bp && (
              <div className="flex items-center gap-1">
                <span className="text-slate-400">BP:</span>
                <span className="font-bold text-rose-700">{patient.bp}</span>
              </div>
            )}

            {patient.phone && (
              <div className="flex items-center gap-1">
                <span className="text-slate-400">Mob:</span>
                <span className="font-bold font-mono text-slate-900">{patient.phone}</span>
              </div>
            )}
          </div>

          {/* MAIN BODY: 2 Columns (Clinical Notes | Rx Medicines) */}
          <div className={`grid grid-cols-12 ${isUltraTight ? 'gap-4 mt-1.5' : isTight ? 'gap-5 mt-2' : isCompact ? 'gap-5 mt-3' : 'gap-6 mt-4'} flex-1`}>
            
            {/* LEFT COLUMN: Clinical Notes (C/C, O/E, Investigations, Diagnosis) */}
            <div className={`col-span-4 border-r border-slate-200 flex flex-col justify-between ${isUltraTight ? 'pr-2.5 text-[9.5px]' : isTight ? 'pr-3 text-[10px]' : isCompact ? 'pr-3.5 text-[10.5px]' : 'pr-4 text-[11px]'}`}>
              <div className={isUltraTight ? 'space-y-1.5' : isTight ? 'space-y-2' : isCompact ? 'space-y-2.5' : 'space-y-4'}>
              
              {/* Show clinical notes primarily on Page 1 */}
              {pageNumber === 1 ? (
                <>
                  {/* Chief Complaints (C/C) */}
                  {complaints.length > 0 && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-teal-900 border-b border-teal-200 pb-0.5 mb-1.5 flex items-center justify-between">
                        <span>C / C :</span>
                      </h3>
                      <ul className="space-y-1 text-slate-700">
                        {complaints.map((c, i) => (
                          <li key={i} className="leading-snug">
                            • {c.text}
                            {c.duration ? (
                              <span className="text-slate-500 font-normal"> ({c.duration})</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Past History */}
                  {pastHistory.length > 0 && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-teal-900 border-b border-teal-200 pb-0.5 mb-1.5 flex items-center justify-between">
                        <span>Past History :</span>
                      </h3>
                      <ul className="space-y-1 text-slate-700">
                        {pastHistory.map((c, i) => (
                          <li key={i} className="leading-snug">
                            • {c.text}
                            {c.duration ? (
                              <span className="text-slate-500 font-normal"> ({c.duration})</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* On Examination (O/E) */}
                  {(vitals.bp || vitals.pulse || vitals.temp || vitals.spo2 || vitals.rbs || vitals.heart || vitals.lungs || vitals.abdomen || (Array.isArray(vitals.customOE) && vitals.customOE.length > 0)) && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-teal-900 border-b border-teal-200 pb-0.5 mb-1.5">
                        O / E :
                      </h3>
                      <div className="space-y-1 text-slate-700 font-mono text-[10.5px]">
                        {vitals.bp && (
                          <div>
                            BP: <span className="font-semibold text-slate-900">
                              {vitals.bp.trim().toUpperCase() === 'N' ? 'N' : `${vitals.bp} mmHg`}
                            </span>
                          </div>
                        )}
                        {vitals.pulse && (
                          <div>
                            Pulse: <span className="font-semibold text-slate-900">
                              {vitals.pulse.trim().toUpperCase() === 'N' ? 'N' : `${vitals.pulse} /min`}
                            </span>
                          </div>
                        )}
                        {vitals.temp && (
                          <div>
                            Temp: <span className="font-semibold text-slate-900">
                              {vitals.temp.trim().toUpperCase() === 'N' ? 'N' : `${vitals.temp} °F`}
                            </span>
                          </div>
                        )}
                        {vitals.spo2 && (
                          <div>
                            SpO2: <span className="font-semibold text-slate-900">
                              {vitals.spo2.trim().toUpperCase() === 'N' ? 'N' : (vitals.spo2.includes('%') ? vitals.spo2 : `${vitals.spo2}%`)}
                            </span>
                          </div>
                        )}
                        {/* Weight shows only in header Wt, never duplicated in O/E */}
                        {vitals.rbs && (
                          <div>
                            RBS: <span className="font-semibold text-slate-900">
                              {vitals.rbs.trim().toUpperCase() === 'N' ? 'N' : `${vitals.rbs} mmol/L`}
                            </span>
                          </div>
                        )}
                        {vitals.heart && (
                          <div>
                            Heart: <span className="font-semibold text-slate-900">{vitals.heart}</span>
                          </div>
                        )}
                        {vitals.lungs && (
                          <div>
                            Lungs: <span className="font-semibold text-slate-900">{vitals.lungs}</span>
                          </div>
                        )}
                        {vitals.abdomen && (
                          <div>
                            Abdomen: <span className="font-semibold text-slate-900">{vitals.abdomen}</span>
                          </div>
                        )}
                        {Array.isArray(vitals.customOE) && vitals.customOE.map((item, idx) => (
                          <div key={idx}>
                            {item.label ? `${item.label}: ` : ''}
                            <span className="font-semibold text-slate-900">{item.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Drug History (D/H) */}
                  {vitals.drugHistory && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-teal-900 border-b border-teal-200 pb-0.5 mb-1">
                        D / H :
                      </h3>
                      <p className="font-semibold text-slate-900 text-[10.5px] leading-snug whitespace-pre-line">
                        {vitals.drugHistory}
                      </p>
                    </div>
                  )}

                  {/* Diagnosis (Dx) */}
                  {diagnosis && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-teal-900 border-b border-teal-200 pb-0.5 mb-1">
                        Diagnosis :
                      </h3>
                      <p className="font-bold text-slate-900 text-xs leading-snug">
                        {diagnosis}
                      </p>
                    </div>
                  )}

                  {/* Investigations Advised (Inv) - Auto-compacts into 2 columns when > 12 tests so it never overlaps footer/QR */}
                  {investigations.length > 0 && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-teal-900 border-b border-teal-200 pb-0.5 mb-1">
                        Inv. Advised :
                      </h3>
                      <ul className={`${
                        investigations.length > 12
                          ? 'grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9px] leading-tight'
                          : investigations.length > 8
                            ? 'space-y-0.5 text-[10px] leading-tight'
                            : 'space-y-1'
                      } text-slate-700`}>
                        {investigations.map((inv, i) => (
                          <li key={i} className="leading-snug break-words">
                            {i + 1}. {inv}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                /* Page 2 continuation note (No C/C or Investigations repeated on Page 2) */
                <div className="text-slate-400 italic text-[10px]">
                  <p className="font-semibold text-teal-800">Page {pageNumber} (Continuation)</p>
                </div>
              )}
              </div>

              {/* FORMAT 5: Fixed Bottom-Left QR Code inside Clinical Column */}
              {settings.format === 'format5' && isLastPage && (
                <div className="mt-auto pt-3 pb-1 flex justify-start shrink-0">
                  {canShowQr ? (
                    <div className="flex flex-col items-center">
                      <div className="p-0.5 bg-white border border-slate-300 rounded shadow-2xs">
                        <QRCodeSVG
                          value={`${typeof window !== 'undefined' && window.location.origin && !window.location.origin.includes('localhost') ? window.location.origin : 'https://www.amarprescription.top'}/?rx=${encodeURIComponent(patient.rxId)}`}
                          size={isUltraTight ? 44 : isTight ? 48 : isCompact ? 52 : 56}
                          level="M"
                          includeMargin={false}
                        />
                      </div>
                      <span className={`${isUltraTight ? 'text-[6.5px]' : 'text-[7px]'} font-bold text-teal-900 tracking-tight leading-tight text-center mt-0.5 max-w-[100px]`}>
                        প্রেসক্রিপশন এর PDF ও সিরিয়াল নিতে স্ক্যান করুন
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenPricing}
                      className={previewOnly ? 'hidden' : 'no-print group flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 hover:bg-amber-100 hover:border-amber-400 transition-all cursor-pointer shadow-2xs text-center'}
                      title="স্মার্ট কিউআর কোড আনলক করতে ক্লিক করুন"
                    >
                      <div className="flex items-center gap-1">
                        <Lock className="w-3 h-3 text-amber-800" />
                        <span className="text-[8px] font-black uppercase tracking-tight text-amber-950">Smart QR</span>
                        <span className="text-[7px] bg-amber-400 text-slate-950 px-1 rounded font-black">VIP</span>
                      </div>
                      <span className="text-[7px] text-amber-800 font-bold group-hover:underline mt-0.5">
                        লকড • আপগ্রেড
                      </span>
                    </button>
                  )}
                </div>
              )}

            </div>

            {/* RIGHT COLUMN: Rx Medicines & Doctor Signature */}
            <div className="col-span-8 pl-1 flex flex-col justify-between">
              
              <div>
                {/* Classical Medical Rx Symbol */}
                <div className={`${isUltraTight ? 'text-xl mb-1' : isTight ? 'text-2xl mb-1.5' : 'text-3xl mb-3'} font-black font-serif text-teal-950 select-none flex items-center justify-between`}>
                  <span>℞</span>
                  {isMultiPage && (
                    <span className="text-[10px] font-sans font-normal text-slate-400">
                      Page {pageNumber} of {settings.pageCount}
                    </span>
                  )}
                </div>

                {/* Medicine List */}
                {pageMeds.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 italic text-xs">
                    {pageNumber === 1 ? 'কোনো ঔষধ প্রেসক্রাইব করা হয়নি।' : 'কোনো ঔষধ বাকি নেই।'}
                  </div>
                ) : (
                  <div className={isUltraTight ? 'space-y-1' : isTight ? 'space-y-1.5' : isCompact ? 'space-y-2' : 'space-y-3.5'}>
                    {pageMeds.map((med, idx) => {
                      const globalIdx = isMultiPage && pageNumber === 2 ? splitIndex + idx : idx;
                      return (
                        <div key={med.id || globalIdx} className={isAnyCompact ? 'space-y-0.5' : 'space-y-1'}>
                          
                          {/* Line 1: Type + Brand + Strength + (Generic) */}
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className={`font-bold text-slate-700 ${isUltraTight ? 'text-[9.5px]' : isTight ? 'text-[10px]' : 'text-[11px]'}`}>
                              {globalIdx + 1}.
                            </span>
                            <span className={`font-bold text-teal-800 ${isUltraTight ? 'text-[9.5px]' : isTight ? 'text-[10px]' : 'text-[11px]'} uppercase tracking-wider`}>
                              {med.type}.
                            </span>
                            <span className={`font-black text-slate-900 ${isUltraTight ? 'text-[11px]' : isTight ? 'text-[12px]' : isCompact ? 'text-[12.5px]' : 'text-sm'}`}>
                              {med.brandName}
                            </span>
                            {med.strength && (
                              <span className={`font-semibold text-slate-700 ${isUltraTight ? 'text-[9.5px]' : isTight ? 'text-[10px]' : 'text-xs'}`}>
                                {med.strength}
                              </span>
                            )}
                            {med.genericName && (
                              <span className={`text-slate-500 italic ${isUltraTight ? 'text-[8.5px]' : isTight ? 'text-[9px]' : 'text-[10.5px]'}`}>
                                ({med.genericName})
                              </span>
                            )}
                          </div>

                          {/* Line 2: Dosage with Vertical Stacked Fraction, Unit, Instructions, Duration */}
                          <div className={`${isUltraTight ? 'pl-3 gap-x-2' : isTight ? 'pl-3.5 gap-x-2.5' : 'pl-6 gap-x-3'} flex flex-wrap items-center gap-y-0.5 ${isUltraTight ? 'text-[9.5px]' : isTight ? 'text-[10px]' : 'text-xs'} text-slate-800 font-medium`}>
                            
                            {/* Dosage: clean Bengali digits, no four-corner shadow box */}
                            {med.dosage && (
                              <span className={`inline-flex items-center font-bold text-slate-900 tracking-wide ${isUltraTight ? 'text-[10px]' : isTight ? 'text-[11px]' : isCompact ? 'text-[11.5px]' : 'text-[13px]'}`}>
                                {renderWithFractions(med.dosage, isUltraTight ? 'xs' : isTight ? 'sm' : isCompact ? 'sm' : 'md')}
                              </span>
                            )}

                            {/* Unit e.g. চামচ, ফোঁটা, মিলি, পাম্প, কাপ */}
                            {med.unit && (
                              <span className="text-slate-800 font-bold">
                                {renderWithFractions(med.unit, isUltraTight ? 'xs' : 'sm')}
                              </span>
                            )}

                            {/* Timing / Instructions */}
                            {med.instruction && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-slate-800 font-semibold">
                                  {renderWithFractions(med.instruction, isUltraTight ? 'xs' : 'sm')}
                                </span>
                              </>
                            )}

                            {/* Duration */}
                            {med.duration && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className={`text-slate-700 font-bold bg-amber-50 rounded border border-amber-200/60 ${isUltraTight ? 'px-1 py-0 text-[9px]' : isTight ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[11px]'}`}>
                                  {med.duration}
                                </span>
                              </>
                            )}

                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* FORMAT 3, 4 & 5: Advice & Next Follow-Up placed directly UNDER the Medicine list */}
              {(settings.format === 'format3' || settings.format === 'format4' || settings.format === 'format5') && isLastPage && (adviceList.length > 0 || nextVisit || specialNote) && (
                <div className={`${isUltraTight ? 'mt-2 pt-1.5 space-y-1' : isTight ? 'mt-2.5 pt-2 space-y-1.5' : 'mt-4 pt-3 space-y-2.5'} border-t border-slate-200 text-xs`}>
                  {(adviceList.length > 0 || specialNote) && (
                    <div className={isUltraTight ? 'space-y-0.5' : 'space-y-1'}>
                      <h4 className={`font-bold text-teal-950 uppercase tracking-wider ${isUltraTight ? 'text-[9.5px]' : 'text-[11px]'}`}>
                        উপদেশ (Advice) :
                      </h4>
                      {adviceList.length > 0 && (
                        <ul className={`${isUltraTight ? 'space-y-0 text-[9px] leading-tight' : isTight ? 'space-y-0.5 text-[9.5px] leading-tight' : 'space-y-0.5 text-slate-700 text-[11px]'}`}>
                          {adviceList.map((adv, i) => (
                            <li key={i} className="leading-snug">
                              • {adv}
                            </li>
                          ))}
                        </ul>
                      )}
                      {specialNote && (
                        <p className={`${isUltraTight ? 'text-[8.5px]' : 'text-[10px]'} text-slate-600 italic pt-0.5`}>
                          নোট: {specialNote}
                        </p>
                      )}
                    </div>
                  )}

                  {nextVisit && (
                    <div className={`inline-block text-left bg-teal-50/70 ${isUltraTight ? 'p-1' : 'p-1.5'} rounded-lg border border-teal-100`}>
                      <span className={`block ${isUltraTight ? 'text-[8.5px]' : 'text-[10px]'} font-bold text-teal-900 uppercase`}>
                        পরবর্তী পরামর্শের তারিখ (Next Consultation Date) :
                      </span>
                      <span className={`font-bold ${isUltraTight ? 'text-[10px]' : 'text-xs'} text-teal-950`}>
                        {nextVisit}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Doctor Signature: Placed in the yellow marked area (bottom-right of Rx column, right above the bottom horizontal line) */}
              {isLastPage && (
                <div className={`mt-auto ${isUltraTight ? 'pt-2' : isTight ? 'pt-3' : 'pt-4'} flex justify-end pb-1`}>
                  <div className="inline-block border-t border-slate-400 pt-0.5 text-center min-w-[130px]">
                    <span className={`block ${isUltraTight ? 'text-[9.5px]' : 'text-[11px]'} font-bold text-slate-800`}>
                      {doctor.name || doctor.full_name || 'ADMIN'}
                    </span>
                  </div>
                </div>
              )}

            </div>
          </div>

          {/* ADVICE & FOLLOW-UP SECTION (Format 1 & 2) OR Bottom QR Only (Format 4) */}
          {isLastPage && (
            ((settings.format !== 'format3' && settings.format !== 'format4' && settings.format !== 'format5') && (adviceList.length > 0 || nextVisit || specialNote || (settings.format === 'format2' && canShowQr))) ||
            (settings.format === 'format4')
          ) && (
            <div className={`${isUltraTight ? 'pt-1.5' : isTight ? 'pt-2' : isCompact ? 'pt-2.5' : 'pt-4'} border-t-2 border-slate-200 grid grid-cols-12 gap-3 text-xs items-end shrink-0`}>
              
              {/* Advice (Only in Format 1 & 2; Format 3, 4 & 5 show Advice under Medicine list) */}
              {settings.format !== 'format3' && settings.format !== 'format4' && settings.format !== 'format5' && (
                <div className={`${settings.format === 'format2' ? (nextVisit ? 'col-span-6' : 'col-span-8') : (nextVisit ? 'col-span-8' : 'col-span-12')} ${isUltraTight ? 'space-y-0.5' : 'space-y-1'}`}>
                  <h4 className={`font-bold text-teal-950 uppercase tracking-wider ${isUltraTight ? 'text-[9.5px]' : 'text-[11px]'}`}>
                    উপদেশ (Advice) :
                  </h4>
                  <ul className={`${isUltraTight ? 'space-y-0 text-[9px] leading-tight' : isTight ? 'space-y-0.5 text-[9.5px] leading-tight' : 'space-y-0.5 text-slate-700 text-[11px]'}`}>
                    {adviceList.map((adv, i) => (
                      <li key={i} className="leading-snug">
                        • {adv}
                      </li>
                    ))}
                  </ul>

                  {specialNote && (
                    <p className={`${isUltraTight ? 'text-[8.5px]' : 'text-[10px]'} text-slate-600 italic pt-0.5`}>
                      নোট: {specialNote}
                    </p>
                  )}
                </div>
              )}

              {/* Format 2 & Format 4: Bottom QR Code (Format 2 right beside Next Consultation Date; Format 4 centered) */}
              {(settings.format === 'format2' || settings.format === 'format4') ? (
                <div className={`${settings.format === 'format4' ? 'col-span-12 justify-center' : (nextVisit ? 'col-span-6 justify-end' : 'col-span-4 justify-end')} flex items-end gap-3`}>
                  {settings.format === 'format2' && nextVisit && (
                    <div className="flex-1 max-w-[240px]">
                      <div className={`text-left bg-teal-50/70 ${isUltraTight ? 'p-1' : 'p-1.5'} rounded-lg border border-teal-100`}>
                        <span className={`block ${isUltraTight ? 'text-[8.5px]' : 'text-[10px]'} font-bold text-teal-900 uppercase`}>
                          পরবর্তী পরামর্শের তারিখ (Next Consultation Date) :
                        </span>
                        <span className={`font-bold ${isUltraTight ? 'text-[10px]' : 'text-xs'} text-teal-950`}>
                          {nextVisit}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* QR Code on the right */}
                  <div className="shrink-0 flex flex-col items-center justify-center text-center pb-0.5">
                    {canShowQr ? (
                      <div className="flex flex-col items-center">
                        <div className="p-0.5 bg-white border border-slate-300 rounded shadow-2xs">
                          <QRCodeSVG
                            value={`${typeof window !== 'undefined' && window.location.origin && !window.location.origin.includes('localhost') ? window.location.origin : 'https://www.amarprescription.top'}/?rx=${encodeURIComponent(patient.rxId)}`}
                            size={isUltraTight ? 44 : isTight ? 48 : isCompact ? 52 : 58}
                            level="M"
                            includeMargin={false}
                          />
                        </div>
                        <span className={`${isUltraTight ? 'text-[6.5px]' : 'text-[7.5px]'} font-bold text-teal-900 tracking-tight mt-0.5 whitespace-nowrap`}>
                          প্রেসক্রিপশন এর PDF ও সিরিয়াল নিতে স্ক্যান করুন
                        </span>
                      </div>
                    ) : (
                      /* Screen-only Lock indicator when QR is locked/not enabled (no-print) */
                      <button
                        type="button"
                        onClick={onOpenPricing}
                        className={previewOnly ? 'hidden' : 'no-print group flex flex-col items-center justify-center p-1.5 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 hover:bg-amber-100 hover:border-amber-400 transition-all cursor-pointer shadow-2xs text-center'}
                        title="স্মার্ট কিউআর কোড আনলক করতে ক্লিক করুন"
                      >
                        <div className="w-6 h-6 rounded-lg bg-amber-200/90 text-amber-900 flex items-center justify-center mb-0.5 group-hover:scale-105 transition-transform shadow-2xs">
                          <Lock className="w-3 h-3 text-amber-800" />
                        </div>
                        <span className="text-[7px] font-black uppercase tracking-tight text-amber-950 flex items-center gap-0.5 whitespace-nowrap">
                          <span>Smart QR</span>
                          <span className="text-[6px] bg-amber-400 text-slate-950 px-0.5 rounded font-black">VIP</span>
                        </span>
                        <span className="text-[6.5px] text-amber-800 font-bold group-hover:underline mt-0.5">
                          লকড • আপগ্রেড
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* Format 1 / Default Next Consultation Date Area */
                nextVisit && (
                  <div className="col-span-4 flex flex-col justify-end text-right">
                    <div className={`text-left bg-teal-50/70 ${isUltraTight ? 'p-1' : 'p-1.5'} rounded-lg border border-teal-100`}>
                      <span className={`block ${isUltraTight ? 'text-[8.5px]' : 'text-[10px]'} font-bold text-teal-900 uppercase`}>
                        পরবর্তী পরামর্শের তারিখ (Next Consultation Date) :
                      </span>
                      <span className={`font-bold ${isUltraTight ? 'text-[10px]' : 'text-xs'} text-teal-950`}>
                        {nextVisit}
                      </span>
                    </div>
                  </div>
                )
              )}

            </div>
          )}

        </div>

        {/* FOOTER: Software Branding & Chamber Emergency Note OR Blank space */}
        {settings.showFooter ? (
          <div className={`prescription-footer shrink-0 ${isUltraTight ? 'pt-1 pb-0 text-[8.5px]' : isTight ? 'pt-1.5 pb-0.5 text-[9px]' : 'pt-2 pb-1 text-[10px]'} mt-2 border-t border-slate-200 text-center space-y-0.5 text-slate-500`}>
            {doctor.emergencyNote && (
              <p className="text-slate-600 font-medium">
                {doctor.emergencyNote}
              </p>
            )}
            {/* Watermark Branding: Admin override or Plan Default (Free = Watermark On, Standard/Enterprise = Clean Pad) */}
            {shouldShowWatermark && (
              <div className="pt-1">
                <div className="flex items-center justify-center gap-2 font-medium text-slate-500 flex-wrap text-[9.5px] leading-tight">
                  <img src="/logo.png" alt="AmarPrescription" className="h-3.5 w-auto object-contain inline-block" />
                  <span>Digital Prescription generated via <a href="https://www.amarprescription.top" target="_blank" rel="noopener noreferrer" className="font-bold text-teal-800 hover:underline">AmarPrescription</a></span>
                  <span className="text-slate-400">|</span>
                  <span className="text-slate-600">Support: <span className="font-semibold text-slate-800 font-mono">01780-960370</span></span>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Blank Footer Space for hospital/chamber pre-printed footer - preserves height in print too */
          <div 
            style={{ height: `${settings.footerHeightMm}mm`, minHeight: `${settings.footerHeightMm}mm` }} 
            className="fluid-blank-footer w-full border-t border-dashed border-teal-200/60 print:border-none flex items-center justify-center text-slate-400 text-[10px] bg-slate-50/50 print:bg-transparent rounded-lg mt-auto shrink-0"
          >
            <span className="no-print">ফাঁকা ফুটার স্পেস ({settings.footerHeightMm}mm) — প্যাডের নিজস্ব ফুটার প্রিন্ট থাকবে</span>
          </div>
        )}

        {/* Page Number indicator */}
        {isMultiPage && (
          <div className="absolute bottom-2 right-4 text-[9px] text-slate-400 font-mono no-print">
            Page {pageNumber} of {settings.pageCount}
          </div>
        )}

      </div>
    );
  };

  return (
    <div className="w-full flex flex-col items-center">
      
      {/* Dynamic @page CSS injected directly based on doctor's selected Paper Size */}
      <style>{`
        @media print {
          @page {
            size: ${settings.fluidPrint ? 'auto' : `${settings.paperSize === 'Letter' ? 'letter' : 'A4'} portrait`};
            margin: 0 !important;
          }
          body > *:not(#root) {
            display: none !important;
          }
          html, body, #root, #root > div, main, main > div, div.print\:static {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            width: 100% !important;
            max-width: 100% !important;
            min-width: 100% !important;
            height: auto !important;
            min-height: auto !important;
            border: none !important;
            box-shadow: none !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .prescription-paper {
            width: 100% !important;
            max-width: 100% !important;
            min-width: 100% !important;
            height: ${settings.fluidPrint ? '100vh' : settings.paperSize === 'Letter' ? '278mm' : '296mm'} !important;
            min-height: ${settings.fluidPrint ? '100vh' : settings.paperSize === 'Letter' ? '278mm' : '296mm'} !important;
            box-sizing: border-box !important;
            padding: ${settings.fluidPrint ? (medicines.length > 13 ? '1.9vw 4.7vw 1.4vw 4.7vw' : medicines.length > 10 ? '2.8vw 5.2vw 1.9vw 5.2vw' : '3.8vw 5.7vw 2.8vw 5.7vw') : medicines.length > 13 ? '4mm 10mm 3mm 10mm' : medicines.length > 10 ? '6mm 11mm 4mm 11mm' : '8mm 12mm 6mm 12mm'} !important; /* Compact, safe medical margin with dynamic auto-fit */
            margin: 0 auto !important;
            border: none !important;
            border-width: 0 !important;
            border-style: none !important;
            border-color: transparent !important;
            outline: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            transform: none !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-after: avoid !important;
            break-after: avoid !important;
            overflow: hidden !important;
            -webkit-font-smoothing: subpixel-antialiased !important;
            text-rendering: geometricPrecision !important;
          }

          .prescription-paper:last-child {
            page-break-after: avoid !important;
            break-after: avoid !important;
            margin-bottom: 0 !important;
          }

          /* Super Sharp & Dark Print Rendering for Laser Printers */
          .prescription-paper * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            text-shadow: none !important;
          }

          /* Strictly eliminate outer container line/scrollbar in print */
          .prescription-paper,
          .prescription-paper.border,
          div.prescription-paper {
            outline: none !important;
            border: none !important;
            border-width: 0 !important;
            border-style: none !important;
            border-color: transparent !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }

          /* Eliminate mobile/tablet scrollbars and print margins */
          ::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
          }
          * {
            scrollbar-width: none !important;
          }

          /* High Contrast Black & White Laser Mode */
          .prescription-paper.print-bw {
            color: #000000 !important;
            filter: grayscale(100%) contrast(140%) !important;
          }
          .prescription-paper.print-bw * {
            color: #000000 !important;
            border-color: #000000 !important;
          }
          .prescription-paper.print-bw h1,
          .prescription-paper.print-bw h2,
          .prescription-paper.print-bw h3,
          .prescription-paper.print-bw h4,
          .prescription-paper.print-bw .font-bold,
          .prescription-paper.print-bw .font-black,
          .prescription-paper.print-bw .font-semibold {
            color: #000000 !important;
            font-weight: 800 !important;
          }
          .prescription-paper.print-bw .text-slate-400,
          .prescription-paper.print-bw .text-slate-500,
          .prescription-paper.print-bw .text-slate-600,
          .prescription-paper.print-bw .text-slate-700 {
            color: #111111 !important;
          }

          /* Enhanced Contrast for Standard Color Mode Laser Print */
          .prescription-paper.print-color h1 {
            color: #0f4c47 !important;
            font-weight: 800 !important;
          }
          .prescription-paper.print-color .text-slate-500,
          .prescription-paper.print-color .text-slate-600 {
            color: #334155 !important;
          }
          .prescription-paper.print-color .text-slate-400 {
            color: #475569 !important;
          }

          /* Strictly prevent accidental 2nd page when 1 page is chosen */
          .prescription-paper:last-child {
            page-break-after: avoid !important;
            break-after: avoid !important;
          }
          .prescription-footer {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            margin-top: auto !important;
          }
          .no-print {
            display: none !important;
          }
${settings.fluidPrint ? buildFluidPrintCss(medicines.length) : ''}
        }
      `}</style>

      {/* Floating Action & Customization Toolbar (Screen Only, hidden in public patient viewer) */}
      {!hideToolbar && (
        <div className="no-print w-full flex flex-col gap-2.5 mb-4 bg-white/95 backdrop-blur-md p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs">
        
        {/* Top row: Status, Multi-page pills, Print button */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span className="text-xs font-bold text-slate-800">Prescription Preview</span>
            
            {/* Quick Page Count Switcher (1 Page vs 2 Pages) */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => onUpdatePrintSettings({ ...settings, pageCount: 1 })}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  settings.pageCount === 1
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="1 Page Print (Ideal for 1-10 medicines)"
              >
                1 Page
              </button>
              <button
                type="button"
                onClick={() => onUpdatePrintSettings({ ...settings, pageCount: 2 })}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  settings.pageCount > 1
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="2 Pages Print (Ideal for 11-20 medicines)"
              >
                2 Pages
              </button>
            </div>

            {/* Friendly Alert when too many medicines on 1 single page */}
            {medicines.length > 10 && settings.pageCount === 1 && (
              <button
                type="button"
                onClick={() => onUpdatePrintSettings({ ...settings, pageCount: 2 })}
                className="text-[10.5px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all shadow-2xs animate-pulse"
                title="Click to split into 2 pages"
              >
                <span>⚠️ {medicines.length} Medicines! Click to split into 2 Pages</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Format 1 / 2 / 3 / 4 Switcher with Undo */}
            <div className="flex flex-wrap items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs gap-0.5">
              {[
                { id: 'format1', label: 'Format 1', sub: '(Top QR)' },
                { id: 'format2', label: 'Format 2', sub: '(Bottom QR)' },
                { id: 'format3', label: 'Format 3', sub: '(Top QR + Under Advice)' },
                { id: 'format4', label: 'Format 4', sub: '(Bottom QR + Under Advice)' },
                { id: 'format5', label: 'Format 5', sub: '(Left QR + Under Advice)' },
              ].map((fmt) => {
                const isSelected = (settings.format || 'format1') === fmt.id || (fmt.id === 'format1' && !['format2', 'format3', 'format4', 'format5'].includes(settings.format));
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onUpdatePrintSettings({ ...settings, format: fmt.id })}
                    className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? 'bg-teal-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title={`${fmt.label} ${fmt.sub}`}
                  >
                    <span>{fmt.label}</span>
                    <span className="text-[9px] opacity-80 hidden sm:inline">{fmt.sub}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick Undo button if non-default format is active */}
            {settings.format && settings.format !== 'format1' && (
              <button
                type="button"
                onClick={() => onUpdatePrintSettings({ ...settings, format: 'format1' })}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition-all cursor-pointer shadow-2xs"
                title="Return to Format 1 (Undo)"
              >
                <RotateCcw className="w-3 h-3 text-amber-800" />
                <span>Undo</span>
              </button>
            )}

            {/* Quick Print Mode Switcher (Color / Black & White Laser) */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => onUpdatePrintSettings({ ...settings, printMode: 'color' })}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  settings.printMode !== 'bw'
                    ? 'bg-white text-teal-800 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="Color Print"
              >
                Color
              </button>
              <button
                type="button"
                onClick={() => onUpdatePrintSettings({ ...settings, printMode: 'bw' })}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  settings.printMode === 'bw'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="Black & White (Crisp Laser Print)"
              >
                B&W (Laser)
              </button>
            </div>

            {/* Fluid Print toggle: auto-scale to any paper size */}
            <button
              type="button"
              onClick={() => onUpdatePrintSettings({ ...settings, fluidPrint: !settings.fluidPrint })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                settings.fluidPrint
                  ? 'bg-teal-600 text-white border-teal-700 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title="Fluid Print: auto-scales to A4, Letter, Legal and all paper sizes chosen in the print dialog"
              aria-pressed={settings.fluidPrint}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Fluid Print {settings.fluidPrint ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowConfig(!showConfig)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                showConfig
                  ? 'bg-teal-50 text-teal-800 border-teal-300 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title="Configure Header, Footer and Page Count"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Pad Settings</span>
              <ChevronDown className={`w-3 h-3 transition-transform ${showConfig ? 'rotate-180' : ''}`} />
            </button>

            {onPreviewOnly && (
              <button
                type="button"
                onClick={onPreviewOnly}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-white hover:bg-amber-50 text-amber-700 border border-amber-500 rounded-xl text-xs font-bold shadow-sm hover:shadow-md transition-all cursor-pointer"
                title="Preview only in a new tab — does not save"
              >
                <Eye className="w-4 h-4" /> Preview
              </button>
            )}

            {onSaveOnly && (
              <button
                type="button"
                onClick={onSaveOnly}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-white hover:bg-teal-50 text-teal-700 border border-teal-600 rounded-xl text-xs font-bold shadow-sm hover:shadow-md transition-all cursor-pointer"
                title="Save only, no print — for follow-up patients"
              >
                <Save className="w-4 h-4" /> Save
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition-all cursor-pointer"
              title="Print Prescription & Save to Database"
            >
              <Printer className="w-4 h-4" /> Print and Save
            </button>
          </div>
        </div>

        {/* Dropdown Customizer Bar for Header/Footer & Multi-Page */}
        {showConfig && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs bg-slate-50/70 p-3 rounded-xl">
            
            {/* 0. Prescription Format Selection (Format 1 - 4 with Undo) */}
            <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <LayoutTemplate className="w-3.5 h-3.5 text-teal-600" />
                  Prescription Format
                </span>
                {settings.format && settings.format !== 'format1' && (
                  <button
                    type="button"
                    onClick={() => onUpdatePrintSettings({ ...settings, format: 'format1' })}
                    className="text-[10px] text-amber-700 hover:text-amber-900 font-bold flex items-center gap-0.5 cursor-pointer bg-amber-50 hover:bg-amber-100 px-1.5 py-0.5 rounded border border-amber-200"
                    title="Reset to Format 1"
                  >
                    <RotateCcw className="w-2.5 h-2.5" /> Undo
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 rounded-md border border-slate-200 bg-slate-50 p-0.5 gap-1">
                {[
                  { id: 'format1', name: 'Format 1', desc: 'Top QR • Bottom Advice' },
                  { id: 'format2', name: 'Format 2', desc: 'Bottom QR • Bottom Advice' },
                  { id: 'format3', name: 'Format 3', desc: 'Top QR • Under Rx Advice' },
                  { id: 'format4', name: 'Format 4', desc: 'Bottom QR • Under Rx Advice' },
                  { id: 'format5', name: 'Format 5', desc: 'Fixed Left QR • Under Rx Advice' },
                ].map((fmt) => {
                  const isSelected = (settings.format || 'format1') === fmt.id || (fmt.id === 'format1' && !['format2', 'format3', 'format4', 'format5'].includes(settings.format));
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => onUpdatePrintSettings({ ...settings, format: fmt.id })}
                      className={`py-1 px-1.5 text-xs font-bold rounded transition-all cursor-pointer text-left ${
                        isSelected
                          ? 'bg-teal-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{fmt.name}</span>
                        {isSelected && <CheckCircle className="w-3 h-3 text-white" />}
                      </div>
                      <span className="text-[8.5px] block opacity-85 font-normal">{fmt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            
            {/* 0.1 Page Count Selection (1 Page vs 2 Pages) */}
            <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
              <span className="font-bold text-slate-700 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-teal-600" />
                Page Count
              </span>
              <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5 gap-1">
                <button
                  type="button"
                  onClick={() => onUpdatePrintSettings({ ...settings, pageCount: 1 })}
                  className={`flex-1 py-1 px-1.5 text-xs font-bold rounded transition-all cursor-pointer text-left ${
                    settings.pageCount === 1
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>1 Page</span>
                    {settings.pageCount === 1 && <CheckCircle className="w-3 h-3 text-white" />}
                  </div>
                  <span className="text-[9px] block opacity-85 font-normal">1-10 medicines</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePrintSettings({ ...settings, pageCount: 2 })}
                  className={`flex-1 py-1 px-1.5 text-xs font-bold rounded transition-all cursor-pointer text-left ${
                    settings.pageCount > 1
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>2 Pages</span>
                    {settings.pageCount > 1 && <CheckCircle className="w-3 h-3 text-white" />}
                  </div>
                  <span className="text-[9px] block opacity-85 font-normal">11-20 medicines</span>
                </button>
              </div>
              <p className="text-[10px] text-slate-400">
                {settings.pageCount > 1
                  ? '2 Pages active: with more medicines, the prescription automatically splits and prints on 2 pages.'
                  : '1 Page active: up to 8-10 medicines fit neatly on one page.'}
              </p>
            </div>
            
            {/* 1. Header Toggle & Gap (Faka Header) + Footer card under it */}
            <div className="space-y-3">
            <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  {settings.showHeader ? <Eye className="w-3.5 h-3.5 text-teal-600" /> : <EyeOff className="w-3.5 h-3.5 text-rose-500" />}
                  Header
                </span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.showHeader}
                    onChange={(e) => onUpdatePrintSettings({ ...settings, showHeader: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-4 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-teal-600"></div>
                </label>
              </div>
              <p className="text-[10px] text-slate-500">
                {settings.showHeader ? 'Header will be printed' : 'Header space will stay blank (pre-printed pad)'}
              </p>
              {!settings.showHeader && (
                <div className="flex items-center gap-1 pt-1">
                  <span className="text-[10px] text-slate-500">Height:</span>
                  <input
                    type="number"
                    min="15"
                    max="90"
                    value={settings.headerHeightMm}
                    onChange={(e) => onUpdatePrintSettings({ ...settings, headerHeightMm: Number(e.target.value) })}
                    className="w-14 px-1.5 py-0.5 border border-slate-200 rounded text-center text-xs font-semibold"
                  />
                  <span className="text-[10px] text-slate-500">mm</span>
                </div>
              )}
            </div>

            {/* 1.1 Footer Toggle & Gap — only when admin turned the footer
                off for this doctor; the doctor can turn the printed
                footer on/off and set the blank space height in mm. */}
            {adminFooterOff && (
              <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 flex items-center gap-1">
                    {settings.showFooter ? <Eye className="w-3.5 h-3.5 text-teal-600" /> : <EyeOff className="w-3.5 h-3.5 text-rose-500" />}
                    Footer
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.showFooter}
                      onChange={(e) => onUpdatePrintSettings({ ...settings, footerOverrideShow: e.target.checked })}
                      className="sr-only peer"
                      aria-label="Footer"
                    />
                    <div className="w-8 h-4 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-teal-600"></div>
                  </label>
                </div>
                <p className="text-[10px] text-slate-500">
                  {settings.showFooter ? 'Footer will be printed' : 'Footer space will stay blank (pre-printed pad)'}
                </p>
                {!settings.showFooter && (
                  <div className="flex items-center gap-1 pt-1">
                    <span className="text-[10px] text-slate-500">Height:</span>
                    <select
                      value={[0, 10, 15, 20, 25, 30, 40, 50].includes(settings.footerHeightMm) ? settings.footerHeightMm : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          onUpdatePrintSettings({ ...settings, footerHeightMm: Number(e.target.value) });
                        }
                      }}
                      className="px-1.5 py-0.5 border border-slate-200 rounded text-xs font-semibold bg-white"
                      aria-label="Footer height in mm"
                    >
                      {[0, 10, 15, 20, 25, 30, 40, 50].map((mm) => (
                        <option key={mm} value={mm}>{mm} mm</option>
                      ))}
                      <option value="custom">Custom</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      max="80"
                      value={settings.footerHeightMm}
                      onChange={(e) => onUpdatePrintSettings({ ...settings, footerHeightMm: clampFooterHeightMm(e.target.value) })}
                      className="w-14 px-1.5 py-0.5 border border-slate-200 rounded text-center text-xs font-semibold"
                      aria-label="Custom footer height in mm"
                    />
                    <span className="text-[10px] text-slate-500">mm</span>
                  </div>
                )}
              </div>
            )}
            </div>

            {/* 2. Paper Size: A4 vs Letter */}
            <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
              <span className="font-bold text-slate-700 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-teal-600" />
                Paper Size
              </span>
              <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                {['A4', 'Letter'].map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => onUpdatePrintSettings({ ...settings, paperSize: size })}
                    className={`flex-1 py-1 text-xs font-bold rounded transition-all cursor-pointer ${
                      settings.paperSize === size
                        ? 'bg-teal-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {size} {size === 'A4' ? '(210×297mm)' : '(8.5×11in)'}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400">
                {settings.fluidPrint
                  ? 'Fluid Print is On — paper size is chosen in the print dialog.'
                  : settings.paperSize === 'A4' ? 'Standard A4 size used in Bangladesh and Asia' : 'US Letter size print paper'}
              </p>
            </div>

            {/* 2.1 Fluid Print toggle (all paper sizes) */}
            <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5 text-teal-600" />
                  Fluid Print (All Paper Sizes)
                </span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.fluidPrint}
                    onChange={(e) => onUpdatePrintSettings({ ...settings, fluidPrint: e.target.checked })}
                    className="sr-only peer"
                    aria-label="Fluid Print (All Paper Sizes)"
                  />
                  <div className="w-8 h-4 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-teal-600"></div>
                </label>
              </div>
              <p className="text-[10px] text-slate-500">
                {settings.fluidPrint
                  ? 'On: layout auto-scales to A4, Letter, Legal or any paper size you select in the print dialog.'
                  : 'Off: fixed paper size above (A4 or Letter). Turn on to auto-scale to any paper size.'}
              </p>
            </div>

            {/* 5. Custom Page Scale / Zoom */}
            <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <Sliders className="w-3.5 h-3.5 text-teal-600" />
                  Custom Scale:
                </span>
                <span className="text-[11px] font-bold text-teal-700 font-mono">
                  {settings.scale}%
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="range"
                  min="80"
                  max="120"
                  step="2"
                  value={settings.scale}
                  onChange={(e) => onUpdatePrintSettings({ ...settings, scale: Number(e.target.value) })}
                  className="w-full accent-teal-600 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => onUpdatePrintSettings({ ...settings, scale: 100 })}
                  className="px-1.5 py-0.5 text-[10px] bg-slate-100 hover:bg-slate-200 rounded text-slate-600 cursor-pointer shrink-0"
                  title="Reset to 100%"
                >
                  Reset
                </button>
              </div>
              <p className="text-[10px] text-slate-400">
                Scale from 80% to 120% to make the text on the pad larger or smaller
              </p>
            </div>

            {/* 6. Print Color Mode (Color vs Black & White Laser) */}
            <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
              <span className="font-bold text-slate-700 flex items-center gap-1">
                <Printer className="w-3.5 h-3.5 text-teal-600" />
                Print Color
              </span>
              <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                {[
                  { id: 'color', label: 'Color' },
                  { id: 'bw', label: 'B&W (Laser)' }
                ].map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onUpdatePrintSettings({ ...settings, printMode: mode.id })}
                    className={`flex-1 py-1 text-xs font-bold rounded transition-all cursor-pointer ${
                      settings.printMode === mode.id
                        ? 'bg-teal-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400">
                {settings.printMode === 'bw' ? '100% deep black, crisp text for laser printers' : 'Standard color for color pads or color printers'}
              </p>
            </div>

            {/* 4. Font Typography Quick Switcher in Pad Settings */}
            {fontPresets.length > 0 && (
              <div className="sm:col-span-3 space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-xs">
                    Prescription Typography:
                  </span>
                  <span className="text-[11px] text-teal-700 font-semibold">
                    {selectedFont?.name}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1">
                  {fontPresets.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onSelectFontId(f.id)}
                      style={{ fontFamily: f.fontFamily }}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium border text-center transition-all cursor-pointer ${
                        selectedFont?.id === f.id
                          ? 'bg-teal-600 text-white border-teal-700 shadow-2xs font-bold'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50'
                      }`}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

          </div>
        )}
      </div>
      )}

      {/* RENDER PAGES (Single Page OR Multi-Pages with Clean Page Break) */}
      <div className="w-full flex flex-col items-center">
        {renderSinglePage(1, page1Medicines, !isMultiPage)}
        {isMultiPage && renderSinglePage(2, page2Medicines, true)}
      </div>

    </div>
  );
};

export default PrescriptionPreview;
