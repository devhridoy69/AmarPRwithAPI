import React from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { EZ_STEPS, clampEzStep, isLastEzStep } from '../lib/ezSteps';

// Top: clickable step indicator (Step 1 of 5 + progress chips)
export const EzStepIndicator = ({ step, onSelectStep }) => {
  const current = clampEzStep(step);
  return (
    <div className="no-print w-full max-w-4xl mx-auto mb-3 sm:mb-4">
      <div className="flex items-center justify-between mb-2 px-1">
        <span className="text-xs sm:text-sm font-extrabold text-teal-900">
          EZ Mode — Step {current + 1} of {EZ_STEPS.length}: {EZ_STEPS[current].label}
        </span>
        <span className="text-[11px] font-bold text-slate-500">{Math.round(((current + 1) / EZ_STEPS.length) * 100)}%</span>
      </div>
      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden mb-2">
        <div
          className="h-full bg-teal-600 rounded-full transition-all duration-300"
          style={{ width: `${((current + 1) / EZ_STEPS.length) * 100}%` }}
        />
      </div>
      <div className="flex items-center gap-1 bg-white/95 border border-slate-200/90 rounded-2xl p-1 shadow-sm">
        {EZ_STEPS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelectStep(i)}
            className={`flex-1 min-w-0 flex items-center justify-center gap-1 py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold transition-all cursor-pointer ${
              i === current
                ? 'bg-teal-600 text-white shadow-xs'
                : i < current
                  ? 'bg-teal-50 text-teal-800 hover:bg-teal-100'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            {i < current ? <Check className="w-3.5 h-3.5 shrink-0" /> : <span className="shrink-0">{i + 1}.</span>}
            <span className="truncate hidden lg:inline">{s.label}</span>
            <span className="truncate lg:hidden">{s.shortLabel || s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

// Bottom: big mobile-friendly Previous / Next (sticky)
export const EzStepButtons = ({ step, onPrev, onNext, warning = '' }) => {
  const current = clampEzStep(step);
  const last = isLastEzStep(current);
  return (
    <div className="no-print sticky bottom-0 z-30 w-full max-w-4xl mx-auto mt-4 pb-[env(safe-area-inset-bottom)]">
      {warning && (
        <div className="mb-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm font-semibold text-center">
          ⚠️ {warning}
        </div>
      )}
      <div className="flex items-center gap-2 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-2 shadow-lg">
        <button
          type="button"
          onClick={onPrev}
          disabled={current === 0}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-2 min-h-[52px] px-5 rounded-xl text-sm sm:text-base font-extrabold transition-all ${
            current === 0
              ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer'
          }`}
        >
          <ArrowLeft className="w-5 h-5" /> Previous
        </button>
        {/* Amar Prescription branding — always in the center, every step */}
        <div className="flex-1 min-w-0 flex items-center justify-center gap-2 px-1" aria-label="Amar Prescription">
          <img
            src="/logo.png"
            alt=""
            className="h-7 sm:h-9 w-auto object-contain shrink-0"
          />
          <span className="hidden md:inline text-sm font-extrabold text-teal-900 whitespace-nowrap">
            Amar Prescription
          </span>
        </div>
        {last ? (
          <span className="flex-1 sm:flex-none flex items-center justify-center min-h-[52px] px-5 rounded-xl bg-teal-50 text-teal-800 text-sm font-extrabold">
            ✓ Last step — Save / Print above
          </span>
        ) : (
          <button
            type="button"
            onClick={onNext}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 min-h-[52px] px-6 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm sm:text-base font-extrabold shadow-sm transition-all cursor-pointer"
          >
            Next: {EZ_STEPS[current + 1].label.split(' (')[0]} <ArrowRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
};

export default EzStepIndicator;
