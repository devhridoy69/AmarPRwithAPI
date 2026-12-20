/* Landing-page "Pricing" — re-render the Pricing section from the
 * admin-managed list (Admin Panel → Pricing Plans).
 *
 * The list lives in the `prescriptions` table, row `sys_landing_pricing`,
 * full_data = { plans: [...], updated_at } — the same pattern as the
 * landing doctors (sys_landing_doctors). It is fetched through the
 * existing POST /api/db/query gateway, so no Supabase keys are in the
 * browser. Until the admin saves a list for the first time there is no
 * cloud row, and the baked-in three plans stay untouched. A row that
 * exists with an empty list is a real admin choice (all plans removed),
 * so the section renders empty.
 *
 * Managed cards are built with the same classes as the baked-in cards
 * (.plan / .popular / .quota / .contact-note / .btn-ghost / .btn-amber)
 * so the design does not change. They carry NO data-i18n attributes:
 * the page's language switch only rewrites elements it captured at
 * load, and prices / feature text are the same in EN and বাংলা, so a
 * switch leaves the managed cards exactly as they are.
 *
 * NOTE on the reveal animation: the page's scroll-reveal code captures
 * its `.reveal` elements at load and only ever adds `.in` to those, so
 * a re-rendered card would stay invisible forever if it only had
 * `.reveal`. Managed cards therefore get `.in` immediately, which plays
 * the same entrance animation once.
 */
(function () {
  'use strict';

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null && text !== '') node.textContent = text;
    return node;
  }

  // Normalise one plan record from the cloud (same shape as
  // src/data/landingPricing.js normalizeLandingPlan).
  function normalizePlan(p) {
    var raw = p || {};
    var priceRaw = raw.price;
    var price = (priceRaw === '' || priceRaw === null || priceRaw === undefined)
      ? null
      : Math.max(0, Number(priceRaw) || 0);
    var quotaRaw = raw.prescriptionsPerDay;
    var quota = (quotaRaw === '' || quotaRaw === null || quotaRaw === undefined)
      ? null
      : Math.max(0, Math.floor(Number(quotaRaw) || 0));
    var features = [];
    if (Array.isArray(raw.features)) {
      raw.features.forEach(function (f) {
        var t = String(f || '').trim();
        if (t) features.push(t);
      });
    }
    return {
      id: String(raw.id || ''),
      name: String(raw.name || '').trim(),
      tagline: String(raw.tagline || '').trim(),
      price: price,
      priceText: String(raw.priceText || '').trim(),
      priceSuffix: String(raw.priceSuffix || '').trim(),
      prescriptionsPerDay: quota,
      badge: String(raw.badge || '').trim(),
      features: features,
      note: String(raw.note || '').trim(),
      ctaLabel: String(raw.ctaLabel || 'Call 01780-960370').trim() || 'Call 01780-960370'
    };
  }

  // Build one pricing card with the baked-in layout:
  //   badge?, name, tagline, price, quota?, note?, features?, CTA.
  // A plan with a badge gets the highlighted dark "popular" style.
  function buildPlanCard(plan, index) {
    var popular = !!plan.badge;
    var card = document.createElement('article');
    card.className = 'plan reveal in' + (popular ? ' popular zoom' : '');
    card.style.setProperty('--d', (Math.min(index, 5) * 0.12).toFixed(2) + 's');
    if (plan.id) card.setAttribute('data-plan-id', plan.id);

    if (plan.badge) card.appendChild(el('span', 'badge', plan.badge));
    card.appendChild(el('h3', null, plan.name));
    if (plan.tagline) card.appendChild(el('p', 'for', plan.tagline));

    var priceEl;
    if (plan.price !== null) {
      priceEl = el('p', 'price');
      var amount = el('span', 'amount', '৳' + plan.price);
      priceEl.appendChild(amount);
      if (plan.priceSuffix) {
        priceEl.appendChild(document.createTextNode(' '));
        priceEl.appendChild(el('small', null, plan.priceSuffix));
      }
    } else {
      priceEl = el('p', 'price contact-price', plan.priceText || 'Please contact for more information');
    }
    card.appendChild(priceEl);

    // Baked-in layout: with a feature list the list itself stretches
    // (flex:1) and pushes the CTA down; without one, spacers above and
    // below the quota / note keep the card balanced (Starter / Clinical).
    if (plan.features.length === 0) card.appendChild(el('div', 'plan-spacer'));

    if (plan.prescriptionsPerDay !== null) {
      var quota = el('p', 'quota');
      quota.appendChild(el('strong', null, String(plan.prescriptionsPerDay)));
      quota.appendChild(el('span', null, 'prescriptions per day'));
      card.appendChild(quota);
    }
    if (plan.note) card.appendChild(el('p', 'contact-note', plan.note));

    if (plan.features.length > 0) {
      var ul = document.createElement('ul');
      plan.features.forEach(function (f) {
        var li = document.createElement('li');
        li.appendChild(el('span', 'tick', '✓'));
        li.appendChild(el('span', null, f));
        ul.appendChild(li);
      });
      card.appendChild(ul);
    } else {
      card.appendChild(el('div', 'plan-spacer'));
    }

    var cta = el('a', 'btn ' + (popular ? 'btn-amber' : 'btn-ghost'), plan.ctaLabel);
    cta.href = 'tel:+8801780960370';
    card.appendChild(cta);
    return card;
  }

  function renderManagedPricing(plans) {
    var list = document.querySelector('.plans');
    if (!list) return false;
    Array.prototype.forEach.call(list.querySelectorAll('.plan'), function (card) {
      card.remove();
    });
    plans.forEach(function (plan, i) {
      list.appendChild(buildPlanCard(plan, i));
    });
    return true;
  }


  // One CDN-cached GET for all public landing rows (doctors, pricing,
  // appointment settings), shared between the landing scripts so a
  // homepage visit costs at most one function invocation — usually
  // zero, the edge serves it. Falls back to the POST gateway below.
  function publicLandingData() {
    if (!window.__amarPublicLanding) {
      window.__amarPublicLanding = fetch('/api/public/landing')
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (json) { return (json && json.data) || null; })
        .catch(function () { return null; });
    }
    return window.__amarPublicLanding;
  }

  function fetchManagedPricing() {
    // NOTE: processing chain stays OUTSIDE this callback (both paths).
    return publicLandingData().then(function (data) {
      if (data && data.pricing) return { json: function () { return Promise.resolve({ data: { full_data: data.pricing } }); } };
      return fetch('/api/db/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        table: 'prescriptions',
        operations: [
          { method: 'select', args: ['full_data'] },
          { method: 'eq', args: ['id', 'sys_landing_pricing'] },
          { method: 'maybeSingle', args: [] }
        ]
      })
    });
    })
      .then(function (res) { return res.json().catch(function () { return null; }); })
      .then(function (json) {
        var row = json && json.data;
        var plans = row && row.full_data && row.full_data.plans;
        // No cloud row yet -> leave the baked-in plans untouched.
        // A row that exists with an empty list is a real admin choice
        // (all plans removed), so render the section empty.
        if (!Array.isArray(plans)) return false;
        var clean = plans.map(normalizePlan).filter(function (p) { return p.name; });
        return renderManagedPricing(clean);
      })
      .catch(function () {
        // Fetch failed: leave the baked-in plans as the fallback.
        return false;
      });
  }

  function init() {
    fetchManagedPricing();
    // Refresh the section if the admin changes it in another tab / session.
    window.addEventListener('amar_rx_landing_pricing_changed', fetchManagedPricing);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
