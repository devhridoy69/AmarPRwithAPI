import crypto from 'node:crypto';
import { FailureLockout } from './security.js';
import { getTokenClaims, isEnforceMode, verifyPasswordAsync } from './auth.js';
import { loadTeamMembers, expandPermissions } from './team.js';

// ------------------------------------------------------------------
// Doctor SMS settings + permanent public booking codes + follow-up SMS.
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
    'সম্মানিত {patient_name}, ডাঃ {doctor_name}-এর চেম্বারে আপনার ফলো-আপ ভিজিটের তারিখ: {followup_date}। প্রেসক্রিপশন: {rx_link}'
};

const cleanPhone = (p = '') => String(p || '').trim().replace(/\s+/g, '');

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
function bnDigitsToEn(str = '') {
  return String(str || '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

function formatDateDdMmYyyy(isoDateStr) {
  const m = String(isoDateStr || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDateStr || '');
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function computeFollowUpDueDate(baseDateStr, nextVisitText) {
  const nvRaw = String(nextVisitText || '').trim();
  if (!nvRaw) return null;

  const nv = bnDigitsToEn(nvRaw);

  const isoMatch = nv.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const mo = Number(isoMatch[2]);
    const da = Number(isoMatch[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }
  }

  const dmyMatch = nv.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const da = Number(dmyMatch[1]);
    const mo = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }
  }

  const relMatch = nv
    .toLowerCase()
    .match(/(\d+)\s*(day|days|দিন|রোয|week|weeks|সপ্তাহ|month|months|মাস|year|years|বছর)/);
  if (!relMatch) return null;

  const amount = parseInt(relMatch[1], 10);
  const unit = relMatch[2];
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const baseMatch = String(baseDateStr || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!baseMatch) return null;

  const d = new Date(Date.UTC(Number(baseMatch[1]), Number(baseMatch[2]) - 1, Number(baseMatch[3])));
  if (Number.isNaN(d.getTime())) return null;

  if (/^(year|years|বছর)$/.test(unit)) {
    d.setUTCFullYear(d.getUTCFullYear() + amount);
  } else if (/^(month|months|মাস)$/.test(unit)) {
    d.setUTCMonth(d.getUTCMonth() + amount);
  } else if (/^(week|weeks|সপ্তাহ)$/.test(unit)) {
    d.setUTCDate(d.getUTCDate() + amount * 7);
  } else {
    d.setUTCDate(d.getUTCDate() + amount);
  }

  return d.toISOString().slice(0, 10);
}

function resolveRecordFollowUpDueDate(rec) {
  const baseDate = String(rec?.patient?.date || rec?.date || '').slice(0, 10);
  const nv = rec?.nextVisit || rec?.next_visit;
  const computed = computeFollowUpDueDate(baseDate, nv);
  if (computed) return computed;

  const stored = String(rec?.followUpDate || '').slice(0, 10);
  if (stored && stored !== baseDate && /^\d{4}-\d{2}-\d{2}$/.test(stored)) {
    return stored;
  }
  return null;
}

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

// Simple in-memory rate limits & sent-key fallback (per serverless instance)
const hits = new Map();
// Sent follow-up keys with timestamps: pruned after 7 days and hard-capped
// so a long-lived standalone/cPanel process cannot grow this without bound
// (the durable record is sent_followup_keys in the database row).
const memSentFollowups = new Map(); // key -> sentAt ms
const MEM_SENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MEM_SENT_MAX = 5000;

function rememberSentFollowup(key, now = Date.now()) {
  memSentFollowups.set(key, now);
  if (memSentFollowups.size > MEM_SENT_MAX) {
    for (const [k, at] of memSentFollowups) {
      if (now - at >= MEM_SENT_TTL_MS) memSentFollowups.delete(k);
    }
    while (memSentFollowups.size > MEM_SENT_MAX) {
      memSentFollowups.delete(memSentFollowups.keys().next().value);
    }
  }
}

function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const entry = hits.get(key);
  const arr = (entry?.times || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    hits.set(key, { times: arr, windowMs });
    return true;
  }
  arr.push(now);
  hits.set(key, { times: arr, windowMs });
  if (hits.size > 10000) {
    for (const [k, v] of hits) {
      if (v.times.every((t) => now - t >= v.windowMs)) hits.delete(k);
    }
    while (hits.size > 10000) hits.delete(hits.keys().next().value);
  }
  return false;
}

function fillTemplate(tpl, vars) {
  return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
}

const clip = (v, n = 60) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);

async function dispatchGatewaySms(row, number, message) {
  const enc = encodeURIComponent;
  const url = row.api_url
    .replace(/\{api_key\}/g, enc(row.api_key))
    .replace(/\{sender\}/g, enc(row.sender_id || ''))
    .replace(/\{number\}/g, enc(number))
    .replace(/\{number_88\}/g, enc('88' + number))
    .replace(/\{message\}/g, enc(message));

  const u = new URL(url);
  if (u.protocol !== 'https:' || isBlockedHost(u.hostname)) {
    return { ok: false, skipped: 'blocked-url', status: 0, text: '' };
  }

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
  return { ok: resp.ok, status: resp.status, text };
}

async function markSentFollowupKeys(db, phone, existingMap, newKeys) {
  if (!newKeys || newKeys.length === 0) return existingMap || {};
  const nowIso = new Date().toISOString();
  const cutoff = Date.now() - 120 * 24 * 60 * 60 * 1000;
  const merged = {};

  for (const [k, ts] of Object.entries(existingMap || {})) {
    const t = Date.parse(ts);
    if (!Number.isFinite(t) || t >= cutoff) {
      merged[k] = ts;
    }
  }
  for (const k of newKeys) {
    merged[k] = nowIso;
    rememberSentFollowup(`${phone}::${k}`);
  }

  try {
    await db
      .from(TABLE)
      .update({ sent_followup_keys: merged, updated_at: nowIso })
      .eq('doctor_phone', phone);
  } catch (e) {
    console.warn('[markSentFollowupKeys warning]:', e?.message || e);
  }
  return merged;
}

export async function runAutoFollowupDispatch(getDb, filterDoctorPhone = null) {
  try {
    const db = getDb();
    const nowBd = new Date(Date.now() + 6 * 3600 * 1000);
    const bdDate = nowBd.toISOString().slice(0, 10);
    const bdTomorrow = new Date(nowBd.getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
    const bdHour = nowBd.getUTCHours();

    let query = db.from(TABLE).select('*').eq('sms_followup_enabled', true);
    if (filterDoctorPhone) {
      const clean = cleanPhone(filterDoctorPhone);
      if (!clean) return { checked: 0, sent: 0 };
      query = query.eq('doctor_phone', clean);
    }

    const { data: rows, error } = await query;
    if (error || !Array.isArray(rows) || rows.length === 0) {
      return { checked: 0, sent: 0 };
    }

    let totalSent = 0;

    for (const row of rows) {
      if (!row?.api_url || !row?.api_key) continue;
      const sendHour = Number.isFinite(Number(row.followup_send_hour))
        ? Number(row.followup_send_hour)
        : 8;
      if (bdHour < sendHour) continue;

      const phone = cleanPhone(row.doctor_phone);
      if (!phone) continue;

      const { data: doc } = await db
        .from('doctor_users')
        .select('full_name')
        .eq('phone', phone)
        .maybeSingle();

      const { data: rxRows, error: rxErr } = await db
        .from('prescriptions')
        .select('id,date,next_visit,full_data')
        .eq('full_data->>doctorPhone', phone)
        .not('next_visit', 'is', null)
        .neq('next_visit', '')
        .order('date', { ascending: false })
        .limit(500);

      if (rxErr || !Array.isArray(rxRows) || rxRows.length === 0) continue;

      const existingMap = row.sent_followup_keys || {};
      const newKeys = [];

      for (const r of rxRows) {
        const fd = r.full_data || {};
        if (fd.isFollowUpDone) continue;

        const rec = {
          ...fd,
          id: r.id,
          date: r.date || fd.date || '',
          nextVisit: r.next_visit || fd.nextVisit || ''
        };
        const dueDate = resolveRecordFollowUpDueDate(rec);
        if (dueDate !== bdTomorrow) continue;

        const key = `${r.id}:${dueDate}`;
        if (existingMap[key] || memSentFollowups.has(`${phone}::${key}`)) continue;

        const patientPhone = fd.patient?.phone || '';
        const number = normalizeBdNumber(patientPhone);
        if (!number) continue;

        const rxId = clip(fd.patient?.rxId || fd.rxId || '', 40).replace(/[^A-Za-z0-9-]/g, '');
        const message = fillTemplate(row.followup_template || DEFAULT_TEMPLATES.followup, {
          doctor_name: clip(doc?.full_name || fd.doctor?.name || 'Doctor'),
          patient_name: clip(fd.patient?.name || ''),
          serial: '',
          followup_date: formatDateDdMmYyyy(dueDate),
          date: formatDateDdMmYyyy(dueDate),
          next_visit: clip(rec.nextVisit, 40),
          chamber: clip(fd.doctor?.chamberName || '', 80),
          rx_id: rxId,
          rx_link: rxId ? `${PUBLIC_BASE_URL}/?rx=${rxId}` : PUBLIC_BASE_URL
        });

        try {
          rememberSentFollowup(`${phone}::${key}`);
          const result = await dispatchGatewaySms(row, number, message);
          if (result.ok) {
            newKeys.push(key);
            totalSent++;
          }
        } catch (err) {
          console.error('[Auto follow-up SMS error]', err?.message || err);
        }
      }

      if (newKeys.length > 0) {
        await markSentFollowupKeys(db, phone, existingMap, newKeys);
      }
    }

    return { checked: rows.length, sent: totalSent, bdDate, bdHour };
  } catch (err) {
    console.error('[runAutoFollowupDispatch error]', err?.message || err);
    return { checked: 0, sent: 0, error: err?.message || 'error' };
  }
}

export function registerSmsRoutes(app, getDb) {
  // Failed password attempts on SMS settings lock the phone+IP pair for
  // 15 minutes (in-memory per instance). Stops unlimited password guessing
  // against /api/sms/settings/* — a guessed password could otherwise
  // replace the doctor's SMS gateway URL/API key.
  const settingsLockout = new FailureLockout({ maxFailures: 5, lockMs: 15 * 60 * 1000 });

  async function authDoctor(phone, password) {
    const p = cleanPhone(phone);
    if (!p || !password) return null;
    const { data, error } = await getDb()
      .from('doctor_users')
      .select('*')
      .eq('phone', p)
      .maybeSingle();
    if (error || !data || !(await verifyPasswordAsync(password, data.password_hash ?? data.password)).ok) return null;
    return data;
  }

  // authDoctor + lockout. Returns { doc } | { locked: true } | { doc: null }
  async function authDoctorGuarded(req) {
    const key = `${cleanPhone(req.body?.phone)}:${req.ip}`;
    if (settingsLockout.isLocked(key)) return { locked: true };
    const doc = await authDoctor(req.body?.phone, req.body?.password);
    if (!doc) {
      settingsLockout.recordFailure(key);
      return { doc: null, locked: settingsLockout.isLocked(key) };
    }
    settingsLockout.recordSuccess(key);
    return { doc };
  }


  // Phase B: token (doctor/assistant for own phone, or admin) authorizes SMS
  // endpoints. In dual-mode legacy flows still work; with AUTH_ENFORCE=1 a
  // matching token is required (appointment SMS from the public booking
  // page stays public + rate-limited, or patient booking would break).
  // Granular SMS permission per endpoint: sms.view_settings /
  // sms.edit_settings / sms.send. Team member is re-checked against the
  // account row so disabling / permission changes apply immediately.
  async function smsTokenOk(req, phone, permission = 'sms.send') {
    const claims = getTokenClaims(req);
    if (!claims) return false;
    if (claims.role === 'admin') return true;
    if (claims.role === 'team') {
      try {
        const members = await loadTeamMembers(getDb());
        const member = members.find((m) => m.id === claims.sub);
        if (!member || member.active === false) return false;
        return expandPermissions(member.permissions).includes(permission);
      } catch {
        return false;
      }
    }
    return cleanPhone(claims.phone) === cleanPhone(phone);
  }
  async function smsEnforceBlock(req, res, phone, permission = 'sms.send') {
    if (isEnforceMode() && !(await smsTokenOk(req, phone, permission))) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return true;
    }
    return false;
  }

  async function ensureRow(phone, fullName) {
    const db = getDb();
    const { data: existing } = await db.from(TABLE).select('*').eq('doctor_phone', phone).maybeSingle();
    if (existing?.public_code) return existing;

    const slug = slugFromName(fullName);
    for (let i = 0; i < 8; i++) {
      const code = `${slug}-${crypto.randomInt(100000, 1000000)}`;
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
      if (await smsEnforceBlock(req, res, phone, 'sms.edit_settings')) return;
      if (rateLimited(`code:${req.ip}`, 20, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests' });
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
      if (rateLimited(`resolve:${req.ip}`, 60, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests' });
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
      if (await smsTokenOk(req, req.body?.phone, 'sms.view_settings')) {
        const { data: tokenDoc } = await getDb().from('doctor_users').select('*').eq('phone', cleanPhone(req.body?.phone)).maybeSingle();
        if (tokenDoc) req._tokenDoc = tokenDoc;
      } else if (isEnforceMode()) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const { doc, locked } = req._tokenDoc ? { doc: req._tokenDoc, locked: false } : await authDoctorGuarded(req);
      if (locked) return res.status(429).json({ error: 'Too many failed attempts. Try again after 15 minutes.' });
      if (!doc) return res.status(401).json({ error: 'Unauthorized' });
      const row = await ensureRow(doc.phone, doc.full_name);
      res.json({
        publicCode: row.public_code,
        settings: {
          smsPrescriptionEnabled: !!row.sms_prescription_enabled,
          smsAppointmentEnabled: !!row.sms_appointment_enabled,
          smsFollowupEnabled: !!row.sms_followup_enabled,
          followupSendHour: Number.isFinite(Number(row.followup_send_hour)) ? Number(row.followup_send_hour) : 8,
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
      if (await smsTokenOk(req, req.body?.phone, 'sms.edit_settings')) {
        const { data: tokenDoc } = await getDb().from('doctor_users').select('*').eq('phone', cleanPhone(req.body?.phone)).maybeSingle();
        if (tokenDoc) req._tokenDoc = tokenDoc;
      } else if (isEnforceMode()) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const { doc, locked } = req._tokenDoc ? { doc: req._tokenDoc, locked: false } : await authDoctorGuarded(req);
      if (locked) return res.status(429).json({ error: 'Too many failed attempts. Try again after 15 minutes.' });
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

      const rawHour = Number(s.followupSendHour ?? 8);
      const sendHour = Number.isFinite(rawHour) ? Math.min(23, Math.max(0, Math.floor(rawHour))) : 8;

      const update = {
        sms_prescription_enabled: !!s.smsPrescriptionEnabled,
        sms_appointment_enabled: !!s.smsAppointmentEnabled,
        sms_followup_enabled: !!s.smsFollowupEnabled,
        followup_send_hour: sendHour,
        api_url: apiUrl,
        api_method: String(s.apiMethod).toUpperCase() === 'POST' ? 'POST' : 'GET',
        sender_id: clip(s.sender, 40),
        prescription_template: clip(s.prescriptionTemplate, 500) || DEFAULT_TEMPLATES.prescription,
        appointment_template: clip(s.appointmentTemplate, 500) || DEFAULT_TEMPLATES.appointment,
        followup_template: clip(s.followupTemplate, 500) || DEFAULT_TEMPLATES.followup,
        updated_at: new Date().toISOString()
      };
      if (typeof s.apiKey === 'string' && s.apiKey.trim()) update.api_key = s.apiKey.trim();

      const db = getDb();
      let { error } = await db.from(TABLE).update(update).eq('doctor_phone', doc.phone);
      if (error && /followup_send_hour/i.test(error.message || '')) {
        const { followup_send_hour, ...fallbackUpdate } = update;
        const retry = await db.from(TABLE).update(fallbackUpdate).eq('doctor_phone', doc.phone);
        error = retry.error;
      }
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
      if (type !== 'appointment' && await smsEnforceBlock(req, res, phone, 'sms.send')) return;
      if (rateLimited(`to:${phone}:${number}:${type}`, 2, 60 * 60 * 1000) ||
          rateLimited(`doc:${phone}`, 300, 24 * 60 * 60 * 1000) ||
          rateLimited(`ip:${req.ip}`, 30, 60 * 60 * 1000)) {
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
      const formattedDate = formatDateDdMmYyyy(vars.date) || clip(vars.date, 20);
      const message = fillTemplate(
        templateText,
        {
          doctor_name: clip(doc?.full_name || 'Doctor'),
          patient_name: clip(vars.patient_name),
          serial: clip(vars.serial, 10),
          followup_date: formattedDate,
          date: formattedDate,
          next_visit: clip(vars.next_visit, 40),
          chamber: clip(vars.chamber, 80),
          rx_id: rxId,
          rx_link: rxId ? `${PUBLIC_BASE_URL}/?rx=${rxId}` : PUBLIC_BASE_URL
        }
      );

      const result = await dispatchGatewaySms(row, number, message);
      if (result.skipped) return res.json({ ok: false, skipped: result.skipped });
      res.json({ ok: result.ok, status: result.status, response: result.text });
    } catch (e) {
      console.error('[SMS send error]', e?.message || e);
      res.status(500).json({ ok: false, error: 'SMS send failed' });
    }
  });

  // Return SMS configuration status and already-sent follow-up keys for Dashboard / Assistant UI
  app.post('/api/sms/followup/status', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.doctorPhone);
      if (!phone) return res.status(400).json({ error: 'doctorPhone required' });
      if (await smsEnforceBlock(req, res, phone, 'sms.view_settings')) return;
      if (rateLimited(`status:${req.ip}`, 120, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests' });
      const { data: row } = await getDb().from(TABLE).select('*').eq('doctor_phone', phone).maybeSingle();
      const sentMap = row?.sent_followup_keys || {};
      const memPrefix = `${phone}::`;
      const keysSet = new Set(Object.keys(sentMap));
      for (const mk of memSentFollowups.keys()) {
        if (mk.startsWith(memPrefix)) keysSet.add(mk.slice(memPrefix.length));
      }
      res.json({
        configured: Boolean(row?.api_url && row?.api_key),
        autoEnabled: !!row?.sms_followup_enabled,
        sendHour: Number.isFinite(Number(row?.followup_send_hour)) ? Number(row.followup_send_hour) : 8,
        sentKeys: Array.from(keysSet)
      });
    } catch (e) {
      res.status(500).json({ error: e.message || 'Server error' });
    }
  });

  // Manual bulk follow-up SMS dispatch (works even when auto-send toggle is OFF)
  app.post('/api/sms/followup/send-bulk', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.doctorPhone);
      const doctorUserId = String(req.body?.doctorUserId || '').trim();
      const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];

      if (phone && await smsEnforceBlock(req, res, phone, 'sms.send')) return;
      if (!phone || items.length === 0) {
        return res.status(400).json({ ok: false, error: 'অনুগ্রহ করে অন্তত একজন রোগী সিলেক্ট করুন।' });
      }
      if (rateLimited(`bulk:${req.ip}`, 30, 60 * 60 * 1000) ||
          rateLimited(`bulk-doc:${phone}`, 20, 60 * 60 * 1000) ||
          rateLimited(`doc:${phone}`, 400, 24 * 60 * 60 * 1000)) {
        return res.status(429).json({ ok: false, error: 'অতিরিক্ত SMS অনুরোধ। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      }

      const db = getDb();
      const [{ data: row }, { data: doc }] = await Promise.all([
        db.from(TABLE).select('*').eq('doctor_phone', phone).maybeSingle(),
        db.from('doctor_users').select('id,full_name').eq('phone', phone).maybeSingle()
      ]);

      if (!row?.api_url || !row?.api_key) {
        return res.status(400).json({
          ok: false,
          error: 'SMS API সেটআপ করা নেই। Doctor Dashboard → SMS Setup থেকে API URL ও API Key সেভ করুন।'
        });
      }

      const ids = items.map((i) => String(i?.id || '').trim()).filter(Boolean);
      const rxById = new Map();
      if (ids.length > 0) {
        const { data: rxRows } = await db
          .from('prescriptions')
          .select('id,date,next_visit,full_data')
          .in('id', ids)
          .eq('full_data->>doctorPhone', phone);
        if (Array.isArray(rxRows)) {
          for (const r of rxRows) rxById.set(String(r.id), r);
        }
      }

      const isAuthedDoctor = Boolean(doctorUserId && doc?.id && safeEqual(doc.id, doctorUserId));
      const newKeys = [];
      let sent = 0;
      let failed = 0;
      let skipped = 0;

      for (const item of items) {
        const id = String(item?.id || '').trim();
        const dbRx = id ? rxById.get(id) : null;

        if (!dbRx && !isAuthedDoctor) {
          skipped++;
          continue;
        }

        const fd = dbRx?.full_data || {};
        // Recipient comes from the stored prescription only. A caller-
        // supplied phone is honoured solely for an authenticated doctor
        // sending to a patient with no stored record.
        const rawPhone = dbRx ? (fd.patient?.phone || '') : (item?.phone || '');
        const number = normalizeBdNumber(rawPhone);
        if (!number) {
          skipped++;
          continue;
        }

        const resolvedDue = dbRx
          ? resolveRecordFollowUpDueDate({
              ...fd,
              id: dbRx.id,
              date: dbRx.date || fd.date || '',
              nextVisit: dbRx.next_visit || fd.nextVisit || ''
            }) || String(item?.dueDate || '')
          : String(item?.dueDate || '');

        const rxId = clip(fd.patient?.rxId || item?.rxId || '', 40).replace(/[^A-Za-z0-9-]/g, '');
        const patientName = clip(fd.patient?.name || item?.patientName || '');
        const nextVisitText = clip(dbRx?.next_visit || fd.nextVisit || item?.nextVisit || '', 40);
        const chamberName = clip(fd.doctor?.chamberName || item?.chamber || '', 80);
        const formattedFollowupDate = formatDateDdMmYyyy(resolvedDue) || nextVisitText;

        const message = fillTemplate(row.followup_template || DEFAULT_TEMPLATES.followup, {
          doctor_name: clip(doc?.full_name || fd.doctor?.name || 'Doctor'),
          patient_name: patientName,
          serial: '',
          followup_date: formattedFollowupDate,
          date: formattedFollowupDate,
          next_visit: nextVisitText,
          chamber: chamberName,
          rx_id: rxId,
          rx_link: rxId ? `${PUBLIC_BASE_URL}/?rx=${rxId}` : PUBLIC_BASE_URL
        });

        try {
          const result = await dispatchGatewaySms(row, number, message);
          if (result.ok) {
            sent++;
            if (id) newKeys.push(`${id}:${resolvedDue || 'manual'}`);
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      }

      const updatedMap = await markSentFollowupKeys(db, phone, row.sent_followup_keys || {}, newKeys);
      res.json({
        ok: true,
        sent,
        failed,
        skipped,
        sentKeys: Object.keys(updatedMap || {})
      });
    } catch (e) {
      console.error('[Bulk follow-up SMS error]', e?.message || e);
      res.status(500).json({ ok: false, error: e.message || 'SMS send failed' });
    }
  });

  // Triggered by Vercel Cron daily or external cron
  const handleCron = async (req, res) => {
    try {
      const secret = process.env.CRON_SECRET;
      if (secret) {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        if (!safeEqual(token, secret)) {
          return res.status(401).json({ ok: false, error: 'Unauthorized' });
        }
      }
      const summary = await runAutoFollowupDispatch(getDb);
      res.json({ ok: true, ...summary });
    } catch (e) {
      res.status(500).json({ ok: false, error: e?.message || 'Cron error' });
    }
  };
  app.get('/api/cron/followup-sms', handleCron);
  app.post('/api/cron/followup-sms', handleCron);

  // Client heartbeat to check & dispatch due auto follow-up SMS for the active doctor
  app.post('/api/sms/followup/auto-check', async (req, res) => {
    try {
      const phone = cleanPhone(req.body?.doctorPhone);
      if (!phone) return res.json({ ok: false, skipped: 'no-phone' });
      if (await smsEnforceBlock(req, res, phone, 'sms.send')) return;
      if (rateLimited(`autocheck:${phone}`, 20, 60 * 60 * 1000) ||
          rateLimited(`autocheck-ip:${req.ip}`, 60, 60 * 60 * 1000)) {
        return res.json({ ok: true, throttled: true });
      }
      const summary = await runAutoFollowupDispatch(getDb, phone);
      res.json({ ok: true, ...summary });
    } catch (e) {
      res.status(500).json({ ok: false, error: e?.message || 'Auto-check error' });
    }
  });
}
