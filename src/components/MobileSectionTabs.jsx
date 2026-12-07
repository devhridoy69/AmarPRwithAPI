import React from 'react';
import { User, Activity, Pill, CheckSquare, Sparkles } from 'lucide-react';

export const MobileSectionTabs = ({ activeTab, onSelectTab, counts }) => {
  const tabs = [
    { id: 'patient', label: 'Patient', icon: User, count: null },
    { id: 'clinical', label: 'Symptoms & Dx', icon: Activity, count: counts.complaints },
    { id: 'medicines', label: 'Medicines (Rx)', icon: Pill, count: counts.medicines, highlight: true },
    { id: 'advice', label: 'Advice', icon: CheckSquare, count: counts.advice },
  ];

  return (
    <div className="flex md:hidden items-center gap-1 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl p-1 sm:p-1.5 mb-3 sm:mb-4 shadow-sm sticky top-14 sm:top-16 z-30 no-print w-full max-w-2xl mx-auto">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={`flex-1 min-w-0 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1.5 sm:py-2 px-1 sm:px-2.5 rounded-xl text-[10px] sm:text-xs font-bold transition-all relative cursor-pointer ${
              isActive
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <div className="relative shrink-0">
              <Icon className="w-4 h-4" />
              {tab.count !== null && tab.count > 0 && (
                <span className={`absolute -top-1.5 -right-2 text-[9px] min-w-[14px] h-3.5 px-0.5 flex items-center justify-center rounded-full font-mono ${
                  isActive ? 'bg-amber-400 text-slate-950 font-black' : 'bg-teal-100 text-teal-800'
                }`}>
                  {tab.count}
                </span>
              )}
            </div>
            <span className="truncate max-w-full">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export default MobileSectionTabs;
