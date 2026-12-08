import crypto from 'node:crypto';

// ------------------------------------------------------------------
// Doctor SMS settings + permanent public booking codes.
// Everything here is stored in the server-only table `doctor_sms_settings`
// (NOT in ALLOWED_TABLES, so the browser can never read the API key).
// Run server/sql/doctor_sms_settings.sql once in Supabase.
// ------------------------------------------------------------------

const TABLE = 'doctor_sms_settings';
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://www.amarprescription.top').replace(/\/+$/, '');

const DEFAULT_TEMPLATES = {
  prescription:
    'Dr. {doctor_name} - আপনার ডিজিটাল প্রেসক্রিপশন দেখুন: {rx_link}',
  appointment:
    'আপনার সিরিয়াল নিশ্চিত হয়েছে। ডাঃ {doctor_name}, সিরিয়াল #{serial}, তারিখ {date}. {chamber}',
  followup:
    'সম্মানিত {patient_name}, ডাঃ {doctor_name}-এর পরবর্তী ফলো-আপ ভিজিট: {next_visit}। প্রেসক্রিপশন: {rx_link}'
};

const cleanPhone = (p = '') => String(p || '').trim().replace(/\s+/g, '');

function normalizeBdNumber(raw = '') {
  let n = String(raw).replace(/[^\d+]/g, '');
  if (n.startsWith('+')) n = n.slice(1);
  if (n.startsWith('880')) n = n.slice(2);
  if (n.length === 10 && n.startsWith('1')) n = '0' + n;
  return /^01[3-9]\d{8}$/.test(n) ? n : null;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function slugFromName(name = '') {
  const s = String(name)
    .toLowerCase()
    .replace(/\b(dr|doctor|prof|professor)\b\.?/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
  return s || 'doctor';
}

function isBlockedHost(hostname = '') {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) ||
    h === '::1' ||
    h.startsWith('[')
  );
}

// Simple in-memory rate limits (per serverless instance)
const hits = new Map();
function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    hits.set(key, arr);
    return true;
  }
  arr.push(now);
  hits.set(key, arr);
  return false;
}

function fillTemplate(tpl, vars) {
  return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
}

const clip = (v, n = 60) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);

export function registerSmsRoutes(app, getDb) {
  async function authDoctor(phone, password) {
    const p = cleanPhone(phone);
    if (!p || !password) return null;
    const { data, error } = await getDb()
      .from('doctor_users')
      .select('*')
      .eq('phone', p)
      .maybeSingle();
    if (error || !data || !safeEqual(data.password_hash ?? data.password, String(password).trim()) && !safeEqual(data.password_hash ?? data.password, password)) return null;
    return data;
  }

  async function ensureRow(phone, fullName) {
    const db = getDb();
    const { data: existing } = await db.from(TABLE).select('*').eq('doctor_phone', phone).maybeSingle();
    if (existing?.public_code) return existing;

    const slug = slugFromName(fullName);
    for (let i = 0; i < 8; i++) {
      const code = `${slug}-${crypto.randomInt(1000, 99999)}`;
      const payload = { doctor_phone: phone, public_code: code, updated_at: new Date().toISOString() };
      const { data, error } = existing
        ? await db.from(TABLE).update({ public_code: code }).eq('doctor_phone', phone).select().maybeSingle()
        : await db.from(TABLE).insert([payload]).select().maybeSingle();
      if (!error && data) return data;
      if (error && error.code !== '23505') throw new Error(error.message);
    }
    throw new Error('Could not generate booking code');
  }

  // Create (once) or return the permanent public booking code for a doctor.
  app.post('/api/public/booking-code', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.phone);
      if (!phone) return res.status(400).json({ error: 'phone required' });
      if (rateLimited(`code:${req.ip}`, 60, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests' });
      const { data: doc } = await getDb().from('doctor_users').select('phone,full_name').eq('phone', phone).maybeSingle();
      if (!doc) return res.status(404).json({ error: 'Doctor not found' });
      const row = await ensureRow(phone, doc.full_name);
      res.json({ code: row.public_code });
    } catch (e) {
      res.status(500).json({ error: e.message || 'Server error' });
    }
  });

  // Resolve a public code to the doctor (used by patient booking page).
  app.get('/api/public/resolve-code', async (req, res) => {
    try {
      const code = clean(req.query.code);
      if (!code) return res.status(400).json({ error: 'code required' });
      if (rateLimited(`resolve:${req.ip}`, 120, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests' });
      const { data } = await getDb().from(TABLE).select('doctor_phone').eq('public_code', code).maybeSingle();
      if (!data) return res.status(404).json({ error: 'Not found' });
      res.json({ phone: data.doctor_phone });
    } catch (e) {
      res.status(500).json({ error: e.message || 'Server error' });
    }
    function clean(v) {
      return String(v || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
    }
  });

  // Doctor reads own SMS settings (API key is never returned).
  app.post('/api/sms/settings/get', async (req, res) => {
    try {
      const doc = await authDoctor(req.body?.phone, req.body?.password);
      if (!doc) return res.status(401).json({ error: 'Unauthorized' });
      const row = await ensureRow(doc.phone, doc.full_name);
      res.json({
        publicCode: row.public_code,
        settings: {
          smsPrescriptionEnabled: !!row.sms_prescription_enabled,
          smsAppointmentEnabled: !!row.sms_appointment_enabled,
          smsFollowupEnabled: !!row.sms_followup_enabled,
          apiUrl: row.api_url || '',
          apiMethod: row.api_method || 'GET',
          sender: row.sender_id || '',
          hasApiKey: !!row.api_key,
          prescriptionTemplate: row.prescription_template || DEFAULT_TEMPLATES.prescription,
          appointmentTemplate: row.appointment_template || DEFAULT_TEMPLATES.appointment,
          followupTemplate: row.followup_template || DEFAULT_TEMPLATES.followup
        }
      });
    } catch (e) {
      res.status(500).json({ error: e.message || 'Server error' });
    }
  });

  // Doctor saves own SMS settings.
  app.post('/api/sms/settings/save', async (req, res) => {
    try {
      const doc = await authDoctor(req.body?.phone, req.body?.password);
      if (!doc) return res.status(401).json({ error: 'Unauthorized' });
      const s = req.body?.settings || {};
      await ensureRow(doc.phone, doc.full_name);

      const apiUrl = String(s.apiUrl || '').trim();
      if (apiUrl) {
        let u;
        try {
          u = new URL(apiUrl.replace(/\{\w+\}/g, 'x'));
        } catch {
          return res.status(400).json({ error: 'API URL সঠিক নয়।' });
        }
        if (u.protocol !== 'https:' || isBlockedHost(u.hostname)) {
          return res.status(400).json({ error: 'শুধুমাত্র https পাবলিক API URL ব্যবহার করুন।' });
        }
      }

      const update = {
        sms_prescription_enabled: !!s.smsPrescriptionEnabled,
        sms_appointment_enabled: !!s.smsAppointmentEnabled,
        sms_followup_enabled: !!s.smsFollowupEnabled,
        api_url: apiUrl,
        api_method: String(s.apiMethod).toUpperCase() === 'POST' ? 'POST' : 'GET',
        sender_id: clip(s.sender, 40),
        prescription_template: clip(s.prescriptionTemplate, 500) || DEFAULT_TEMPLATES.prescription,
        appointment_template: clip(s.appointmentTemplate, 500) || DEFAULT_TEMPLATES.appointment,
        followup_template: clip(s.followupTemplate, 500) || DEFAULT_TEMPLATES.followup,
        updated_at: new Date().toISOString()
      };
      if (typeof s.apiKey === 'string' && s.apiKey.trim()) update.api_key = s.apiKey.trim();

      const { error } = await getDb().from(TABLE).update(update).eq('doctor_phone', doc.phone);
      if (error) return res.status(500).json({ error: error.message });
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message || 'Server error' });
    }
  });

  // Send an SMS using the doctor's own gateway. Message text is built server-side
  // from the doctor's template, so callers cannot send arbitrary text.
  app.post('/api/sms/send', async (req, res) => {
    try {
      const { doctorPhone, type, to, vars = {} } = req.body || {};
      const phone = cleanPhone(doctorPhone);
      const number = normalizeBdNumber(to);
      if (!phone || !number || !['prescription', 'appointment', 'followup'].includes(type)) {
        return res.json({ ok: false, skipped: 'invalid' });
      }
      if (rateLimited(`to:${phone}:${number}:${type}`, 3, 60 * 60 * 1000) ||
          rateLimited(`doc:${phone}`, 300, 24 * 60 * 60 * 1000) ||
          rateLimited(`ip:${req.ip}`, 60, 60 * 60 * 1000)) {
        return res.status(429).json({ ok: false, error: 'Rate limit' });
      }

      const { data: row } = await getDb().from(TABLE).select('*').eq('doctor_phone', phone).maybeSingle();
      const enabled =
        type === 'prescription'
          ? row?.sms_prescription_enabled
          : type === 'followup'
            ? row?.sms_followup_enabled
            : row?.sms_appointment_enabled;
      if (!row || !enabled || !row.api_url || !row.api_key) return res.json({ ok: false, skipped: 'disabled' });

      const { data: doc } = await getDb().from('doctor_users').select('full_name').eq('phone', phone).maybeSingle();
      const rxId = clip(vars.rx_id, 40).replace(/[^A-Za-z0-9-]/g, '');
      const templateText =
        type === 'prescription'
          ? row.prescription_template || DEFAULT_TEMPLATES.prescription
          : type === 'followup'
            ? row.followup_template || DEFAULT_TEMPLATES.followup
            : row.appointment_template || DEFAULT_TEMPLATES.appointment;
      const message = fillTemplate(
        templateText,
        {
          doctor_name: clip(doc?.full_name || 'Doctor'),
          patient_name: clip(vars.patient_name),
          serial: clip(vars.serial, 10),
          date: clip(vars.date, 20),
          next_visit: clip(vars.next_visit, 40),
          chamber: clip(vars.chamber, 80),
          rx_id: rxId,
          rx_link: rxId ? `${PUBLIC_BASE_URL}/?rx=${rxId}` : PUBLIC_BASE_URL
        }
      );

      const enc = encodeURIComponent;
      const url = row.api_url
        .replace(/\{api_key\}/g, enc(row.api_key))
        .replace(/\{sender\}/g, enc(row.sender_id || ''))
        .replace(/\{number\}/g, enc(number))
        .replace(/\{number_88\}/g, enc('88' + number))
        .replace(/\{message\}/g, enc(message));

      const u = new URL(url);
      if (u.protocol !== 'https:' || isBlockedHost(u.hostname)) return res.json({ ok: false, skipped: 'blocked-url' });

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      let resp;
      try {
        if ((row.api_method || 'GET') === 'POST') {
          const body = u.search.replace(/^\?/, '');
          u.search = '';
          resp = await fetch(u.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
            signal: ctrl.signal,
            redirect: 'error'
          });
        } else {
          resp = await fetch(u.toString(), { method: 'GET', signal: ctrl.signal, redirect: 'error' });
        }
      } finally {
        clearTimeout(timer);
      }
      const text = (await resp.text()).slice(0, 200).split(row.api_key).join('***');
      res.json({ ok: resp.ok, status: resp.status, response: text });
    } catch (e) {
      console.error('[SMS send error]', e?.message || e);
      res.status(500).json({ ok: false, error: 'SMS send failed' });
    }
  });
}
