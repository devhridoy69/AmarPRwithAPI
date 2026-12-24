import React, { useState, useRef, useEffect, useLayoutEffect, useTransition } from 'react';
import { 
  Pill, Plus, Trash2, Search, ArrowUp, ArrowDown, Sparkles, 
  Coffee, HelpCircle, Check, X, Layers, Clock, Database, Loader2, History,
  Edit3, PlusCircle, GripVertical, Star
} from 'lucide-react';
import { 
  COMMON_MEDICINES, 
  FRACTION_PRESETS, 
  FREQUENCY_PRESETS, 
  UNIT_PRESETS, 
  INSTRUCTION_PRESETS, 
  DURATION_PRESETS 
} from '../data/medicinesData';
import { 
  searchMedicinesOnline, 
  fetchMedicineDefaultsFromCloud, 
  saveMedicineDefaultsToCloud,
  fetchDoctorPresetsFromCloud,
  saveDoctorPresetsToCloud,
  fetchDoctorCustomDrugsFromCloud,
  saveDoctorCustomDrugsToCloud
} from '../lib/supabase';
import { searchMedicinesOffline } from '../lib/offlineSync';
import { StackedFraction, renderWithFractions } from './StackedFraction';
import {
  FAVORITE_ORDER_ALPHA,
  FAVORITE_ORDER_MANUAL,
  favoriteKey,
  sortFavoritesAlphabetically,
  normalizeFavoriteOrderMode,
  resolveFavoriteOrder,
  moveFavorite,
  insertFavorite
} from '../lib/favoriteMedicines';
import { resolvePresetList, addTombstone, removeTombstone, shouldAutoSavePreset } from '../lib/presetList';
import { computeDropdownPlacement } from '../lib/dropdownPlacement';

const RECENT_MEDICINES_KEY = 'amar_rx_recent_medicines';

// ─────────────────────────────────────────────────────────────────────────────
// Normalize Type string for select dropdown (hoisted at module level to avoid TDZ)
function normalizeType(rawType = '') {
  if (!rawType || typeof rawType !== 'string') return 'Tab';
  const t = rawType.toLowerCase();
  if (t.includes('supp')) return 'Supp';
  if (t.includes('tab')) return 'Tab';
  if (t.includes('cap')) return 'Cap';
  if (t.includes('syp') || t.includes('susp') || t.includes('syrup')) return 'Syp';
  if (t.includes('drop')) return 'Drop';
  if (t.includes('inj')) return 'Inj';
  if (t.includes('saline') || t.includes('infusion')) return 'Saline';
  if (t.includes('iv')) return 'IV';
  if (t.includes('inhal')) return 'Inhaler';
  if (t.includes('sachet')) return 'Sachet';
  if (t.includes('oint') || t.includes('cream') || t.includes('gel')) return 'Ointment';
  return rawType || 'Tab';
}

// MedicineEditModal – opens after selecting a medicine from search
// White-mode, matches Admin Panel aesthetic
// ─────────────────────────────────────────────────────────────────────────────
const MEAL_TIMES = ['সকাল', 'দুপুর', 'রাত', 'বিকাল'];
const TAKE_FOR_OPTIONS = [3, 5, 7, 14, 30];
const DEFAULT_INSTRUCTIONS = [
  'খাবার পরে (ভরা পেটে)',
  'খাবার ৩০ মিনিট আগে (খালি পেটে)',
  'জ্বর বা ব্যথা থাকলে',
  'মাংসে বা শিরায় পুশ করবেন (IM / IV)',
  'শিরায় পুশ করবেন (IV Injection)',
  'মাংসপেশিতে পুশ করবেন (Deep IM)',
  'স্যালাইনের সাথে ধীরে ধীরে চলবে (IV Infusion / Saline)',
  'রক্তের শিরায় আস্তে আস্তে দিবেন (Slow IV)',
  'চামড়ার নিচে পুশ করবেন (SC / Subcutaneous)',
  'রাতে ঘুমানোর পূর্বে',
  'প্রতিদিন একই নির্দিষ্ট সময়ে',
  'প্রচুর পরিমাণে পানি পান করবেন',
  'ঠান্ডা পানি ও তৈলাক্ত খাবার পরিহার করবেন',
  'চুষে খাবেন',
  'কুসুম গরম পানিতে মিশিয়ে খাবেন',
  'বমি বা অস্বস্তি অনুভূত হলে'
];
const DEFAULT_QUICK_DOSES = ['1/4', '1/2', '3/4', '1', '1 1/2', '2', '2 1/2', '3', '5'];
const DEFAULT_UNITS = ['চামচ', 'মিলি', 'কাপ', 'বোতল (Bottle)', 'ফোঁটা', 'পাম্প', 'চাপ (Puff)', 'অ্যাম্পুল (Amp)', 'ভায়াল (Vial)', 'ব্যাগ (Bag)', 'টি'];

// Quick injection and IV saline routes and presets
const INJ_IV_ROUTES = [
  { id: 'iv', label: 'IV (শিরায়)', text: 'শিরায় পুশ করবেন (IV)' },
  { id: 'im', label: 'IM (মাংসে)', text: 'মাংসপেশিতে পুশ করবেন (IM)' },
  { id: 'im_iv', label: 'IM / IV', text: 'মাংসে বা শিরায় পুশ করবেন (IM/IV)' },
  { id: 'sc', label: 'SC (চামড়ার নিচে)', text: 'চামড়ার নিচে পুশ করবেন (SC / Subcutaneous)' },
  { id: 'slow_iv', label: 'Slow IV (ধীরে ধীরে)', text: 'রক্তের শিরায় আস্তে আস্তে পুশ করবেন (Slow IV)' },
  { id: 'iv_infusion', label: 'IV Infusion (স্যালাইনের সাথে)', text: 'স্যালাইনের সাথে ধীরে ধীরে চলবে (IV Infusion)' },
  { id: 'stat', label: 'Stat (এখনই ১ বার)', text: 'এককালীন সাথে সাথে পুশ করবেন (Stat)' },
  { id: 'sos', label: 'SOS (প্রয়োজনে)', text: 'প্রয়োজনে / তীব্র ব্যথা বা বমি হলে (SOS/PRN)' },
];

const SALINE_RATES = [
  { id: 'gtt_20', label: '২০ ফোঁটা/মিনিট', text: '২০ ফোঁটা/মিনিট গতিতে চলবে (20 drops/min)' },
  { id: 'gtt_30', label: '৩০ ফোঁটা/মিনিট', text: '৩০ ফোঁটা/মিনিট গতিতে চলবে (30 drops/min)' },
  { id: 'gtt_40', label: '৪০ ফোঁটা/মিনিট', text: '৪০ ফোঁটা/মিনিট গতিতে চলবে (40 drops/min)' },
  { id: 'gtt_60', label: '৬০ ফোঁটা/মিনিট (Micro)', text: '৬০ ফোঁটা/মিনিট গতিতে চলবে (Micro-drip)' },
  { id: 'rate_100ml', label: '১০০ মিলি/ঘণ্টা', text: '১০০ মিলি প্রতি ঘণ্টায় চলবে (100 ml/hr)' },
  { id: 'stat_saline', label: 'Stat (দ্রুত ১ ব্যাগ)', text: 'দ্রুত ১ ব্যাগ শিরায় চলবে (Stat Run)' },
];

function MedicineEditModal({ med, onClose, onConfirm, isEdit = false, userPhone = 'default', isFavorite = false, onToggleFavorite = null }) {
  const [form, setForm] = useState({
    type:        med.type        || 'Tab',
    brandName:   med.brandName   || '',
    genericName: med.genericName || '',
    strength:    med.strength    || '',
    slots: {
      'সকাল':  med.slots?.['সকাল']  ?? true,
      'দুপুর': med.slots?.['দুপুর'] ?? true,
      'রাত':   med.slots?.['রাত']   ?? true,
      'বিকাল': med.slots?.['বিকাল'] ?? false,
    },
    doses: {
      'সকাল':  med.doses?.['সকাল']  ?? '1',
      'দুপুর': med.doses?.['দুপুর'] ?? '1',
      'রাত':   med.doses?.['রাত']   ?? '1',
      'বিকাল': med.doses?.['বিকাল'] ?? '0',
    },
    unit:         med.unit        || (
      (med.type === 'Syp' || /syrup|susp/i.test(med.type || '')) ? 'চামচ' :
      (med.type === 'Drop' || /drop/i.test(med.type || '')) ? 'ফোঁটা' :
      (med.type === 'Inj' || /inj/i.test(med.type || '')) ? 'অ্যাম্পুল (Amp)' :
      (med.type === 'Inhaler' || med.type === 'Spray' || /inhal|spray|resp/i.test(med.type || '')) ? 'পাম্প' :
      (med.type === 'Saline' || med.type === 'IV' || /saline/i.test(med.type || '')) ? 'ব্যাগ (Bag)' : ''
    ),
    instruction:  med.instruction || '',
    duration:     med.duration    || '',
    takeForDays:  med.takeForDays || null,
    setAsDefault: Boolean(med.isCustomDefault),
  });

  const INST_KEY = `amar_rx_instructions_${userPhone}`;
  const INST_DELETED_KEY = `amar_rx_instructions_deleted_${userPhone}`;
  const DOSE_KEY = `amar_rx_quick_doses_${userPhone}`;

  // Saved list is authoritative once it exists (even empty) — deleted chips
  // never resurrect. Defaults only for doctors who never customized.
  const [customInsts, setCustomInsts] = React.useState(() => {
    try {
      return resolvePresetList(JSON.parse(localStorage.getItem(INST_KEY) || 'null'), DEFAULT_INSTRUCTIONS);
    } catch {
      return [...DEFAULT_INSTRUCTIONS];
    }
  });
  const [deletedInsts, setDeletedInsts] = React.useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(INST_DELETED_KEY) || 'null');
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const persistInsts = (updated, deleted = deletedInsts) => {
    try {
      localStorage.setItem(INST_KEY, JSON.stringify(updated));
      localStorage.setItem(INST_DELETED_KEY, JSON.stringify(deleted));
      saveDoctorPresetsToCloud(userPhone, { instructions: updated, instructionsDeleted: deleted });
    } catch {}
  };

  // Load quick doses list with defaults from localStorage
  const [quickDoses, setQuickDoses] = React.useState(() => {
    try {
      return resolvePresetList(JSON.parse(localStorage.getItem(DOSE_KEY) || 'null'), DEFAULT_QUICK_DOSES);
    } catch {
      return [...DEFAULT_QUICK_DOSES];
    }
  });

  const [newDoseInput, setNewDoseInput] = useState('');

  const handleAddQuickDose = () => {
    const val = newDoseInput.trim();
    if (!val || quickDoses.includes(val)) return;
    const updated = [...quickDoses, val];
    setQuickDoses(updated);
    try { 
      localStorage.setItem(DOSE_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { quickDoses: updated });
    } catch {}
    setNewDoseInput('');
  };

  const handleRemoveQuickDose = (val, e) => {
    e.stopPropagation();
    const updated = quickDoses.filter(d => d !== val);
    setQuickDoses(updated);
    try { 
      localStorage.setItem(DOSE_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { quickDoses: updated });
    } catch {}
  };

  const UNIT_KEY = `amar_rx_units_${userPhone}`;
  const [unitsList, setUnitsList] = React.useState(() => {
    try {
      return resolvePresetList(JSON.parse(localStorage.getItem(UNIT_KEY) || 'null'), DEFAULT_UNITS);
    } catch {
      return [...DEFAULT_UNITS];
    }
  });

  const [showAllUnits, setShowAllUnits] = useState(false);
  const [newUnitInput, setNewUnitInput] = useState('');

  const handleAddUnit = () => {
    const val = newUnitInput.trim();
    if (!val || unitsList.includes(val)) return;
    const updated = [...unitsList, val];
    setUnitsList(updated);
    try { 
      localStorage.setItem(UNIT_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { units: updated });
    } catch {}
    setNewUnitInput('');
    setForm(f => ({ ...f, unit: val }));
  };

  const handleRemoveUnit = (val, e) => {
    e.stopPropagation();
    const updated = unitsList.filter(u => u !== val);
    setUnitsList(updated);
    try { 
      localStorage.setItem(UNIT_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { units: updated });
    } catch {}
    setForm(f => f.unit === val ? ({ ...f, unit: '' }) : f);
  };

  const ROUTE_KEY = `amar_rx_inj_routes_${userPhone}`;
  const [routesList, setRoutesList] = React.useState(() => {
    try {
      return resolvePresetList(JSON.parse(localStorage.getItem(ROUTE_KEY) || 'null'), INJ_IV_ROUTES);
    } catch {
      return [...INJ_IV_ROUTES];
    }
  });

  const [newRouteInput, setNewRouteInput] = useState('');

  const handleAddRoute = () => {
    const val = newRouteInput.trim();
    if (!val || routesList.some(r => r.label === val || r.text === val)) return;
    const newRoute = { id: 'custom-rt-' + Date.now(), label: val, text: val };
    const updated = [...routesList, newRoute];
    setRoutesList(updated);
    try { 
      localStorage.setItem(ROUTE_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { routes: updated });
    } catch {}
    setNewRouteInput('');
  };

  const handleRemoveRoute = (rtId, e) => {
    e.stopPropagation();
    const updated = routesList.filter(r => r.id !== rtId);
    setRoutesList(updated);
    try { 
      localStorage.setItem(ROUTE_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { routes: updated });
    } catch {}
  };

  const SALINE_KEY = `amar_rx_saline_rates_${userPhone}`;
  const [salineRatesList, setSalineRatesList] = React.useState(() => {
    try {
      return resolvePresetList(JSON.parse(localStorage.getItem(SALINE_KEY) || 'null'), SALINE_RATES);
    } catch {
      return [...SALINE_RATES];
    }
  });

  const [newSalineRateInput, setNewSalineRateInput] = useState('');

  const handleAddSalineRate = () => {
    const val = newSalineRateInput.trim();
    if (!val || salineRatesList.some(r => r.label === val || r.text === val)) return;
    const newRate = { id: 'custom-saline-' + Date.now(), label: val, text: val };
    const updated = [...salineRatesList, newRate];
    setSalineRatesList(updated);
    try { 
      localStorage.setItem(SALINE_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { salineRates: updated });
    } catch {}
    setNewSalineRateInput('');
  };

  const handleRemoveSalineRate = (rateId, e) => {
    e.stopPropagation();
    const updated = salineRatesList.filter(r => r.id !== rateId);
    setSalineRatesList(updated);
    try { 
      localStorage.setItem(SALINE_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { salineRates: updated });
    } catch {}
  };

  // Smart dynamic unit filtering based on medicine type (Syrup -> চামচ, মিলি, কাপ, বোতল; Drop -> ফোঁটা; Inj -> অ্যাম্পুল, ভায়াল; Inhaler/Spray -> পাম্প, চাপ)
  const getFilteredUnits = () => {
    if (showAllUnits) return unitsList;
    
    const t = (form.type || '').toLowerCase();
    let preferred = [];
    if (t.includes('syp') || t.includes('susp') || t.includes('syrup') || t.includes('liq')) {
      preferred = ['চামচ', 'মিলি', 'কাপ', 'বোতল (Bottle)'];
    } else if (t.includes('drop')) {
      preferred = ['ফোঁটা', 'মিলি', 'বোতল (Bottle)'];
    } else if (t.includes('inj')) {
      preferred = ['অ্যাম্পুল (Amp)', 'ভায়াল (Vial)', 'মিলি'];
    } else if (t.includes('inhal') || t.includes('spray') || t.includes('resp')) {
      preferred = ['পাম্প', 'চাপ (Puff)'];
    } else if (t.includes('saline') || t.includes('iv') || t.includes('infusion')) {
      preferred = ['ব্যাগ (Bag)', 'বোতল (Bottle)', 'মিলি'];
    } else if (t.includes('tab') || t.includes('cap') || t.includes('supp')) {
      preferred = ['টি'];
    }

    if (preferred.length === 0) return unitsList;

    const result = [];
    preferred.forEach(u => {
      if (unitsList.includes(u) && !result.includes(u)) result.push(u);
    });
    if (form.unit && !result.includes(form.unit)) {
      result.push(form.unit);
    }
    unitsList.forEach(u => {
      if (!DEFAULT_UNITS.includes(u) && !result.includes(u)) {
        result.push(u);
      }
    });
    return result;
  };

  const displayedUnits = getFilteredUnits();

  const MEAL_TIMES = ['সকাল', 'দুপুর', 'রাত', 'বিকাল'];
  const TAKE_FOR_OPTIONS = [3, 5, 7, 14, 30];

  // Only show Injection & IV Saline Route/Flow presets if the medicine is an Injection or Saline
  const isInjOrSaline = Boolean(
    form.type && 
    (form.type === 'Inj' || form.type === 'Saline' || form.type === 'IV' || /inj|saline|infusion/i.test(form.type))
  );

  const buildDosage = (slots, doses) => {
    const parts = MEAL_TIMES.map(t => slots[t] ? (doses[t] || '1') : '0');
    return parts.slice(0, 3).join('+') + (slots['বিকাল'] ? `+${parts[3]}` : '');
  };

  const handleSlotToggle = (t) => setForm(f => ({ ...f, slots: { ...f.slots, [t]: !f.slots[t] } }));
  const handleDoseChange = (t, val) => setForm(f => ({ ...f, doses: { ...f.doses, [t]: val } }));

  // Multi-instruction selection helper (allows multiple instructions to be selected at a time)
  const isInstSelected = (instText) => {
    const current = (form.instruction || '').trim();
    if (!current) return false;
    const parts = current.split(/[,•]/).map(p => p.trim()).filter(Boolean);
    return parts.includes(instText.trim()) || current.includes(instText.trim());
  };

  const toggleInstructionPill = (instText) => {
    setForm(f => {
      const current = (f.instruction || '').trim();
      if (!current) {
        return { ...f, instruction: instText };
      }
      const parts = current.split(/[,•]/).map(p => p.trim()).filter(Boolean);
      const existingIdx = parts.indexOf(instText.trim());
      if (existingIdx !== -1) {
        // Toggle off (remove)
        parts.splice(existingIdx, 1);
        return { ...f, instruction: parts.join(', ') };
      } else {
        // Toggle on (append)
        parts.push(instText.trim());
        return { ...f, instruction: parts.join(', ') };
      }
    });
  };

  // Auto-save instruction to recent list on blur (if non-empty & not duplicate)
  const handleInstructionBlur = () => {
    const text = (form.instruction || '').trim();
    if (!shouldAutoSavePreset(text, customInsts, deletedInsts)) return;
    const updated = [text, ...customInsts.filter(i => i !== text)].slice(0, 30);
    setCustomInsts(updated);
    persistInsts(updated);
  };

  // Remove from custom list
  const removeCustomInst = (item, e) => {
    e.stopPropagation();
    const updated = customInsts.filter(i => i !== item);
    const deleted = addTombstone(deletedInsts, item);
    setCustomInsts(updated);
    setDeletedInsts(deleted);
    persistInsts(updated, deleted);
  };

  const handleConfirm = () => {
    // Auto-save instruction on confirm too
    const text = (form.instruction || '').trim();
    if (shouldAutoSavePreset(text, customInsts, deletedInsts)) {
      const updated = [text, ...customInsts].slice(0, 30);
      setCustomInsts(updated);
      persistInsts(updated);
    }
    const dosage = buildDosage(form.slots, form.doses);
    onConfirm({ ...form, dosage, id: med.id || ('rx-med-' + Date.now()) });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in duration-200 p-2 sm:p-4 md:p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-2xl mx-auto rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[88vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/80 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <select
                value={form.type}
                onChange={e => {
                  const newType = e.target.value;
                  const autoUnit = (
                    (newType === 'Syp' || /syrup|susp/i.test(newType)) ? 'চামচ' :
                    (newType === 'Drop' || /drop/i.test(newType)) ? 'ফোঁটা' :
                    (newType === 'Inj' || /inj/i.test(newType)) ? 'অ্যাম্পুল (Amp)' :
                    (newType === 'Inhaler' || newType === 'Spray' || /inhal|spray|resp/i.test(newType)) ? 'পাম্প' :
                    (newType === 'Saline' || newType === 'IV' || /saline/i.test(newType)) ? 'ব্যাগ (Bag)' : ''
                  );
                  setForm(f => ({
                    ...f,
                    type: newType,
                    unit: autoUnit || (newType === 'Tab' || newType === 'Cap' ? '' : f.unit)
                  }));
                }}
                className="px-2 py-0.5 rounded text-xs font-bold bg-teal-100 text-teal-900 uppercase tracking-wide border border-teal-300 cursor-pointer focus:ring-1 focus:ring-teal-500 outline-none"
                title="ওষুধের ধরণ নির্বাচন করুন (যেমন Tab, Inj, Saline...)"
              >
                {['Tab', 'Cap', 'Syp', 'Inj', 'Saline', 'IV', 'Drop', 'Inhaler', 'Spray', 'Ointment', 'Supp', 'Sachet'].map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                {isEdit ? 'Edit' : 'Configure'} — <span className="text-teal-700">{form.brandName}</span>
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {form.strength ? `${form.strength}` : ''}
              {form.genericName ? ` • ${form.genericName}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onToggleFavorite && (
              <button
                type="button"
                onClick={onToggleFavorite}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                  isFavorite
                    ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-700 hover:bg-amber-50/50'
                }`}
                title={isFavorite ? 'Remove from Favorite List' : 'Add to Favorite List (Max 20)'}
              >
                <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'}`} />
                <span className="hidden sm:inline">{isFavorite ? 'Favorited' : 'Add Favorite'}</span>
              </button>
            )}
            <button 
              type="button" 
              onClick={onClose} 
              className="p-2 hover:bg-slate-200/70 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer transition-colors"
              title="(Close)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">

          {/* Strength (পাওয়ার) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Strength (পাওয়ার / সাইজ)</label>
            <input 
              type="text" 
              value={form.strength} 
              onChange={e => setForm(f => ({ ...f, strength: e.target.value }))}
              placeholder=""
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-medium focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-all shadow-2xs" 
            />
          </div>

          {/* সময় ও ডোজ নির্বাচন (Morning, Noon, Night, Evening) */}
          <div className="bg-slate-50/90 rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
            <label className="block text-xs font-bold text-slate-800 mb-2.5">
              সময় ও ডোজ নির্বাচন করুন (ডোজ পরিবর্তন করতে ঘরে টাইপ করুন)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {MEAL_TIMES.map(t => (
                <div 
                  key={t} 
                  className={`rounded-xl border p-2.5 transition-all ${
                    form.slots[t] 
                      ? 'border-teal-500 bg-white shadow-xs ring-1 ring-teal-400/30' 
                      : 'border-slate-200 bg-slate-100/60 opacity-60'
                  }`}
                >
                  <label className="flex items-center gap-2 cursor-pointer mb-2">
                    <input 
                      type="checkbox" 
                      checked={form.slots[t]} 
                      onChange={() => handleSlotToggle(t)} 
                      className="accent-teal-600 w-4 h-4 rounded cursor-pointer" 
                    />
                    <span className={`text-xs font-bold ${form.slots[t] ? 'text-teal-900' : 'text-slate-500'}`}>
                      {t}
                    </span>
                  </label>
                  <input 
                    type="text" 
                    value={form.doses[t]} 
                    disabled={!form.slots[t]} 
                    onChange={e => handleDoseChange(t, e.target.value)}
                    className="w-full text-center px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-extrabold text-slate-800 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 transition-all" 
                  />
                </div>
              ))}
            </div>

            {/* Quick Dosage Buttons with custom add and remove */}
            <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-slate-200/80">
              <span className="text-xs font-bold text-slate-500 mr-1 shrink-0">Quick Dose:</span>
              {quickDoses.map(v => (
                <div 
                  key={v} 
                  className="inline-flex items-center rounded-lg border border-teal-200 bg-white hover:bg-teal-50 transition-all shadow-2xs group"
                >
                  <button 
                    type="button"
                    onClick={() => {
                      const enabled = Object.keys(form.slots).filter(t => form.slots[t]);
                      const newDoses = { ...form.doses };
                      enabled.forEach(t => { newDoses[t] = v; });
                      setForm(f => ({ ...f, doses: newDoses }));
                    }}
                    className="px-2.5 py-1 text-xs font-bold text-teal-900 cursor-pointer"
                    title={`সব ঘরে ${v} ডোজ বসান`}
                  >
                    {v}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleRemoveQuickDose(v, e)}
                    className="pr-1.5 pl-0.5 text-slate-300 hover:text-rose-500 transition-colors text-xs font-bold cursor-pointer"
                    title="ডোজটি তালিকা থেকে মুছে ফেলুন"
                  >
                    ×
                  </button>
                </div>
              ))}

              {/* Add custom quick dose input & button */}
              <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5 shadow-2xs ml-1">
                <input
                  type="text"
                  value={newDoseInput}
                  onChange={e => setNewDoseInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddQuickDose(); } }}
                  placeholder="+ ডোজ..."
                  className="w-14 sm:w-16 text-center text-xs font-bold text-teal-800 outline-none bg-transparent"
                />
                <button
                  type="button"
                  onClick={handleAddQuickDose}
                  className="text-xs font-bold text-teal-700 hover:text-teal-900 px-1 py-0.5 hover:bg-teal-50 rounded cursor-pointer transition-colors"
                  title="নতুন ডোজ যোগ করুন"
                >
                  + Add
                </button>
              </div>
            </div>
          </div>

          {/* Unit / পরিমাপ */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <label className="block text-xs font-semibold text-slate-700">Unit / পরিমাপ</label>
                <button
                  type="button"
                  onClick={() => setShowAllUnits(prev => !prev)}
                  className="text-[11px] font-semibold text-teal-600 hover:text-teal-800 cursor-pointer underline"
                >
                  {showAllUnits ? 'ফিল্টারড ইউনিট দেখুন' : 'সব ইউনিট দেখুন (Show all)'}
                </button>
              </div>
              {form.unit && (
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, unit: '' }))}
                  className="text-[11px] text-slate-500 hover:text-rose-600 font-semibold cursor-pointer transition-colors"
                  title="পরিমাপ বাদ দিন"
                >
                  ✕ পরিমাপ বাদ দিন (Clear)
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 items-center">
              {/* None button */}
              <button 
                type="button"
                onClick={() => setForm(f => ({ ...f, unit: '' }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-all ${
                  !form.unit 
                    ? 'bg-slate-700 text-white border-slate-800 shadow-2xs' 
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                None
              </button>

              {/* Units filtered according to type (or all if showAllUnits is active) */}
              {displayedUnits.map(u => (
                <div 
                  key={u}
                  className={`inline-flex items-center rounded-lg border transition-all shadow-2xs group ${
                    form.unit === u 
                      ? 'bg-teal-600 text-white border-teal-700 shadow-2xs ring-1 ring-teal-500' 
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-300 hover:text-teal-900'
                  }`}
                >
                  <button 
                    type="button"
                    onClick={() => setForm(f => ({ ...f, unit: f.unit === u ? '' : u }))}
                    className="px-3 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    {u}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleRemoveUnit(u, e)}
                    className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                      form.unit === u ? 'text-teal-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                    }`}
                    title="তালিকা থেকে মুছে ফেলুন"
                  >
                    ×
                  </button>
                </div>
              ))}

              {/* Add custom unit input & button */}
              <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5 shadow-2xs ml-1">
                <input
                  type="text"
                  value={newUnitInput}
                  onChange={e => setNewUnitInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddUnit(); } }}
                  placeholder="+ ইউনিট..."
                  className="w-16 sm:w-20 text-center text-xs font-bold text-teal-800 outline-none bg-transparent"
                />
                <button
                  type="button"
                  onClick={handleAddUnit}
                  className="text-xs font-bold text-teal-700 hover:text-teal-900 px-1.5 py-1 hover:bg-teal-50 rounded cursor-pointer transition-colors"
                  title="নতুন ইউনিট যোগ করুন"
                >
                  + Add
                </button>
              </div>
            </div>
          </div>

          {/* Take For (কতদিন) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Take For (কতদিন চলবে)</label>
            <div className="flex flex-wrap gap-1.5 items-center">
              {TAKE_FOR_OPTIONS.map(d => (
                <button 
                  key={d} 
                  type="button"
                  onClick={() => setForm(f => ({ 
                    ...f, 
                    takeForDays: f.takeForDays === d ? null : d, 
                    duration: f.takeForDays === d ? '' : `${d} দিন` 
                  }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-all ${
                    form.takeForDays === d 
                      ? 'bg-teal-600 text-white border-teal-700 shadow-2xs' 
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-300 hover:text-teal-900'
                  }`}
                >
                  {d} দিন
                </button>
              ))}
              <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1 shadow-2xs">
                <input 
                  type="number" 
                  min="1" 
                  max="365" 
                  value={form.takeForDays || ''}
                  onChange={e => { 
                    const v = e.target.value; 
                    setForm(f => ({ 
                      ...f, 
                      takeForDays: v ? Number(v) : null, 
                      duration: v ? `${v} দিন` : '' 
                    })); 
                  }}
                  placeholder="কাস্টম"
                  className="w-12 text-center text-xs font-bold text-teal-800 outline-none bg-transparent" 
                />
                <span className="text-xs text-slate-500 font-semibold">দিন</span>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer ml-1 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100">
                <input 
                  type="checkbox"
                  checked={!!form.duration && form.duration.trim().toLowerCase() === 'n/a'}
                  onChange={e => setForm(f => ({ ...f, duration: e.target.checked ? 'N/A' : '', takeForDays: null }))}
                  className="accent-teal-600 w-4 h-4 cursor-pointer" 
                />
                <span className="text-xs text-slate-700 font-bold">চলবে (N/A)</span>
              </label>
            </div>
          </div>

          {/* Injection & IV Saline Quick Route / Drip Presets (Only shown when Inj or Saline is selected) */}
          {isInjOrSaline && (
          <div className="bg-slate-50/90 rounded-2xl p-3 sm:p-3.5 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-extrabold uppercase">
                  Inj / Saline
                </span>
              </label>
              {(form.type === 'Inj' || form.type === 'Saline' || form.type === 'IV') && (
                <span className="text-[10px] text-teal-700 font-bold bg-teal-50 border border-teal-200/80 px-2 py-0.5 rounded-full">
                  Recommended for {form.type}
                </span>
              )}
            </div>

            {/* Route buttons with custom Add and Remove */}
            <div className="mb-2.5">
              <div className="text-[11px] font-bold text-slate-500 mb-1">রুট (Route / পুশ করার নিয়ম):</div>
              <div className="flex flex-wrap gap-1.5 items-center">
                {routesList.map(rt => {
                  const isSelected = form.instruction === rt.text || form.instruction.includes(rt.text);
                  return (
                    <div
                      key={rt.id}
                      className={`inline-flex items-center rounded-lg border transition-all shadow-2xs group ${
                        isSelected
                          ? 'bg-teal-600 text-white border-teal-700 shadow-2xs ring-1 ring-teal-500'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-300 hover:text-teal-900'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setForm(f => {
                            const current = (f.instruction || '').trim();
                            let nextInst = '';
                            if (current === rt.text) {
                              nextInst = '';
                            } else if (!current) {
                              nextInst = rt.text;
                            } else if (current.includes(rt.text)) {
                              nextInst = current.replace(rt.text, '').replace(/^[,\s•]+|[,\s•]+$/g, '').trim();
                            } else {
                              nextInst = `${rt.text}, ${current}`;
                            }
                            let newDoses = f.doses;
                            let newSlots = f.slots;
                            if (rt.id === 'stat') {
                              newSlots = { 'সকাল': true, 'দুপুর': false, 'রাত': false, 'বিকাল': false };
                              newDoses = { ...f.doses, 'সকাল': '1' };
                            }
                            return {
                              ...f,
                              instruction: nextInst,
                              slots: newSlots,
                              doses: newDoses,
                              unit: f.unit || (f.type === 'Inj' ? 'অ্যাম্পুল (Amp)' : (f.type === 'Saline' || f.type === 'IV' ? 'ব্যাগ (Bag)' : f.unit))
                            };
                          });
                        }}
                        className="px-2.5 py-1 text-xs font-bold cursor-pointer"
                      >
                        {rt.label}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleRemoveRoute(rt.id, e)}
                        className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                          isSelected ? 'text-teal-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                        }`}
                        title="রুট মুছে ফেলুন"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}

                {/* Add custom route input & button */}
                <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5 shadow-2xs ml-0.5">
                  <input
                    type="text"
                    value={newRouteInput}
                    onChange={e => setNewRouteInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddRoute(); } }}
                    placeholder="+ রুট..."
                    className="w-16 sm:w-20 text-center text-xs font-bold text-teal-800 outline-none bg-transparent"
                  />
                  <button
                    type="button"
                    onClick={handleAddRoute}
                    className="text-xs font-bold text-teal-700 hover:text-teal-900 px-1.5 py-1 hover:bg-teal-50 rounded cursor-pointer transition-colors"
                    title="নতুন রুট যোগ করুন"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </div>

            {/* Saline Flow Rate buttons with custom Add and Remove */}
            <div>
              <div className="text-[11px] font-bold text-slate-500 mb-1">স্যালাইন ড্রপ / চলার গতি (Flow Rate):</div>
              <div className="flex flex-wrap gap-1.5 items-center">
                {salineRatesList.map(rate => {
                  const isSelected = form.instruction === rate.text || form.instruction.includes(rate.text);
                  return (
                    <div
                      key={rate.id}
                      className={`inline-flex items-center rounded-lg border transition-all shadow-2xs group ${
                        isSelected
                          ? 'bg-teal-700 text-white border-teal-800 shadow-2xs ring-1 ring-teal-600'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-300 hover:text-teal-900'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setForm(f => {
                            const current = (f.instruction || '').trim();
                            let nextInst = '';
                            if (current === rate.text) {
                              nextInst = '';
                            } else if (!current) {
                              nextInst = rate.text;
                            } else if (current.includes(rate.text)) {
                              nextInst = current.replace(rate.text, '').replace(/^[,\s•]+|[,\s•]+$/g, '').trim();
                            } else {
                              nextInst = `${current ? current + ' • ' : ''}${rate.text}`;
                            }
                            return {
                              ...f,
                              instruction: nextInst,
                              unit: f.unit || 'ব্যাগ (Bag)'
                            };
                          });
                        }}
                        className="px-2.5 py-1 text-xs font-bold cursor-pointer"
                      >
                        {rate.label}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleRemoveSalineRate(rate.id, e)}
                        className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                          isSelected ? 'text-teal-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                        }`}
                        title="গতি মুছে ফেলুন"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}

                {/* Add custom saline flow rate input & button */}
                <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5 shadow-2xs ml-0.5">
                  <input
                    type="text"
                    value={newSalineRateInput}
                    onChange={e => setNewSalineRateInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddSalineRate(); } }}
                    placeholder="+ গতি..."
                    className="w-16 sm:w-20 text-center text-xs font-bold text-teal-800 outline-none bg-transparent"
                  />
                  <button
                    type="button"
                    onClick={handleAddSalineRate}
                    className="text-xs font-bold text-teal-700 hover:text-teal-900 px-1.5 py-1 hover:bg-teal-50 rounded cursor-pointer transition-colors"
                    title="নতুন গতি যোগ করুন"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* Instruction — auto-saves on blur/confirm, custom list with Add option */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">Instruction or custom time (খাবার নিয়ম / পরামর্শ)</label>
              {form.instruction?.trim() && !customInsts.includes(form.instruction.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    const text = form.instruction.trim();
                    if (!text || customInsts.includes(text)) return;
                    const updated = [text, ...customInsts].slice(0, 30);
                    const deleted = removeTombstone(deletedInsts, text);
                    setCustomInsts(updated);
                    setDeletedInsts(deleted);
                    persistInsts(updated, deleted);
                  }}
                  className="text-xs text-teal-700 hover:text-teal-900 font-bold bg-teal-50 hover:bg-teal-100 px-2.5 py-1 rounded-lg border border-teal-200 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                  title="এই নিয়মটি নিচের তালিকায় সেভ করে রাখুন"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>তালিকায় সেভ রাখুন (+ Add)</span>
                </button>
              )}
            </div>
            <input
              type="text"
              value={form.instruction}
              onChange={e => setForm(f => ({ ...f, instruction: e.target.value }))}
              onBlur={handleInstructionBlur}
              placeholder=""
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-medium focus:ring-2 focus:ring-teal-500 focus:border-teal-500 mb-2 transition-all shadow-2xs"
            />
            {/* Custom / preset instruction pills with multiple selection toggle and delete */}
            {customInsts.length > 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-slate-50/70 rounded-xl border border-slate-200/80">
                {customInsts.map(inst => {
                  const isSelected = isInstSelected(inst);
                  return (
                    <span 
                      key={inst} 
                      className={`group flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                        isSelected 
                          ? 'bg-teal-600 text-white border-teal-700 shadow-2xs ring-1 ring-teal-500' 
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-300 hover:text-teal-900'
                      }`}
                      onClick={() => toggleInstructionPill(inst)}
                      title={isSelected ? 'বাদ দিতে ক্লিক করুন' : 'যোগ করতে ক্লিক করুন (একসাথে একাধিক নির্বাচন সম্ভব)'}
                    >
                      <span>{inst}</span>
                      <button 
                        type="button" 
                        onClick={e => removeCustomInst(inst, e)}
                        className={`font-bold cursor-pointer transition-colors p-0.5 rounded-full ${
                          isSelected 
                            ? 'text-teal-200 hover:text-white' 
                            : 'text-slate-400 hover:text-rose-500 hover:bg-rose-50'
                        }`}
                        title="তালিকা থেকে মুছে ফেলুন"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            {customInsts.length === 0 && (
              <p className="text-[11px] text-slate-400 italic">উপরে নিয়ম লিখুন — অটোমেটিক সেভ হবে অথবা (+ Add) বাটনে চাপুন</p>
            )}
          </div>

          {/* Set as default */}
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input 
              type="checkbox" 
              checked={form.setAsDefault}
              onChange={e => setForm(f => ({ ...f, setAsDefault: e.target.checked }))}
              className="accent-teal-600 w-4 h-4 rounded cursor-pointer" 
            />
            <span className="text-xs font-medium text-slate-600">ভবিষ্যতের জন্য এই ওষুধের ডিফল্ট সেটিং হিসেবে রাখুন</span>
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/80 shrink-0">
          <button 
            type="button" 
            onClick={onClose}
            className="px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer transition-all shadow-2xs"
          >
            Close (বন্ধ করুন)
          </button>
          <button 
            type="button" 
            onClick={handleConfirm}
            className="flex items-center gap-2 px-5 sm:px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-teal-600 hover:bg-teal-700 cursor-pointer transition-all shadow-md hover:shadow-lg"
          >
            {isEdit ? <Edit3 className="w-4 h-4" /> : <PlusCircle className="w-4 h-4" />}
            {isEdit ? 'Update Medicine' : 'Add to Prescription'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AddCustomDrugModal - Allows doctors to create & save custom drugs to their ID
// ─────────────────────────────────────────────────────────────────────────────
function AddCustomDrugModal({ isOpen, onClose, onSaveAndSelect, onSaveOnly, initialName = '' }) {
  const [form, setForm] = useState({
    brandName: initialName,
    type: 'Tab',
    strength: '',
    genericName: '',
    company: ''
  });
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setForm({
        brandName: initialName || '',
        type: 'Tab',
        strength: '',
        genericName: '',
        company: ''
      });
      setError('');
    }
  }, [isOpen, initialName]);

  if (!isOpen) return null;

  const handleSubmit = (andSelect = true) => {
    setError('');
    if (!form.brandName.trim()) {
      setError('ঔষধের নাম (Brand Name) অবশ্যই প্রদান করুন');
      return;
    }
    const cleanDrug = {
      id: 'custom-drug-' + Date.now(),
      brandName: form.brandName.trim(),
      type: form.type || 'Tab',
      strength: form.strength.trim(),
      genericName: form.genericName.trim(),
      company: form.company.trim(),
      isCustom: true
    };

    if (andSelect) {
      onSaveAndSelect(cleanDrug);
    } else {
      onSaveOnly(cleanDrug);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden text-slate-800">
        
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center font-bold text-xs">
              ★
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 leading-tight">
                Save Custom Drug
              </h3>
              <p className="text-[10px] text-slate-500">
                Privately saved to your doctor ID & cloud synced
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-5 space-y-3.5 text-xs">
          {error && (
            <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-semibold text-[11px]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Brand Name *
            </label>
            <input
              type="text"
              value={form.brandName}
              onChange={e => setForm({ ...form, brandName: e.target.value })}
              placeholder=""
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Type
              </label>
              <select
                value={form.type}
                onChange={e => setForm({ ...form, type: e.target.value })}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-800 focus:bg-white outline-none cursor-pointer"
              >
                {['Tab', 'Cap', 'Syp', 'Inj', 'Saline', 'IV', 'Drop', 'Inhaler', 'Spray', 'Ointment', 'Supp', 'Sachet'].map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Strength
              </label>
              <input
                type="text"
                value={form.strength}
                onChange={e => setForm({ ...form, strength: e.target.value })}
                placeholder=""
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:bg-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Generic Name (Optional)
            </label>
            <input
              type="text"
              value={form.genericName}
              onChange={e => setForm({ ...form, genericName: e.target.value })}
              placeholder=""
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:bg-white outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Manufacturer / Company (Optional)
            </label>
            <input
              type="text"
              value={form.company}
              onChange={e => setForm({ ...form, company: e.target.value })}
              placeholder=""
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:bg-white outline-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row items-center gap-2">
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              className="w-full sm:flex-1 py-2.5 bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl text-xs transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span>Save & Prescribe ➔</span>
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              className="w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-all cursor-pointer"
            >
              Save Only
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CustomDrugsManagerModal - View and manage doctor's personal custom drug database
// ─────────────────────────────────────────────────────────────────────────────
function CustomDrugsManagerModal({ isOpen, onClose, customDrugs, onSelectDrug, onDeleteDrug, onOpenAddModal }) {
  const [searchTerm, setSearchTerm] = useState('');
  if (!isOpen) return null;

  const filtered = (customDrugs || []).filter(d => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (d.brandName || '').toLowerCase().includes(q) || 
           (d.genericName || '').toLowerCase().includes(q) ||
           (d.company || '').toLowerCase().includes(q);
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden text-slate-800">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center font-bold text-xs">
              ★
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                My Custom Drugs Database
                <span className="text-[11px] bg-amber-100 text-amber-950 px-2 py-0.5 rounded-full font-bold">
                  {customDrugs.length}
                </span>
              </h3>
              <p className="text-[10px] text-slate-500">
                These medicines are privately saved to your account only
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="p-3 border-b border-slate-100 flex items-center gap-2 shrink-0 bg-white">
          <div className="relative flex-1">
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search custom drugs..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs outline-none focus:bg-white focus:ring-1 focus:ring-teal-500"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAddModal();
            }}
            className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New Drug</span>
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs">
              {searchTerm ? 'No custom drug matched your query' : 'No custom drugs saved yet. Click "+ Add New Drug" to add any medicine.'}
            </div>
          ) : (
            filtered.map((drug) => (
              <div 
                key={drug.id} 
                className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-amber-50/60 border border-slate-200/80 rounded-xl transition-all"
              >
                <div className="flex-1 min-w-0 pr-3">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900">
                      {drug.type || 'Tab'}
                    </span>
                    <span className="font-bold text-xs text-slate-900 truncate">
                      {drug.brandName}
                    </span>
                    {drug.strength && (
                      <span className="text-[11px] font-semibold text-teal-700">
                        {drug.strength}
                      </span>
                    )}
                  </div>
                  {(drug.genericName || drug.company) && (
                    <div className="text-[10px] text-slate-500 truncate mt-0.5">
                      {drug.genericName && <span>{drug.genericName}</span>}
                      {drug.genericName && drug.company && <span> • </span>}
                      {drug.company && <span>{drug.company}</span>}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectDrug(drug);
                    }}
                    className="px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Prescribe ➔
                  </button>
                  <button
                    type="button"
                    onClick={(e) => onDeleteDrug(drug.id, e)}
                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                    title="Remove from custom list"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

      </div>
    </div>
  );
}

export const MedicineSection = ({ 
  medicines, 
  onAddMedicine, 
  onRemoveMedicine, 
  onReorderMedicines, 
  onUpdateMedicine,
  currentUser = null 
}) => {
  // Input fields state
  const [searchTerm, setSearchTerm] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Modal state: null = closed; { med, isEdit, editIdx } = open
  const [medModal, setMedModal] = useState(null);

  // User-specific custom instructions storage key
  const userPhone = currentUser?.phone || 'default';
  const CUSTOM_INSTRUCTIONS_KEY = `amar_rx_custom_instructions_${userPhone}`;
  const CUSTOM_DURATIONS_KEY = `amar_rx_custom_durations_${userPhone}`;
  const MED_DEFAULTS_KEY = `amar_rx_med_defaults_${userPhone}`;

  // Custom medicine defaults map (key = normalized brand name e.g. "napa")
  const [medDefaultsMap, setMedDefaultsMap] = useState(() => {
    try {
      const saved = localStorage.getItem(MED_DEFAULTS_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  // Doctor-specific custom medicines (stored on doctor ID/phone only)
  const [isCustomDrugModalOpen, setIsCustomDrugModalOpen] = useState(false);
  const [isCustomDrugsManagerOpen, setIsCustomDrugsManagerOpen] = useState(false);
  const CUSTOM_DRUGS_KEY = `amar_rx_custom_drugs_${userPhone}`;
  const [customDrugs, setCustomDrugs] = useState(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_DRUGS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Sync custom drugs from Supabase cloud on mount / user change
  useEffect(() => {
    if (userPhone && userPhone !== 'default') {
      fetchDoctorCustomDrugsFromCloud(userPhone).then(cloudDrugs => {
        if (cloudDrugs && Array.isArray(cloudDrugs) && cloudDrugs.length > 0) {
          setCustomDrugs(prev => {
            const map = new Map();
            [...cloudDrugs, ...prev].forEach(item => {
              const key = `${(item.brandName || '').toLowerCase()}_${item.type}_${item.strength || ''}`;
              if (!map.has(key)) map.set(key, item);
            });
            const merged = Array.from(map.values());
            try { localStorage.setItem(CUSTOM_DRUGS_KEY, JSON.stringify(merged)); } catch (e) {}
            return merged;
          });
        }
      }).catch(() => {});
    }
  }, [userPhone]);

  // Save custom drug to doctor ID only
  const handleSaveCustomDrug = (drugData, autoSelect = false) => {
    const drugRecord = {
      id: drugData.id || ('custom-drug-' + Date.now()),
      brandName: drugData.brandName.trim(),
      type: drugData.type || 'Tab',
      strength: (drugData.strength || '').trim(),
      genericName: (drugData.genericName || '').trim(),
      company: (drugData.company || '').trim(),
      isCustom: true,
      createdAt: new Date().toISOString()
    };

    setCustomDrugs(prev => {
      const updated = [drugRecord, ...prev.filter(d => d.id !== drugRecord.id)];
      try {
        localStorage.setItem(CUSTOM_DRUGS_KEY, JSON.stringify(updated));
        if (userPhone && userPhone !== 'default') {
          saveDoctorCustomDrugsToCloud(userPhone, updated);
        }
      } catch (e) {}
      return updated;
    });

    setIsCustomDrugModalOpen(false);

    if (autoSelect) {
      handleSelectMedicine(drugRecord);
    }
  };

  // Delete custom drug from doctor ID only
  const handleDeleteCustomDrug = (drugId, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm('আপনি কি এই কাস্টম ঔষধটি আপনার ব্যক্তিগত তালিকা থেকে মুছে ফেলতে চান?')) return;
    setCustomDrugs(prev => {
      const updated = prev.filter(d => d.id !== drugId);
      try {
        localStorage.setItem(CUSTOM_DRUGS_KEY, JSON.stringify(updated));
        if (userPhone && userPhone !== 'default') {
          saveDoctorCustomDrugsToCloud(userPhone, updated);
        }
      } catch (e) {}
      return updated;
    });
  };

  // Sync custom medicine defaults and chip presets from cloud on mount / user change
  useEffect(() => {
    if (userPhone && userPhone !== 'default') {
      fetchMedicineDefaultsFromCloud(userPhone).then(cloudDefaults => {
        if (cloudDefaults && typeof cloudDefaults === 'object') {
          setMedDefaultsMap(prev => {
            const merged = { ...prev, ...cloudDefaults };
            try { localStorage.setItem(MED_DEFAULTS_KEY, JSON.stringify(merged)); } catch (e) {}
            return merged;
          });
        }
      }).catch(() => {});

      // Sync custom presets (instructions, doses, units, routes, saline rates)
      fetchDoctorPresetsFromCloud(userPhone).then(cloudPresets => {
        if (cloudPresets && typeof cloudPresets === 'object') {
          if (Array.isArray(cloudPresets.instructions)) {
            try { localStorage.setItem(`amar_rx_instructions_${userPhone}`, JSON.stringify(cloudPresets.instructions)); } catch (e) {}
          }
          if (Array.isArray(cloudPresets.instructionsDeleted)) {
            try { localStorage.setItem(`amar_rx_instructions_deleted_${userPhone}`, JSON.stringify(cloudPresets.instructionsDeleted)); } catch (e) {}
          }
          if (Array.isArray(cloudPresets.quickDoses)) {
            try { localStorage.setItem(`amar_rx_quick_doses_${userPhone}`, JSON.stringify(cloudPresets.quickDoses)); } catch (e) {}
          }
          if (Array.isArray(cloudPresets.units)) {
            try { localStorage.setItem(`amar_rx_units_${userPhone}`, JSON.stringify(cloudPresets.units)); } catch (e) {}
          }
          if (Array.isArray(cloudPresets.routes)) {
            try { localStorage.setItem(`amar_rx_inj_routes_${userPhone}`, JSON.stringify(cloudPresets.routes)); } catch (e) {}
          }
          if (Array.isArray(cloudPresets.salineRates)) {
            try { localStorage.setItem(`amar_rx_saline_rates_${userPhone}`, JSON.stringify(cloudPresets.salineRates)); } catch (e) {}
          }
          if (Array.isArray(cloudPresets.favoriteMedicines)) {
            const mode = normalizeFavoriteOrderMode(cloudPresets.favoriteMedicinesOrderMode);
            const limited = resolveFavoriteOrder(
              cloudPresets.favoriteMedicines.slice(0, 20), mode
            );
            setFavoriteOrderMode(mode);
            setFavoriteMedicines(limited);
            try {
              localStorage.setItem(`amar_rx_favorite_medicines_${userPhone}`, JSON.stringify(limited));
              localStorage.setItem(`amar_rx_favorite_medicines_order_${userPhone}`, mode);
            } catch (e) {}
          }
        }
      }).catch(() => {});
    }
  }, [userPhone]);

  const [customInstructionsList, setCustomInstructionsList] = useState(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_INSTRUCTIONS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [customDurationsList, setCustomDurationsList] = useState(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_DURATIONS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Save custom instruction
  const handleSaveCustomInstruction = () => {
    const text = (currentMed.instruction || '').trim();
    if (!text) return;
    if (customInstructionsList.includes(text) || INSTRUCTION_PRESETS.some(p => p.startsWith(text))) {
      alert('এই নিয়মটি ইতিমধ্যে তালিকায় রয়েছে');
      return;
    }
    const updated = [...customInstructionsList, text];
    setCustomInstructionsList(updated);
    try {
      localStorage.setItem(CUSTOM_INSTRUCTIONS_KEY, JSON.stringify(updated));
    } catch (e) {}
  };

  // Remove custom instruction
  const handleRemoveCustomInstruction = (itemToRemove, e) => {
    if (e) e.stopPropagation();
    const updated = customInstructionsList.filter(item => item !== itemToRemove);
    setCustomInstructionsList(updated);
    try {
      localStorage.setItem(CUSTOM_INSTRUCTIONS_KEY, JSON.stringify(updated));
    } catch (e) {}
  };

  // Save custom duration
  const handleSaveCustomDuration = () => {
    const text = (currentMed.duration || '').trim();
    if (!text) return;
    if (customDurationsList.includes(text) || DURATION_PRESETS.includes(text)) {
      alert('এই স্থায়িত্বটি ইতিমধ্যে তালিকায় রয়েছে');
      return;
    }
    const updated = [...customDurationsList, text];
    setCustomDurationsList(updated);
    try {
      localStorage.setItem(CUSTOM_DURATIONS_KEY, JSON.stringify(updated));
    } catch (e) {}
  };

  // Remove custom duration
  const handleRemoveCustomDuration = (itemToRemove, e) => {
    if (e) e.stopPropagation();
    const updated = customDurationsList.filter(item => item !== itemToRemove);
    setCustomDurationsList(updated);
    try {
      localStorage.setItem(CUSTOM_DURATIONS_KEY, JSON.stringify(updated));
    } catch (e) {}
  };

  // Favorite Medicines (Limited to 20 items, synced to Supabase cloud)
  // Order: alphabetical by default; once the doctor drags chips into
  // their own order the mode becomes 'manual' and that order persists
  // (localStorage + cloud presets) until the A-Z button is pressed.
  const FAVORITE_MEDICINES_KEY = `amar_rx_favorite_medicines_${userPhone}`;
  const FAVORITE_ORDER_KEY = `amar_rx_favorite_medicines_order_${userPhone}`;
  const MAX_FAVORITE_MEDICINES = 20;

  const loadFavoritesLocal = () => {
    try {
      const mode = normalizeFavoriteOrderMode(localStorage.getItem(FAVORITE_ORDER_KEY));
      const saved = localStorage.getItem(FAVORITE_MEDICINES_KEY);
      const list = saved ? JSON.parse(saved).slice(0, MAX_FAVORITE_MEDICINES) : [];
      return { mode, list: resolveFavoriteOrder(list, mode) };
    } catch (e) {
      return { mode: FAVORITE_ORDER_ALPHA, list: [] };
    }
  };

  const [favoriteOrderMode, setFavoriteOrderMode] = useState(
    () => loadFavoritesLocal().mode
  );
  const [favoriteMedicines, setFavoriteMedicines] = useState(
    () => loadFavoritesLocal().list
  );

  useEffect(() => {
    const { mode, list } = loadFavoritesLocal();
    setFavoriteOrderMode(mode);
    setFavoriteMedicines(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [FAVORITE_MEDICINES_KEY]);

  const persistFavorites = (next, mode) => {
    try {
      localStorage.setItem(FAVORITE_MEDICINES_KEY, JSON.stringify(next));
      localStorage.setItem(FAVORITE_ORDER_KEY, mode);
    } catch (e) {}
    if (userPhone && userPhone !== 'default') {
      saveDoctorPresetsToCloud(userPhone, {
        favoriteMedicines: next,
        favoriteMedicinesOrderMode: mode
      });
    }
  };

  const handleSortFavoritesAZ = () => {
    const sorted = sortFavoritesAlphabetically(favoriteMedicines);
    setFavoriteOrderMode(FAVORITE_ORDER_ALPHA);
    setFavoriteMedicines(sorted);
    persistFavorites(sorted, FAVORITE_ORDER_ALPHA);
  };

  // --- Drag to reorder favorite chips (mouse + touch) ---
  // Pointer events on the grip handle; the dragged chip follows the
  // pointer with a transform (no layout thrash), siblings glide to
  // their new slots via a FLIP animation, and the final order is
  // saved once on release.
  const [favDrag, setFavDrag] = useState(null); // { key, dx, dy }
  const favDragRef = useRef(null);
  const favChipRefs = useRef(new Map());
  const favFlipRectsRef = useRef(null);

  useLayoutEffect(() => {
    const prevRects = favFlipRectsRef.current;
    if (!prevRects) return;
    favFlipRectsRef.current = null;
    favChipRefs.current.forEach((el, key) => {
      if (!el || key === favDragRef.current?.key) return;
      const prev = prevRects.get(key);
      if (!prev) return;
      const rect = el.getBoundingClientRect();
      const dx = prev.left - rect.left;
      const dy = prev.top - rect.top;
      if (!dx && !dy) return;
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(() => {
        el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
        el.style.transform = '';
      });
    });
  }, [favoriteMedicines]);

  const handleFavDragStart = (e, medItem) => {
    if (favoriteMedicines.length < 2) return;
    e.preventDefault();
    const key = favoriteKey(medItem);
    favDragRef.current = {
      key,
      startX: e.clientX,
      startY: e.clientY,
      moved: false
    };
    setFavDrag({ key, dx: 0, dy: 0 });
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleFavDragMove = (e) => {
    const drag = favDragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    setFavDrag({ key: drag.key, dx, dy });

    // Which chip is the pointer over? Reorder live so siblings make room.
    const fromIndex = favoriteMedicines.findIndex((f) => favoriteKey(f) === drag.key);
    if (fromIndex < 0) return;
    let toIndex = fromIndex;
    favoriteMedicines.forEach((f, i) => {
      if (i === fromIndex) return;
      const el = favChipRefs.current.get(favoriteKey(f));
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        toIndex = i;
      }
    });
    if (toIndex !== fromIndex) {
      const rects = new Map();
      favChipRefs.current.forEach((el, key) => {
        if (el) rects.set(key, el.getBoundingClientRect());
      });
      favFlipRectsRef.current = rects;
      setFavoriteMedicines((prev) => {
        const from = prev.findIndex((f) => favoriteKey(f) === drag.key);
        return from < 0 ? prev : moveFavorite(prev, from, toIndex);
      });
    }
  };

  const handleFavDragEnd = () => {
    const drag = favDragRef.current;
    favDragRef.current = null;
    setFavDrag(null);
    if (drag?.moved) {
      // Manual order from now on — keep it across reloads/devices.
      setFavoriteOrderMode(FAVORITE_ORDER_MANUAL);
      persistFavorites(favoriteMedicines, FAVORITE_ORDER_MANUAL);
    }
  };

  const isMedicineFavorited = (item) => {
    const b = (item.brandName || '').trim().toLowerCase();
    const t = normalizeType(item.type || 'Tab').toLowerCase();
    const s = (item.strength || '').trim().toLowerCase();
    return favoriteMedicines.some(f =>
      (f.brandName || '').trim().toLowerCase() === b &&
      normalizeType(f.type || 'Tab').toLowerCase() === t &&
      (f.strength || '').trim().toLowerCase() === s
    );
  };

  const handleToggleFavoriteMedicine = (item) => {
    const b = (item.brandName || '').trim().toLowerCase();
    const t = normalizeType(item.type || 'Tab').toLowerCase();
    const s = (item.strength || '').trim().toLowerCase();

    const exists = favoriteMedicines.some(f =>
      (f.brandName || '').trim().toLowerCase() === b &&
      normalizeType(f.type || 'Tab').toLowerCase() === t &&
      (f.strength || '').trim().toLowerCase() === s
    );

    let next;
    if (exists) {
      next = favoriteMedicines.filter(f =>
        !(
          (f.brandName || '').trim().toLowerCase() === b &&
          normalizeType(f.type || 'Tab').toLowerCase() === t &&
          (f.strength || '').trim().toLowerCase() === s
        )
      );
    } else {
      if (favoriteMedicines.length >= MAX_FAVORITE_MEDICINES) {
        alert('সর্বোচ্চ ২০টি ফেভারিট মেডিসিন যোগ করা যাবে। নতুন যোগ করতে আগের একটি মুছে ফেলুন।');
        return;
      }
      const entry = {
        type: normalizeType(item.type || 'Tab'),
        brandName: item.brandName || '',
        genericName: item.genericName || '',
        strength: item.strength || '',
        dosage: item.defaultDosage || item.dosage || '1+0+1',
        unit: item.defaultUnit || item.unit || ''
      };
      next = insertFavorite(favoriteMedicines, entry, favoriteOrderMode);
    }

    setFavoriteMedicines(next);
    persistFavorites(next, favoriteOrderMode);
  };

  // Supabase search states
  const [onlineSuggestions, setOnlineSuggestions] = useState([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);

  const [currentMed, setCurrentMed] = useState({
    type: 'Tab',
    brandName: '',
    genericName: '',
    strength: '',
    dosage: '1+0+1',
    unit: '', // No default repetitive 'Tablet'
    instruction: '', // Blank by default
    duration: '', // Blank by default
    isFraction: false,
    fractionDetail: null
  });

  const searchInputRef = useRef(null);
  const suggestionsRef = useRef(null);
  const debounceTimerRef = useRef(null);

  // Filtered local medicine suggestions (safe from undefined)
  const localSuggestions = COMMON_MEDICINES.filter((item) => {
    if (!item) return false;
    const term = (searchTerm || '').toLowerCase();
    const bName = (item.brandName || '').toLowerCase();
    const gName = (item.genericName || '').toLowerCase();
    const matchesSearch = bName.includes(term) || gName.includes(term);
    const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  }).slice(0, 8);

  // Debounced search to local IndexedDB (0ms) and Supabase (21,000+ medicines)
  useEffect(() => {
    if (!searchTerm || searchTerm.trim().length < 1) {
      setOnlineSuggestions([]);
      setIsSearchingOnline(false);
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(async () => {
      setIsSearchingOnline(true);
      try {
        const query = searchTerm.trim();
        // 1. Try local IndexedDB offline search first (0ms latency, works completely without net!)
        let results = await searchMedicinesOffline(query, 25);
        
        // 2. If online and local results are less than 5, supplement with Supabase query
        if (navigator.onLine && (!results || results.length < 5)) {
          try {
            const onlineResults = await searchMedicinesOnline(query, 25);
            if (onlineResults && onlineResults.length > 0) {
              const existingIds = new Set((results || []).map(r => String(r.id)));
              const merged = [...(results || [])];
              for (const item of onlineResults) {
                if (!existingIds.has(String(item.id))) {
                  existingIds.add(String(item.id));
                  merged.push(item);
                }
              }
              results = merged;
            }
          } catch (onlineErr) {
            console.warn('Online medicine query skipped/failed, keeping offline results:', onlineErr);
          }
        }

        // 3. Absolute offline safety net: if still no results, search COMMON_MEDICINES
        if (!results || results.length === 0) {
          const lowerQ = query.toLowerCase();
          results = (COMMON_MEDICINES || []).filter(item => {
            if (!item) return false;
            const b = (item.brandName || '').toLowerCase();
            const g = (item.genericName || '').toLowerCase();
            return b.includes(lowerQ) || g.includes(lowerQ);
          }).slice(0, 20);
        }

        setOnlineSuggestions(results || []);
      } catch (e) {
        console.error('Medicine search error:', e);
        // Fallback to local
        const lowerQ = searchTerm.trim().toLowerCase();
        const fallback = (COMMON_MEDICINES || []).filter(item => {
          if (!item) return false;
          const b = (item.brandName || '').toLowerCase();
          const g = (item.genericName || '').toLowerCase();
          return b.includes(lowerQ) || g.includes(lowerQ);
        }).slice(0, 20);
        setOnlineSuggestions(fallback);
      } finally {
        setIsSearchingOnline(false);
      }
    }, 100);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [searchTerm]);

  // Merge suggestions: prioritize doctor's custom medicines first, then online/offline matched results
  const combinedSuggestions = React.useMemo(() => {
    const q = (searchTerm || '').trim().toLowerCase();
    
    // Filter doctor's custom medicines matching query
    const matchingCustom = customDrugs.filter(item => {
      if (!q) return true;
      const b = (item.brandName || '').toLowerCase();
      const g = (item.genericName || '').toLowerCase();
      const s = (item.strength || '').toLowerCase();
      return b.includes(q) || g.includes(q) || s.includes(q);
    });

    const baseList = (onlineSuggestions && onlineSuggestions.length > 0) ? onlineSuggestions : localSuggestions;
    
    // Exclude any duplicate from baseList if already in matchingCustom
    const filteredBase = baseList.filter(bItem => 
      !matchingCustom.some(cItem => 
        (cItem.brandName || '').toLowerCase() === ((bItem.brandName || bItem.brand_name) || '').toLowerCase() &&
        (cItem.type || '').toLowerCase() === (normalizeType(bItem.type || bItem.Type) || '').toLowerCase()
      )
    );

    return [...matchingCustom, ...filteredBase];
  }, [searchTerm, customDrugs, onlineSuggestions, localSuggestions]);

  // Handle outside click for suggestions dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        suggestionsRef.current && 
        !suggestionsRef.current.contains(e.target) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(e.target)
      ) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Quick select a medicine from database -> open configure modal
  const handleSelectMedicine = (med) => {
    if (!med) return;
    const rawType = med.type || med.Type || '';
    const bName = med.brandName || med.brand_name || '';
    const gName = med.genericName || med.generic_name || '';
    const str = med.strength || '';
    const medType = normalizeType(rawType);
    const defaultUnit = (
      medType === 'Syp' ? 'চামচ' :
      medType === 'Drop' ? 'ফোঁটা' :
      medType === 'Inj' ? 'অ্যাম্পুল (Amp)' :
      (medType === 'Inhaler' || medType === 'Spray') ? 'পাম্প' :
      (medType === 'Saline' || medType === 'IV') ? 'ব্যাগ (Bag)' :
      medType === 'Supp' ? 'টি' : ''
    );
    const initialUnit = (med.defaultUnit && med.defaultUnit !== 'Tablet' && med.defaultUnit !== 'Capsule') ? med.defaultUnit : defaultUnit;

    const brandKey = bName.trim().toLowerCase();
    const typedKey = `${brandKey}_${medType.toLowerCase()}`;
    const savedCustomDefault = medDefaultsMap[typedKey] || medDefaultsMap[brandKey] || null;

    setShowSuggestions(false);
    setMedModal({
      isEdit: false,
      editIdx: null,
      med: {
        type: medType,
        brandName: bName,
        genericName: gName,
        strength: str || savedCustomDefault?.strength || '',
        dosage: savedCustomDefault?.dosage || med.defaultDosage || '1+0+1',
        unit: savedCustomDefault?.unit !== undefined ? savedCustomDefault.unit : initialUnit,
        instruction: savedCustomDefault?.instruction || '',
        duration: savedCustomDefault?.duration || '',
        takeForDays: savedCustomDefault?.takeForDays || null,
        slots: savedCustomDefault?.slots || { 'সকাল': true, 'দুপুর': true, 'রাত': true, 'বিকাল': false },
        doses: savedCustomDefault?.doses || { 'সকাল': '1', 'দুপুর': '1', 'রাত': '1', 'বিকাল': '0' },
        isCustomDefault: Boolean(savedCustomDefault),
      }
    });
    setCurrentMed(prev => ({ ...prev, brandName: '', genericName: '', strength: '' }));
    setSearchTerm('');
  };

    // Add the medicine to prescription list
  const handleAdd = (e) => {
    if (e) e.preventDefault();
    if (!currentMed.brandName.trim()) {
      alert('অনুগ্রহ করে ঔষধের নাম লিখুন অথবা নির্বাচন করুন');
      return;
    }

    onAddMedicine({
      ...currentMed,
      id: 'rx-med-' + Date.now()
    });

    // Reset input for the next fast entry - keep instruction & duration blank
    setCurrentMed({
      type: 'Tab',
      brandName: '',
      genericName: '',
      strength: '',
      dosage: '1+0+1',
      unit: '',
      instruction: '',
      duration: '',
      isFraction: false,
      fractionDetail: null
    });
    setSearchTerm('');
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  // Modal: confirm add new medicine
  const handleModalConfirm = (medData) => {
    // If doctor checked "ভবিষ্যতের জন্য এই ওষুধের ডিফল্ট সেটিং হিসেবে রাখুন", save to local & Supabase cloud
    if (medData.setAsDefault && medData.brandName) {
      const brandKey = medData.brandName.trim().toLowerCase();
      const defaultPayload = {
        type: medData.type,
        brandName: medData.brandName,
        genericName: medData.genericName,
        strength: medData.strength,
        dosage: medData.dosage,
        unit: medData.unit,
        instruction: medData.instruction,
        duration: medData.duration,
        takeForDays: medData.takeForDays,
        slots: medData.slots,
        doses: medData.doses,
      };

      setMedDefaultsMap(prev => {
        const updated = { ...prev, [brandKey]: defaultPayload };
        try {
          localStorage.setItem(MED_DEFAULTS_KEY, JSON.stringify(updated));
          if (userPhone && userPhone !== 'default') {
            saveMedicineDefaultsToCloud(userPhone, updated);
          }
        } catch (e) {}
        return updated;
      });
    }

    onAddMedicine({ ...medData, id: 'rx-med-' + Date.now() });
    setMedModal(null);
    if (searchInputRef.current) searchInputRef.current.focus();
  };

  // Modal: confirm update existing medicine
  const handleModalUpdate = (medData) => {
    if (medModal && medModal.editIdx !== null) {
      // If doctor checked "ভবিষ্যতের জন্য এই ওষুধের ডিফল্ট সেটিং হিসেবে রাখুন", save to local & Supabase cloud
      if (medData.setAsDefault && medData.brandName) {
        const brandKey = medData.brandName.trim().toLowerCase();
        const defaultPayload = {
          type: medData.type,
          brandName: medData.brandName,
          genericName: medData.genericName,
          strength: medData.strength,
          dosage: medData.dosage,
          unit: medData.unit,
          instruction: medData.instruction,
          duration: medData.duration,
          takeForDays: medData.takeForDays,
          slots: medData.slots,
          doses: medData.doses,
        };

        setMedDefaultsMap(prev => {
          const updated = { ...prev, [brandKey]: defaultPayload };
          try {
            localStorage.setItem(MED_DEFAULTS_KEY, JSON.stringify(updated));
            if (userPhone && userPhone !== 'default') {
              saveMedicineDefaultsToCloud(userPhone, updated);
            }
          } catch (e) {}
          return updated;
        });
      }

      if (typeof onUpdateMedicine === 'function') {
        onUpdateMedicine(medModal.editIdx, medData);
      }
    }
    setMedModal(null);
  };

  // Open edit modal for an existing medicine
  const handleEditMedicine = (idx) => {
    const med = medicines[idx];
    const parts = (med.dosage || '1+0+1').split('+');
    const slots = {
      'সকাল': parts[0] !== '0',
      'দুপুর': (parts[1] || '0') !== '0',
      'রাত': (parts[2] || '0') !== '0',
      'বিকাল': parts.length > 3 && parts[3] !== '0',
    };
    const doses = {
      'সকাল': parts[0] || '1',
      'দুপুর': parts[1] || '0',
      'রাত': parts[2] || '0',
      'বিকাল': parts[3] || '0',
    };
    setMedModal({ isEdit: true, editIdx: idx, med: { ...med, slots, doses } });
  };

  // Apply fraction to dosage (e.g. 1/2) with toggle unselect support
  const applyFractionDosage = (frac) => {
    let targetDosage = '';
    let isFraction = false;
    let fractionDetail = null;

    if (frac.label === '1/2') {
      targetDosage = '1/2+0+1/2';
      isFraction = true;
      fractionDetail = { num: 1, den: 2, label: '1/2' };
    } else if (frac.label === '1/4') {
      targetDosage = '1/4+0+1/4';
      isFraction = true;
      fractionDetail = { num: 1, den: 4, label: '1/4' };
    } else if (frac.label === '3/4') {
      targetDosage = '3/4+0+3/4';
      isFraction = true;
      fractionDetail = { num: 3, den: 4, label: '3/4' };
    } else if (frac.label === '1 1/2') {
      targetDosage = '1 1/2+0+1 1/2';
      isFraction = true;
      fractionDetail = { num: 1, den: 2, whole: 1, label: '1 1/2' };
    } else {
      targetDosage = `${frac.label}+0+${frac.label}`;
      isFraction = false;
      fractionDetail = null;
    }

    // Toggle behavior: if already selected or matches current dosage, unselect (clear dosage)
    if (
      currentMed.dosage === targetDosage || 
      currentMed.dosage === frac.label ||
      (frac.label === '1/2' && currentMed.dosage === '1/2+0+1/2')
    ) {
      setCurrentMed(prev => ({
        ...prev,
        dosage: '',
        isFraction: false,
        fractionDetail: null
      }));
    } else {
      const isDrop = currentMed.type === 'Drop';
      const unitForDrop = isDrop 
        ? (currentMed.unit || (dropLang === 'en' ? 'drops' : 'ফোঁটা'))
        : currentMed.unit;
      setCurrentMed(prev => ({
        ...prev,
        dosage: targetDosage,
        unit: unitForDrop,
        isFraction,
        fractionDetail
      }));
    }
  };

  // Special Half Cup selector handler
  const handleSelectHalfCup = () => {
    setCurrentMed(prev => ({
      ...prev,
      type: 'Syp',
      unit: '১/২ কাপ (Half Cup)',
      dosage: '1+1+1',
      instruction: '১/২ কাপ কুসুম গরম পানিতে মিশিয়ে খাবেন',
      isFraction: true,
      fractionDetail: { num: 1, den: 2, label: '1/2 Cup' }
    }));
  };

  // Drop builder states: drops count and language (bn / en)
  const [dropCount, setDropCount] = useState('2');
  const [dropLang, setDropLang] = useState('bn'); // 'bn' | 'en'

  // Sync drop count into currentMed whenever dropCount or dropLang changes
  const applyDropDosage = (count, lang = dropLang) => {
    const bnNums = { '1': '১', '2': '২', '3': '৩', '4': '৪', '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯', '10': '১০', '15': '১৫' };
    const bnCount = bnNums[count] || count;

    let instructionStr = '';
    if (lang === 'en') {
      instructionStr = `${count} drops each time`;
    } else {
      instructionStr = `প্রতিবার ${bnCount} ফোঁটা করে`;
    }

    setCurrentMed(prev => ({
      ...prev,
      type: 'Drop',
      unit: '', // No extra unit pill so redundant "ফোঁটা" is omitted
      instruction: instructionStr
    }));
  };

  // Move medicine up / down
  const moveMed = (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= medicines.length) return;
    const updated = [...medicines];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    onReorderMedicines(updated);
  };

  // Drag & drop reorder states and handlers
  const [draggedMedIdx, setDraggedMedIdx] = useState(null);
  const [dragOverMedIdx, setDragOverMedIdx] = useState(null);

  const handleMedDragStart = (e, index) => {
    if (e.target.closest('button')) {
      e.preventDefault();
      return;
    }
    setDraggedMedIdx(index);
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', String(index)); } catch {}
  };

  const handleMedDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverMedIdx !== index) {
      setDragOverMedIdx(index);
    }
  };

  const handleMedDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedMedIdx === null || draggedMedIdx === targetIndex) {
      setDraggedMedIdx(null);
      setDragOverMedIdx(null);
      return;
    }
    const updated = [...medicines];
    const [moved] = updated.splice(draggedMedIdx, 1);
    updated.splice(targetIndex, 0, moved);
    onReorderMedicines(updated);
    setDraggedMedIdx(null);
    setDragOverMedIdx(null);
  };

  const handleMedDragEnd = () => {
    setDraggedMedIdx(null);
    setDragOverMedIdx(null);
  };

  // Smart dropdown placement: below if space, else above capped to the
  // space under the fixed header so the top never clips (tablet view).
  const [dropdownLayout, setDropdownLayout] = useState({ opensUp: false, maxHeight: 320 });

  useEffect(() => {
    if (!showSuggestions) return;
    const measure = () => {
      if (!searchInputRef.current) return;
      const rect = searchInputRef.current.getBoundingClientRect();
      setDropdownLayout(computeDropdownPlacement({
        inputTop: rect.top,
        inputBottom: rect.bottom,
        viewportHeight: window.innerHeight,
      }));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [showSuggestions, combinedSuggestions.length]);

  return (
    <div className="bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-4 sm:p-5 mb-5 transition-all">
      
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center font-bold text-lg font-serif">
            ℞
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              Prescribe Medication
              <span className="text-[11px] bg-teal-100/70 text-teal-800 px-2 py-0.5 rounded-full font-medium">
                {medicines.length} added
              </span>
            </h2>
          </div>
        </div>

        {/* Prescription Safe Limit Standard Indicator */}
        <div className="flex items-center gap-2">
          {medicines.length > 10 ? (
            <div className="flex items-center gap-1.5 px-3 py-1 bg-amber-50 border border-amber-200/90 rounded-xl text-xs font-semibold text-amber-900 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
              <span>Prescription safe limit is 10 medicines</span>
              <span className="text-[10px] bg-amber-200/80 text-amber-950 px-1.5 py-0.5 rounded-md font-bold">
                Auto-compact Active ({medicines.length}/10)
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>Prescription safe limit is 10 medicines</span>
            </div>
          )}
        </div>
      </div>

      {/* 1. Search & Select Medicine Bar (PINNED AT THE TOP FOR IMMEDIATE VISIBILITY & NO CUTOFF) */}
      <div className="bg-white rounded-xl p-3 sm:p-3.5 border border-slate-200/90 mb-3 shadow-2xs">
        <div className="relative">
          <label className="block text-[11px] font-medium text-slate-600 mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">Search Medicine (by Brand or Generic name)</span>
              {customDrugs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsCustomDrugsManagerOpen(true)}
                  className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-amber-900 rounded-full font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                  title="View your saved custom drugs list"
                >
                  <span className="text-amber-600 font-bold">★</span>
                  <span>My Drugs ({customDrugs.length})</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsCustomDrugModalOpen(true)}
                className="px-2.5 py-0.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-all shadow-2xs hover:shadow-xs"
                title="Add an unlisted drug directly to your account"
              >
                <Plus className="w-3 h-3 text-white" />
                <span>+ Custom Drug</span>
              </button>
              <span className="text-[10px] text-teal-600 font-semibold flex items-center gap-1">
                <Database className="w-3 h-3 text-teal-600 inline" />
                21,000+ Live Database
              </span>
            </div>
          </label>
          <div className="relative flex items-center">
            <input
              ref={searchInputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => {
                const val = e.target.value;
                setSearchTerm(val);
                setShowSuggestions(val.trim().length > 0);
              }}
              onFocus={(e) => {
                if (e.target.value.trim().length > 0) {
                  setShowSuggestions(true);
                }
                setTimeout(() => {
                  searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 50);
              }}
              placeholder="Type & select medicine..."
              className="w-full pl-9 pr-9 py-2.5 bg-slate-50/70 hover:bg-white focus:bg-white border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-all shadow-2xs"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            
            {isSearchingOnline ? (
              <Loader2 className="w-4 h-4 text-teal-600 animate-spin absolute right-3 top-3" />
            ) : searchTerm ? (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                }}
                className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          {/* Suggestions Dropdown (Only shown when actively searching) */}
          {showSuggestions && searchTerm.trim().length > 0 && (
            <div 
              ref={suggestionsRef}
              style={{ maxHeight: dropdownLayout.maxHeight }}
              className={`med-dropdown-scroll absolute z-[60] left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-y-auto overscroll-contain ${
                dropdownLayout.opensUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
              }`}
            >
              <div className="p-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50 text-[11px] text-slate-500 sticky top-0 z-10">
                <span className="flex items-center gap-1 font-medium">
                  <Database className="w-3 h-3 text-teal-600" />
                  <span>{navigator.onLine ? 'Click to open Dosage / Timing window (21k+ DB)' : 'Offline Search Mode'}</span>
                </span>
                <span className="font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-100">
                  {combinedSuggestions.length} found
                </span>
              </div>
              {combinedSuggestions.length > 0 ? (
                combinedSuggestions.map((item, idx) => (
                  <button
                    key={item.id ? `med-${item.id}-${idx}` : `med-idx-${idx}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectMedicine(item);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 hover:bg-teal-50/90 transition-colors flex items-center justify-between border-b border-slate-50 last:border-none cursor-pointer group ${
                      item.isCustom ? 'bg-amber-50/30' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 max-w-[70%]">
                      {item.isCustom ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap flex items-center gap-0.5">
                          ★ {normalizeType(item.type)}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-800 whitespace-nowrap">
                          {normalizeType(item.type)}
                        </span>
                      )}
                      <div className="truncate">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-xs text-slate-900 group-hover:text-teal-900">
                            {item.brandName}
                          </span>
                          {item.isCustom && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                              Custom Drug
                            </span>
                          )}
                        </div>
                        {item.genericName && (
                          <span className="text-[11px] text-slate-500 font-normal truncate block">
                            ({item.genericName})
                          </span>
                        )}
                        {item.company && (
                          <span className="block text-[10px] text-slate-400 truncate mt-0.5">
                            {item.company}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right whitespace-nowrap pl-2 flex items-center gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-teal-700 block">{item.strength || ''}</span>
                        {item.defaultDosage && (
                          <span className="text-[10px] text-slate-400">{item.defaultDosage}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          handleToggleFavoriteMedicine(item);
                        }}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          isMedicineFavorited(item)
                            ? 'text-amber-500 bg-amber-50 hover:bg-amber-100'
                            : 'text-slate-300 hover:text-amber-500 hover:bg-amber-50'
                        }`}
                        title={isMedicineFavorited(item) ? 'Remove from Favorite List' : 'Add to Favorite List (Max 20)'}
                      >
                        <Star className={`w-3.5 h-3.5 ${isMedicineFavorited(item) ? 'fill-amber-400 text-amber-500' : ''}`} />
                      </button>
                      {item.isCustom && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            handleDeleteCustomDrug(item.id, e);
                          }}
                          className="p-1 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                          title="Remove from your custom drugs"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </button>
                ))
              ) : (
                <div className="p-4 text-center text-xs text-slate-500">
                  {isSearchingOnline ? 'Searching...' : 'No medicine found'}
                </div>
              )}

              {/* 1-Click Sticky Add Custom Drug Option */}
              <div className="sticky bottom-0 bg-slate-50/95 backdrop-blur-xs border-t border-slate-200 p-2.5 flex items-center justify-between z-10 shadow-inner">
                <span className="text-[11px] text-slate-500 truncate mr-2">
                  Can't find the medicine in database?
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setIsCustomDrugModalOpen(true);
                    setShowSuggestions(false);
                  }}
                  className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-2xs cursor-pointer transition-all shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-white" />
                  <span>+ Save "{searchTerm || 'New Drug'}" as Custom Drug</span>
                </button>
              </div>

            </div>
          )}
        </div>
      </div>

      {/* 2. Favorite Medicines (Max 20, Cloud Synced) */}
      <div className="mb-4 p-3 bg-amber-50/40 rounded-xl border border-amber-200/70">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-bold text-teal-900 flex items-center gap-1.5">
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
            <span>Favorite Medicines ({favoriteMedicines.length}/{MAX_FAVORITE_MEDICINES}):</span>
          </span>
          {favoriteMedicines.length > 0 && (
            <span className="flex items-center gap-2">
              <span className="text-[10px] text-slate-400 font-normal hidden sm:inline">
                Drag to reorder
              </span>
              <button
                type="button"
                onClick={handleSortFavoritesAZ}
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                  favoriteOrderMode === FAVORITE_ORDER_ALPHA
                    ? 'bg-teal-700 text-white border-teal-800'
                    : 'bg-white text-slate-600 border-slate-300 hover:border-teal-400 hover:text-teal-800'
                }`}
                title="Sort favorites alphabetically (A-Z)"
              >
                A-Z
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm('Clear all favorite medicines?')) return;
                  setFavoriteMedicines([]);
                  setFavoriteOrderMode(FAVORITE_ORDER_ALPHA);
                  persistFavorites([], FAVORITE_ORDER_ALPHA);
                }}
                className="text-[10px] text-slate-500 hover:text-rose-600 font-semibold underline cursor-pointer"
                title="Clear all favorite medicines"
              >
                Clear All
              </button>
            </span>
          )}
        </div>
        {favoriteMedicines.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            No favorite medicines yet — search a medicine above and click <strong className="text-amber-600">★</strong> to add (max 20).
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {favoriteMedicines.map((medItem) => {
              const isAdded = medicines.some(m =>
                (m.brandName || '').toLowerCase() === (medItem.brandName || '').toLowerCase() &&
                m.type === medItem.type
              );
              const favKey = favoriteKey(medItem);
              const isDragging = favDrag?.key === favKey;
              return (
                <div
                  key={favKey}
                  ref={(el) => {
                    if (el) favChipRefs.current.set(favKey, el);
                    else favChipRefs.current.delete(favKey);
                  }}
                  style={isDragging ? {
                    transform: `translate(${favDrag.dx}px, ${favDrag.dy}px) scale(1.06)`,
                    zIndex: 50,
                    position: 'relative',
                    pointerEvents: 'none'
                  } : undefined}
                  className={`rounded-lg text-xs font-semibold border flex items-center overflow-hidden ${
                    isDragging
                      ? 'shadow-lg ring-2 ring-amber-400 bg-amber-50 text-slate-800 border-amber-300'
                      : isAdded
                        ? 'bg-teal-700 text-white border-teal-800 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-teal-300 shadow-2xs'
                  }`}
                >
                  <span
                    role="button"
                    aria-label={`Drag to reorder ${medItem.brandName}`}
                    title="Drag to reorder"
                    onPointerDown={(e) => handleFavDragStart(e, medItem)}
                    onPointerMove={handleFavDragMove}
                    onPointerUp={handleFavDragEnd}
                    onPointerCancel={handleFavDragEnd}
                    className={`pl-1 pr-0.5 py-1 cursor-grab active:cursor-grabbing touch-none select-none ${
                      isAdded && !isDragging ? 'text-teal-200' : 'text-slate-300 hover:text-amber-600'
                    }`}
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectMedicine({
                        type: medItem.type,
                        brandName: medItem.brandName,
                        genericName: medItem.genericName,
                        strength: medItem.strength,
                        defaultDosage: medItem.dosage,
                        defaultUnit: medItem.unit
                      });
                    }}
                    className="px-2.5 py-1 flex items-center gap-1.5 cursor-pointer hover:text-teal-900"
                    title={`${medItem.type} ${medItem.brandName} ${medItem.strength || ''}`}
                  >
                    <span className="text-[9px] px-1 py-0.2 rounded font-bold uppercase bg-teal-100 text-teal-800">
                      {medItem.type}
                    </span>
                    <span>{medItem.brandName}</span>
                    {medItem.strength && (
                      <span className={`text-[10px] font-normal ${isAdded ? 'text-teal-100' : 'text-slate-400'}`}>({medItem.strength})</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFavoriteMedicine(medItem);
                    }}
                    className={`px-1.5 py-1 border-l cursor-pointer transition-colors ${
                      isAdded
                        ? 'border-teal-600 text-teal-100 hover:text-white hover:bg-teal-800'
                        : 'border-slate-100 text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                    }`}
                    title="Remove from Favorite List"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Prescribed Medicines List */}
      <div>
        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5 flex items-center justify-between">
          <span>Prescribed Medicines List ({medicines.length})</span>
          {medicines.length > 0 && (
            <span className="text-[11px] text-slate-400 font-normal">
              Drag or use arrows to reorder
            </span>
          )}
        </h3>

        {medicines.length === 0 ? (
          <div className="text-center py-8 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
            <Pill className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-medium text-slate-600">No medication prescribed yet</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Search above or select from quick suggestions to add medicines
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {medicines.map((med, idx) => (
              <div
                key={med.id || idx}
                draggable
                onDragStart={(e) => handleMedDragStart(e, idx)}
                onDragOver={(e) => handleMedDragOver(e, idx)}
                onDragLeave={() => { if (dragOverMedIdx === idx) setDragOverMedIdx(null); }}
                onDrop={(e) => handleMedDrop(e, idx)}
                onDragEnd={handleMedDragEnd}
                className={`group flex items-center justify-between p-3 bg-white hover:bg-teal-50/40 border rounded-xl transition-all shadow-2xs cursor-grab active:cursor-grabbing select-none ${
                  draggedMedIdx === idx
                    ? 'opacity-40 scale-[0.99] border-dashed border-teal-400 bg-teal-50/50'
                    : dragOverMedIdx === idx
                      ? 'border-teal-500 ring-2 ring-teal-400/40 bg-teal-50/30'
                      : 'border-slate-200 hover:border-teal-200'
                }`}
              >
                <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                  
                  {/* Drag Handle & Sequence number */}
                  <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                    <GripVertical className="w-4 h-4 text-slate-300 group-hover:text-teal-600 transition-colors" />
                    <span className="w-6 h-6 rounded-full bg-slate-100 group-hover:bg-teal-600 group-hover:text-white text-slate-600 font-bold text-xs flex items-center justify-center transition-colors">
                      {idx + 1}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 font-bold rounded text-[10px] uppercase">
                        {med.type}
                      </span>
                      <span className="font-bold text-xs sm:text-sm text-slate-900">
                        {med.brandName}
                      </span>
                      {med.strength && (
                        <span className="text-xs text-slate-500 font-medium">
                          {med.strength}
                        </span>
                      )}
                      {med.genericName && (
                        <span className="text-[11px] text-slate-400 italic">
                          ({med.genericName})
                        </span>
                      )}
                    </div>

                    {/* Dosage and instructions line */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs">
                      {med.dosage && (
                        <span className="inline-flex items-center font-bold text-teal-900 tracking-wide text-xs">
                          {renderWithFractions(med.dosage, 'sm')}
                        </span>
                      )}
                      {med.unit && (
                        <span className="text-slate-800 font-bold">
                          {renderWithFractions(med.unit, 'sm')}
                        </span>
                      )}
                      {med.instruction && (
                        <>
                          <span className="text-slate-400">•</span>
                          <span className="text-slate-700">
                            {renderWithFractions(med.instruction, 'sm')}
                          </span>
                        </>
                      )}
                      {med.duration && (
                        <>
                          <span className="text-slate-400">•</span>
                          <span className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[11px]">
                            {med.duration}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions: Edit, Reorder & Delete */}
                <div className="flex items-center gap-1 ml-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditMedicine(idx)}
                    className="p-1 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded transition-colors cursor-pointer"
                    title="Edit Medicine"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveMed(idx, -1)}
                    disabled={idx === 0}
                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-20 cursor-pointer"
                    title="Move Up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveMed(idx, 1)}
                    disabled={idx === medicines.length - 1}
                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-20 cursor-pointer"
                    title="Move Down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveMedicine(idx)}
                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded ml-1 transition-colors cursor-pointer"
                    title="Delete Medicine"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Medicine Configure / Edit Modal */}
      {medModal && (
        <MedicineEditModal
          key={medModal.editIdx !== null ? 'edit-' + medModal.editIdx : 'add-new'}
          med={medModal.med}
          isEdit={medModal.isEdit}
          onClose={() => setMedModal(null)}
          onConfirm={medModal.isEdit ? handleModalUpdate : handleModalConfirm}
          userPhone={userPhone}
          isFavorite={isMedicineFavorited(medModal.med)}
          onToggleFavorite={() => handleToggleFavoriteMedicine(medModal.med)}
        />
      )}

      {/* Add Custom Drug Modal (Stored on Doctor ID) */}
      <AddCustomDrugModal
        isOpen={isCustomDrugModalOpen}
        onClose={() => setIsCustomDrugModalOpen(false)}
        initialName={searchTerm}
        onSaveAndSelect={(drug) => handleSaveCustomDrug(drug, true)}
        onSaveOnly={(drug) => handleSaveCustomDrug(drug, false)}
      />

      {/* Doctor Custom Drugs Manager Modal */}
      <CustomDrugsManagerModal
        isOpen={isCustomDrugsManagerOpen}
        onClose={() => setIsCustomDrugsManagerOpen(false)}
        customDrugs={customDrugs}
        onSelectDrug={(drug) => handleSelectMedicine(drug)}
        onDeleteDrug={(id, e) => handleDeleteCustomDrug(id, e)}
        onOpenAddModal={() => setIsCustomDrugModalOpen(true)}
      />
    </div>
  );
};

export default MedicineSection;
