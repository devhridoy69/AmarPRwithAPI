import React, { useState, useEffect } from 'react';
import { ShieldAlert, Plus, X, Calendar, CheckSquare, Sparkles, History } from 'lucide-react';
import { COMMON_ADVICE, FOLLOW_UP_PRESETS } from '../data/adviceData';
import { fetchDoctorPresetsFromCloud, saveDoctorPresetsToCloud } from '../lib/supabase';

const RECENT_ADVICE_KEY = 'amar_rx_recent_advice';

export const AdviceSection = ({ 
  adviceList, onUpdateAdvice, 
  nextVisit, onUpdateNextVisit,
  specialNote, onUpdateSpecialNote,
  currentUser = null
}) => {
  const userPhone = currentUser?.phone || 'default';
  const ADVICE_PRESET_KEY = `amar_rx_advices_${userPhone}`;
  const FOLLOWUP_PRESET_KEY = `amar_rx_followup_presets_${userPhone}`;
  const [customAdvice, setCustomAdvice] = useState('');
  const [newFollowUpInput, setNewFollowUpInput] = useState('');

  // Doctor custom advice preset list (allows persistent addition & deletion across devices)
  const [advicesList, setAdvicesList] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(ADVICE_PRESET_KEY) || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (e) {}
    return COMMON_ADVICE.map(item => item.bn);
  });

  // Doctor custom next visit / follow-up presets
  const [followUpPresets, setFollowUpPresets] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FOLLOWUP_PRESET_KEY) || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (e) {}
    return FOLLOW_UP_PRESETS.map(p => ({ label: p.label, value: p.customText || p.label }));
  });

  // Fetch cloud presets on mount/user change
  useEffect(() => {
    if (userPhone && userPhone !== 'default') {
      fetchDoctorPresetsFromCloud(userPhone).then(cloudPresets => {
        if (cloudPresets && typeof cloudPresets === 'object') {
          if (Array.isArray(cloudPresets.advices) && cloudPresets.advices.length > 0) {
            setAdvicesList(cloudPresets.advices);
            try { localStorage.setItem(ADVICE_PRESET_KEY, JSON.stringify(cloudPresets.advices)); } catch (e) {}
          }
          if (Array.isArray(cloudPresets.followUps) && cloudPresets.followUps.length > 0) {
            setFollowUpPresets(cloudPresets.followUps);
            try { localStorage.setItem(FOLLOWUP_PRESET_KEY, JSON.stringify(cloudPresets.followUps)); } catch (e) {}
          }
        }
      }).catch(() => {});
    }
  }, [userPhone]);

  const handleAddFollowUpPreset = (textToAdd = null) => {
    const val = (textToAdd || newFollowUpInput || nextVisit || '').trim();
    if (!val || followUpPresets.some(p => p.label === val || p.value === val)) return;
    const newPreset = { label: val, value: val };
    const updated = [...followUpPresets, newPreset];
    setFollowUpPresets(updated);
    try {
      localStorage.setItem(FOLLOWUP_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { followUps: updated });
    } catch (e) {}
    setNewFollowUpInput('');
  };

  const handleRemoveFollowUpPreset = (presetToRemove, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete "${presetToRemove.label || presetToRemove.value}" permanently?`)) return;
    const updated = followUpPresets.filter(p => p.label !== presetToRemove.label && p.value !== presetToRemove.value);
    setFollowUpPresets(updated);
    try {
      localStorage.setItem(FOLLOWUP_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { followUps: updated });
    } catch (e) {}
  };

  const handleAddPresetAdvice = (text) => {
    if (!text || !text.trim()) return;
    const clean = text.trim();
    if (advicesList.includes(clean)) return;
    const updated = [...advicesList, clean];
    setAdvicesList(updated);
    try {
      localStorage.setItem(ADVICE_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { advices: updated });
    } catch (e) {}
  };

  const handleRemovePresetAdvice = (text, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete "${text}" permanently?`)) return;
    const updated = advicesList.filter(item => item !== text);
    setAdvicesList(updated);
    try {
      localStorage.setItem(ADVICE_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { advices: updated });
    } catch (e) {}
  };

  // Recent Advices (Static during current prescription editing, refreshes on next prescription via event)
  const [recentAdvices, setRecentAdvices] = useState(() => {
    try {
      const saved = localStorage.getItem(RECENT_ADVICE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    const handleRecentUpdate = () => {
      try {
        const saved = localStorage.getItem(RECENT_ADVICE_KEY);
        setRecentAdvices(saved ? JSON.parse(saved) : []);
      } catch (e) {}
    };

    window.addEventListener('rx_recent_updated', handleRecentUpdate);
    window.addEventListener('storage', handleRecentUpdate);
    return () => {
      window.removeEventListener('rx_recent_updated', handleRecentUpdate);
      window.removeEventListener('storage', handleRecentUpdate);
    };
  }, []);

  const addAdvice = (text) => {
    if (!text || !text.trim()) return;
    const clean = text.trim();
    if (!adviceList.includes(clean)) {
      onUpdateAdvice([...adviceList, clean]);
    }
    handleAddPresetAdvice(clean);
    setCustomAdvice('');
  };

  const removeAdvice = (index) => {
    onUpdateAdvice(adviceList.filter((_, i) => i !== index));
  };

  return (
    <div className="bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-4 sm:p-5 mb-5 transition-all">
      <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            Advice & Follow-Up
            <span className="text-[11px] bg-emerald-50 text-emerald-700 font-semibold px-2 py-0.5 rounded-full">
              {adviceList.length} items
            </span>
          </h2>
        </div>
      </div>

      <div className="space-y-4">
        
        {/* Quick Advice Pills */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Medical & Dietary Advice:
          </label>

          <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-2 bg-slate-50/70 rounded-xl border border-slate-200/60 mb-2.5">
            {advicesList.map((advText, idx) => {
              const isSelected = adviceList.includes(advText);
              return (
                <span
                  key={idx}
                  className={`inline-flex items-center rounded-lg border transition-all text-left shadow-2xs group ${
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => isSelected ? removeAdvice(adviceList.indexOf(advText)) : addAdvice(advText)}
                    className="px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    title={isSelected ? 'প্রেসক্রিপশন থেকে বাদ দিন' : 'প্রেসক্রিপশনে যোগ করুন'}
                  >
                    {advText}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleRemovePresetAdvice(advText, e)}
                    className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                      isSelected ? 'text-emerald-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                    }`}
                    title="তালিকায় থেকে স্থায়ীভাবে মুছুন"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>

          {/* Custom Advice Input */}
          <div className="flex gap-2 items-center">
            <input
              type="text"
              value={customAdvice}
              onChange={(e) => setCustomAdvice(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addAdvice(customAdvice)}
              placeholder="অন্য কোনো নির্দিষ্ট উপদেশ লিখুন..."
              className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-emerald-500"
            />
            <button
              type="button"
              onClick={() => addAdvice(customAdvice)}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Advice
            </button>
          </div>

          {/* Active Advice Items */}
          {adviceList.length > 0 && (
            <div className="space-y-1.5 mt-3">
              {adviceList.map((adv, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between px-3 py-1.5 bg-emerald-50/50 border border-emerald-100 rounded-lg text-xs text-slate-800"
                >
                  <span className="font-medium">• {adv}</span>
                  <button
                    type="button"
                    onClick={() => removeAdvice(idx)}
                    className="text-slate-400 hover:text-emerald-700 transition-colors ml-2"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <hr className="border-slate-100" />

        {/* Next Consultation Date / Follow-up */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-teal-600" /> Next Consultation Date
              </label>
              {nextVisit?.trim() && !followUpPresets.some(p => p.label === nextVisit.trim() || p.value === nextVisit.trim()) && (
                <button
                  type="button"
                  onClick={() => handleAddFollowUpPreset(nextVisit.trim())}
                  className="text-[11px] text-teal-700 hover:text-teal-900 font-bold bg-teal-50 hover:bg-teal-100 px-2 py-0.5 rounded border border-teal-200 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                  title="এই সময়টি স্থায়ী তালিকা হিসেবে সেভ রাখুন"
                >
                  <Plus className="w-3 h-3" />
                  <span>তালিকায় সেভ রাখুন (+ Add)</span>
                </button>
              )}
            </div>
            <input
              type="text"
              value={nextVisit}
              onChange={(e) => onUpdateNextVisit(e.target.value)}
              placeholder="e.g. ৭ দিন পর / টেস্ট রিপোর্ট সহ"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-teal-900 focus:ring-1 focus:ring-teal-500 mb-2"
            />
            <div className="flex flex-wrap gap-1.5 items-center">
              {followUpPresets.map((p, idx) => {
                const isSelected = nextVisit === p.value || nextVisit === p.label;
                return (
                  <span
                    key={idx}
                    className={`inline-flex items-center rounded-lg border transition-all shadow-2xs group ${
                      isSelected
                        ? 'bg-teal-600 text-white border-teal-700 shadow-2xs ring-1 ring-teal-500'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-300 hover:text-teal-900'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateNextVisit(isSelected ? '' : p.value)}
                      className="px-2.5 py-1 text-xs font-semibold cursor-pointer"
                    >
                      {p.label}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleRemoveFollowUpPreset(p, e)}
                      className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                        isSelected ? 'text-teal-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                      }`}
                      title="তালিকা থেকে মুছে ফেলুন"
                    >
                      ×
                    </button>
                  </span>
                );
              })}

              {/* Add custom follow up chip input */}
              <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5 shadow-2xs">
                <input
                  type="text"
                  value={newFollowUpInput}
                  onChange={e => setNewFollowUpInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddFollowUpPreset(); } }}
                  placeholder="+ কাস্টম..."
                  className="w-16 sm:w-20 text-center text-xs font-bold text-teal-800 outline-none bg-transparent"
                />
                <button
                  type="button"
                  onClick={() => handleAddFollowUpPreset()}
                  className="text-xs font-bold text-teal-700 hover:text-teal-900 px-1 py-0.5 hover:bg-teal-50 rounded cursor-pointer transition-colors"
                  title="নতুন সময় যোগ করুন"
                >
                  + Add
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Special Note / Referral
            </label>
            <textarea
              rows={3}
              value={specialNote || ''}
              onChange={(e) => onUpdateSpecialNote(e.target.value)}
              placeholder="জরুরী প্রয়োজনে হাসপাতালে যোগাযোগ করুন..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-1 focus:ring-teal-500 resize-none"
            />
          </div>
        </div>

      </div>
    </div>
  );
};

export default AdviceSection;
