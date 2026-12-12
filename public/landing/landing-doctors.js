/* Amar Prescription — landing page "Our Doctors", managed from the Admin Panel.
 *
 * The admin adds/removes landing-page doctors in the Admin Panel; the list is
 * stored in Supabase as the shared row `sys_landing_doctors` in the
 * `prescriptions` table (full_data = { doctors: [...] }), exactly like the
 * plans config / app updates. This script fetches that row through the
 * existing POST /api/db/query gateway (no Supabase keys in the browser) and
 * re-renders BOTH the Our Doctors section and the hero booking card
 * ("Find your doctor & book your serial in one click") with it, so an
 * admin add/remove shows up on the landing page without a code edit.
 * (The hero used to be frozen demo data: its rows were baked into the
 * page and this script only patched the time/link on rows whose name
 * matched, so admin-added doctors never appeared there and admin-removed
 * doctors stayed. renderHeroDoctors below fixes that by re-rendering the
 * hero rows from the managed list. NOTE: the page's own booking script
 * is wrapped in an IIFE, so its BOOK / bookDocs / bookSel /
 * renderBooking are NOT window properties — assigning window.BOOK does
 * nothing the page reads. This script therefore runs its OWN hero
 * booking controller (applyHeroBooking) for managed rows: selection,
 * specialty chips, search, next-Friday summary and the Book Serial
 * button. The page's own handlers were bound to the baked-in rows/chips
 * only, so they die with those rows; the only surviving competitor is
 * the page's search-input handler and its language-switch render, both
 * of which this script neutralises/re-asserts after (see
 * bindHeroSearch and the MutationObserver below). When no cloud row
 * exists the hero is never re-rendered and the page's own booking logic
 * runs untouched.)
 *
 * Fallbacks: if the fetch fails or the row is missing, the doctors baked
 * into the page (the original three) stay untouched. A row that exists
 * with an empty list is a real admin choice (all doctors removed), so
 * both sections render empty.
 *
 * First paint: the page starts with <html class="ld-loading"> (inline
 * head script, before first paint), which hides the baked-in demo
 * doctors and shows neutral skeleton rows instead — so the demo
 * doctors never flash on first load. The class is removed exactly
 * once, when the first fetch settles (settleDoctorsLoading below):
 * on success the managed list is rendered; on failure or a missing
 * row the baked-in doctors are revealed as the seed fallback. (An 8s
 * safety timeout in the head script removes the class if this script
 * never runs, so the page can never get stuck empty.)
 * Photos: a managed doctor with a photoUrl uses it; otherwise the photo the
 * page already has for that doctor (matched by name) is kept, and a new
 * doctor without a photo gets an initials tile.
 *
 * Categories: the same cloud row also carries `categories` (the built-in
 * three plus any custom categories added in the Admin Panel). This script
 * rebuilds the category select and filter buttons from that list — but
 * ONLY for categories that actually have at least one managed doctor.
 * A category with no doctor (e.g. Skin or Surgery when the only added
 * doctor is a Child Specialist) must not show as a chip at all; "All
 * Doctors" always shows. If the row has no categories, the baked-in
 * select/buttons stay untouched.
 *
 * Appointment links: a doctor may have an `appointmentLink` (set in the
 * Admin Panel when the doctor is added/edited) pointing at the doctor's
 * main appointment tab. Book (hero Book Serial + profile Book
 * Appointment) opens that link when it is set; otherwise it builds the
 * doctor's appointment portal URL from the doctor's phone
 * (/login?book=<phone> — the booking view the app accepts) and opens
 * that. Only when the doctor has neither a link nor a phone does Book
 * fall back to the WhatsApp serial flow.
 *
 * Doctor profile pages: clicking a doctor's NAME in the hero booking
 * card opens that doctor's public profile page
 * (/doctor/<name>-<shortid>, new tab)
 * — photo, degrees, specialty, chamber name/address, bio, chamber days
 * + sessions, fee, and a Book Appointment button. The profile page reads
 * the same cloud row. In the Our Doctors cards, the NAME and the
 * calendar/plus icon instead open the doctor's appointment portal
 * (saved appointment link, else /login?book=<phone>, else WhatsApp) —
 * see cardBookingHref below. The hero name is a profile link even for
 * the baked-in doctors (before any admin save), via the SEED_DOCTORS
 * ids below.
 *
 * Language: the page switches EN / বাংলা by setting <html lang>. This
 * script watches that attribute and re-applies the right language to the
 * dynamically rendered cards and category labels. It also re-binds the
 * category filter, because the page's own filter code captured the original
 * cards at load time.
 */
(function () {
  'use strict';

  var BN_DIGITS = { '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪', '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯' };
  function toBnDigits(s) {
    return String(s).replace(/[0-9]/g, function (d) { return BN_DIGITS[d] || d; });
  }
  function esc(s) { return String(s == null ? '' : s); }

  var ICON_SPEC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v6a4 4 0 0 0 8 0V3"/><circle cx="6" cy="3" r="1.4"/><circle cx="14" cy="3" r="1.4"/><path d="M10 13v2.5a5.5 5.5 0 0 0 5.5 5.5h.7"/><circle cx="19" cy="18" r="2.6"/></svg>';
  var ICON_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>';
  var ICON_FEE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5h.01M18 14.5h.01"/></svg>';
  var ICON_BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4M12 13.5v5M9.5 16h5"/></svg>';

  var currentDoctors = null; // last rendered managed list
  var currentCategories = null; // last rendered managed category list
  var currentFilter = 'all';
  var heroPhotosByName = null; // baked-in hero photos, captured by name before the first hero re-render
  var heroRendered = false; // true once the hero card has been re-rendered from a managed list
  // Hero booking controller state (managed rows only — see header note).
  var heroSel = null; // _bookId of the selected hero row
  var heroCat = 'all'; // selected specialty chip in the hero
  var heroQuery = ''; // hero search box text, lower-cased
  var heroSearchBound = false; // search input re-bound once (clone drops the page's handler)

  // ---- First-paint loading state (no flash of demo doctors) ----
  // index.html starts with <html class="ld-loading"> (inline head
  // script, before first paint): baked-in demo doctors are hidden and
  // neutral skeleton rows show instead. This is removed exactly once,
  // when the FIRST managed-list fetch settles — success (render the
  // managed list), no cloud row, or failure (reveal the baked-in
  // doctors as the seed fallback). Later re-fetches (admin change
  // events) never re-hide anything: the list is already on screen.
  var doctorsSettled = false;
  function removeSkeletons() {
    Array.prototype.forEach.call(document.querySelectorAll('.ld-skeleton'), function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
  }
  function settleDoctorsLoading() {
    if (doctorsSettled) return;
    doctorsSettled = true;
    document.documentElement.classList.remove('ld-loading');
    removeSkeletons();
    var bookList = document.getElementById('bookList');
    if (bookList) bookList.removeAttribute('aria-busy');
    var doctorList = document.getElementById('doctorList');
    if (doctorList) doctorList.removeAttribute('aria-busy');
  }

  function isBn() {
    return document.documentElement.getAttribute('lang') === 'bn' ||
      document.body.classList.contains('lang-bn');
  }

  // Dynamic "serial open" badge above the hero booking card: shows the
  // next day a managed doctor actually sits (today when someone sits
  // today), instead of a frozen "Friday". Falls back to today's day
  // name until the managed list loads / when no session data exists.
  // The span keeps its data-i18n attribute, so the page language switch
  // overwrites it — the MutationObserver below re-asserts this text
  // after every switch.
  function updateSerialBadge() {
    var el = document.querySelector('.book-badge.b1 span[data-i18n="book_badge1"]') ||
      document.querySelector('.book-badge.b1 span:not(.tick)');
    if (!el) return;
    var JS_DAY = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
    var sitting = {};
    if (Array.isArray(currentDoctors)) {
      currentDoctors.forEach(function (d) {
        (d.chamberSessions || []).forEach(function (s) {
          if (JS_DAY[s.day] != null) sitting[JS_DAY[s.day]] = true;
        });
      });
    }
    var today = new Date().getDay();
    var target = today;
    if (Object.keys(sitting).length) {
      for (var i = 0; i < 7; i++) {
        if (sitting[(today + i) % 7]) { target = (today + i) % 7; break; }
      }
    }
    var day = null;
    WEEKDAYS.forEach(function (w) { if (JS_DAY[w.en] === target) day = w; });
    if (!day) return;
    el.textContent = isBn()
      ? day.bn + 'ের সিরিয়াল খোলা আছে'
      : day.en + ' serial open';
  }

  // Only http(s) links are ever opened. Anything else (javascript:, data:,
  // relative paths, typos) is treated as "no link" and falls back to WhatsApp.
  function sanitizeAppointmentLink(url) {
    var value = String(url || '').trim();
    if (!value) return '';
    if (!/^https?:\/\//i.test(value)) return '';
    return value;
  }

  function appointmentLinkOf(doc) {
    if (!doc) return '';
    return sanitizeAppointmentLink(doc.appointmentLink || doc.appointmentUrl);
  }

  // ---- Book target: appointment portal by default ----
  // Book goes to the doctor's appointment portal automatically:
  //  1. the doctor's saved appointmentLink when set (their main
  //     appointment tab), else
  //  2. a portal URL built from the doctor's phone —
  //     /login?book=<phone> (App.jsx reads ?book= / ?appointment= and
  //     smsClient resolveBookingParam accepts a digit phone directly),
  //     else
  //  3. no portal possible (no link, no phone) -> WhatsApp fallback.
  // The portal URL is built from the live origin so it works on any
  // deployment of the site.
  function portalUrlFor(doc) {
    if (!doc) return '';
    var phone = String(doc.appointment_phone || doc.phone || '').replace(/[^\d+]/g, '').trim();
    if (!phone || !/^\+?\d{6,}$/.test(phone)) return '';
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return '';
    return window.location.origin + '/login?book=' + encodeURIComponent(phone);
  }

  // { url, kind } — kind is 'link' (saved appointment link), 'portal'
  // (auto-built /login?book=<phone>) or 'whatsapp' (no link, no phone).
  function bookingTargetFor(doc) {
    var link = appointmentLinkOf(doc);
    if (link) return { url: link, kind: 'link' };
    var portal = portalUrlFor(doc);
    if (portal) return { url: portal, kind: 'portal' };
    return { url: '', kind: 'whatsapp' };
  }

  // Our Doctors cards: both the doctor's NAME and the calendar/plus icon
  // open the doctor's appointment portal — saved appointment link first,
  // else the auto-built /login?book=<phone> portal, else (no link, no
  // phone) a WhatsApp serial message, exactly like the hero Book button.
  function cardBookingHref(doc) {
    var target = bookingTargetFor(doc);
    if (target.url) return target.url;
    var name = doc && doc.name ? doc.name : '';
    var spec = doc ? (doc.specialty || '') : '';
    return 'https://wa.me/8801780960370?text=' + encodeURIComponent(
      'Hello, I want to book an appointment with ' + name + (spec ? ' (' + spec + ')' : '') + '.'
    );
  }

  // The note under the hero Book button: portal text when Book opens the
  // appointment portal, the original WhatsApp note otherwise. The page's
  // own i18n restores the WhatsApp note on every language switch, so
  // applyHeroBooking re-asserts this after every switch.
  var BOOK_NOTE_WA_EN = 'Opens WhatsApp to <a href="tel:+8801780960370">01780-960370</a> with your serial request ready — just press send.';
  var BOOK_NOTE_WA_BN = '<a href="tel:+8801780960370">01780-960370</a> নম্বরে হোয়াটসঅ্যাপ খুলবে, আপনার সিরিয়ালের অনুরোধ তৈরি থাকবে — শুধু সেন্ড চাপুন।';
  function setBookNote(portal, bn) {
    var note = document.querySelector('.book-note');
    if (!note) return;
    if (portal) {
      note.textContent = bn
        ? 'ডাক্তারের অ্যাপয়েন্টমেন্ট পোর্টালে যাবে — সেখানেই আপনার সিরিয়াল বুক করুন।'
        : 'Opens the doctor\u2019s appointment portal — book your serial there.';
    } else {
      note.innerHTML = bn ? BOOK_NOTE_WA_BN : BOOK_NOTE_WA_EN;
    }
  }

  // ---- Doctor profile pages (/doctor/<name>-<shortid>) ----
  // The three seed doctors' ids, so a name click opens their profile
  // even before the admin has saved anything (no cloud row yet).
  var SEED_DOCTORS = [
    { id: 'doc-sohag', name: 'Dr. Md. Shahjalal Sohag' },
    { id: 'doc-fatima', name: 'Dr. Fatima Wahida' },
    { id: 'doc-kallol', name: 'Dr. Kallol De' }
  ];
  // SEO-friendly profile slug: doctor name + small unique code, e.g.
  // /doctor/ahmedur-rahman-shuvo-8hntjw. The code is a deterministic
  // hash of the doctor's stable id — same doctor, same URL; same-name
  // doctors still differ. Old /doctor/<id> links redirect to the slug
  // on the profile page. IMPORTANT: duplicated in
  // src/data/landingDoctors.js and public/landing/doctor.html — keep
  // all three in sync.
  function doctorShortCode(id) {
    var h = 0x811c9dc5;
    var s = String(id == null ? '' : id);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36).padStart(6, '0').slice(-6);
  }
  function slugifyDoctorName(name) {
    return String(name || '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/^\s*(?:dr|doctor)\.?\s+/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
  function doctorProfileSlug(doc) {
    var d = doc || {};
    var code = doctorShortCode(d.id || d.name || 'doctor');
    var nameSlug = slugifyDoctorName(d.name);
    return (nameSlug || 'doctor') + '-' + code;
  }
  function profileUrlFor(doc) {
    if (!doc) return '/';
    return '/doctor/' + doctorProfileSlug(doc);
  }
  function doctorByIdOrName(key) {
    var k = String(key || '').trim().toLowerCase();
    if (!k) return null;
    var list = Array.isArray(currentDoctors) && currentDoctors.length ? currentDoctors : SEED_DOCTORS;
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (String(d.id || '').trim().toLowerCase() === k ||
          String(d.name || '').trim().toLowerCase() === k ||
          slugifyDoctorName(d.name) === k ||
          doctorProfileSlug(d) === k) return d;
    }
    return null;
  }
  // Bind name clicks. Hero booking-card names open the doctor's profile
  // page (/doctor/<name>-<shortid>); Our Doctors card names open the doctor's
  // appointment portal instead (same target as the calendar/plus icon).
  // Idempotent (guarded by _profileBound). Managed Our Doctors cards
  // already carry a real <a> (built by buildCard); baked-in cards have
  // a plain <h3>, whose click handler lives on the <h3> itself — that
  // survives the page's own language switch, which replaces the <h3>'s
  // innerHTML but not the element. Hero names are <b> inside a <button>
  // row: stopPropagation so a name click opens the profile without also
  // selecting the row.
  function bindProfileLinks() {
    Array.prototype.forEach.call(document.querySelectorAll('.book-doc'), function (row) {
      var nameEl = row.querySelector('.book-info b');
      if (!nameEl || nameEl._profileBound) return;
      // Managed rows carry their own record (_landingDoctor) — prefer
      // it over name lookup so two same-name doctors open their own
      // slug profile, not the first match's.
      var doc = row._landingDoctor || doctorByName(nameEl.textContent) || doctorByIdOrName(nameEl.textContent);
      if (!doc) return;
      nameEl._profileBound = true;
      nameEl.classList.add('book-name-link');
      nameEl.title = 'View doctor profile — opens in a new tab';
      row.setAttribute('data-profile-url', profileUrlFor(doc));
      nameEl.addEventListener('click', function (ev) {
        ev.stopPropagation();
        ev.preventDefault();
        var live = row._landingDoctor || doctorByName(nameEl.textContent) || doctorByIdOrName(nameEl.textContent);
        window.open(profileUrlFor(live || doc), '_blank', 'noopener');
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.doctor-card'), function (card) {
      var h3 = card.querySelector('h3');
      if (!h3 || h3._profileBound) return;
      if (h3.querySelector('a')) return; // managed card: buildCard already points name + icon at the portal
      var doc = doctorByName(h3.textContent) || doctorByIdOrName(h3.textContent);
      if (!doc) return;
      h3._profileBound = true;
      h3.classList.add('doctor-name-link');
      h3.title = 'Book an appointment — opens the doctor\u2019s appointment portal in a new tab';
      // Baked-in fallback card (no cloud row / fetch failed): its
      // calendar icon still points at tel: — point it at the same
      // booking target as the name.
      var book = card.querySelector('.doctor-book');
      if (book) {
        book.href = cardBookingHref(doc);
        book.target = '_blank';
        book.rel = 'noopener';
        book.setAttribute('aria-label', 'Book an appointment with ' + doc.name);
      }
      h3.addEventListener('click', function () {
        var live = doctorByName(h3.textContent) || doctorByIdOrName(h3.textContent);
        window.open(cardBookingHref(live || doc), '_blank', 'noopener');
      });
    });
  }

  // ---- Chamber sessions (a doctor may chamber twice in one day) ----
  // The cloud record may carry chamberSessions:
  //   [{ day: 'Friday', start: '10:00', end: '14:00' },
  //    { day: 'Friday', start: '18:00', end: '20:00' }]
  // When it does, the hours text is regenerated from the sessions so
  // both sessions always show. Old records without sessions keep their
  // saved hours text untouched.
  var WEEKDAYS = [
    { en: 'Saturday', bn: 'শনিবার' }, { en: 'Sunday', bn: 'রবিবার' },
    { en: 'Monday', bn: 'সোমবার' }, { en: 'Tuesday', bn: 'মঙ্গলবার' },
    { en: 'Wednesday', bn: 'বুধবার' }, { en: 'Thursday', bn: 'বৃহস্পতিবার' },
    { en: 'Friday', bn: 'শুক্রবার' }
  ];
  function bnPeriodForHour(h) {
    if (h >= 4 && h < 6) return 'ভোর';
    if (h >= 6 && h < 12) return 'সকাল';
    if (h >= 12 && h < 16) return 'দুপুর';
    if (h >= 16 && h < 18) return 'বিকাল';
    if (h >= 18 && h < 21) return 'সন্ধ্যা';
    return 'রাত';
  }
  function formatTimeEn(hhmm) {
    var p = String(hhmm || '').split(':');
    var h = Number(p[0]) || 0;
    var m = String(p[1] || '00');
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + m + ' ' + (h >= 12 ? 'PM' : 'AM');
  }
  function formatTimeBn(hhmm) {
    var p = String(hhmm || '').split(':');
    var h = Number(p[0]) || 0;
    var m = String(p[1] || '00');
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return bnPeriodForHour(h) + ' ' + toBnDigits(h12 + ':' + m);
  }
  function normalizeChamberSessions(list) {
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    list.forEach(function (s) {
      if (!s) return;
      var day = null;
      WEEKDAYS.forEach(function (w) { if (w.en.toLowerCase() === String(s.day || '').trim().toLowerCase()) day = w.en; });
      var ok = function (t) { return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(t || '')); };
      if (!day || !ok(s.start) || !ok(s.end)) return;
      var key = day + '|' + s.start + '|' + s.end;
      if (seen[key]) return;
      seen[key] = true;
      out.push({ day: day, start: s.start, end: s.end });
    });
    var order = {};
    WEEKDAYS.forEach(function (w, i) { order[w.en] = i; });
    out.sort(function (a, b) { return (order[a.day] - order[b.day]) || (a.start < b.start ? -1 : 1); });
    return out;
  }
  // "Friday · 10:00 AM – 2:00 PM, 6:00 PM – 8:00 PM" (+ Bangla version).
  // Days sharing the exact same sessions are grouped with ', '; days
  // with different sessions are separated with '; '.
  function formatSessionsToHoursText(sessions) {
    var list = normalizeChamberSessions(sessions);
    if (!list.length) return { en: '', bn: '' };
    var byDay = {};
    list.forEach(function (s) { (byDay[s.day] = byDay[s.day] || []).push(s); });
    var groups = WEEKDAYS.filter(function (w) { return byDay[w.en]; }).map(function (w) {
      return { day: w.en, sessions: byDay[w.en] };
    });
    var merged = [];
    groups.forEach(function (g) {
      var sig = g.sessions.map(function (s) { return s.start + '-' + s.end; }).join(',');
      var last = merged[merged.length - 1];
      if (last && last.sig === sig) last.days.push(g.day);
      else merged.push({ days: [g.day], sessions: g.sessions, sig: sig });
    });
    var en = merged.map(function (g) {
      return g.days.join(', ') + ' · ' + g.sessions.map(function (s) { return formatTimeEn(s.start) + ' – ' + formatTimeEn(s.end); }).join(', ');
    }).join('; ');
    var bn = merged.map(function (g) {
      var daysBn = g.days.map(function (d) {
        var w = null;
        WEEKDAYS.forEach(function (x) { if (x.en === d) w = x; });
        return w ? w.bn : d;
      }).join(', ');
      return daysBn + ' · ' + g.sessions.map(function (s) { return formatTimeBn(s.start) + ' – ' + formatTimeBn(s.end); }).join(', ');
    }).join('; ');
    return { en: en, bn: bn };
  }
  function stripDayPrefix(text) {
    var t = String(text || '');
    var i = t.indexOf('·');
    return (i >= 0 ? t.slice(i + 1) : t).trim();
  }

  // Diseases/conditions treated: stored as an array; tolerate a plain
  // comma/newline string from older/manual records.
  function normalizeTreatments(value) {
    var parts = Array.isArray(value) ? value : String(value == null ? '' : value).split(/[,\n;]+/);
    var seen = {}, out = [];
    parts.forEach(function (part) {
      String(part == null ? '' : part).split(/[,\n;]+/).forEach(function (piece) {
        var item = piece.trim().replace(/\s+/g, ' ').slice(0, 80);
        if (!item || seen[item.toLowerCase()]) return;
        seen[item.toLowerCase()] = true;
        if (out.length < 30) out.push(item);
      });
    });
    return out;
  }

  function initialsFor(name) {
    var parts = String(name || '').replace(/^Dr\.?\s*/i, '').split(/\s+/).filter(Boolean);
    var init = parts.slice(0, 2).map(function (p) { return p.charAt(0); }).join('').toUpperCase();
    return init || 'DR';
  }

  function buildCard(doc, existingPhotoSrc) {
    var card = document.createElement('article');
    card.className = 'doctor-card reveal';
    card.setAttribute('data-category', normalizeCategoryId(doc.category) || 'child');
    card.setAttribute('data-doctor-id', doc.id || '');

    var photo = document.createElement('div');
    photo.className = 'doctor-photo';
    if (doc.photoUrl) {
      var img = document.createElement('img');
      img.src = doc.photoUrl;
      img.alt = doc.name;
      img.width = 76;
      img.height = 92;
      img.loading = 'lazy';
      photo.appendChild(img);
    } else if (existingPhotoSrc) {
      var img2 = document.createElement('img');
      img2.src = existingPhotoSrc;
      img2.alt = doc.name;
      img2.width = 76;
      img2.height = 92;
      img2.loading = 'lazy';
      photo.appendChild(img2);
    } else {
      var tile = document.createElement('span');
      tile.className = 'doctor-initials';
      tile.textContent = initialsFor(doc.name);
      photo.appendChild(tile);
    }
    card.appendChild(photo);

    var info = document.createElement('div');
    info.className = 'doctor-info';

    var h3 = document.createElement('h3');
    // Doctor's name opens the doctor's appointment portal in a new tab
    // (saved appointment link, else the auto-built /login?book=<phone>
    // portal, else WhatsApp) — same target as the calendar/plus icon.
    // The profile page (/doctor/<name>-<shortid>) is still reached from the hero
    // booking card's name link.
    var nameA = document.createElement('a');
    nameA.className = 'doctor-name-link';
    nameA.href = cardBookingHref(doc);
    nameA.target = '_blank';
    nameA.rel = 'noopener';
    nameA.textContent = doc.name;
    h3.appendChild(nameA);
    info.appendChild(h3);

    if (doc.degrees) {
      var deg = document.createElement('p');
      deg.className = 'doctor-degrees';
      deg.textContent = doc.degrees;
      info.appendChild(deg);
    }

    var spec = document.createElement('p');
    spec.className = 'doctor-spec';
    spec.innerHTML = ICON_SPEC;
    var specSpan = document.createElement('span');
    specSpan.className = 'doctor-spec-text';
    spec.appendChild(specSpan);
    info.appendChild(spec);

    var meta = document.createElement('div');
    meta.className = 'doctor-meta';
    var timePill = document.createElement('span');
    timePill.className = 'meta-pill';
    timePill.innerHTML = ICON_CLOCK;
    var timeSpan = document.createElement('span');
    timeSpan.className = 'doctor-time-text';
    timePill.appendChild(timeSpan);
    meta.appendChild(timePill);
    var feePill = document.createElement('span');
    feePill.className = 'meta-pill fee';
    feePill.innerHTML = ICON_FEE;
    var feeSpan = document.createElement('span');
    feeSpan.className = 'doctor-fee-text';
    feePill.appendChild(feeSpan);
    meta.appendChild(feePill);
    info.appendChild(meta);

    card.appendChild(info);

    var book = document.createElement('a');
    book.className = 'doctor-book';
    book.href = cardBookingHref(doc);
    book.target = '_blank';
    book.rel = 'noopener';
    book.setAttribute('aria-label', 'Book an appointment with ' + doc.name);
    book.innerHTML = ICON_BOOK;
    card.appendChild(book);

    // Keep the managed record on the element so language switching can
    // re-apply EN / বাংলা text without another fetch.
    card._landingDoctor = doc;
    return card;
  }

  function applyDoctorLang() {
    var bn = isBn();
    Array.prototype.forEach.call(document.querySelectorAll('.doctor-card'), function (card) {
      var doc = card._landingDoctor;
      if (!doc) return; // baked-in card: the page's own i18n handles it
      var spec = card.querySelector('.doctor-spec-text');
      var time = card.querySelector('.doctor-time-text');
      var fee = card.querySelector('.doctor-fee-text');
      if (spec) spec.textContent = bn && doc.specialtyBn ? doc.specialtyBn : doc.specialty;
      if (time) time.textContent = bn && doc.hoursBn ? doc.hoursBn : doc.hours;
      if (fee) fee.textContent = bn ? ('ফি ৳' + toBnDigits(doc.fee)) : ('Fee ৳' + doc.fee);
    });
  }

  function categoryLabel(cat) {
    var bn = isBn();
    return bn && cat.labelBn ? cat.labelBn : cat.label;
  }

  // One canonical form for category ids everywhere (doctor records,
  // category list, chips, cards): lower-case slug. Admin records may
  // carry "Child", "child" or a custom label like "Heart Care" while
  // the category list carries "child" / "heart-care" — comparing those
  // raw strings made a specialty chip select nothing (every doctor
  // filtered out) even though the chip itself was clickable.
  function normalizeCategoryId(value) {
    return String(value == null ? '' : value).trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  // Only categories that actually have a doctor show as a filter chip /
  // select option. The cloud row carries every category ever created
  // (the built-ins plus any custom category added in the Admin Panel),
  // but Hridoy only wants the ones his added doctors belong to — an
  // empty category (no doctor in it) must not show. "All Doctors" is
  // not a category: it is always rendered separately by the callers.
  // A doctor whose category id is missing from the category list still
  // gets a chip, labelled with the id itself, so no doctor ever becomes
  // unfilterable. Returns [] when no doctor has any category.
  function usedCategories(categories, doctors) {
    var used = {};
    (Array.isArray(doctors) ? doctors : []).forEach(function (d) {
      var id = normalizeCategoryId(d && d.category);
      if (id) used[id] = true;
    });
    var out = [];
    (Array.isArray(categories) ? categories : []).forEach(function (cat) {
      if (!cat || !cat.id) return;
      var id = normalizeCategoryId(cat.id);
      if (id && used[id] && !out.some(function (c) { return c.id === id; })) {
        out.push({ id: id, label: cat.label, labelBn: cat.labelBn });
      }
    });
    Object.keys(used).forEach(function (id) {
      var known = false;
      out.forEach(function (c) { if (c.id === id) known = true; });
      if (!known) {
        var label = id.split('-').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
        out.push({ id: id, label: label, labelBn: label });
      }
    });
    return out;
  }

  // Rebuild the category select + filter buttons from the managed category
  // list (built-ins + custom categories from the Admin Panel). The baked-in
  // options/buttons are left alone until a managed list arrives, so the
  // page still works when the cloud row has no categories yet. Callers
  // pass only categories that have at least one doctor (see
  // usedCategories); an empty array is a real managed state (no category
  // has a doctor), so it renders "All Doctors" only instead of leaving
  // the baked-in chips. A non-array means "not known yet" — leave the
  // baked-in filter untouched.
  function renderCategoryFilter(categories) {
    if (!Array.isArray(categories)) return;
    currentCategories = categories;
    if (currentFilter !== 'all' && !categories.some(function (c) { return c.id === currentFilter; })) {
      currentFilter = 'all';
    }
    var bn = isBn();
    var allText = bn ? 'সব ডাক্তার' : 'All Doctors';
    var select = document.getElementById('doctorCategory');
    if (select) {
      while (select.firstChild) select.removeChild(select.firstChild);
      var allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = allText;
      select.appendChild(allOpt);
      categories.forEach(function (cat) {
        var opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = categoryLabel(cat);
        select.appendChild(opt);
      });
      select.value = currentFilter;
    }
    var group = document.querySelector('.doctor-filters');
    if (group) {
      while (group.firstChild) group.removeChild(group.firstChild);
      var makeBtn = function (value, text) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'doctor-filter' + (value === currentFilter ? ' active' : '');
        btn.setAttribute('data-filter', value);
        btn.setAttribute('aria-pressed', value === currentFilter ? 'true' : 'false');
        btn.textContent = text;
        btn.addEventListener('click', function () {
          currentFilter = value;
          renderDoctorFilter();
        });
        group.appendChild(btn);
      };
      makeBtn('all', allText);
      categories.forEach(function (cat) { makeBtn(cat.id, categoryLabel(cat)); });
    }
    renderDoctorFilter();
  }

  function renderDoctorFilter() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.doctor-card'));
    var countEl = document.getElementById('doctorCount');
    var emptyEl = document.getElementById('doctorEmpty');
    var shown = 0;
    cards.forEach(function (card, idx) {
      var match = currentFilter === 'all' || card.getAttribute('data-category') === currentFilter;
      card.hidden = !match;
      if (match) shown++;
      card.style.setProperty('--d', (idx * 0.09) + 's');
    });
    if (emptyEl) emptyEl.hidden = shown !== 0;
    if (countEl) {
      countEl.textContent = isBn()
        ? toBnDigits(shown) + ' জন ডাক্তার দেখানো হচ্ছে'
        : 'Showing ' + shown + (shown === 1 ? ' doctor' : ' doctors');
    }
    var select = document.getElementById('doctorCategory');
    if (select && select.value !== currentFilter) select.value = currentFilter;
    Array.prototype.forEach.call(document.querySelectorAll('.doctor-filter'), function (btn) {
      var on = btn.getAttribute('data-filter') === currentFilter;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function doctorByName(name) {
    var key = String(name || '').trim().toLowerCase();
    if (!key || !Array.isArray(currentDoctors)) return null;
    for (var i = 0; i < currentDoctors.length; i++) {
      if (String(currentDoctors[i].name || '').trim().toLowerCase() === key) return currentDoctors[i];
    }
    return null;
  }

  // Wire the booking target into the hero booking card and keep the
  // Book Serial button in step. Runs after the managed list arrives.
  // Name clicks are NOT handled here — bindProfileLinks() sends them to
  // the doctor's profile page (/doctor/<name>-<shortid>). Any other click on the
  // row keeps the page's own behaviour (select the doctor) and Book
  // opens the doctor's booking target — saved appointment link, else
  // the auto-built appointment portal (/login?book=<phone>), else
  // WhatsApp (see bookingTargetFor).
  function syncBookSerialButton() {
    var btn = document.getElementById('bookSerial');
    if (!btn) return;
    var selected = document.querySelector('.book-doc.selected');
    var link = '';
    if (selected) {
      link = sanitizeAppointmentLink(selected.getAttribute('data-appointment-link') || '');
    }
    if (link) {
      btn.href = link;
      btn.setAttribute('data-appointment-link', '1');
    } else {
      btn.removeAttribute('data-appointment-link');
      // The page's own renderBooking() sets the WhatsApp href on every
      // selection; leave it alone here so it is not overwritten with a
      // stale appointment link.
    }
  }

  function applyAppointmentLinks(doctors) {
    currentDoctors = Array.isArray(doctors) ? doctors : currentDoctors;
    Array.prototype.forEach.call(document.querySelectorAll('.book-doc'), function (row) {
      var nameEl = row.querySelector('.book-info b');
      var doc = nameEl ? doctorByName(nameEl.textContent) : null;
      // The row carries the doctor's effective booking target (saved
      // appointment link, else the auto-built portal URL) so the Book
      // button and the safety net below can read it live. No target
      // (no link, no phone) means the WhatsApp fallback.
      var target = bookingTargetFor(doc);
      if (target.url) {
        row.setAttribute('data-appointment-link', target.url);
      } else {
        row.removeAttribute('data-appointment-link');
      }
      // Re-sync after the page's own row-click handler (registered first)
      // has re-rendered the booking summary and reset the WhatsApp href.
      if (!row._apptSyncBound) {
        row._apptSyncBound = true;
        row.addEventListener('click', function () { syncBookSerialButton(); });
      }
    });
    // Hero name clicks go to the profile page (bindProfileLinks), not to
    // the appointment link — the appointment link is for Book Serial
    // only. (Our Doctors card names use the portal — see buildCard.)
    bindProfileLinks();
    syncBookSerialButton();
    syncHeroDoctorTimes(doctors);
  }

  // Sync managed hours into the hero booking card. Updates the time pill
  // on each row, then re-runs this script's own hero booking controller
  // (applyHeroBooking) so the summary / Book Serial show every session.
  // Called after the managed list arrives and whenever the language
  // switches (the page's own i18n re-applies the baked-in time text on
  // switch, so this re-asserts the managed text after it).
  function syncHeroDoctorTimes(doctors) {
    var list = Array.isArray(doctors) ? doctors : currentDoctors;
    if (!Array.isArray(list)) return;
    var bn = isBn();
    Array.prototype.forEach.call(document.querySelectorAll('.book-doc'), function (row) {
      var nameEl = row.querySelector('.book-info b');
      var doc = nameEl ? doctorByName(nameEl.textContent) : null;
      if (!doc) return;
      var pill = row.querySelector('.book-pill');
      var timeEl = pill ? pill.querySelector('span') : null;
      if (timeEl) timeEl.textContent = bn && doc.hoursBn ? doc.hoursBn : doc.hours;
    });
    if (heroRendered) applyHeroBooking();
  }

  // ---- Hero booking card ("Find your doctor & book your serial") ----
  // The page's own script (public/landing/index.html) is wrapped in an
  // IIFE, so its BOOK / bookDocs / bookSel / renderBooking are NOT
  // window properties and cannot be driven from here. Re-rendering the
  // hero therefore means: rebuild the rows, then drive selection /
  // chips / search / summary / Book Serial with this script's own
  // applyHeroBooking controller (see below). New rows get their own
  // click handler; the search input is clone-replaced once so the
  // page's old handler (bound to the baked-in rows) stops firing.
  var ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 6.5"/></svg>';

  function bookIdFor(doc, idx, used) {
    var base = String(doc.id || '').trim().replace(/[^A-Za-z0-9_-]/g, '-');
    if (!base) {
      base = 'doc-' + String(doc.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }
    if (!base || base === 'doc-') base = 'doctor-' + idx;
    var id = base;
    var n = 2;
    while (used[id]) { id = base + '-' + n; n++; }
    used[id] = true;
    return id;
  }

  function captureHeroPhotos() {
    if (heroPhotosByName) return;
    heroPhotosByName = {};
    Array.prototype.forEach.call(document.querySelectorAll('.book-doc'), function (row) {
      var nameEl = row.querySelector('.book-info b');
      var img = row.querySelector('.book-photo img');
      if (nameEl && img && img.getAttribute('src')) {
        heroPhotosByName[nameEl.textContent.trim()] = img.getAttribute('src');
      }
    });
  }

  function buildHeroRow(doc, id, existingPhotoSrc, idx) {
    var bn = isBn();
    var row = document.createElement('button');
    row.type = 'button';
    row.className = 'book-doc';
    row.setAttribute('data-book', id);
    row.setAttribute('data-category', normalizeCategoryId(doc.category) || 'child');
    row.setAttribute('aria-pressed', 'false');
    row.style.setProperty('--d', (idx * 0.1) + 's');

    var photo = document.createElement('span');
    photo.className = 'book-photo';
    if (doc.photoUrl) {
      var img = document.createElement('img');
      img.src = doc.photoUrl;
      img.alt = doc.name;
      img.width = 54;
      img.height = 64;
      img.loading = 'lazy';
      photo.appendChild(img);
    } else if (existingPhotoSrc) {
      var img2 = document.createElement('img');
      img2.src = existingPhotoSrc;
      img2.alt = doc.name;
      img2.width = 54;
      img2.height = 64;
      img2.loading = 'lazy';
      photo.appendChild(img2);
    } else {
      var tile = document.createElement('span');
      tile.className = 'book-initials';
      tile.textContent = initialsFor(doc.name);
      photo.appendChild(tile);
    }
    row.appendChild(photo);

    var info = document.createElement('span');
    info.className = 'book-info';

    var nameEl = document.createElement('b');
    nameEl.textContent = doc.name;
    info.appendChild(nameEl);

    var spec = document.createElement('span');
    spec.className = 'book-spec';
    spec.textContent = bn && doc.specialtyBn ? doc.specialtyBn : doc.specialty;
    info.appendChild(spec);

    var meta = document.createElement('span');
    meta.className = 'book-meta';
    var timePill = document.createElement('span');
    timePill.className = 'book-pill';
    timePill.innerHTML = ICON_CLOCK;
    var timeSpan = document.createElement('span');
    timeSpan.className = 'book-time-text';
    timeSpan.textContent = bn && doc.hoursBn ? doc.hoursBn : doc.hours;
    timePill.appendChild(timeSpan);
    meta.appendChild(timePill);
    var feePill = document.createElement('span');
    feePill.className = 'book-pill fee';
    var feeSpan = document.createElement('span');
    feeSpan.className = 'book-fee-text';
    feeSpan.textContent = bn ? ('ফি ৳' + toBnDigits(doc.fee)) : ('Fee ৳' + doc.fee);
    feePill.appendChild(feeSpan);
    meta.appendChild(feePill);
    info.appendChild(meta);
    row.appendChild(info);

    var check = document.createElement('span');
    check.className = 'book-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = ICON_CHECK;
    row.appendChild(check);

    // Keep the managed record on the element so language switching can
    // re-apply EN / বাংলা text without another fetch.
    row._landingDoctor = doc;
    row._bookId = id;

    // The page's own row-click handler was bound to the baked-in rows
    // only, and its renderBooking is closure-scoped (see header note),
    // so managed rows select through this script's own controller.
    // The profile-page click on the name is bound separately by
    // bindProfileLinks(), which stops propagation.
    row.addEventListener('click', function () {
      heroSel = id;
      applyHeroBooking();
    });
    return row;
  }

  // Re-apply EN / বাংলা text to hero rows rendered from the managed list.
  // Baked-in rows are handled by the page's own i18n; managed rows carry
  // no data-i18n attributes, so the page leaves them alone.
  function applyHeroLang() {
    var bn = isBn();
    Array.prototype.forEach.call(document.querySelectorAll('.book-doc'), function (row) {
      var doc = row._landingDoctor;
      if (!doc) return;
      var spec = row.querySelector('.book-spec');
      var time = row.querySelector('.book-time-text');
      var fee = row.querySelector('.book-fee-text');
      if (spec) spec.textContent = bn && doc.specialtyBn ? doc.specialtyBn : doc.specialty;
      if (time) time.textContent = bn && doc.hoursBn ? doc.hoursBn : doc.hours;
      if (fee) fee.textContent = bn ? ('ফি ৳' + toBnDigits(doc.fee)) : ('Fee ৳' + doc.fee);
    });
  }

  // ---- Hero booking controller (managed rows only) ----
  // The page's own renderBooking is closure-scoped inside its IIFE, so
  // it cannot see re-rendered rows. This controller is the booking logic
  // for managed hero rows: it filters by chip + search, keeps the
  // selection, and updates the next-chamber-day summary and the Book Serial
  // button (appointment link when set, else the WhatsApp serial message
  // in the page's own format). It runs after every hero re-render, row
  // / chip / search change, and language switch (the page's own
  // language switch re-runs its closure renderBooking on the detached
  // baked-in rows, so the MutationObserver re-asserts this state after).
  // Next day the selected doctor actually sits, from their chamber
  // sessions (today when they sit today). Doctors with no session data
  // keep the old Friday fallback (the baked-in demo doctors sit Friday).
  function nextSittingInfo(doc) {
    var JS_DAY = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
    var sessions = normalizeChamberSessions(doc && doc.chamberSessions);
    var sitting = {};
    // Sitting days come from the raw day names, so a session with an
    // unparseable time still counts for the date (time falls back below).
    ((doc && doc.chamberSessions) || []).forEach(function (s) {
      WEEKDAYS.forEach(function (w) {
        if (w.en.toLowerCase() === String((s && s.day) || '').trim().toLowerCase()) sitting[JS_DAY[w.en]] = true;
      });
    });
    if (!Object.keys(sitting).length) sitting[5] = true; // Friday fallback
    var d = new Date(); d.setHours(0, 0, 0, 0);
    var add = 0;
    while (!sitting[(d.getDay() + add) % 7]) add++;
    d.setDate(d.getDate() + add);
    var day = null;
    WEEKDAYS.forEach(function (w) { if (JS_DAY[w.en] === d.getDay()) day = w; });
    return { date: d, add: add, day: day, sessions: sessions };
  }

  function applyHeroBooking() {
    if (!heroRendered) return;
    var bn = isBn();
    // Move the selected styling to the picked specialty chip. The chip
    // click handler only set heroCat and called this controller, which
    // filtered the rows but never updated the chips — so "All Doctors"
    // stayed highlighted no matter which specialty was picked.
    Array.prototype.forEach.call(document.querySelectorAll('.book-chip'), function (chip) {
      var on = chip.getAttribute('data-book-filter') === heroCat;
      chip.classList.toggle('active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var rows = Array.prototype.slice.call(document.querySelectorAll('.book-doc'));
    var visible = [];
    rows.forEach(function (row) {
      var doc = row._landingDoctor;
      var hay = doc
        ? (doc.name + ' ' + doc.specialty + ' ' + (doc.specialtyBn || '')).toLowerCase()
        : row.textContent.toLowerCase();
      var match = (heroCat === 'all' || row.getAttribute('data-category') === heroCat) &&
                  (!heroQuery || hay.indexOf(heroQuery) !== -1);
      row.hidden = !match;
      if (match) visible.push(row);
    });
    var emptyEl = document.getElementById('bookEmpty');
    if (emptyEl) emptyEl.hidden = visible.length !== 0;
    if (!rows.length) { fixHeroEmptyState(); return; }
    if (!visible.length) {
      // Nothing matches the filter/search: keep the current selection's
      // summary, but clear the selected mark (no row is visible).
      rows.forEach(function (row) {
        row.classList.remove('selected');
        row.setAttribute('aria-pressed', 'false');
      });
      return;
    }
    if (!visible.some(function (r) { return r._bookId === heroSel; })) {
      heroSel = visible[0]._bookId;
    }
    rows.forEach(function (row) {
      var on = row._bookId === heroSel;
      row.classList.toggle('selected', on);
      row.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var selRow = null;
    rows.forEach(function (row) { if (row._bookId === heroSel) selRow = row; });
    var doc = selRow ? selRow._landingDoctor : null;
    if (!doc) return;
    var sitting = nextSittingInfo(doc);
    var dateText = sitting.date.toLocaleDateString(bn ? 'bn-BD' : 'en-GB',
      { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    var whenLabel = document.getElementById('bookWhenLabel');
    var dateEl = document.getElementById('bookDate');
    var summary = document.getElementById('bookSummary');
    var serial = document.getElementById('bookSerial');
    if (whenLabel) whenLabel.textContent = sitting.add === 0
      ? (bn ? 'আজ' : 'Today')
      : sitting.add === 1
        ? (bn ? 'আগামীকাল' : 'Tomorrow')
        : (bn ? 'আগামী ' + sitting.day.bn : 'Next ' + sitting.day.en);
    if (dateEl) dateEl.textContent = dateText;
    // Summary shows that day's session time(s) without the day prefix.
    // With no session data, fall back to the saved hours text.
    var daySessions = sitting.sessions.filter(function (s) { return s.day === sitting.day.en; });
    var dayHours = daySessions.length ? formatSessionsToHoursText(daySessions) : null;
    var timeEn = dayHours ? stripDayPrefix(dayHours.en) : stripDayPrefix(doc.hours);
    var timeBn = dayHours ? stripDayPrefix(dayHours.bn) : stripDayPrefix(doc.hoursBn || doc.hours);
    if (summary) {
      summary.textContent = doc.name + ' · ' + (bn ? timeBn : timeEn) + ' · ৳' +
        (bn ? toBnDigits(doc.fee) : doc.fee);
    }
    if (serial) {
      // Book goes to the doctor's appointment portal automatically:
      // saved appointment link first, else the portal URL built from
      // the doctor's phone (/login?book=<phone>), else WhatsApp.
      // The button reads "Book Appointment" (and hides the WhatsApp
      // icon) whenever it opens a portal/link, and the note under it
      // says so; only the WhatsApp fallback keeps the WhatsApp label.
      var target = bookingTargetFor(doc);
      var labelSpan = serial.querySelector('span');
      var waIcon = serial.querySelector('svg');
      if (target.kind === 'whatsapp') {
        serial.removeAttribute('data-appointment-link');
        if (labelSpan) labelSpan.textContent = bn ? 'হোয়াটসঅ্যাপে সিরিয়াল বুক করুন' : 'Book Serial on WhatsApp';
        if (waIcon) waIcon.style.display = '';
        setBookNote(false, bn);
        var lines = bn ? [
          'আসসালামু আলাইকুম, আমি সিরিয়াল বুক করতে চাই।',
          'ডাক্তার: ' + doc.name + ' (' + (doc.specialtyBn || doc.specialty) + ')',
          'তারিখ: ' + dateText,
          'সময়: ' + sitting.day.bn + ' ' + timeBn,
          'ফি: ৳' + toBnDigits(doc.fee),
          'অনুগ্রহ করে আমার সিরিয়ালটি নিশ্চিত করুন।'
        ] : [
          'Hello, I want to book a serial.',
          'Doctor: ' + doc.name + ' (' + doc.specialty + ')',
          'Date: ' + dateText,
          'Time: ' + sitting.day.en + ' ' + timeEn,
          'Fee: ৳' + doc.fee,
          'Please confirm my serial.'
        ];
        serial.href = 'https://wa.me/8801780960370?text=' + encodeURIComponent(lines.join('\n'));
      } else {
        // Appointment portal (saved link or /login?book=<phone>).
        serial.href = target.url;
        serial.setAttribute('data-appointment-link', '1');
        if (labelSpan) labelSpan.textContent = bn ? 'অ্যাপয়েন্টমেন্ট বুক করুন' : 'Book Appointment';
        if (waIcon) waIcon.style.display = 'none';
        setBookNote(true, bn);
      }
    }
    syncBookSerialButton();
  }

  // The page's search input still calls its closure renderBooking (which
  // only knows the detached baked-in rows). Replace the input with a
  // clone — cloning drops the page's listener — and bind search to this
  // script's controller instead. Runs once, the first time the hero is
  // re-rendered; the clone keeps the id/attributes, so the page's own
  // language switch still updates its placeholder.
  function bindHeroSearch() {
    if (heroSearchBound) return;
    var input = document.getElementById('bookSearch');
    if (!input) return;
    heroSearchBound = true;
    var clone = input.cloneNode(true);
    clone.value = input.value;
    input.parentNode.replaceChild(clone, input);
    clone.addEventListener('input', function () {
      heroQuery = clone.value.trim().toLowerCase();
      applyHeroBooking();
    });
  }

  // Rebuild the hero specialty chips from the managed category list, so a
  // custom category added in the Admin Panel is filterable in the hero
  // too. Keeps the current selection when it still exists. Only
  // categories with at least one managed doctor are passed in (see
  // usedCategories); an empty array renders "All Doctors" only. If no
  // managed categories are known, the baked-in chips stay untouched.
  function renderHeroChips(categories) {
    var group = document.querySelector('.book-chips');
    if (!group) return;
    if (!Array.isArray(categories)) return;
    var bn = isBn();
    var allText = bn ? 'সব ডাক্তার' : 'All Doctors';
    if (heroCat !== 'all' && !categories.some(function (c) { return c.id === heroCat; })) {
      heroCat = 'all';
    }
    while (group.firstChild) group.removeChild(group.firstChild);
    var makeChip = function (value, text) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'book-chip' + (value === heroCat ? ' active' : '');
      chip.setAttribute('data-book-filter', value);
      chip.setAttribute('aria-pressed', value === heroCat ? 'true' : 'false');
      chip.textContent = text;
      chip.addEventListener('click', function () {
        heroCat = value;
        applyHeroBooking();
      });
      group.appendChild(chip);
    };
    makeChip('all', allText);
    categories.forEach(function (cat) { makeChip(cat.id, categoryLabel(cat)); });
  }

  // Empty hero state: no managed doctors — summary says so and Book
  // Serial falls back to a plain WhatsApp message (with the WhatsApp
  // label, icon and note restored).
  function fixHeroEmptyState() {
    var summary = document.getElementById('bookSummary');
    var serial = document.getElementById('bookSerial');
    var bn = isBn();
    if (summary) summary.textContent = bn ? 'এখনো কোনো ডাক্তার যোগ করা হয়নি' : 'No doctors added yet';
    if (serial) {
      serial.href = 'https://wa.me/8801780960370?text=' + encodeURIComponent(bn ? 'আসসালামু আলাইকুম, আমি সিরিয়াল বুক করতে চাই।' : 'Hello, I want to book a serial.');
      serial.removeAttribute('data-appointment-link');
      var labelSpan = serial.querySelector('span');
      var waIcon = serial.querySelector('svg');
      if (labelSpan) labelSpan.textContent = bn ? 'হোয়াটসঅ্যাপে সিরিয়াল বুক করুন' : 'Book Serial on WhatsApp';
      if (waIcon) waIcon.style.display = '';
      setBookNote(false, bn);
    }
  }

  // Re-render the hero booking card from the managed list. Added doctors
  // appear, removed doctors disappear, an empty list renders empty.
  // Returns false only when there is no hero list on the page.
  function renderHeroDoctors(doctors) {
    var list = document.getElementById('bookList');
    if (!list) return false;
    var managed = Array.isArray(doctors) ? doctors : [];
    captureHeroPhotos();
    Array.prototype.forEach.call(list.querySelectorAll('.book-doc'), function (row) {
      row.remove();
    });
    Array.prototype.forEach.call(list.querySelectorAll('.ld-skeleton'), function (el) {
      el.remove();
    });

    var used = {};
    var rows = [];
    managed.forEach(function (doc, idx) {
      var id = bookIdFor(doc, idx, used);
      var row = buildHeroRow(doc, id, heroPhotosByName[doc.name], idx);
      list.appendChild(row);
      rows.push(row);
    });

    // Keep the selection on a doctor that still exists, else the first row.
    if (!rows.some(function (r) { return r._bookId === heroSel; })) {
      heroSel = rows.length ? rows[0]._bookId : null;
    }
    renderHeroChips(currentCategories);
    heroRendered = true;
    bindHeroSearch();
    applyHeroLang();
    applyHeroBooking();
    return true;
  }

  function bindDoctorFilter() {
    var select = document.getElementById('doctorCategory');
    if (select) {
      select.addEventListener('change', function () {
        currentFilter = select.value || 'all';
        renderDoctorFilter();
      });
    }
    Array.prototype.forEach.call(document.querySelectorAll('.doctor-filter'), function (btn) {
      btn.addEventListener('click', function () {
        currentFilter = btn.getAttribute('data-filter') || 'all';
        renderDoctorFilter();
      });
    });
  }

  function renderManagedDoctors(doctors) {
    var list = document.querySelector('.doctor-list');
    if (!list) return false;

    // Keep the photo the page already has for each doctor (matched by name),
    // so the original three keep their cropped photos when the admin has
    // not supplied a photo URL.
    var existingPhotos = {};
    Array.prototype.forEach.call(list.querySelectorAll('.doctor-card'), function (card) {
      var nameEl = card.querySelector('h3');
      var img = card.querySelector('.doctor-photo img');
      if (nameEl && img && img.getAttribute('src')) {
        existingPhotos[nameEl.textContent.trim()] = img.getAttribute('src');
      }
    });

    Array.prototype.forEach.call(list.querySelectorAll('.doctor-card'), function (card) {
      card.remove();
    });
    Array.prototype.forEach.call(list.querySelectorAll('.ld-skeleton'), function (el) {
      el.remove();
    });
    var emptyEl = document.getElementById('doctorEmpty');
    doctors.forEach(function (doc) {
      var card = buildCard(doc, existingPhotos[doc.name]);
      if (emptyEl) list.insertBefore(card, emptyEl);
      else list.appendChild(card);
    });

    currentDoctors = doctors;
    applyDoctorLang();
    renderDoctorFilter();
    return true;
  }

  function fetchManagedDoctors() {
    return fetch('/api/db/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        table: 'prescriptions',
        operations: [
          { method: 'select', args: ['full_data'] },
          { method: 'eq', args: ['id', 'sys_landing_doctors'] },
          { method: 'maybeSingle', args: [] }
        ]
      })
    })
      .then(function (res) { return res.json().catch(function () { return null; }); })
      .then(function (json) {
        var row = json && json.data;
        var doctors = row && row.full_data && row.full_data.doctors;
        // No cloud row yet -> leave the baked-in doctors untouched.
        // A row that exists with an empty list is a real admin choice
        // (all doctors removed), so render the empty list.
        // Either way the first fetch has settled: reveal whatever the
        // page now shows (baked-in fallback here).
        if (!Array.isArray(doctors)) { settleDoctorsLoading(); return false; }
        // Categories (built-ins + custom) live in the same row. Only the
        // categories that actually have a doctor show as chips — an empty
        // category must not appear, so the list is filtered against the
        // managed doctors below before anything is rendered.
        var cats = row.full_data.categories;
        var cleanCats = [];
        if (Array.isArray(cats)) {
          cleanCats = cats
            .filter(function (c) { return c && (c.id || c.label); })
            .map(function (c) {
              return {
                id: String(c.id || c.label || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
                label: String(c.label || c.id || '').trim(),
                labelBn: String(c.labelBn || c.label || c.id || '').trim()
              };
            })
            .filter(function (c) { return c.id && c.label; });
        }
        var clean = doctors
          .filter(function (d) { return d && d.name && d.specialty; })
          .map(function (d) {
            // Sessions win over saved hours text: regenerate the text
            // from them so every session shows. Without sessions, the
            // saved text (old single-session records) is kept as-is.
            var sessions = normalizeChamberSessions(d.chamberSessions);
            var hours = String(d.hours || '').trim();
            var hoursBn = String(d.hoursBn || d.hours || '').trim();
            if (sessions.length) {
              var generated = formatSessionsToHoursText(sessions);
              if (generated.en) hours = generated.en;
              if (generated.bn) hoursBn = generated.bn;
            }
            return {
              id: String(d.id || ''),
              name: String(d.name || '').trim(),
              specialty: String(d.specialty || '').trim(),
              specialtyBn: String(d.specialtyBn || d.specialty || '').trim(),
              category: normalizeCategoryId(d.category) || 'child',
              hours: hours,
              hoursBn: hoursBn,
              chamberSessions: sessions,
              fee: Number(d.fee) || 0,
              photoUrl: String(d.photoUrl || '').trim(),
              appointmentLink: sanitizeAppointmentLink(d.appointmentLink || d.appointmentUrl),
              // Profile page fields (edited in the Admin Panel).
              degrees: String(d.degrees || '').trim(),
              treatments: normalizeTreatments(d.treatments),
              chamberName: String(d.chamberName || d.chamber || '').trim(),
              chamberAddress: String(d.chamberAddress || d.address || '').trim(),
              bio: String(d.bio || d.about || '').trim(),
              phone: String(d.phone || '').trim(),
              appointment_phone: String(d.appointment_phone || '').trim()
            };
          });
        // Only categories with at least one managed doctor become chips /
        // select options (hero + Our Doctors). A doctor added later in a
        // new category makes that chip appear on the next load, and
        // removing the last doctor of a category makes it disappear.
        renderCategoryFilter(usedCategories(cleanCats, clean));
        var rendered = renderManagedDoctors(clean);
        if (rendered) {
          // Hero card: re-render from the same managed list, so admin
          // adds/removes show up here too (not just in Our Doctors).
          renderHeroDoctors(clean);
          applyAppointmentLinks(clean);
        }
        // The managed list is on screen now — end the loading state.
        settleDoctorsLoading();
        updateSerialBadge();
        return rendered;
      })
      .catch(function () {
        // Fetch failed: reveal the baked-in doctors as the fallback.
        settleDoctorsLoading();
        updateSerialBadge();
        return false;
      });
  }

  function init() {
    // Initials tile styling (only used for managed doctors without a photo),
    // plus the appointment-link styling for doctor names.
    var style = document.createElement('style');
    style.textContent =
      '.doctor-initials{display:flex;align-items:center;justify-content:center;width:76px;height:92px;border-radius:14px;background:linear-gradient(135deg,#0e4e5f,#2fa866);color:#fff;font-weight:800;font-size:1.5rem;letter-spacing:.5px}' +
      '.doctor-name-link{color:#0e4e5f;text-decoration:underline;text-underline-offset:2px;cursor:pointer}' +
      'h3.doctor-name-link{cursor:pointer}' +
      '.doctor-name-link:hover{color:#2fa866}' +
      '.book-name-link{cursor:pointer;text-decoration:underline;text-underline-offset:2px}' +
      '.book-initials{display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:linear-gradient(135deg,#0e4e5f,#2fa866);color:#fff;font-weight:800;font-size:1.05rem;letter-spacing:.5px}';
    document.head.appendChild(style);

    // Safety net: the page's own renderBooking() rewrites the Book Serial
    // href to WhatsApp on every selection/language change. If the selected
    // doctor has a booking target (saved appointment link or the
    // auto-built portal URL — see bookingTargetFor), intercept the click
    // and open it instead.
    var bookSerial = document.getElementById('bookSerial');
    if (bookSerial && !bookSerial._apptBound) {
      bookSerial._apptBound = true;
      bookSerial.addEventListener('click', function (ev) {
        var selected = document.querySelector('.book-doc.selected');
        var link = selected ? sanitizeAppointmentLink(selected.getAttribute('data-appointment-link') || '') : '';
        if (link) {
          ev.preventDefault();
          window.open(link, '_blank', 'noopener');
        }
      });
    }

    bindDoctorFilter();
    // Hero name clicks open the profile page even for the baked-in
    // doctors (before any admin save / cloud row exists); Our Doctors
    // card names + calendar icons open the appointment portal.
    bindProfileLinks();
    // Capture the baked-in hero photos now, while the baked-in rows are
    // still on the page — a later re-render needs them for doctors whose
    // admin record has no photo URL.
    captureHeroPhotos();
    updateSerialBadge();
    fetchManagedDoctors();

    // Re-apply language to dynamic cards and category labels when the
    // EN / বাংলা switch runs.
    if (window.MutationObserver) {
      var observer = new MutationObserver(function () {
        applyDoctorLang();
        updateSerialBadge();
        bindProfileLinks();
        if (currentDoctors) syncHeroDoctorTimes(currentDoctors);
        if (heroRendered) {
          applyHeroLang();
          renderHeroChips(currentCategories);
          // The page's own language switch re-runs its closure
          // renderBooking on the detached baked-in rows, overwriting the
          // summary/Book Serial — re-assert this controller's state after.
          applyHeroBooking();
        }
        if (currentCategories) renderCategoryFilter(currentCategories);
        else renderDoctorFilter();
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    // Refresh the list if the admin changes it in another tab / session.
    window.addEventListener('amar_rx_landing_doctors_changed', fetchManagedDoctors);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
