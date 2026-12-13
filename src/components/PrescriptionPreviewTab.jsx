import React, { useMemo, useState } from 'react';
import { Printer, X, Eye } from 'lucide-react';
import PrescriptionPreview from './PrescriptionPreview';
import { FONT_PAIR_PRESETS } from '../data/fontPresets';
import {
  readPreviewTabPayload,
  removePreviewTabPayload,
} from '../lib/prescriptionPreviewTab';

// Standalone page for /login?preview=<token> — opened in a NEW TAB by the
// workspace "Preview" button. It only renders the unsaved prescription
// handed over via localStorage on this device: no login gate, no cloud
// fetch, no save, no collection/serial counting. Closing the tab returns
// to the untouched form.
export const PrescriptionPreviewTab = () => {
  const token = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('preview') || '';
    } catch {
      return '';
    }
  }, []);

  const [data] = useState(() => {
    try {
      return readPreviewTabPayload(window.localStorage, token);
    } catch {
      return null;
    }
  });

  const selectedFont = useMemo(() => {
    if (!data?.fontId) return null;
    return FONT_PAIR_PRESETS.find((f) => f.id === data.fontId) || null;
  }, [data]);

  const handleClose = () => {
    removePreviewTabPayload(window.localStorage, token);
    window.close();
    // Browsers only let a tab close itself if script opened it. If we are
    // still here (e.g. installed PWA), tell the doctor how to go back.
    setTimeout(() => {
      if (!window.closed) {
        alert('প্রিভিউ বন্ধ করতে এই ট্যাবটি বন্ধ করুন। আপনার লেখা ফর্মে আগের মতোই আছে।\nClose this tab to go back — your form is unchanged.');
      }
    }, 300);
  };

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-6 text-center">
          <Eye className="w-10 h-10 mx-auto text-teal-600" />
          <h1 className="mt-3 text-lg font-bold text-slate-800">Preview not found / প্রিভিউ পাওয়া যায়নি</h1>
          <p className="mt-2 text-sm text-slate-500">
            এই প্রিভিউটির মেয়াদ শেষ হয়ে গেছে অথবা লিংকটি ঠিক নয়। প্রেসক্রিপশন লেখার পেজ থেকে আবার Preview বাটনে ক্লিক করুন।
          </p>
          <p className="mt-1 text-sm text-slate-500">
            This preview has expired or the link is invalid. Please click Preview again from the prescription workspace.
          </p>
          <a
            href="/login"
            className="mt-5 inline-block px-5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-bold"
          >
            Doctor Login / ডাক্তার লগইন
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/70">
      {/* Preview banner + actions — never printed */}
      <div className="no-print sticky top-0 z-10 bg-amber-50 border-b border-amber-200 px-3 sm:px-4 py-2.5">
        <div className="max-w-[210mm] mx-auto flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs sm:text-sm font-bold text-amber-900">
            Preview — not saved yet · প্রিভিউ — এখনো সেভ হয়নি
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
              title="Print this preview (does not save)"
            >
              <Printer className="w-4 h-4" /> Print
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
              title="Close preview tab (form stays unchanged)"
            >
              <X className="w-4 h-4" /> Close
            </button>
          </div>
        </div>
      </div>

      <main className="p-2 sm:p-4 print:p-0">
        <div className="max-w-[210mm] mx-auto w-full print:max-w-full">
          <PrescriptionPreview
            doctor={data.doctor || {}}
            patient={data.patient || {}}
            complaints={data.complaints || []}
            vitals={data.vitals || {}}
            diagnosis={data.diagnosis || ''}
            investigations={data.investigations || []}
            medicines={data.medicines || []}
            adviceList={data.adviceList || []}
            nextVisit={data.nextVisit || ''}
            specialNote={data.specialNote || ''}
            printSettings={data.printSettings || {}}
            selectedFont={selectedFont}
            hideToolbar={true}
            previewOnly={true}
            currentUser={data.currentUser || null}
          />
        </div>
      </main>
    </div>
  );
};

export default PrescriptionPreviewTab;
