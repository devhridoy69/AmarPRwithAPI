import React from 'react';
import { User, Calendar, Hash, HeartPulse, Scale, RefreshCw, Phone } from 'lucide-react';
import { activeQueuePatients, nextWaitingPatient, queueChipLabel } from '../lib/queuePatient';

export const PatientInfoBar = ({ 
  patient, 
  onChange, 
  onReset, 
  isEditing = false, 
  onCancelEdit = null,
  queue = [],
  onSelectQueuePatient = null,
  onOpenAssistantModal = null
}) => {
  const handleInputChange = (field, value) => {
    onChange({ ...patient, [field]: value });
  };

  const isOnlinePatient = patient?.bookingSource === 'online';
  // Active = waiting + in_consultation. Selecting a patient loads
  // them into the form (in_consultation) but does NOT consume the
  // serial — they stay listed here until the prescription is
  // saved/printed, including after a page refresh. Online bookings
  // whose fee is not collected yet stay out of the live queue.
  const waitingPatients = activeQueuePatients(queue);
  const activeQueue = waitingPatients;
  const nextPatient = nextWaitingPatient(queue);
  const nextSerial = waitingPatients.reduce((m, i) => (m === null || Number(i.serialNo) < m ? Number(i.serialNo) : m), null);

  return (
    <div className="bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-3.5 sm:p-4 mb-4 transition-all">
      {/* Top Header */}
      <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Patient Information
          </span>
          {isOnlinePatient && (
            <span className="text-[10px] bg-emerald-600 text-white px-2 py-0.5 rounded-full font-bold flex items-center gap-1 border border-emerald-700" title="This patient booked the serial online">
              <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
              Online
            </span>
          )}
          {isEditing && (
            <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold border border-amber-300">
              এডিটিং মোড (Re-editing)
            </span>
          )}
          {waitingPatients.length > 0 && (
            <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold flex items-center gap-1 border border-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>{waitingPatients.length} Remaining{nextSerial !== null ? ` • Next SL #${nextSerial}` : ''}</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onOpenAssistantModal && (
            <button
              type="button"
              onClick={onOpenAssistantModal}
              className="text-[11px] text-teal-800 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2 py-1 rounded-lg font-bold flex items-center gap-1 transition-all cursor-pointer"
              title="Open Assistant Serial & Appointments Queue"
            >
              <span>Serial & Queue</span>
              {activeQueue.length > 0 && (
                <span className="bg-teal-700 text-white text-[9px] px-1.5 py-0.2 rounded-full font-black" title="Remaining / Total">
                  {waitingPatients.length}/{activeQueue.length}
                </span>
              )}
            </button>
          )}
          {isEditing && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="text-[11px] text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer"
              title="এডিটিং শেষ করে নতুন প্রেসক্রিপশনে যান"
            >
              Cancel Edit
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200/80 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
            title="Reset and start fresh New Prescription"
          >
            <RefreshCw className="w-3.5 h-3.5 text-teal-600" />
            <span>New Prescription</span>
          </button>
        </div>
      </div>

      {/* Assistant Live Queue Selector Bar (Direct 1-Click Auto Fill from Chamber Front Desk) */}
      {waitingPatients.length > 0 && (
        <div className="mb-3 p-2 bg-gradient-to-r from-teal-50/90 via-emerald-50/80 to-slate-50 border border-teal-300 rounded-xl flex flex-wrap items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2 shrink-0">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[11px] font-bold text-teal-950">
              Assistant Queue (1-Click Fill):
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1 min-w-[200px]">
            {waitingPatients.slice(0, 6).map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectQueuePatient && onSelectQueuePatient(p)}
                className="px-2 py-1 bg-white hover:bg-teal-700 hover:text-white text-slate-800 text-[11px] font-bold rounded-lg border border-teal-200 shadow-2xs transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 shrink-0"
                title={`ক্লিক করলে ${p.patientName}-এর নাম, বয়স, ওজন ও বিপি স্বয়ংক্রিয়ভাবে পূরণ হয়ে যাবে`}
              >
                <span className="bg-teal-100 text-teal-900 px-1 py-0.2 rounded font-black text-[9px]">
                  #{p.serialNo}
                </span>
                <span>{p.patientName}</span>
                {queueChipLabel(p) && (
                  <span className="bg-emerald-600 text-white text-[9px] px-1.5 py-0.2 rounded-full font-bold">{queueChipLabel(p)}</span>
                )}
                {p.status === 'in_consultation' && (
                  <span className="bg-teal-100 text-teal-800 text-[9px] px-1.5 py-0.2 rounded-full font-bold">In Chamber</span>
                )}
                {p.age && <span className="opacity-70 text-[10px]">({p.age}{p.ageUnit})</span>}
                {p.bp && <span className="text-rose-600 text-[10px]">BP:{p.bp}</span>}
              </button>
            ))}
          </div>

          {nextPatient && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onSelectQueuePatient && onSelectQueuePatient(nextPatient)}
                className="px-2.5 py-1 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1"
                title="Load next waiting patient into prescription"
              >
                <span>Next Patient ➔</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Robust Responsive Grid - Avoids Narrow Column Squishing */}
      <div className="grid grid-cols-12 gap-2.5 sm:gap-3 text-xs">
        
        {/* Row 1: Patient Name (Wider) */}
        <div className="col-span-12 sm:col-span-6">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Patient Name *
          </label>
          <input
            type="text"
            inputMode="text"
            value={patient.name}
            onChange={(e) => handleInputChange('name', e.target.value)}
            placeholder=""
            className="w-full px-3 py-2 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-slate-900 font-medium focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-colors"
          />
        </div>

        {/* Row 1: Age & Age Unit (Unified Input Group) */}
        <div className="col-span-6 sm:col-span-3">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Age
          </label>
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 focus-within:ring-2 focus-within:ring-teal-500 focus-within:border-teal-500 focus-within:bg-white overflow-hidden">
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={patient.age}
              onChange={(e) => handleInputChange('age', e.target.value)}
              placeholder=""
              className="w-full px-2.5 py-2 bg-transparent text-slate-900 font-medium text-center focus:outline-hidden"
            />
            <select
              value={patient.ageUnit || 'Y'}
              onChange={(e) => handleInputChange('ageUnit', e.target.value)}
              className="bg-slate-100 border-l border-slate-200 px-2 py-2 text-slate-700 font-medium text-[11px] focus:outline-hidden cursor-pointer"
            >
              <option value="Y">Yrs</option>
              <option value="M">Mos</option>
              <option value="D">Days</option>
            </select>
          </div>
        </div>

        {/* Row 1: Gender */}
        <div className="col-span-6 sm:col-span-3">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Gender
          </label>
          <div className="flex h-[38px] rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {[
              { key: 'Male', label: 'Male', short: 'M' },
              { key: 'Female', label: 'Female', short: 'F' }
            ].map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => handleInputChange('gender', g.key)}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  patient.gender === g.key
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {g.short}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Date */}
        <div className="col-span-6 sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Date
          </label>
          <input
            type="date"
            value={patient.date}
            onChange={(e) => handleInputChange('date', e.target.value)}
            className="w-full px-2 py-2 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-teal-500"
          />
        </div>

        {/* Row 2: Rx ID */}
        <div className="col-span-6 sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Rx / ID No.
          </label>
          <input
            type="text"
            value={patient.rxId}
            onChange={(e) => handleInputChange('rxId', e.target.value)}
            placeholder=""
            className="w-full px-2 py-2 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg font-mono text-xs font-semibold focus:ring-2 focus:ring-teal-500"
          />
        </div>

        {/* Row 2: Weight & Unit (KG / Gram) */}
        <div className="col-span-6 sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
            <Scale className="w-3 h-3 text-slate-400" /> Weight
          </label>
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 focus-within:ring-2 focus-within:ring-teal-500 focus-within:border-teal-500 focus-within:bg-white overflow-hidden">
            <input
              type="text"
              inputMode="decimal"
              value={patient.weight || ''}
              onChange={(e) => handleInputChange('weight', e.target.value)}
              placeholder=""
              className="w-full px-1.5 py-2 bg-transparent text-slate-900 font-medium text-center focus:outline-hidden min-w-0"
            />
            <select
              value={patient.weightUnit || 'kg'}
              onChange={(e) => handleInputChange('weightUnit', e.target.value)}
              className="bg-slate-100 border-l border-slate-200 px-1.5 py-2 text-slate-700 font-bold text-[11px] focus:outline-hidden cursor-pointer"
            >
              <option value="kg">kg</option>
              <option value="gm">gm</option>
            </select>
          </div>
        </div>

        {/* Row 2: Patient Phone Number (Optional) */}
        <div className="col-span-6 sm:col-span-3">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
            <Phone className="w-3 h-3 text-slate-400" /> Patient Phone (Optional)
          </label>
          <input
            type="tel"
            inputMode="tel"
            value={patient.phone || ''}
            onChange={(e) => handleInputChange('phone', e.target.value)}
            placeholder=""
            className="w-full px-3 py-2 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-slate-900 font-medium focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-colors"
          />
        </div>

        {/* Row 2: Visit Fee (৳ Paid / Free) */}
        <div className="col-span-12 sm:col-span-3">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Visit Fee (৳)
          </label>
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500 focus-within:bg-white overflow-hidden">
            <span className="bg-slate-100 border-r border-slate-200 px-2 py-2 text-emerald-700 font-black text-[11px] flex items-center shrink-0">
              ৳
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={patient.paymentStatus === 'free' ? '0' : (patient.visitFee ?? '')}
              onChange={(e) => onChange({ ...patient, paymentStatus: 'paid', visitFee: e.target.value.replace(/[^0-9]/g, '') })}
              placeholder=""
              className="w-full px-2 py-2 bg-transparent text-slate-900 font-bold text-xs focus:outline-hidden min-w-0"
              title="রোগী কত টাকা ভিজিট ফি দিয়েছে (ড্যাশবোর্ডে সংরক্ষিত হবে)"
            />
            <button
              type="button"
              onClick={() => onChange({
                ...patient,
                paymentStatus: patient.paymentStatus === 'free' ? 'paid' : 'free',
                visitFee: patient.paymentStatus === 'free' ? '' : '0'
              })}
              className={`px-2 py-2 text-[10px] font-bold border-l border-slate-200 transition-colors cursor-pointer shrink-0 ${
                patient.paymentStatus === 'free'
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-sky-50 hover:text-sky-700'
              }`}
              title="Toggle Free Consultation"
            >
              Free
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};

export default PatientInfoBar;
