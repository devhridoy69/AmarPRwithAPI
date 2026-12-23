import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, X, Eye, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import PrescriptionPreview from './PrescriptionPreview';
import { FONT_PAIR_PRESETS } from '../data/fontPresets';
import {
  readPreviewTabPayload,
  removePreviewTabPayload,
  isPreviewPrintSaveResult,
  PREVIEW_PRINT_SAVE_REQUEST,
} from '../lib/prescriptionPreviewTab';

// Standalone page for /login?preview=<token> — opened in a NEW TAB by the
// workspace "Preview" button. It renders the unsaved prescription handed
// over via localStorage on this device: no login gate, no cloud fetch.
//
// "Print and Save" here asks the workspace tab (window.opener) to run its
// EXISTING save path — database/cloud save, serial, collection, Rx ID/QR
// and form clear behave exactly like the normal Print and Save button —
// then this tab prints the saved prescription. If the main tab is closed,
// it says clearly that nothing was saved instead of pretending.
export const PrescriptionPreviewTab = () => {
  const token = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('preview') || '';
    } catch {
      return '';
    }
  }, []);

  const [data, setData] = useState(() => {
    try {
      return readPreviewTabPayload(window.localStorage, token);
    } catch {
      return null;
    }
  });
  // idle | saving | saved | error
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const timeoutRef = useRef(null);
  const savingRef = useRef(false); // synchronous double-click guard

  const selectedFont = useMemo(() => {
    if (!data?.fontId) return null;
    return FONT_PAIR_PRESETS.find((f) => f.id === data.fontId) || null;
  }, [data]);

  useEffect(() => {
    const listener = (event) => {
      if (event.origin !== window.location.origin) return;
      if (!isPreviewPrintSaveResult(event.data, token)) return;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      const result = event.data;
      savingRef.current = false;
      if (result.ok) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                patient: { ...(prev.patient || {}), rxId: result.rxId || prev.patient?.rxId },
                currentUser: prev.currentUser
                  ? { ...prev.currentUser, show_qr: result.showQr }
                  : prev.currentUser,
              }
            : prev
        );
        setStatus('saved');
        setMessage('সেভ হয়েছে। প্রিন্ট হচ্ছে… / Saved. Printing…');
        removePreviewTabPayload(window.localStorage, token);
        // Let the saved Rx ID / QR render, then print from this tab.
        setTimeout(() => window.print(), 400);
      } else {
        setStatus('error');
        setMessage(
          result.reason === 'form-changed'
            ? 'মূল পেজে লেখা বদলানো হয়েছে, তাই এখান থেকে সেভ করা হয়নি। মূল পেজ থেকে আবার Preview খুলুন অথবা ওখানেই Print and Save চাপুন। / The form was changed in the main tab, so nothing was saved from here. Open Preview again or use Print and Save in the main tab.'
            : 'সেভ করা যায়নি। মূল পেজে গিয়ে Print and Save চাপুন। / Could not save. Please use Print and Save in the main tab.'
        );
      }
    };
    window.addEventListener('message', listener);
    return () => {
      window.removeEventListener('message', listener);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [token]);

  const handlePrintAndSave = () => {
    if (status === 'saving' || savingRef.current) return; // double-click cannot save twice
    savingRef.current = true;
    if (status === 'saved') {
      savingRef.current = false;
      window.print(); // reprint the already-saved prescription
      return;
    }
    if (!window.opener || window.opener.closed) {
      savingRef.current = false;
      setStatus('error');
      setMessage(
        'মূল পেজের ট্যাবটি বন্ধ হয়ে গেছে, তাই এখান থেকে সেভ করা যাবে না। মূল পেজে গিয়ে Print and Save চাপুন। / The main tab is closed, so this cannot save. Please use Print and Save in the main tab.'
      );
      return;
    }
    setStatus('saving');
    setMessage('সেভ হচ্ছে… / Saving…');
    try {
      window.opener.postMessage(
        { type: PREVIEW_PRINT_SAVE_REQUEST, token },
        window.location.origin
      );
    } catch {
      savingRef.current = false;
      setStatus('error');
      setMessage('সেভ করা যায়নি। মূল পেজে গিয়ে Print and Save চাপুন। / Could not save. Please use Print and Save in the main tab.');
      return;
    }
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      savingRef.current = false;
      setStatus((prev) => {
        if (prev !== 'saving') return prev;
        setMessage(
          'মূল পেজ থেকে উত্তর পাওয়া যায়নি, তাই সেভ হয়েছে কিনা নিশ্চিত নয়। মূল পেজে গিয়ে দেখুন; দরকার হলে ওখানেই Print and Save চাপুন। / No reply from the main tab, so saving is not confirmed. Please check the main tab.'
        );
        return 'error';
      });
    }, 8000);
  };

  const handleClose = () => {
    removePreviewTabPayload(window.localStorage, token);
    window.close();
    // Browsers only let a tab close itself if script opened it. If we are
    // still here (e.g. installed PWA), tell the doctor how to go back.
    setTimeout(() => {
      if (!window.closed) {
        alert('প্রিভিউ বন্ধ করতে এই ট্যাবটি বন্ধ করুন।\nClose this tab to go back.');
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
      {/* Preview actions toolbar — never printed */}
      <div className="no-print sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-slate-200 px-3 sm:px-4 py-2">
        <div className="max-w-[210mm] mx-auto flex flex-wrap items-center justify-end gap-2">
          {message && (
            <div
              className={`flex items-center gap-1.5 text-xs font-semibold mr-auto ${
                status === 'error' ? 'text-red-600' : 'text-teal-700'
              }`}
              role="status"
            >
              {status === 'saving' && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              {status === 'saved' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {status === 'error' && <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{message}</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            {status === 'error' && (
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
                title="Print without saving (সেভ ছাড়া প্রিন্ট)"
              >
                <Printer className="w-4 h-4" /> Print only / শুধু প্রিন্ট
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintAndSave}
              disabled={status === 'saving'}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
              title="Save to database and print (ডাটাবেসে সেভ করে প্রিন্ট)"
            >
              <Printer className="w-4 h-4" />
              {status === 'saved' ? 'Print again / আবার প্রিন্ট' : 'Print and Save'}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
              title="Close preview tab"
            >
              <X className="w-4 h-4" /> Close
            </button>
          </div>
        </div>
      </div>

      <main className="p-2 sm:p-4 print:p-0">
        <div className={`${data.printSettings?.fluidPrint === true ? 'max-w-full' : 'max-w-[210mm]'} mx-auto w-full print:max-w-full`}>
          <PrescriptionPreview
            doctor={data.doctor || {}}
            patient={data.patient || {}}
            complaints={data.complaints || []}
            pastHistory={data.pastHistory || []}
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
