// Template apply = MERGE, never replace (Hridoy, 2026-12-12): anything the
// doctor already wrote in the form stays, and the template's entries are
// added on top. Applying the same template twice must not duplicate rows.
//
// - List fields (complaints, investigations, medicines, advice, custom OE):
//   union of existing + template, exact duplicates deduped.
// - Scalar fields (diagnosis, next visit, special note, each vital):
//   the doctor's typed value wins; the template only fills empty fields.
// - Patient info is never part of a template and is never touched here.
// - Empty form + template = exactly the old behaviour.

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';

// Union of two lists by key. Existing entries are kept as-is (even blank
// rows the doctor may still be typing in); template entries with a blank
// key are skipped, as are exact duplicates of anything already present.
function unionList(existing, incoming, keyOf) {
  const result = Array.isArray(existing) ? [...existing] : [];
  const seen = new Set(result.map(keyOf).filter(Boolean));
  (Array.isArray(incoming) ? incoming : []).forEach((item) => {
    const key = keyOf(item);
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push(item && typeof item === 'object' ? { ...item } : item);
  });
  return result;
}

const complaintKey = (c) => norm(c?.text ?? c);
const stringKey = (s) => norm(s);
const medicineKey = (m) => {
  const brand = norm(m?.brandName);
  if (!brand) return '';
  return `${brand}|${norm(m?.strength)}|${norm(m?.type)}`;
};
const customOEKey = (item) => norm(item?.label);

function mergeVitals(currentVitals, templateVitals) {
  const merged = { ...(currentVitals || {}) };
  if (!templateVitals || typeof templateVitals !== 'object') return merged;
  Object.keys(templateVitals).forEach((key) => {
    if (key === 'customOE') {
      merged.customOE = unionList(merged.customOE, templateVitals.customOE, customOEKey);
    } else if (isBlank(merged[key]) && !isBlank(templateVitals[key])) {
      merged[key] = templateVitals[key];
    }
  });
  return merged;
}

const keepOrFill = (currentValue, templateValue) =>
  isBlank(currentValue) ? (templateValue || '') : currentValue;

// current: { diagnosis, complaints, vitals, investigations, medicines,
//            adviceList, nextVisit, specialNote }
// tpl:     template record { diagnosis, complaints, vitals, investigations,
//            medicines, advice, nextVisit, specialNote }
export function mergeTemplate(current, tpl) {
  const cur = current || {};
  const template = tpl || {};
  return {
    diagnosis: keepOrFill(cur.diagnosis, template.diagnosis),
    complaints: unionList(cur.complaints, template.complaints, complaintKey),
    pastHistory: unionList(cur.pastHistory, template.pastHistory, complaintKey),
    vitals: mergeVitals(cur.vitals, template.vitals),
    investigations: unionList(cur.investigations, template.investigations, stringKey),
    medicines: unionList(cur.medicines, template.medicines, medicineKey),
    adviceList: unionList(cur.adviceList, template.advice, stringKey),
    nextVisit: keepOrFill(cur.nextVisit, template.nextVisit),
    specialNote: keepOrFill(cur.specialNote, template.specialNote),
  };
}
