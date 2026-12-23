import React, { useState, useEffect } from 'react';
import { 
  X, Check, ArrowRight, Plus, Trash2, BookmarkPlus, 
  Layers, Search, FileText, Pill, AlertCircle, Edit3
} from 'lucide-react';
import { PRESCRIPTION_TEMPLATES } from '../data/templatesData';
import { renderWithFractions } from './StackedFraction';
import { fetchCustomTemplatesFromCloud, saveCustomTemplatesToCloud } from '../lib/supabase';

export const TemplatesModal = ({ 
  isOpen, 
  onClose, 
  onSelectTemplate,
  currentPrescription = null,
  currentUser = null
}) => {
  const userPhone = currentUser?.phone || 'default';
  const CUSTOM_TEMPLATES_KEY = `amar_rx_custom_templates_${userPhone}`;

  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'custom' | 'builtin' | 'create'
  const [searchTerm, setSearchTerm] = useState('');
  
  // Custom templates stored in localStorage (and scoped per doctor)
  const [customTemplates, setCustomTemplates] = useState(() => {
    try {
      const savedUser = localStorage.getItem(CUSTOM_TEMPLATES_KEY);
      if (savedUser) return JSON.parse(savedUser);
      // Fallback check legacy unscoped key
      const legacy = localStorage.getItem('amar_rx_custom_templates');
      if (legacy) return JSON.parse(legacy);
      return [];
    } catch (e) {
      return [];
    }
  });

  // Fetch custom templates from Supabase cloud on mount / user change
  useEffect(() => {
    if (userPhone && userPhone !== 'default') {
      fetchCustomTemplatesFromCloud(userPhone).then(cloudTpls => {
        if (cloudTpls && Array.isArray(cloudTpls)) {
          setCustomTemplates(cloudTpls);
          try {
            localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(cloudTpls));
          } catch (e) {}
        }
      }).catch(() => {});
    }
  }, [userPhone, CUSTOM_TEMPLATES_KEY]);

  // New Template form state
  const [templateName, setTemplateName] = useState('');
  const [templateCategory, setTemplateCategory] = useState('General');
  const [templateDiagnosis, setTemplateDiagnosis] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [editingTemplate, setEditingTemplate] = useState(null);

  // Hidden built-in template IDs (per doctor)
  const HIDDEN_BUILTIN_KEY = `amar_rx_hidden_builtin_tpls_${userPhone}`;
  const [hiddenBuiltinIds, setHiddenBuiltinIds] = useState(() => {
    try {
      const saved = localStorage.getItem(HIDDEN_BUILTIN_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Keep custom templates in sync with storage
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(customTemplates));
    } catch (e) {}
  }, [customTemplates, CUSTOM_TEMPLATES_KEY]);

  if (!isOpen) return null;

  // Handle saving the current prescription or custom form as a new template
  const handleSaveCurrentAsTemplate = (e) => {
    if (e) e.preventDefault();
    if (!templateName.trim()) {
      alert('অনুগ্রহ করে টেমপ্লেটের একটি নাম দিন (যেমন: Fever + Cough Protocol)');
      return;
    }

    const newTpl = {
      id: 'custom-tpl-' + Date.now(),
      title: templateName.trim(),
      category: templateCategory.trim() || 'Custom',
      isCustom: true,
      createdAt: new Date().toISOString(),
      diagnosis: templateDiagnosis.trim() || currentPrescription?.diagnosis || '',
      complaints: currentPrescription?.complaints ? [...currentPrescription.complaints] : [],
      pastHistory: currentPrescription?.pastHistory ? [...currentPrescription.pastHistory] : [],
      vitals: currentPrescription?.vitals ? { ...currentPrescription.vitals } : {},
      investigations: currentPrescription?.investigations ? [...currentPrescription.investigations] : [],
      medicines: currentPrescription?.medicines ? [...currentPrescription.medicines] : [],
      advice: currentPrescription?.adviceList ? [...currentPrescription.adviceList] : [],
      nextVisit: currentPrescription?.nextVisit || '',
      specialNote: currentPrescription?.specialNote || ''
    };

    const updated = [newTpl, ...customTemplates];
    setCustomTemplates(updated);
    try {
      localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(updated));
      saveCustomTemplatesToCloud(userPhone, updated);
    } catch (err) {}

    setTemplateName('');
    setTemplateDiagnosis('');
    setSuccessMsg('টেমপ্লেট সফলভাবে সংরক্ষিত হয়েছে!');
    setActiveTab('custom');
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  // Delete any template (custom or built-in)
  const handleDeleteTemplate = (tpl, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`আপনি কি নিশ্চিতভাবে "${tpl.title}" টেমপ্লেটটি মুছে ফেলতে চান?`)) return;
    if (tpl.isCustom) {
      const filtered = customTemplates.filter(t => t.id !== tpl.id);
      setCustomTemplates(filtered);
      try {
        localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(filtered));
        saveCustomTemplatesToCloud(userPhone, filtered);
      } catch (err) {}
    } else {
      const nextHidden = [...hiddenBuiltinIds, tpl.id];
      setHiddenBuiltinIds(nextHidden);
      try {
        localStorage.setItem(HIDDEN_BUILTIN_KEY, JSON.stringify(nextHidden));
      } catch (err) {}
    }
  };

  // Filter templates
  const allTemplates = [
    ...customTemplates.map(t => ({ ...t, isCustom: true })),
    ...PRESCRIPTION_TEMPLATES.filter(t => !hiddenBuiltinIds.includes(t.id)).map(t => ({ ...t, isCustom: false }))
  ];

  const displayedTemplates = allTemplates.filter(tpl => {
    if (activeTab === 'custom' && !tpl.isCustom) return false;
    if (activeTab === 'builtin' && tpl.isCustom) return false;
    
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const matchTitle = (tpl.title || '').toLowerCase().includes(q);
      const matchDiag = (tpl.diagnosis || '').toLowerCase().includes(q);
      const matchCat = (tpl.category || '').toLowerCase().includes(q);
      const matchMeds = (tpl.medicines || []).some(m => (m.brandName || '').toLowerCase().includes(q));
      return matchTitle || matchDiag || matchCat || matchMeds;
    }
    return true;
  });

  const hasCurrentPrescriptionData = currentPrescription && (
    (currentPrescription.medicines && currentPrescription.medicines.length > 0) ||
    currentPrescription.diagnosis ||
    (currentPrescription.complaints && currentPrescription.complaints.length > 0) ||
    (currentPrescription.pastHistory && currentPrescription.pastHistory.length > 0)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs no-print">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center space-x-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <span>Prescription Templates & Protocols</span>
              </h2>
              <p className="text-xs text-slate-500">
                Create and save your own custom templates or use ready made ones.
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation & Search */}
        <div className="px-5 sm:px-6 pt-3 pb-2 border-b border-slate-100 bg-white space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            
            {/* Filter Tabs */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'all'
                    ? 'bg-white text-teal-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ALL ({allTemplates.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('custom')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'custom'
                    ? 'bg-white text-teal-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-teal-600" />
                <span>My Tamplates ({customTemplates.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('builtin')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'builtin'
                    ? 'bg-white text-teal-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pre-Made ({PRESCRIPTION_TEMPLATES.length})
              </button>
            </div>

            {/* Create Custom Template Button */}
            <button
              type="button"
              onClick={() => {
                setActiveTab(activeTab === 'create' ? 'all' : 'create');
                if (currentPrescription?.diagnosis && !templateDiagnosis) {
                  setTemplateDiagnosis(currentPrescription.diagnosis);
                }
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                activeTab === 'create'
                  ? 'bg-teal-700 text-white border-teal-800 shadow-xs'
                  : 'bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-200'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>+ Create new tamplates</span>
            </button>
          </div>

          {/* Search Box */}
          {activeTab !== 'create' && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="টেমপ্লেট খুঁজুন..."
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white"
              />
            </div>
          )}

          {successMsg && (
            <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Content Area */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-3.5 flex-1 bg-slate-50/30">
          
          {/* Create Custom Template Panel */}
          {activeTab === 'create' ? (
            <div className="bg-white p-5 rounded-2xl border border-teal-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <BookmarkPlus className="w-5 h-5 text-teal-600" />
                  <h3 className="font-bold text-sm text-slate-900">
                    বর্তমান প্রেসক্রিপশনকে কাস্টম টেমপ্লেট হিসেবে সংরক্ষণ করুন
                  </h3>
                </div>
                <span className="text-xs text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full font-semibold">
                  Custom Template Builder
                </span>
              </div>

              {hasCurrentPrescriptionData ? (
                <div className="p-3 bg-teal-50/70 border border-teal-100 rounded-xl text-xs text-teal-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-teal-600" />
                    বর্তমান প্রেসক্রিপশনের ডেটা পাওয়া গেছে:
                  </p>
                  <p className="text-slate-600 pl-5">
                    • ঔষধ: {currentPrescription?.medicines?.length || 0} টি 
                    {currentPrescription?.diagnosis ? ` • রোগ নির্ণয়: ${currentPrescription.diagnosis}` : ''}
                    {currentPrescription?.complaints?.length ? ` • লক্ষণ: ${currentPrescription.complaints.length} টি` : ''}
                  </p>
                </div>
              ) : (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Tips</span> Please select all the medicines and advice you need on the homepage, then return here and click Save to save your custom template.
                  </div>
                </div>
              )}

              <form onSubmit={handleSaveCurrentAsTemplate} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      টেমপ্লেটের নাম * (যেমন: টাইফয়েড প্রটোকল বা পেডিয়াট্রিক ফিভার)
                    </label>
                    <input
                      type="text"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      placeholder=""
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      ক্যাটাগরি বা বিভাগ (যেমন: Medicine, Pediatric, Surgery)
                    </label>
                    <input
                      type="text"
                      value={templateCategory}
                      onChange={(e) => setTemplateCategory(e.target.value)}
                      placeholder=""
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    রোগ নির্ণয় / Diagnosis
                  </label>
                  <input
                    type="text"
                    value={templateDiagnosis}
                    onChange={(e) => setTemplateDiagnosis(e.target.value)}
                    placeholder=""
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:bg-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('all')}
                    className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4" />
                    <span>টেমপ্লেট সেভ করুন (Save Template)</span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Templates List */
            displayedTemplates.length > 0 ? (
              displayedTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${
                    tpl.isCustom
                      ? 'border-teal-300 bg-white hover:border-teal-500 hover:shadow-sm'
                      : 'border-slate-200 hover:border-teal-400 bg-white hover:bg-teal-50/20'
                  }`}
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      {!tpl.isCustom && tpl.category && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800">
                          {tpl.category}
                        </span>
                      )}
                      {tpl.isCustom && tpl.category && (
                        <span className="text-[10px] text-slate-400 font-semibold">
                          ({tpl.category})
                        </span>
                      )}
                      <h3 className="font-bold text-slate-900 text-sm">
                        {tpl.title}
                      </h3>
                    </div>

                    {tpl.diagnosis && (
                      <p className="text-xs font-semibold text-teal-900">
                        Diagnosis: <span className="font-normal text-slate-700">{tpl.diagnosis}</span>
                      </p>
                    )}

                    {/* Medicines summary preview */}
                    {tpl.medicines && tpl.medicines.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] font-medium text-slate-500">ঔষধসমূহ ({tpl.medicines.length}):</span>
                        {tpl.medicines.map((m, idx) => (
                          <span 
                            key={idx}
                            className="px-2 py-0.5 bg-slate-50 border border-slate-200 rounded text-[11px] font-medium text-slate-800"
                          >
                            {m.brandName} {m.dosage ? `(${renderWithFractions(m.dosage, 'sm')})` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingTemplate({
                          ...tpl,
                          title: tpl.title || '',
                          category: tpl.category || 'Custom',
                          diagnosis: tpl.diagnosis || '',
                          complaints: Array.isArray(tpl.complaints) ? tpl.complaints.map(c => ({ ...c })) : [],
                          pastHistory: Array.isArray(tpl.pastHistory) ? tpl.pastHistory.map(c => ({ ...c })) : [],
                          vitals: tpl.vitals ? { ...tpl.vitals } : {},
                          adviceText: Array.isArray(tpl.advice) ? tpl.advice.join('\n') : '',
                          investigationsText: Array.isArray(tpl.investigations) ? tpl.investigations.join(', ') : '',
                          nextVisit: tpl.nextVisit || '',
                          specialNote: tpl.specialNote || '',
                          medicines: Array.isArray(tpl.medicines) ? tpl.medicines.map(m => ({ ...m })) : []
                        });
                      }}
                      className="px-2.5 py-2 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-xl transition-colors cursor-pointer border border-slate-200 hover:border-teal-300 flex items-center gap-1 text-xs font-semibold"
                      title="টেমপ্লেট এডিট করুন"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleDeleteTemplate(tpl, e)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer border border-slate-200 hover:border-rose-200"
                      title="টেমপ্লেট মুছে ফেলুন (Delete)"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectTemplate(tpl);
                        onClose();
                      }}
                      className="px-4 py-2 bg-teal-600 hover:bg-teal-700 group-hover:shadow-md text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <span>Apply Template</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-12 text-slate-400 space-y-2">
                <FileText className="w-10 h-10 mx-auto text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">No templates found.</p>
                <p className="text-xs text-slate-400">
                  {activeTab === 'custom' 
                    ? 'আপনি এখনো কোনো কাস্টম টেমপ্লেট তৈরি করেননি। উপরে "+ নতুন কাস্টম টেমপ্লেট তৈরি করুন" বাটনে ক্লিক করে যোগ করুন।'
                    : 'Search by another Keyword.'}
                </p>
              </div>
            )
          )}
        </div>

      </div>

      {/* Edit Template Popup Modal */}
      {editingTemplate && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setEditingTemplate(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 bg-teal-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  টেমপ্লেট এডিট করুন (Edit Template)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close edit template popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editingTemplate.title.trim()) {
                  alert('টেমপ্লেটের নাম লিখুন।');
                  return;
                }
                const savedTpl = {
                  ...editingTemplate,
                  id: editingTemplate.isCustom ? editingTemplate.id : `custom-tpl-${Date.now()}`,
                  isCustom: true,
                  title: editingTemplate.title.trim(),
                  category: editingTemplate.category.trim() || 'Custom',
                  diagnosis: editingTemplate.diagnosis.trim(),
                  complaints: (editingTemplate.complaints || []).filter(c => c.text && c.text.trim()),
                  pastHistory: (editingTemplate.pastHistory || []).filter(c => c.text && c.text.trim()),
                  vitals: editingTemplate.vitals || {},
                  investigations: editingTemplate.investigationsText
                    ? editingTemplate.investigationsText.split(',').map(s => s.trim()).filter(Boolean)
                    : [],
                  advice: editingTemplate.adviceText
                    ? editingTemplate.adviceText.split('\n').map(s => s.trim()).filter(Boolean)
                    : [],
                  nextVisit: editingTemplate.nextVisit.trim(),
                  specialNote: (editingTemplate.specialNote || '').trim(),
                  medicines: editingTemplate.medicines.filter(m => m.brandName && m.brandName.trim())
                };
                delete savedTpl.adviceText;
                delete savedTpl.investigationsText;

                const existsIdx = customTemplates.findIndex(t => t.id === savedTpl.id);
                let updated;
                if (existsIdx >= 0) {
                  updated = customTemplates.map(t => (t.id === savedTpl.id ? savedTpl : t));
                } else {
                  updated = [savedTpl, ...customTemplates];
                }
                setCustomTemplates(updated);
                if (userPhone && userPhone !== 'default') {
                  saveCustomTemplatesToCloud(userPhone, updated);
                }
                setEditingTemplate(null);
                setSuccessMsg(`"${savedTpl.title}" সফলভাবে আপডেট ও ক্লাউডে সিঙ্ক করা হয়েছে!`);
                setTimeout(() => setSuccessMsg(''), 3000);
              }}
              className="p-5 overflow-y-auto space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">টেমপ্লেট নাম *</label>
                  <input
                    type="text"
                    required
                    value={editingTemplate.title}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, title: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্যাটাগরি</label>
                  <input
                    type="text"
                    value={editingTemplate.category}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Diagnosis</label>
                <input
                  type="text"
                  value={editingTemplate.diagnosis}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, diagnosis: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                />
              </div>

              {/* Chief Complaints (C/C) Editor */}
              <div className="space-y-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Chief Complaints (C/C) ({(editingTemplate.complaints || []).length})</label>
                  <button
                    type="button"
                    onClick={() => setEditingTemplate({
                      ...editingTemplate,
                      complaints: [...(editingTemplate.complaints || []), { text: '', duration: '' }]
                    })}
                    className="px-2.5 py-1 bg-white text-teal-700 border border-teal-200 rounded-lg font-bold text-[11px] hover:bg-teal-50 cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Add C/C
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {['Fever', 'Cough', 'Headache', 'Weakness', 'Abdominal Pain', 'Chest Pain', 'Vomiting', 'Vertigo', 'Dyspnea', 'Sore Throat'].map(cc => (
                    <button
                      key={cc}
                      type="button"
                      onClick={() => {
                        const existing = editingTemplate.complaints || [];
                        if (existing.some(x => (x.text || '').toLowerCase() === cc.toLowerCase())) return;
                        setEditingTemplate({
                          ...editingTemplate,
                          complaints: [...existing, { text: cc, duration: '3 days' }]
                        });
                      }}
                      className="px-2 py-0.5 bg-white hover:bg-teal-50 text-slate-700 hover:text-teal-800 border border-slate-200 hover:border-teal-300 rounded-md text-[10px] font-semibold cursor-pointer transition-colors"
                    >
                      + {cc}
                    </button>
                  ))}
                </div>
                {(editingTemplate.complaints || []).length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                    {(editingTemplate.complaints || []).map((c, cIdx) => (
                      <div key={cIdx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          type="text"
                          value={c.text || ''}
                          onChange={(e) => {
                            const next = [...(editingTemplate.complaints || [])];
                            next[cIdx] = { ...next[cIdx], text: e.target.value };
                            setEditingTemplate({ ...editingTemplate, complaints: next });
                          }}
                          placeholder="Complaint"
                          className="col-span-6 px-2 py-1 bg-white border border-slate-200 rounded-lg"
                        />
                        <input
                          type="text"
                          value={c.duration || ''}
                          onChange={(e) => {
                            const next = [...(editingTemplate.complaints || [])];
                            next[cIdx] = { ...next[cIdx], duration: e.target.value };
                            setEditingTemplate({ ...editingTemplate, complaints: next });
                          }}
                          placeholder="Duration"
                          className="col-span-4 px-2 py-1 bg-white border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (editingTemplate.complaints || []).filter((_, idx) => idx !== cIdx);
                            setEditingTemplate({ ...editingTemplate, complaints: next });
                          }}
                          className="col-span-2 p-1 text-rose-500 hover:bg-rose-50 rounded-lg flex items-center justify-center cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>


              {/* Past History Editor */}
              <div className="space-y-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Past History ({(editingTemplate.pastHistory || []).length})</label>
                  <button
                    type="button"
                    onClick={() => setEditingTemplate({
                      ...editingTemplate,
                      pastHistory: [...(editingTemplate.pastHistory || []), { text: '', duration: '' }]
                    })}
                    className="px-2.5 py-1 bg-white text-teal-700 border border-teal-200 rounded-lg font-bold text-[11px] hover:bg-teal-50 cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Add Past History
                  </button>
                </div>
                {(editingTemplate.pastHistory || []).length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                    {(editingTemplate.pastHistory || []).map((c, cIdx) => (
                      <div key={cIdx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          type="text"
                          value={c.text || ''}
                          onChange={(e) => {
                            const next = [...(editingTemplate.pastHistory || [])];
                            next[cIdx] = { ...next[cIdx], text: e.target.value };
                            setEditingTemplate({ ...editingTemplate, pastHistory: next });
                          }}
                          placeholder="Past history"
                          className="col-span-6 px-2 py-1 bg-white border border-slate-200 rounded-lg"
                        />
                        <input
                          type="text"
                          value={c.duration || ''}
                          onChange={(e) => {
                            const next = [...(editingTemplate.pastHistory || [])];
                            next[cIdx] = { ...next[cIdx], duration: e.target.value };
                            setEditingTemplate({ ...editingTemplate, pastHistory: next });
                          }}
                          placeholder="Duration (optional)"
                          className="col-span-4 px-2 py-1 bg-white border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (editingTemplate.pastHistory || []).filter((_, idx) => idx !== cIdx);
                            setEditingTemplate({ ...editingTemplate, pastHistory: next });
                          }}
                          className="col-span-2 p-1 text-rose-500 hover:bg-rose-50 rounded-lg flex items-center justify-center cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* On Examination (O/E) & Drug History Editor */}
              <div className="space-y-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-slate-700">On Examination (O/E) & Drug History</label>
                  <button
                    type="button"
                    onClick={() => setEditingTemplate({
                      ...editingTemplate,
                      vitals: {
                        ...(editingTemplate.vitals || {}),
                        bp: 'N',
                        pulse: 'N',
                        temp: 'N',
                        spo2: 'N',
                        heart: 'S1+S2+0',
                        lungs: 'Clear',
                        abdomen: 'N/A'
                      }
                    })}
                    className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-[10px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" /> Fill Normal Vitals
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { key: 'bp', label: 'BP', ph: '120/80' },
                    { key: 'pulse', label: 'Pulse', ph: '76' },
                    { key: 'temp', label: 'Temp', ph: '98.4' },
                    { key: 'spo2', label: 'SpO2', ph: '99%' },
                    { key: 'heart', label: 'Heart', ph: 'S1+S2+0' },
                    { key: 'lungs', label: 'Lungs', ph: 'Clear' },
                    { key: 'abdomen', label: 'Abdomen', ph: 'N/A' },
                    { key: 'drugHistory', label: 'D/H', ph: 'Drug history...' }
                  ].map(field => (
                    <div key={field.key}>
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">{field.label}</span>
                      <input
                        type="text"
                        value={editingTemplate.vitals?.[field.key] || ''}
                        onChange={(e) => setEditingTemplate({
                          ...editingTemplate,
                          vitals: { ...(editingTemplate.vitals || {}), [field.key]: e.target.value }
                        })}
                        placeholder={field.ph}
                        className="w-full px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700">Investigations (কমা দিয়ে আলাদা করুন বা ট্যাপ করুন)</label>
                <div className="flex flex-wrap gap-1">
                  {['CBC', 'RBS', 'HbA1c', 'Serum Creatinine', 'LFT', 'Lipid Profile', 'Urine R/E', 'CXR P/A', 'ECG', 'USG W/A'].map(inv => (
                    <button
                      key={inv}
                      type="button"
                      onClick={() => {
                        const curr = editingTemplate.investigationsText
                          ? editingTemplate.investigationsText.split(',').map(s => s.trim()).filter(Boolean)
                          : [];
                        if (!curr.includes(inv)) {
                          setEditingTemplate({ ...editingTemplate, investigationsText: [...curr, inv].join(', ') });
                        }
                      }}
                      className="px-2 py-0.5 bg-slate-50 hover:bg-teal-50 text-slate-700 hover:text-teal-800 border border-slate-200 hover:border-teal-300 rounded-md text-[10px] font-semibold cursor-pointer"
                    >
                      + {inv}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={editingTemplate.investigationsText}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, investigationsText: e.target.value })}
                  placeholder="CBC, RBS, Chest X-Ray..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                />
              </div>

              {/* Medicines List Editor */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Medicines ({editingTemplate.medicines.length})</label>
                  <button
                    type="button"
                    onClick={() => setEditingTemplate({
                      ...editingTemplate,
                      medicines: [...editingTemplate.medicines, { type: 'Tab', brandName: '', dosage: '1+0+1', instruction: 'After Meal', duration: '7 Days' }]
                    })}
                    className="px-2.5 py-1 bg-teal-50 text-teal-700 border border-teal-200 rounded-lg font-bold text-[11px] hover:bg-teal-100 cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Add Medicine
                  </button>
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                  {editingTemplate.medicines.map((med, mIdx) => (
                    <div key={mIdx} className="space-y-1.5 bg-slate-50 p-2 rounded-xl border border-slate-200">
                      <div className="grid grid-cols-12 gap-1.5 items-center">
                        <select
                          value={med.type || 'Tab'}
                          onChange={(e) => {
                            const next = [...editingTemplate.medicines];
                            next[mIdx] = { ...next[mIdx], type: e.target.value };
                            setEditingTemplate({ ...editingTemplate, medicines: next });
                          }}
                          className="col-span-2 px-1.5 py-1 bg-white border border-slate-200 rounded-lg font-bold text-teal-800 text-[11px]"
                        >
                          {['Tab', 'Cap', 'Syp', 'Inj', 'Drop', 'Inhaler', 'Ointment', 'Supp'].map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={med.brandName || ''}
                          onChange={(e) => {
                            const next = [...editingTemplate.medicines];
                            next[mIdx] = { ...next[mIdx], brandName: e.target.value };
                            setEditingTemplate({ ...editingTemplate, medicines: next });
                          }}
                          placeholder="Medicine Name"
                          className="col-span-4 px-2 py-1 bg-white border border-slate-200 rounded-lg font-semibold"
                        />
                        <input
                          type="text"
                          value={med.dosage || ''}
                          onChange={(e) => {
                            const next = [...editingTemplate.medicines];
                            next[mIdx] = { ...next[mIdx], dosage: e.target.value };
                            setEditingTemplate({ ...editingTemplate, medicines: next });
                          }}
                          placeholder="1+0+1"
                          className="col-span-2 px-2 py-1 bg-white border border-slate-200 rounded-lg text-center"
                        />
                        <input
                          type="text"
                          value={med.duration || ''}
                          onChange={(e) => {
                            const next = [...editingTemplate.medicines];
                            next[mIdx] = { ...next[mIdx], duration: e.target.value };
                            setEditingTemplate({ ...editingTemplate, medicines: next });
                          }}
                          placeholder="7 Days"
                          className="col-span-3 px-2 py-1 bg-white border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = editingTemplate.medicines.filter((_, idx) => idx !== mIdx);
                            setEditingTemplate({ ...editingTemplate, medicines: next });
                          }}
                          className="col-span-1 p-1 text-rose-500 hover:bg-rose-50 rounded-lg flex items-center justify-center cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {['1+0+1', '1+1+1', '0+0+1', '1+0+0'].map(d => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              const next = [...editingTemplate.medicines];
                              next[mIdx] = { ...next[mIdx], dosage: d };
                              setEditingTemplate({ ...editingTemplate, medicines: next });
                            }}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                              med.dosage === d ? 'bg-teal-600 text-white border-teal-700' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                        <span className="text-slate-300">|</span>
                        {['3 Days', '5 Days', '7 Days', '14 Days', '1 Month'].map(dur => (
                          <button
                            key={dur}
                            type="button"
                            onClick={() => {
                              const next = [...editingTemplate.medicines];
                              next[mIdx] = { ...next[mIdx], duration: dur };
                              setEditingTemplate({ ...editingTemplate, medicines: next });
                            }}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                              med.duration === dur ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
                            }`}
                          >
                            {dur}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block font-bold text-slate-700">পরামর্শ (প্রতি লাইনে একটি বা ট্যাপ করে যোগ করুন)</label>
                  <div className="flex flex-wrap gap-1">
                    {['প্রচুর পানি পান করবেন', 'পূর্ণ বিশ্রাম নেবেন', 'ঝাল-তেল-মসলা এড়িয়ে চলবেন', 'নিয়মিত রক্তচাপ মাপবেন'].map(adv => (
                      <button
                        key={adv}
                        type="button"
                        onClick={() => {
                          const curr = editingTemplate.adviceText
                            ? editingTemplate.adviceText.split('\n').map(s => s.trim()).filter(Boolean)
                            : [];
                          if (!curr.includes(adv)) {
                            setEditingTemplate({ ...editingTemplate, adviceText: [...curr, adv].join('\n') });
                          }
                        }}
                        className="px-2 py-0.5 bg-slate-50 hover:bg-teal-50 text-slate-700 hover:text-teal-800 border border-slate-200 rounded-md text-[10px] font-medium cursor-pointer"
                      >
                        + {adv}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={editingTemplate.adviceText}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, adviceText: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  />
                </div>
                <div className="space-y-2">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Next Consultation Date</label>
                    <div className="flex flex-wrap gap-1 mb-1">
                      {['৩ দিন পর', '৭ দিন পর', '১৫ দিন পর', '১ মাস পর'].map(nv => (
                        <button
                          key={nv}
                          type="button"
                          onClick={() => setEditingTemplate({ ...editingTemplate, nextVisit: nv })}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                            editingTemplate.nextVisit === nv ? 'bg-teal-600 text-white border-teal-700' : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {nv}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={editingTemplate.nextVisit}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, nextVisit: e.target.value })}
                      placeholder=""
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Special Note</label>
                    <input
                      type="text"
                      value={editingTemplate.specialNote || ''}
                      onChange={(e) => setEditingTemplate({ ...editingTemplate, specialNote: e.target.value })}
                      placeholder="Optional note..."
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingTemplate(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>সেভ করুন (Save)</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TemplatesModal;
