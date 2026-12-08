import React, { useState } from 'react';
import { MessageSquare, Lock, Save, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { getSmsSettings, saveSmsSettings } from '../lib/smsClient';

const DEFAULTS = {
  smsPrescriptionEnabled: false,
  smsAppointmentEnabled: false,
  smsFollowupEnabled: false,
  followupSendHour: 8,
  apiUrl: '',
  apiMethod: 'GET',
  sender: '',
  apiKey: '',
  hasApiKey: false,
  prescriptionTemplate: '',
  appointmentTemplate: '',
  followupTemplate: ''
};

const Toggle = ({ checked, onChange, label, hint }) => (
  <label className="flex items-start justify-between gap-3 p-3 bg-white border border-slate-200 rounded-xl cursor-pointer">
    <div className="min-w-0">
      <p className="text-xs font-bold text-slate-900">{label}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">{hint}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${checked ? 'bg-teal-600' : 'bg-slate-300'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  </label>
);

export const SmsSettingsPanel = ({ currentUser }) => {
  const phone = String(currentUser?.phone || '').trim();
  const [password, setPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [s, setS] = useState(DEFAULTS);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const set = (patch) => setS((prev) => ({ ...prev, ...patch }));

  const unlock = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setMsg({ type: '', text: '' });
    try {
      const res = await getSmsSettings(phone, password);
      setS({ ...DEFAULTS, ...res.settings, apiKey: '' });
      setUnlocked(true);
    } catch (err) {
      setMsg({
        type: 'error',
        text: err.message === 'Unauthorized'
          ? 'পাসওয়ার্ড সঠিক নয়।'
          : 'সার্ভার সংযোগ ব্যর্থ। doctor_sms_settings টেবিল তৈরি করা আছে কিনা এবং API সার্ভার চালু আছে কিনা দেখুন।'
      });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setMsg({ type: '', text: '' });
    try {
      await saveSmsSettings(phone, password, s);
      setS((prev) => ({ ...prev, hasApiKey: prev.hasApiKey || !!prev.apiKey.trim(), apiKey: '' }));
      setMsg({ type: 'ok', text: 'SMS সেটিংস সংরক্ষণ হয়েছে।' });
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'সংরক্ষণ করা যায়নি।' });
    } finally {
      setBusy(false);
    }
  };

  const input = 'w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 outline-none focus:ring-2 focus:ring-teal-500';

  if (!unlocked) {
    return (
      <form onSubmit={unlock} className="max-w-md mx-auto p-5 bg-white border border-slate-200 rounded-2xl space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Lock className="w-4 h-4 text-teal-700" />
          <span>SMS সেটিংস (সুরক্ষিত)</span>
        </div>
        <p className="text-[11px] text-slate-600">
          SMS API key গোপন রাখতে সেটিংস খোলার আগে আপনার অ্যাকাউন্টের পাসওয়ার্ড দিন।
        </p>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="অ্যাকাউন্ট পাসওয়ার্ড"
          className={input}
          autoComplete="current-password"
        />
        {msg.text && <p className="text-[11px] font-semibold text-rose-600">{msg.text}</p>}
        <button
          type="submit"
          disabled={busy || !password}
          className="w-full py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
          <span>সেটিংস খুলুন</span>
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <MessageSquare className="w-4 h-4 text-teal-700" />
        <span>SMS Setup</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Toggle
          checked={s.smsPrescriptionEnabled}
          onChange={(v) => set({ smsPrescriptionEnabled: v })}
          label="প্রেসক্রিপশন SMS"
          hint="প্রেসক্রিপশন Print ও Save করলে রোগীর নম্বরে (থাকলে) SMS যাবে।"
        />
        <Toggle
          checked={s.smsAppointmentEnabled}
          onChange={(v) => set({ smsAppointmentEnabled: v })}
          label="অ্যাপয়েন্টমেন্ট SMS"
          hint="রোগী অনলাইনে সিরিয়াল নিলে নিশ্চিতকরণ SMS পাবে।"
        />
        <Toggle
          checked={s.smsFollowupEnabled}
          onChange={(v) => set({ smsFollowupEnabled: v })}
          label="অটো ফলো-আপ SMS (১ দিন আগে)"
          hint="ফলো-আপের ১ দিন আগে নির্ধারিত সময়ে অটো SMS যাবে; অফ থাকলে Dashboard বা Assistant Portal থেকে ম্যানুয়ালি পাঠানো যাবে।"
        />
      </div>

      {s.smsFollowupEnabled && (
        <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-teal-950">অটো ফলো-আপ SMS পাঠানোর সময় (বাংলাদেশ সময়)</p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              যেদিন রোগীর ফলো-আপ হবে সেদিন এই সময় অনুযায়ী অটো SMS পাঠানো হবে।
            </p>
          </div>
          <select
            className="px-3 py-1.5 bg-white border border-teal-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-teal-500"
            value={s.followupSendHour}
            onChange={(e) => set({ followupSendHour: Number(e.target.value) })}
          >
            {[
              { h: 6, label: '6:00 AM (ভোর ৬:০০ টা)' },
              { h: 7, label: '7:00 AM (সকাল ৭:০০ টা)' },
              { h: 8, label: '8:00 AM (সকাল ৮:০০ টা — ডিফল্ট)' },
              { h: 9, label: '9:00 AM (সকাল ৯:০০ টা)' },
              { h: 10, label: '10:00 AM (সকাল ১০:০০ টা)' },
              { h: 11, label: '11:00 AM (সকাল ১১:০০ টা)' },
              { h: 12, label: '12:00 PM (দুপুর ১২:০০ টা)' },
              { h: 13, label: '1:00 PM (দুপুর ১:০০ টা)' },
              { h: 14, label: '2:00 PM (দুপুর ২:০০ টা)' },
              { h: 15, label: '3:00 PM (বিকাল ৩:০০ টা)' },
              { h: 16, label: '4:00 PM (বিকাল ৪:০০ টা)' },
              { h: 17, label: '5:00 PM (বিকাল ৫:০০ টা)' },
              { h: 18, label: '6:00 PM (সন্ধ্যা ৬:০০ টা)' },
              { h: 19, label: '7:00 PM (সন্ধ্যা ৭:০০ টা)' },
              { h: 20, label: '8:00 PM (রাত ৮:০০ টা)' },
              { h: 21, label: '9:00 PM (রাত ৯:০০ টা)' }
            ].map((opt) => (
              <option key={opt.h} value={opt.h}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
        <p className="text-xs font-bold text-slate-800">SMS API (আপনার কেনা লোকাল SMS প্যাকেজ)</p>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">API URL (https)</label>
          <input
            className={`${input} font-mono`}
            value={s.apiUrl}
            onChange={(e) => set({ apiUrl: e.target.value })}
            placeholder="https://provider.com/api/send?api_key={api_key}&senderid={sender}&number={number}&message={message}"
          />
          <p className="text-[10.5px] text-slate-500 mt-1">
            ব্যবহারযোগ্য প্লেসহোল্ডার: <code>{'{api_key}'}</code> <code>{'{sender}'}</code> <code>{'{number}'}</code> (01XXXXXXXXX) <code>{'{number_88}'}</code> (8801XXXXXXXXX) <code>{'{message}'}</code>
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Method</label>
            <select className={input} value={s.apiMethod} onChange={(e) => set({ apiMethod: e.target.value })}>
              <option value="GET">GET</option>
              <option value="POST">POST (form)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Sender ID</label>
            <input className={input} value={s.sender} onChange={(e) => set({ sender: e.target.value })} placeholder="যেমন: 8809612345678" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">API Key {s.hasApiKey && <span className="text-emerald-700">(সংরক্ষিত ✓)</span>}</label>
            <input
              type="password"
              className={input}
              value={s.apiKey}
              onChange={(e) => set({ apiKey: e.target.value })}
              placeholder={s.hasApiKey ? 'বদলাতে নতুন key দিন' : 'API key'}
              autoComplete="off"
            />
          </div>
        </div>
      </div>

      <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
        <p className="text-xs font-bold text-slate-800">SMS Body</p>
        <p className="text-[10.5px] text-slate-500">
          প্লেসহোল্ডার: <code>{'{doctor_name}'}</code> <code>{'{patient_name}'}</code> <code>{'{serial}'}</code> <code>{'{followup_date}'}</code> <code>{'{date}'}</code> <code>{'{next_visit}'}</code> <code>{'{chamber}'}</code> <code>{'{rx_link}'}</code>
        </p>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">প্রেসক্রিপশন SMS</label>
          <textarea rows={3} className={input} value={s.prescriptionTemplate} onChange={(e) => set({ prescriptionTemplate: e.target.value })} />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">অ্যাপয়েন্টমেন্ট SMS</label>
          <textarea rows={3} className={input} value={s.appointmentTemplate} onChange={(e) => set({ appointmentTemplate: e.target.value })} />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">ফলো-আপ SMS</label>
          <textarea rows={3} className={input} value={s.followupTemplate} onChange={(e) => set({ followupTemplate: e.target.value })} />
        </div>
      </div>

      {msg.text && (
        <p className={`text-xs font-semibold flex items-center gap-1.5 ${msg.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>
          {msg.type === 'ok' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
          {msg.text}
        </p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
        <span>Save SMS Settings</span>
      </button>
    </div>
  );
};

export default SmsSettingsPanel;
