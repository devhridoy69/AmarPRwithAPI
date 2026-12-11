/* Amar Prescription — landing page "Our Doctors", managed from the Admin Panel.
 *
 * The admin adds/removes landing-page doctors in the Admin Panel; the list is
 * stored in Supabase as the shared row `sys_landing_doctors` in the
 * `prescriptions` table (full_data = { doctors: [...] }), exactly like the
 * plans config / app updates. This script fetches that row through the
 * existing POST /api/db/query gateway (no Supabase keys in the browser) and
 * re-renders the Our Doctors section with it, so an admin change shows up
 * on the landing page without a code edit.
 *
 * Fallbacks: if the fetch fails, the row is missing, or the list is empty,
 * the doctors baked into the page (the original three) stay untouched.
 * Photos: a managed doctor with a photoUrl uses it; otherwise the photo the
 * page already has for that doctor (matched by name) is kept, and a new
 * doctor without a photo gets an initials tile.
 *
 * Categories: the same cloud row also carries `categories` (the built-in
 * three plus any custom categories added in the Admin Panel). This script
 * rebuilds the category select and filter buttons from that list, so a
 * newly added category appears as a filter on the landing page. If the row
 * has no categories, the baked-in select/buttons stay untouched.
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

  function isBn() {
    return document.documentElement.getAttribute('lang') === 'bn' ||
      document.body.classList.contains('lang-bn');
  }

  function initialsFor(name) {
    var parts = String(name || '').replace(/^Dr\.?\s*/i, '').split(/\s+/).filter(Boolean);
    var init = parts.slice(0, 2).map(function (p) { return p.charAt(0); }).join('').toUpperCase();
    return init || 'DR';
  }

  function buildCard(doc, existingPhotoSrc) {
    var card = document.createElement('article');
    card.className = 'doctor-card reveal';
    card.setAttribute('data-category', doc.category || 'child');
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
    h3.textContent = doc.name;
    info.appendChild(h3);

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
    book.href = 'tel:+8801780960370';
    book.setAttribute('aria-label', 'Call to book an appointment with ' + doc.name);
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

  // Rebuild the category select + filter buttons from the managed category
  // list (built-ins + custom categories from the Admin Panel). The baked-in
  // options/buttons are left alone until a managed list arrives, so the
  // page still works when the cloud row has no categories yet.
  function renderCategoryFilter(categories) {
    if (!Array.isArray(categories) || categories.length === 0) return;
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
        if (!Array.isArray(doctors)) return false;
        // Categories (built-ins + custom) live in the same row: rebuild
        // the filter from them first, so a new category is filterable.
        var cats = row.full_data.categories;
        if (Array.isArray(cats)) {
          var cleanCats = cats
            .filter(function (c) { return c && (c.id || c.label); })
            .map(function (c) {
              return {
                id: String(c.id || c.label || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
                label: String(c.label || c.id || '').trim(),
                labelBn: String(c.labelBn || c.label || c.id || '').trim()
              };
            })
            .filter(function (c) { return c.id && c.label; });
          renderCategoryFilter(cleanCats);
        }
        var clean = doctors
          .filter(function (d) { return d && d.name && d.specialty; })
          .map(function (d) {
            return {
              id: String(d.id || ''),
              name: String(d.name || '').trim(),
              specialty: String(d.specialty || '').trim(),
              specialtyBn: String(d.specialtyBn || d.specialty || '').trim(),
              category: String(d.category || 'child'),
              hours: String(d.hours || '').trim(),
              hoursBn: String(d.hoursBn || d.hours || '').trim(),
              fee: Number(d.fee) || 0,
              photoUrl: String(d.photoUrl || '').trim()
            };
          });
        return renderManagedDoctors(clean);
      })
      .catch(function () { return false; });
  }

  function init() {
    // Initials tile styling (only used for managed doctors without a photo).
    var style = document.createElement('style');
    style.textContent =
      '.doctor-initials{display:flex;align-items:center;justify-content:center;width:76px;height:92px;border-radius:14px;background:linear-gradient(135deg,#0e4e5f,#2fa866);color:#fff;font-weight:800;font-size:1.5rem;letter-spacing:.5px}';
    document.head.appendChild(style);

    bindDoctorFilter();
    fetchManagedDoctors();

    // Re-apply language to dynamic cards and category labels when the
    // EN / বাংলা switch runs.
    if (window.MutationObserver) {
      var observer = new MutationObserver(function () {
        applyDoctorLang();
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
