// Preview-only tab handoff.
//
// The doctor's unsaved prescription is handed to a new browser tab through
// localStorage on the SAME device — nothing is sent to the server, nothing
// is saved as a record, and the entry expires quickly. The patient rxId is
// KEPT (Hridoy, 2026-12-16: QR must show in preview): the workspace
// generates the Rx ID when the form starts and the save path reuses that
// same ID, so the preview QR is exactly the QR that works after saving.
// If the prescription is never saved, scanning it shows "not found".

export const PREVIEW_TAB_KEY_PREFIX = 'amar_rx_preview_tab_';
export const PREVIEW_TAB_TTL_MS = 30 * 60 * 1000; // 30 minutes

// Preview tab -> workspace tab: "Print and Save" request. The workspace
// (opener) runs its EXISTING save path, so saving/serial/collection/Rx ID
// behaviour is identical to the normal Print and Save button — the preview
// tab itself never writes to the database.
export const PREVIEW_PRINT_SAVE_REQUEST = 'amar-preview-print-save';
export const PREVIEW_PRINT_SAVE_RESULT = 'amar-preview-print-save-result';

export const isPreviewPrintSaveRequest = (data) =>
  Boolean(
    data &&
      data.type === PREVIEW_PRINT_SAVE_REQUEST &&
      typeof data.token === 'string' &&
      data.token.length > 0
  );

export const isPreviewPrintSaveResult = (data, token) =>
  Boolean(
    data &&
      data.type === PREVIEW_PRINT_SAVE_RESULT &&
      typeof data.token === 'string' &&
      data.token === token
  );

// Fingerprint of the form as it was when Preview was opened. If the doctor
// edits the form afterwards, preview Print and Save must not silently save
// different content than what the preview shows.
export const previewFormFingerprint = (form = {}) =>
  JSON.stringify({
    patient: form.patient || {},
    complaints: form.complaints || [],
    pastHistory: form.pastHistory || [],
    vitals: form.vitals || {},
    diagnosis: form.diagnosis || '',
    investigations: form.investigations || [],
    medicines: form.medicines || [],
    adviceList: form.adviceList || [],
    nextVisit: form.nextVisit || '',
    specialNote: form.specialNote || '',
  });

const randomToken = () => {
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  }
};

// Remove expired preview entries so patient data never lingers on the device.
export const cleanupPreviewTabs = (storage, now = Date.now()) => {
  if (!storage) return;
  try {
    const stale = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key || !key.startsWith(PREVIEW_TAB_KEY_PREFIX)) continue;
      try {
        const parsed = JSON.parse(storage.getItem(key) || 'null');
        if (!parsed || !parsed.createdAt || now - parsed.createdAt > PREVIEW_TAB_TTL_MS) {
          stale.push(key);
        }
      } catch {
        stale.push(key);
      }
    }
    stale.forEach((key) => storage.removeItem(key));
  } catch {}
};

// Store the current (unsaved) prescription for the preview tab.
// Returns the token to put in /login?preview=<token>, or null on failure.
export const createPreviewTabPayload = (storage, payload, now = Date.now()) => {
  if (!storage) return null;
  cleanupPreviewTabs(storage, now);
  const token = randomToken();
  const entry = {
    createdAt: now,
    data: { ...payload },
  };
  try {
    storage.setItem(`${PREVIEW_TAB_KEY_PREFIX}${token}`, JSON.stringify(entry));
  } catch {
    return null;
  }
  return token;
};

// Read a preview payload in the new tab. Expired/unknown tokens return null
// (and are removed), so an old preview link shows "not found", never stale
// patient data.
export const readPreviewTabPayload = (storage, token, now = Date.now()) => {
  if (!storage || !token) return null;
  const key = `${PREVIEW_TAB_KEY_PREFIX}${token}`;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.createdAt || now - parsed.createdAt > PREVIEW_TAB_TTL_MS) {
      storage.removeItem(key);
      return null;
    }
    return parsed.data || null;
  } catch {
    try { storage.removeItem(key); } catch {}
    return null;
  }
};

export const removePreviewTabPayload = (storage, token) => {
  if (!storage || !token) return;
  try {
    storage.removeItem(`${PREVIEW_TAB_KEY_PREFIX}${token}`);
  } catch {}
};
