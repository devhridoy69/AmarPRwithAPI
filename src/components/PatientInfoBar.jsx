import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User, Calendar, Hash, HeartPulse, Scale, RefreshCw, Phone, ChevronLeft, ChevronRight } from 'lucide-react';
import { activeQueuePatients, queueChipLabel } from '../lib/queuePatient';

export const PatientInfoBar = ({ 
  patient, 
  onChange, 
  onReset, 
  isEditing = false, 
  onCancelEdit = null,
  queue = [],
  onRefreshQueue = null,
  isQueueRefreshing = false,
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
  const nextSerial = waitingPatients.reduce((m, i) => (m === null || Number(i.serialNo) < m ? Number(i.serialNo) : m), null);
  const selectedQueueId = waitingPatients.find((p) => p.status === 'in_consultation')?.id || null;
  const hasQueue = waitingPatients.length > 0;

  // --- Queue chip strip: arrow scrolling with fluid motion ---
  const stripRef = useRef(null);
  const [stripState, setStripState] = useState({ overflow: false, canLeft: false, canRight: false });

  const updateStripState = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setStripState({
      overflow: max > 4,
      canLeft: el.scrollLeft > 4,
      canRight: el.scrollLeft < max - 4
    });
  }, []);

  useEffect(() => {
    updateStripState();
    const el = stripRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(updateStripState);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateStripState, waitingPatients.length]);

  // Mouse wheel over the strip scrolls it sideways (only while it can
  // still move that way, so page scrolling is never trapped).
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return undefined;
    const onWheel = (event) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 4) return;
      const next = el.scrollLeft + event.deltaY;
      if (next <= 0 || next >= max) return;
      event.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [hasQueue]);

  // Keep the in-chamber (selected) chip in view, gliding to it.
  useEffect(() => {
    if (!selectedQueueId || !stripRef.current) return;
    const chip = stripRef.current.querySelector(`[data-queue-chip="${CSS.escape(String(selectedQueueId))}"]`);
    chip?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [selectedQueueId]);

  const scrollStrip = (direction) => {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(180, el.clientWidth * 0.7), behavior: 'smooth' });
  };

  // Tap vs swipe: a finger drag that slides the strip must not also
  // load the patient under the finger when it lifts. Native scrolling
  // usually cancels the click, but some Android WebViews/PWAs still
  // fire it — remember where the touch started and swallow the click
  // if the finger (or the strip) moved more than a tap's worth.
  const touchStartRef = useRef(null);
  const onStripTouchStart = (event) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, scrollLeft: stripRef.current?.scrollLeft || 0 };
  };
  const selectQueuePatient = (p) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (start) {
      const scrolled = Math.abs((stripRef.current?.scrollLeft || 0) - start.scrollLeft);
      if (scrolled > 8) return;
    }
    if (onSelectQueuePatient) onSelectQueuePatient(p);
  };

  const arrowClass = (enabled) => `shrink-0 w-8 h-8 sm:w-7 sm:h-7 rounded-full flex items-center justify-center border shadow-xs transition-all duration-300 ${
    enabled
      ? 'bg-white text-teal-800 border-teal-300 hover:bg-teal-700 hover:text-white hover:border-teal-700 hover:shadow-md active:scale-90 cursor-pointer'
      : 'bg-white/50 text-slate-300 border-teal-100 opacity-40 scale-95 pointer-events-none'
  }`;

  return (
    <div className="bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-3.5 sm:p-4 mb-4 transition-all">
      {/* Top Header */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 mb-3 border-b border-slate-100 pb-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <span className="text-[11px] sm:text-xs font-bold text-slate-700 uppercase tracking-wide sm:tracking-wider whitespace-nowrap shrink-0">
            Patient Information
          </span>
          {isOnlinePatient && (
            <span className="text-[10px] bg-emerald-600 text-white px-2 py-0.5 rounded-full font-bold flex items-center gap-1 border border-emerald-700 whitespace-nowrap shrink-0" title="This patient booked the serial online">
              <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
              Online
            </span>
          )}
          {isEditing && (
            <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold border border-amber-300 whitespace-nowrap shrink-0">
              এডিটিং মোড (Re-editing)
            </span>
          )}
          {waitingPatients.length > 0 && (
            <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold flex items-center gap-1 border border-emerald-300 whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>{waitingPatients.length} Remaining{nextSerial !== null ? ` • Next SL #${nextSerial}` : ''}</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
          {onRefreshQueue && (
            <button
              type="button"
              onClick={onRefreshQueue}
              disabled={isQueueRefreshing}
              aria-label="Refresh queue"
              aria-busy={isQueueRefreshing}
              className="text-[11px] text-teal-800 bg-white hover:bg-teal-50 border border-teal-200 hover:border-teal-400 w-7 h-7 sm:w-auto sm:px-2 rounded-full sm:rounded-lg font-bold flex items-center justify-center gap-1 shadow-2xs transition-all duration-300 hover:shadow-md active:scale-90 disabled:opacity-70 disabled:cursor-wait cursor-pointer"
              title="Refresh queue — load the assistant's latest patients"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-teal-700 ${isQueueRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isQueueRefreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>
          )}
          {onOpenAssistantModal && (
            <button
              type="button"
              onClick={onOpenAssistantModal}
              className="text-[11px] text-teal-800 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2 py-1.5 sm:py-1 rounded-lg font-bold flex flex-1 sm:flex-none items-center justify-center gap-1 whitespace-nowrap transition-all cursor-pointer"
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
              className="text-[11px] text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 sm:py-1 rounded-md font-semibold whitespace-nowrap transition-colors cursor-pointer"
              title="এডিটিং শেষ করে নতুন প্রেসক্রিপশনে যান"
            >
              Cancel Edit
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200/80 px-2.5 py-1.5 sm:py-1 rounded-lg font-bold flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer shadow-2xs"
            title="Reset and start fresh New Prescription"
          >
            <RefreshCw className="w-3.5 h-3.5 text-teal-600" />
            <span>New<span className="hidden min-[420px]:inline"> Prescription</span></span>
          </button>
        </div>
      </div>

      {/* Assistant Live Queue Selector Bar (Direct 1-Click Auto Fill from Chamber Front Desk) */}
      {waitingPatients.length > 0 && (
        <div className="mb-3 px-2 py-2 bg-gradient-to-r from-teal-50/90 via-emerald-50/80 to-slate-50 border border-teal-300/80 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 shadow-2xs">
          <div className="flex items-center gap-2 shrink-0 pl-1">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[11px] font-bold text-teal-950 whitespace-nowrap">
              Assistant Queue:
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 w-full">
          {stripState.overflow && (
            <button
              type="button"
              onClick={() => scrollStrip(-1)}
              disabled={!stripState.canLeft}
              className={arrowClass(stripState.canLeft)}
              aria-label="Scroll queue left"
              title="Previous patients"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          <div
            ref={stripRef}
            onScroll={updateStripState}
            onTouchStart={onStripTouchStart}
            className="queue-chip-scroll flex items-center gap-2 overflow-x-auto flex-1 min-w-0 py-1 px-0.5"
            style={stripState.overflow ? {
              maskImage: `linear-gradient(to right, ${stripState.canLeft ? 'transparent, black 16px' : 'black, black'}, ${stripState.canRight ? 'black calc(100% - 16px), transparent' : 'black, black'})`,
              WebkitMaskImage: `linear-gradient(to right, ${stripState.canLeft ? 'transparent, black 16px' : 'black, black'}, ${stripState.canRight ? 'black calc(100% - 16px), transparent' : 'black, black'})`
            } : undefined}
          >
            {waitingPatients.map((p, index) => {
              const selected = p.status === 'in_consultation';
              const label = queueChipLabel(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  data-queue-chip={p.id}
                  aria-pressed={selected}
                  onClick={() => selectQueuePatient(p)}
                  style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
                  className={`queue-chip group flex items-center gap-2 shrink-0 max-w-[calc(100vw-6.5rem)] sm:max-w-[240px] pl-1.5 pr-2.5 sm:pr-3 py-1.5 rounded-full border text-left transition-all duration-300 ease-out cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-1 ${
                    selected
                      ? 'bg-gradient-to-r from-teal-700 to-emerald-600 border-teal-700 text-white shadow-md shadow-teal-600/25 scale-[1.02]'
                      : 'bg-white/95 border-teal-200/90 text-slate-800 shadow-2xs hover:border-teal-400 hover:shadow-md hover:shadow-teal-600/10 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]'
                  }`}
                  title={`Click to fill ${p.patientName}'s name, age, weight and BP automatically`}
                >
                  <span className={`shrink-0 min-w-7 h-7 px-1 rounded-full flex items-center justify-center text-[11px] font-black transition-colors duration-300 ${
                    selected ? 'bg-white text-teal-800' : 'bg-teal-700 text-white group-hover:bg-emerald-600'
                  }`}>
                    #{p.serialNo}
                  </span>
                  <span className="min-w-0 max-w-[110px] min-[420px]:max-w-[150px] sm:max-w-none">
                    <span className="block truncate text-[12px] font-bold leading-tight">{p.patientName}</span>
                    {(p.age || p.bp) && (
                      <span className={`block truncate text-[10px] leading-tight ${selected ? 'text-teal-50/90' : 'text-slate-500'}`}>
                        {p.age ? `${p.age}${p.ageUnit || ''}` : ''}
                        {p.age && p.bp ? ' • ' : ''}
                        {p.bp ? <span className={selected ? '' : 'text-rose-600 font-semibold'}>BP {p.bp}</span> : ''}
                      </span>
                    )}
                  </span>
                  {label && (
                    <span className={`shrink-0 inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full font-black uppercase tracking-wide ${
                      selected ? 'bg-emerald-400/90 text-emerald-950' : 'bg-emerald-600 text-white'
                    }`}>
                      <span className={`w-1 h-1 rounded-full ${selected ? 'bg-emerald-900' : 'bg-white'}`}></span>
                      {label}
                    </span>
                  )}
                  {selected && (
                    <span className="shrink-0 hidden min-[480px]:inline-flex text-[9px] px-1.5 py-0.5 rounded-full font-black uppercase tracking-wide bg-white/20 text-white border border-white/40">
                      In Chamber
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {stripState.overflow && (
            <button
              type="button"
              onClick={() => scrollStrip(1)}
              disabled={!stripState.canRight}
              className={arrowClass(stripState.canRight)}
              aria-label="Scroll queue right"
              title="More patients"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
          </div>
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
