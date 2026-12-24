import React, { useState, useEffect } from 'react';
import { 
  Activity, Stethoscope, FileText, Plus, X, HeartPulse, 
  Thermometer, CheckCircle2, ChevronDown, ChevronUp, History, Sparkles, Search
} from 'lucide-react';
import { COMMON_COMPLAINTS, COMMON_PAST_HISTORY, COMPLAINT_DURATIONS } from '../data/complaintsData';
import { COMMON_INVESTIGATIONS, COMMON_DIAGNOSES } from '../data/investigationsData';
import { fetchInvestigationsChart, fetchDoctorPresetsFromCloud, saveDoctorPresetsToCloud } from '../lib/supabase';
import { resolvePresetList, cloudPresetList } from '../lib/presetList';

const RECENT_COMPLAINTS_KEY = 'amar_rx_recent_complaints';
const RECENT_DIAGNOSES_KEY = 'amar_rx_recent_diagnoses';
const RECENT_INVESTIGATIONS_KEY = 'amar_rx_recent_investigations';

export const ClinicalSection = ({ 
  complaints, onUpdateComplaints,
  pastHistory = [], onUpdatePastHistory = () => {},
  vitals, onUpdateVitals,
  diagnosis, onUpdateDiagnosis,
  investigations, onUpdateInvestigations,
  currentUser = null,
  onlySection = null // EZ mode: show one section only ('complaints'|'pastHistory'|'examination'|'diagnosis'|'investigations')
}) => {
  const showSection = (id) => !onlySection || onlySection === id;
  const userPhone = currentUser?.phone || 'default';
  const COMPLAINTS_PRESET_KEY = `amar_rx_complaints_${userPhone}`;
  const DIAGNOSES_PRESET_KEY = `amar_rx_diagnoses_${userPhone}`;
  const PAST_HISTORY_PRESET_KEY = `amar_rx_past_history_${userPhone}`;

  // Local input states for custom additions
  const [customComplaint, setCustomComplaint] = useState('');
  const [selectedDuration, setSelectedDuration] = useState('');
  const [customDays, setCustomDays] = useState('0');
  const [customPastHistory, setCustomPastHistory] = useState('');
  const [selectedPastDuration, setSelectedPastDuration] = useState('');
  const [customPastDays, setCustomPastDays] = useState('0');
  const [customDiagnosis, setCustomDiagnosis] = useState('');
  const [customInvestigation, setCustomInvestigation] = useState('');
  const [investigationSearch, setInvestigationSearch] = useState('');
  const [allInvestigations, setAllInvestigations] = useState(() => {
    try {
      const cached = localStorage.getItem('amar_rx_investigations_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return COMMON_INVESTIGATIONS;
  });

  // Doctor custom complaints list (allows adding/removing preset tags)
  const [complaintsList, setComplaintsList] = useState(() => {
    try {
      // Saved list authoritative even when empty — deleted tags stay deleted.
      return resolvePresetList(JSON.parse(localStorage.getItem(COMPLAINTS_PRESET_KEY) || 'null'), COMMON_COMPLAINTS.map(c => c.en));
    } catch (e) {}
    return COMMON_COMPLAINTS.map(c => c.en);
  });

  // Doctor custom diagnoses list (allows adding/removing preset tags)
  const [diagnosesList, setDiagnosesList] = useState(() => {
    try {
      // Saved list authoritative even when empty — deleted tags stay deleted.
      return resolvePresetList(JSON.parse(localStorage.getItem(DIAGNOSES_PRESET_KEY) || 'null'), COMMON_DIAGNOSES);
    } catch (e) {}
    return COMMON_DIAGNOSES;
  });

  // Doctor custom past-history list (saved entries, like complaints)
  const [pastHistoryList, setPastHistoryList] = useState(() => {
    try {
      // Saved list authoritative even when empty — deleted tags stay deleted.
      return resolvePresetList(JSON.parse(localStorage.getItem(PAST_HISTORY_PRESET_KEY) || 'null'), [...COMMON_PAST_HISTORY]);
    } catch (e) {}
    return [...COMMON_PAST_HISTORY];
  });

  // Fetch cloud presets on mount/user change
  useEffect(() => {
    if (userPhone && userPhone !== 'default') {
      fetchDoctorPresetsFromCloud(userPhone).then(cloudPresets => {
        if (cloudPresets && typeof cloudPresets === 'object') {
          if (cloudPresetList(cloudPresets.complaints)) {
            setComplaintsList(cloudPresets.complaints);
            try { localStorage.setItem(COMPLAINTS_PRESET_KEY, JSON.stringify(cloudPresets.complaints)); } catch (e) {}
          }
          if (cloudPresetList(cloudPresets.pastHistory)) {
            setPastHistoryList(cloudPresets.pastHistory);
            try { localStorage.setItem(PAST_HISTORY_PRESET_KEY, JSON.stringify(cloudPresets.pastHistory)); } catch (e) {}
          }
          if (cloudPresetList(cloudPresets.diagnoses)) {
            setDiagnosesList(cloudPresets.diagnoses);
            try { localStorage.setItem(DIAGNOSES_PRESET_KEY, JSON.stringify(cloudPresets.diagnoses)); } catch (e) {}
          }
        }
      }).catch(() => {});
    }
  }, [userPhone]);

  // Load from Supabase investigationchart table on mount
  useEffect(() => {
    let isMounted = true;
    fetchInvestigationsChart().then((chartList) => {
      if (isMounted && Array.isArray(chartList) && chartList.length > 0) {
        // Merge with COMMON_INVESTIGATIONS so nothing is lost
        const set = new Set([...COMMON_INVESTIGATIONS, ...chartList]);
        setAllInvestigations(Array.from(set));
      }
    });
    return () => { isMounted = false; };
  }, []);
  
  // Collapse toggles for mobile compactness
  const [isComplaintsOpen, setIsComplaintsOpen] = useState(true);
  const [isPastHistoryOpen, setIsPastHistoryOpen] = useState(true);
  const [isVitalsOpen, setIsVitalsOpen] = useState(true);
  const [isInvOpen, setIsInvOpen] = useState(true);

  // Recent Complaints (Limited to 10 recent items)
  const [recentComplaints, setRecentComplaints] = useState(() => {
    try {
      const saved = localStorage.getItem(RECENT_COMPLAINTS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Recent Diagnoses (Limited to 10 recent items)
  const [recentDiagnoses, setRecentDiagnoses] = useState(() => {
    try {
      const saved = localStorage.getItem(RECENT_DIAGNOSES_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Recent Investigations (Limited to 10 recent items)
  const [recentInvestigations, setRecentInvestigations] = useState(() => {
    try {
      const saved = localStorage.getItem(RECENT_INVESTIGATIONS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Listen to window focus or storage changes to reload recent suggestions between prescriptions
  useEffect(() => {
    const handleStorageUpdate = () => {
      try {
        const savedC = localStorage.getItem(RECENT_COMPLAINTS_KEY);
        if (savedC) setRecentComplaints(JSON.parse(savedC));
        const savedD = localStorage.getItem(RECENT_DIAGNOSES_KEY);
        if (savedD) setRecentDiagnoses(JSON.parse(savedD));
        const savedI = localStorage.getItem(RECENT_INVESTIGATIONS_KEY);
        if (savedI) setRecentInvestigations(JSON.parse(savedI));
      } catch (e) {}
    };
    window.addEventListener('rx_recent_updated', handleStorageUpdate);
    window.addEventListener('storage', handleStorageUpdate);
    return () => {
      window.removeEventListener('rx_recent_updated', handleStorageUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    };
  }, []);

  const [pendingComplaint, setPendingComplaint] = useState(null);
  const [pendingKind, setPendingKind] = useState('complaint'); // 'complaint' | 'pastHistory'
  const [pendingCustomNum, setPendingCustomNum] = useState('');
  const [pendingCustomUnit, setPendingCustomUnit] = useState('days');

  // Toggle Chief Complaint (Click to select, click again to unselect like other sections)
  const handleToggleComplaint = (text, defaultDur = '') => {
    if (!text || !text.trim()) return;
    const cleanText = text.trim();
    const existingIndex = complaints.findIndex(c => c.text === cleanText);
    
    if (existingIndex !== -1) {
      // Already selected -> unselect (remove)
      onUpdateComplaints(complaints.filter((_, i) => i !== existingIndex));
    } else {
      // Add -> use chosen duration if doctor selected one, else empty (no random days)
      const dur = selectedDuration.trim() || defaultDur.trim() || '';
      onUpdateComplaints([...complaints, { text: cleanText, duration: dur }]);
    }
    setCustomComplaint('');
    setSelectedDuration('');
    setCustomDays('0');
  };

  const handleAddPresetComplaint = (text) => {
    if (!text || !text.trim()) return;
    const clean = text.trim();
    if (complaintsList.includes(clean)) return;
    const updated = [...complaintsList, clean];
    setComplaintsList(updated);
    try {
      localStorage.setItem(COMPLAINTS_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { complaints: updated });
    } catch (e) {}
  };

  const handleRemovePresetComplaint = (text, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete "${text}" permanently?`)) return;
    const updated = complaintsList.filter(item => item !== text);
    setComplaintsList(updated);
    try {
      localStorage.setItem(COMPLAINTS_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { complaints: updated });
    } catch (e) {}
  };

  const handleAddPresetDiagnosis = (text) => {
    if (!text || !text.trim()) return;
    const clean = text.trim();
    if (diagnosesList.includes(clean)) return;
    const updated = [...diagnosesList, clean];
    setDiagnosesList(updated);
    try {
      localStorage.setItem(DIAGNOSES_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { diagnoses: updated });
    } catch (e) {}
  };

  const handleRemovePresetDiagnosis = (text, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete "${text}" permanently?`)) return;
    const updated = diagnosesList.filter(item => item !== text);
    setDiagnosesList(updated);
    try {
      localStorage.setItem(DIAGNOSES_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { diagnoses: updated });
    } catch (e) {}
  };

  const addComplaint = (text, dur = selectedDuration) => {
    handleToggleComplaint(text, dur);
    if (text && text.trim()) {
      handleAddPresetComplaint(text.trim());
    }
  };

  const removeComplaint = (index) => {
    onUpdateComplaints(complaints.filter((_, i) => i !== index));
  };

  // Past History — same pattern as Chief Complaints: select saved entry,
  // optional days/duration (or none), manual entry saved to doctor library.
  const handleTogglePastHistory = (text, defaultDur = '') => {
    if (!text || !text.trim()) return;
    const cleanText = text.trim();
    const existingIndex = pastHistory.findIndex(c => c.text === cleanText);
    if (existingIndex !== -1) {
      onUpdatePastHistory(pastHistory.filter((_, i) => i !== existingIndex));
    } else {
      const dur = selectedPastDuration.trim() || defaultDur.trim() || '';
      onUpdatePastHistory([...pastHistory, { text: cleanText, duration: dur }]);
    }
    setCustomPastHistory('');
    setSelectedPastDuration('');
    setCustomPastDays('0');
  };

  const handleAddPresetPastHistory = (text) => {
    if (!text || !text.trim()) return;
    const clean = text.trim();
    if (pastHistoryList.includes(clean)) return;
    const updated = [...pastHistoryList, clean];
    setPastHistoryList(updated);
    try {
      localStorage.setItem(PAST_HISTORY_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { pastHistory: updated });
    } catch (e) {}
  };

  const handleRemovePresetPastHistory = (text, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete "${text}" permanently?`)) return;
    const updated = pastHistoryList.filter(item => item !== text);
    setPastHistoryList(updated);
    try {
      localStorage.setItem(PAST_HISTORY_PRESET_KEY, JSON.stringify(updated));
      saveDoctorPresetsToCloud(userPhone, { pastHistory: updated });
    } catch (e) {}
  };

  const addPastHistory = (text, dur = selectedPastDuration) => {
    handleTogglePastHistory(text, dur);
    if (text && text.trim()) handleAddPresetPastHistory(text.trim());
  };

  const removePastHistory = (index) => {
    onUpdatePastHistory(pastHistory.filter((_, i) => i !== index));
  };

  // Duration modal serves both C/C and Past History
  const handleTogglePending = (text, dur = '') => {
    if (pendingKind === 'pastHistory') handleTogglePastHistory(text, dur);
    else handleToggleComplaint(text, dur);
  };

  // Helper to parse comma/slash-separated diagnoses into a clean array
  const currentDiagnosisList = diagnosis 
    ? diagnosis.split(',').map(d => d.trim()).filter(Boolean)
    : [];

  // Toggle or add Diagnosis (Multiple selection toggle)
  const handleToggleDiagnosis = (diagText) => {
    if (!diagText || !diagText.trim()) return;
    const clean = diagText.trim();
    const shortName = clean.split(' / ')[0].trim();

    // Check if this diagnosis or its short name is already in the list
    const exists = currentDiagnosisList.some(d => d === clean || d === shortName || clean.includes(d));

    let updatedList;
    if (exists) {
      // Toggle off / remove
      updatedList = currentDiagnosisList.filter(d => d !== clean && d !== shortName && !clean.includes(d));
    } else {
      // Toggle on / append
      updatedList = [...currentDiagnosisList, clean];
    }

    onUpdateDiagnosis(updatedList.join(', '));
  };

  const handleAddCustomDiagnosis = () => {
    if (!customDiagnosis || !customDiagnosis.trim()) return;
    const clean = customDiagnosis.trim();
    const exists = currentDiagnosisList.some(d => d.toLowerCase() === clean.toLowerCase());
    
    if (!exists) {
      const updatedList = [...currentDiagnosisList, clean];
      onUpdateDiagnosis(updatedList.join(', '));
    }
    handleAddPresetDiagnosis(clean);
    setCustomDiagnosis('');
  };

  const handleRemoveSingleDiagnosis = (index) => {
    const updatedList = currentDiagnosisList.filter((_, i) => i !== index);
    onUpdateDiagnosis(updatedList.join(', '));
  };

  // Add Investigation
  const addInvestigation = (testName) => {
    if (!testName || !testName.trim()) return;
    const clean = testName.trim();
    if (!investigations.includes(clean)) {
      onUpdateInvestigations([...investigations, clean]);
    }
    setCustomInvestigation('');
    setInvestigationSearch('');
  };

  const removeInvestigation = (index) => {
    onUpdateInvestigations(investigations.filter((_, i) => i !== index));
  };

  // Quick normal vitals filler: BP, Pulse, Temp, SpO2 become 'N' (Normal), plus Heart, Lungs, Abdomen normals
  const setNormalVitals = () => {
    onUpdateVitals({
      ...vitals,
      bp: 'N',
      pulse: 'N',
      temp: 'N',
      spo2: 'N',
      heart: 'S1+S2+0',
      lungs: 'Clear',
      abdomen: 'N/A'
    });
  };

  const [customOeLabel, setCustomOeLabel] = useState('');
  const [customOeValue, setCustomOeValue] = useState('');

  const handleAddCustomOE = () => {
    const lbl = customOeLabel.trim();
    const val = customOeValue.trim();
    if (!lbl && !val) return;
    const currentList = Array.isArray(vitals.customOE) ? vitals.customOE : [];
    onUpdateVitals({
      ...vitals,
      customOE: [...currentList, { label: lbl, value: val }]
    });
    setCustomOeLabel('');
    setCustomOeValue('');
  };

  const handleRemoveCustomOE = (idx) => {
    const currentList = Array.isArray(vitals.customOE) ? vitals.customOE : [];
    onUpdateVitals({
      ...vitals,
      customOE: currentList.filter((_, i) => i !== idx)
    });
  };

  return (
    <div className="space-y-4 mb-5">
      
      {/* 1. Chief Complaints (C/C) */}
      <div className={`${showSection('complaints') ? '' : 'hidden'} bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-4 transition-all`}>
        <div 
          className="flex items-center justify-between cursor-pointer pb-2 border-b border-slate-100"
          onClick={() => setIsComplaintsOpen(!isComplaintsOpen)}
        >
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              Chief Complaints (C/C)
              <span className="text-[11px] bg-rose-50 text-rose-700 font-semibold px-2 py-0.5 rounded-full">
                {complaints.length}
              </span>
            </h3>
          </div>
          <button type="button" className="text-slate-400 hover:text-slate-600">
            {isComplaintsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {(isComplaintsOpen || onlySection) && (
          <div className="pt-3 space-y-3">
            {/* Quick 1-Click Complaint Tags (Pure English Only) */}
            <div>
              <p className="text-xs text-slate-500 font-medium mb-2">
                Click any tag below to add complaint instantly (1-click):
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto p-1.5 bg-slate-50/70 rounded-xl border border-slate-200/60">
                {[...complaintsList].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })).map((compText) => {
                  const isSelected = complaints.some(c => c.text === compText || c.text.includes(compText));
                  return (
                    <span
                      key={compText}
                      className={`inline-flex items-center rounded-lg border transition-all shadow-2xs group ${
                        isSelected
                          ? 'bg-rose-600 text-white border-rose-700 shadow-2xs font-semibold'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            handleToggleComplaint(compText, '');
                            if (pendingComplaint === compText) setPendingComplaint(null);
                          } else {
                            setPendingKind('complaint');
                            setPendingComplaint(compText);
                            setPendingCustomNum('');
                            setPendingCustomUnit('days');
                          }
                        }}
                        className="px-2.5 py-1 text-xs cursor-pointer"
                        title={isSelected ? `${compText} (Click to remove)` : `${compText} (Click to select duration)`}
                      >
                        {compText}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleRemovePresetComplaint(compText, e)}
                        className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                          isSelected ? 'text-rose-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                        }`}
                        title="তালিকায় থেকে স্থায়ীভাবে মুছুন"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Custom Complaint Input + Duration + Custom Days */}
            <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
              <input
                type="text"
                value={customComplaint}
                onChange={(e) => setCustomComplaint(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addComplaint(customComplaint)}
                placeholder="Type specific complaint in English..."
                className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-rose-500"
              />
              <select
                value={selectedDuration}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDuration(val);
                  const match = val.match(/^(\d+)\s*days?$/i);
                  if (match) {
                    setCustomDays(match[1]);
                  } else {
                    setCustomDays('');
                  }
                }}
                className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <option value="">Without Days (No duration)</option>
                {COMPLAINT_DURATIONS.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <div className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 rounded-lg px-1 py-0.5 shrink-0">
                <input
                  type="number"
                  min="0"
                  max="365"
                  placeholder=""
                  value={customDays}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomDays(val);
                    if (val && Number(val) > 0) {
                      setSelectedDuration(`${val} days`);
                    } else {
                      setSelectedDuration('');
                    }
                  }}
                  className="w-11 text-center text-xs font-bold text-rose-800 bg-transparent outline-none"
                  title="কাস্টম দিন লিখুন (যেমন: 4, 8, 20)"
                />
                <span className="text-[10px] text-slate-500 font-medium pr-0.5">days</span>
              </div>
              <button
                type="button"
                onClick={() => addComplaint(customComplaint)}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {/* Added Complaints List */}
            {complaints.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {complaints.map((comp, idx) => (
                  <div 
                    key={idx}
                    className="flex items-center justify-between px-3 py-1.5 bg-rose-50/50 border border-rose-100 rounded-lg text-xs text-slate-800"
                  >
                    <span className="font-medium">
                      • {comp.text}
                      {comp.duration ? (
                        <> — <span className="text-rose-700 font-semibold">{comp.duration}</span></>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeComplaint(idx)}
                      className="text-slate-400 hover:text-rose-600 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

          </div>
        )}
      </div>


      {/* 1b. Past History */}
      <div className={`${showSection('pastHistory') ? '' : 'hidden'} bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-4 transition-all`}>
        <div
          className="flex items-center justify-between cursor-pointer pb-2 border-b border-slate-100"
          onClick={() => setIsPastHistoryOpen(!isPastHistoryOpen)}
        >
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              Past History
              <span className="text-[11px] bg-amber-50 text-amber-700 font-semibold px-2 py-0.5 rounded-full">
                {pastHistory.length}
              </span>
            </h3>
          </div>
          <button type="button" className="text-slate-400 hover:text-slate-600">
            {isPastHistoryOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {(isPastHistoryOpen || onlySection) && (
          <div className="pt-3 space-y-3">
            <div>
              <p className="text-xs text-slate-500 font-medium mb-2">
                Click any tag below to add past history instantly (1-click):
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto p-1.5 bg-slate-50/70 rounded-xl border border-slate-200/60">
                {[...pastHistoryList].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })).map((itemText) => {
                  const isSelected = pastHistory.some(c => c.text === itemText);
                  return (
                    <span
                      key={itemText}
                      className={`inline-flex items-center rounded-lg border transition-all shadow-2xs group ${
                        isSelected
                          ? 'bg-amber-600 text-white border-amber-700 shadow-2xs font-semibold'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            handleTogglePastHistory(itemText, '');
                            if (pendingComplaint === itemText) setPendingComplaint(null);
                          } else {
                            setPendingKind('pastHistory');
                            setPendingComplaint(itemText);
                            setPendingCustomNum('');
                            setPendingCustomUnit('days');
                          }
                        }}
                        className="px-2.5 py-1 text-xs cursor-pointer"
                        title={isSelected ? `${itemText} (Click to remove)` : `${itemText} (Click to select duration)`}
                      >
                        {itemText}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleRemovePresetPastHistory(itemText, e)}
                        className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                          isSelected ? 'text-amber-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                        }`}
                        title="তালিকায় থেকে স্থায়ীভাবে মুছুন"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Manual Past History Input + optional Duration */}
            <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
              <input
                type="text"
                value={customPastHistory}
                onChange={(e) => setCustomPastHistory(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addPastHistory(customPastHistory)}
                placeholder="Type past history in English..."
                className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-amber-500"
              />
              <select
                value={selectedPastDuration}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedPastDuration(val);
                  const match = val.match(/^(\d+)\s*days?$/i);
                  setCustomPastDays(match ? match[1] : '');
                }}
                className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <option value="">Without Days (No duration)</option>
                {COMPLAINT_DURATIONS.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <div className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 rounded-lg px-1 py-0.5 shrink-0">
                <input
                  type="number"
                  min="0"
                  max="365"
                  placeholder=""
                  value={customPastDays}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomPastDays(val);
                    setSelectedPastDuration(val && Number(val) > 0 ? `${val} days` : '');
                  }}
                  className="w-11 text-center text-xs font-bold text-amber-800 bg-transparent outline-none"
                  title="কাস্টম দিন লিখুন (যেমন: 4, 8, 20)"
                />
                <span className="text-[10px] text-slate-500 font-medium pr-0.5">days</span>
              </div>
              <button
                type="button"
                onClick={() => addPastHistory(customPastHistory)}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {pastHistory.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {pastHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-3 py-1.5 bg-amber-50/50 border border-amber-100 rounded-lg text-xs text-slate-800"
                  >
                    <span className="font-medium">
                      • {item.text}
                      {item.duration ? (
                        <> — <span className="text-amber-700 font-semibold">{item.duration}</span></>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => removePastHistory(idx)}
                      className="text-slate-400 hover:text-rose-600 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

            {/* Popup Duration Selector Modal (like Medicine modal) when a complaint tag is clicked */}
            {pendingComplaint && (
              <div
                className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
                onClick={() => setPendingComplaint(null)}
              >
                <div
                  className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-4 sm:p-5 space-y-3.5 text-slate-800"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">
                        {pendingKind === 'pastHistory' ? 'Past History Duration' : 'Chief Complaint Duration'}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">
                        {pendingComplaint}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPendingComplaint(null)}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-bold cursor-pointer"
                        title="Close"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Days Bar */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                      Days
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {['1 day', '2 days', '3 days', '5 days', '7 days', '10 days', '14 days', '15 days', '21 days'].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            handleTogglePending(pendingComplaint, d);
                            setPendingComplaint(null);
                          }}
                          className="px-2.5 py-1.5 bg-slate-50 hover:bg-rose-600 hover:text-white text-slate-700 border border-slate-200 hover:border-rose-600 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                        >
                          {d}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          handleTogglePending(pendingComplaint, '');
                          setPendingComplaint(null);
                        }}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-dashed border-slate-300 hover:border-rose-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      >
                        No Duration
                      </button>
                    </div>
                  </div>

                  {/* Months Bar */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                      Months / Year
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {['1 month', '2 months', '3 months', '6 months', '1 year'].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            handleTogglePending(pendingComplaint, m);
                            setPendingComplaint(null);
                          }}
                          className="px-2.5 py-1.5 bg-slate-50 hover:bg-rose-600 hover:text-white text-slate-700 border border-slate-200 hover:border-rose-600 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Custom Day / Month Add Option */}
                  <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                      Custom Duration
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        max="999"
                        value={pendingCustomNum}
                        onChange={(e) => setPendingCustomNum(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && pendingCustomNum && Number(pendingCustomNum) > 0) {
                            e.preventDefault();
                            const unitLabel = Number(pendingCustomNum) === 1 ? pendingCustomUnit.replace(/s$/, '') : pendingCustomUnit;
                            handleTogglePending(pendingComplaint, `${pendingCustomNum} ${unitLabel}`);
                            setPendingComplaint(null);
                          }
                        }}
                        placeholder=""
                        className="w-24 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500"
                        autoFocus
                      />
                      <select
                        value={pendingCustomUnit}
                        onChange={(e) => setPendingCustomUnit(e.target.value)}
                        className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer"
                      >
                        <option value="days">Days</option>
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          if (!pendingCustomNum || Number(pendingCustomNum) <= 0) return;
                          const unitLabel = Number(pendingCustomNum) === 1 ? pendingCustomUnit.replace(/s$/, '') : pendingCustomUnit;
                          handleTogglePending(pendingComplaint, `${pendingCustomNum} ${unitLabel}`);
                          setPendingComplaint(null);
                        }}
                        className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}


      {/* 2. On Examination (O/E) Vitals & Diagnosis */}
      <div className={`${showSection('examination') || showSection('diagnosis') ? '' : 'hidden'} bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-4 transition-all`}>
        <div 
          className="flex items-center justify-between cursor-pointer pb-2 border-b border-slate-100"
          onClick={() => setIsVitalsOpen(!isVitalsOpen)}
        >
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              {onlySection === 'diagnosis' ? 'Diagnosis' : onlySection === 'examination' ? 'On Examination (O/E)' : 'On Examination (O/E) & Diagnosis'}
            </h3>
          </div>
          <button type="button" className="text-slate-400 hover:text-slate-600">
            {isVitalsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {(isVitalsOpen || onlySection) && (
          <div className="pt-3 space-y-3.5">
            
            <div className={showSection('examination') ? 'space-y-3.5' : 'hidden'}>
            {/* Quick Normal Vitals preset */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Vitals & Systemic Exam:</span>
              <button
                type="button"
                onClick={setNormalVitals}
                className="text-xs text-white bg-teal-600 hover:bg-teal-700 px-3 py-1.5 rounded-lg font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                title="Sets BP, Pulse, Temp, SpO2 to N; Heart to S1+S2+0; Lungs to Clear; Abdomen to N/A"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Fill Normal Vitals (BP, Pulse, Temp, SpO2: N)
              </button>
            </div>

            {/* Vitals Grid (BP, Pulse, Temp, SpO2) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  BP (mmHg)
                </label>
                <input
                  type="text"
                  inputMode="text"
                  value={vitals.bp || ''}
                  onChange={(e) => onUpdateVitals({ ...vitals, bp: e.target.value })}
                  placeholder=""
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-center font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Pulse (/min)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={vitals.pulse || ''}
                  onChange={(e) => onUpdateVitals({ ...vitals, pulse: e.target.value })}
                  placeholder=""
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-center font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Temp (°F)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={vitals.temp || ''}
                  onChange={(e) => onUpdateVitals({ ...vitals, temp: e.target.value })}
                  placeholder=""
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-center font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  SpO2 (%)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={vitals.spo2 || ''}
                  onChange={(e) => onUpdateVitals({ ...vitals, spo2: e.target.value })}
                  placeholder=""
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-center font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Systemic Examination: Heart, Lungs, Abdomen */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Heart
                </label>
                <input
                  type="text"
                  value={vitals.heart || ''}
                  onChange={(e) => onUpdateVitals({ ...vitals, heart: e.target.value })}
                  placeholder=""
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-center font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Lungs
                </label>
                <input
                  type="text"
                  value={vitals.lungs || ''}
                  onChange={(e) => onUpdateVitals({ ...vitals, lungs: e.target.value })}
                  placeholder=""
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-center font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Abdomen
                </label>
                <input
                  type="text"
                  value={vitals.abdomen || ''}
                  onChange={(e) => onUpdateVitals({ ...vitals, abdomen: e.target.value })}
                  placeholder=""
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-center font-semibold text-slate-800 focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Custom On Examination (O/E) Option */}
            <div className="space-y-2 pt-1">
              {Array.isArray(vitals.customOE) && vitals.customOE.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {vitals.customOE.map((item, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 border border-slate-200 text-slate-800 rounded-lg text-xs font-semibold"
                    >
                      <span>
                        {item.label ? `${item.label}: ` : ''}{item.value}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomOE(idx)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Remove"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs">
                <input
                  type="text"
                  value={customOeLabel}
                  onChange={(e) => setCustomOeLabel(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddCustomOE())}
                  placeholder="Custom O/E Label"
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-teal-500"
                />
                <input
                  type="text"
                  value={customOeValue}
                  onChange={(e) => setCustomOeValue(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddCustomOE())}
                  placeholder="Finding / Value"
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-teal-500"
                />
                <button
                  type="button"
                  onClick={handleAddCustomOE}
                  className="px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add O/E
                </button>
              </div>
            </div>

            {/* Drug History (D/H) */}
            <div className="pt-2 border-t border-slate-100 text-xs">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Drug History (D/H)
              </label>
              <textarea
                rows={2}
                value={vitals.drugHistory || ''}
                onChange={(e) => onUpdateVitals({ ...vitals, drugHistory: e.target.value })}
                placeholder=""
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:ring-1 focus:ring-teal-500 resize-y"
              />
            </div>

            </div>

            {/* Diagnosis (Dx) Section with Manual Entry & Recent Suggestions */}
            <div className={`${showSection('diagnosis') ? '' : 'hidden'} pt-2 border-t border-slate-100 space-y-2`}>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-700">
                  Provisional / Confirmed Diagnosis:
                </label>
                {diagnosis && (
                  <button
                    type="button"
                    onClick={() => onUpdateDiagnosis('')}
                    className="text-[10px] text-rose-500 hover:text-rose-700 underline cursor-pointer"
                  >
                    ক্লিয়ার
                  </button>
                )}
              </div>

              {/* Selected Multiple Diagnoses Tags with Remove (x) */}
              {currentDiagnosisList.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2 bg-teal-50/50 rounded-xl border border-teal-100">
                  {currentDiagnosisList.map((d, idx) => (
                    <span 
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-teal-200 text-teal-900 rounded-lg text-xs font-bold shadow-2xs"
                    >
                      <span>• {d}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSingleDiagnosis(idx)}
                        className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                        title="এই রোগটি বাদ দিন"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Recent Suggestions for Diagnosis (Limit 5) */}
              {recentDiagnoses.length > 0 && (
                <div className="p-2 bg-teal-50/60 rounded-xl border border-teal-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-bold text-teal-800 flex items-center gap-1.5">
                      <History className="w-3 h-3 text-teal-600" />
                      <span>Recent Suggestions</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRecentDiagnoses([]);
                        localStorage.removeItem(RECENT_DIAGNOSES_KEY);
                      }}
                      className="text-[10px] text-teal-600 hover:text-teal-800 underline cursor-pointer"
                    >
                      ক্লিয়ার
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentDiagnoses.map((diag, idx) => {
                      const isSelected = currentDiagnosisList.some(d => d === diag || diag.includes(d));
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleToggleDiagnosis(diag)}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all border flex items-center gap-1 cursor-pointer ${
                            isSelected
                              ? 'bg-teal-600 text-white border-teal-700 shadow-2xs'
                              : 'bg-white text-teal-900 border-teal-200 hover:bg-teal-100/70'
                          }`}
                          title={isSelected ? 'বাদ দিতে ক্লিক করুন' : 'যোগ করতে ক্লিক করুন'}
                        >
                          <span>{diag}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Common Diagnoses Quick Tags */}
              <div>
                <p className="text-xs text-slate-500 font-medium mb-1.5">কমন রোগসমূহ (এক ক্লিকে একাধিক রোগ সিলেক্ট/আনসিলেক্ট করুন):</p>
                <div className="flex flex-wrap gap-1.5">
                  {diagnosesList.map((diag) => {
                    const shortName = diag.split(' / ')[0].trim();
                    const isSelected = currentDiagnosisList.some(d => d === diag || d === shortName || diag.includes(d));
                    return (
                      <span
                        key={diag}
                        className={`inline-flex items-center rounded-lg border transition-colors shadow-2xs group ${
                          isSelected
                            ? 'bg-teal-600 text-white border-teal-700 font-bold shadow-2xs'
                            : 'bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-900 border-slate-200 hover:border-teal-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleDiagnosis(diag)}
                          className="px-2.5 py-1 text-xs font-medium cursor-pointer"
                          title={isSelected ? 'বাদ দিতে ক্লিক করুন' : 'যোগ করতে ক্লিক করুন'}
                        >
                          {shortName}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleRemovePresetDiagnosis(diag, e)}
                          className={`pr-1.5 pl-0.5 text-xs font-bold cursor-pointer transition-colors ${
                            isSelected ? 'text-teal-200 hover:text-white' : 'text-slate-300 hover:text-rose-500'
                          }`}
                          title="তালিকায় থেকে স্থায়ীভাবে মুছুন"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Manual Entry Input for Custom/Uncommon Disease (Bottom) */}
              <div className="flex gap-1.5 items-center pt-1">
                <input
                  type="text"
                  value={customDiagnosis}
                  onChange={(e) => setCustomDiagnosis(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddCustomDiagnosis()}
                  placeholder="Type any custom diagnosis name & press Add..."
                  className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:ring-1 focus:ring-teal-500 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddCustomDiagnosis}
                  className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Diagnosis
                </button>
              </div>
            </div>

          </div>
        )}
      </div>

      {/* 3. Investigations Advised (Inv) */}
      <div className={`${showSection('investigations') ? '' : 'hidden'} bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 rounded-2xl border border-emerald-200/80 border-l-4 border-l-emerald-600 shadow-xs p-4 transition-all`}>
        <div 
          className="flex items-center justify-between cursor-pointer pb-2 border-b border-slate-100"
          onClick={() => setIsInvOpen(!isInvOpen)}
        >
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              Investigations Advised
              <span className="text-[11px] bg-purple-50 text-purple-700 font-semibold px-2 py-0.5 rounded-full">
                {investigations.length}
              </span>
            </h3>
          </div>
          <button type="button" className="text-slate-400 hover:text-slate-600">
            {isInvOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {(isInvOpen || onlySection) && (
          <div className="pt-3 space-y-3">
            
            {/* Recent Suggestions for Investigations (Limit 10) */}
            {recentInvestigations.length > 0 && (
              <div className="p-2.5 bg-purple-50/60 rounded-xl border border-purple-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-bold text-purple-800 flex items-center gap-1.5">
                    <History className="w-3 h-3 text-purple-600" />
                    <span>Recent Suggestions</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRecentInvestigations([]);
                      localStorage.removeItem(RECENT_INVESTIGATIONS_KEY);
                    }}
                    className="text-[10px] text-purple-600 hover:text-purple-800 underline cursor-pointer"
                  >
                    ক্লিয়ার
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentInvestigations.map((test, idx) => {
                    const isSelected = investigations.includes(test);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => isSelected ? removeInvestigation(investigations.indexOf(test)) : addInvestigation(test)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all border flex items-center gap-1 cursor-pointer ${
                          isSelected
                            ? 'bg-purple-600 text-white border-purple-700 shadow-2xs'
                            : 'bg-white text-purple-900 border-purple-200 hover:bg-purple-100/70'
                        }`}
                        title={isSelected ? 'বাদ দিতে ক্লিক করুন' : 'যোগ করতে ক্লিক করুন'}
                      >
                        <span>{test}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Search Investigations */}
            <div className="relative">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-purple-600 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={investigationSearch}
                  onChange={(e) => setInvestigationSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && investigationSearch.trim()) {
                      const query = investigationSearch.trim().toLowerCase();
                      const match = allInvestigations.find(t => t.toLowerCase() === query) 
                                 || allInvestigations.find(t => t.toLowerCase().includes(query));
                      addInvestigation(match || investigationSearch.trim());
                    }
                  }}
                  placeholder="Search lab test or X-Ray..."
                  className="w-full pl-8.5 pr-8 py-2 bg-purple-50/50 hover:bg-purple-50 focus:bg-white border border-purple-200 focus:border-purple-500 rounded-xl text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-200 transition-all shadow-2xs"
                />
                {investigationSearch && (
                  <button
                    type="button"
                    onClick={() => setInvestigationSearch('')}
                    className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
                    title="Clear"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Autocomplete / Filtered Dropdown results when searching */}
              {investigationSearch.trim() && (
                <div className="mt-1.5 p-2 bg-white rounded-xl border border-purple-200 shadow-md max-h-56 overflow-y-auto space-y-1 z-20">
                  {(() => {
                    const query = investigationSearch.trim().toLowerCase();
                    // Prioritize exact or prefix matches, limit to top 40 for optimal rendering
                    const matchingList = allInvestigations.filter(test => test.toLowerCase().includes(query));
                    matchingList.sort((a, b) => {
                      const aStarts = a.toLowerCase().startsWith(query);
                      const bStarts = b.toLowerCase().startsWith(query);
                      if (aStarts && !bStarts) return -1;
                      if (!aStarts && bStarts) return 1;
                      return a.localeCompare(b);
                    });
                    const filtered = matchingList.slice(0, 40);
                    const exactMatch = matchingList.some(t => t.toLowerCase() === query);

                    return (
                      <>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1 pb-1 flex items-center justify-between">
                          <span>Search Results ({matchingList.length})</span>
                          <span className="text-purple-600 font-semibold">{allInvestigations.length} Tests DB</span>
                        </div>
                        {filtered.length > 0 ? (
                          filtered.map((test) => {
                            const isSelected = investigations.includes(test);
                            return (
                              <button
                                key={test}
                                type="button"
                                onClick={() => isSelected ? removeInvestigation(investigations.indexOf(test)) : addInvestigation(test)}
                                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center justify-between cursor-pointer ${
                                  isSelected
                                    ? 'bg-purple-600 text-white font-bold'
                                    : 'hover:bg-purple-50 text-slate-700'
                                }`}
                              >
                                <span>{test}</span>
                                {isSelected ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5 text-purple-600" />
                                )}
                              </button>
                            );
                          })
                        ) : null}

                        {/* Option to add custom test directly if not found */}
                        {!exactMatch && (
                          <button
                            type="button"
                            onClick={() => addInvestigation(investigationSearch.trim())}
                            className="w-full text-left px-2.5 py-2 mt-1 rounded-lg text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 transition-all flex items-center justify-between border border-dashed border-purple-300 cursor-pointer"
                          >
                            <span>Add Test: <strong>"{investigationSearch.trim()}"</strong></span>
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 font-medium">
              Click advised investigations to add to prescription:
            </p>

            {/* Quick 1-Click Investigation Pills */}
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto p-1.5 bg-slate-50/70 rounded-xl border border-slate-200/60">
              {COMMON_INVESTIGATIONS.map((test) => {
                const isSelected = investigations.includes(test);
                return (
                  <button
                    key={test}
                    type="button"
                    onClick={() => isSelected ? removeInvestigation(investigations.indexOf(test)) : addInvestigation(test)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all border cursor-pointer ${
                      isSelected
                        ? 'bg-purple-600 text-white border-purple-700 shadow-2xs font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-purple-50 hover:text-purple-800 hover:border-purple-200'
                    }`}
                  >
                    {test}
                  </button>
                );
              })}
            </div>

            {/* Custom Investigation Input */}
            <div className="flex gap-2 items-center">
              <input
                type="text"
                value={customInvestigation}
                onChange={(e) => setCustomInvestigation(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addInvestigation(customInvestigation)}
                placeholder="Type other test or X-Ray name..."
                className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-purple-500"
              />
              <button
                type="button"
                onClick={() => addInvestigation(customInvestigation)}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Test
              </button>
            </div>

            {/* Selected Investigations List */}
            {investigations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {investigations.map((test, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-purple-50 text-purple-900 border border-purple-200 rounded-lg text-xs font-medium"
                  >
                    {test}
                    <button
                      type="button"
                      onClick={() => removeInvestigation(idx)}
                      className="text-purple-400 hover:text-purple-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

          </div>
        )}
      </div>

    </div>
  );
};

export default ClinicalSection;
