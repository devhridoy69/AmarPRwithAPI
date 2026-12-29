// Per-doctor workspace view preference: Editor / Split View /
// Preview & Print / EZ (+ EZ step). Stored locally for instant
// restore on login and synced to the doctor's cloud presets so
// another device continues from the last selected mode.
// No patient data is stored here — only the mode and step index.
export const VIEW_MODES = ['editor', 'split', 'preview', 'ez'];
export const DEFAULT_VIEW_MODE = 'split';

export const normalizeViewMode = (mode) =>
  VIEW_MODES.includes(mode) ? mode : DEFAULT_VIEW_MODE;

export const viewModeStorageKey = (phone) =>
  `amar_rx_view_mode_${String(phone || 'default').trim().replace(/\s+/g, '') || 'default'}`;

// Accept object or JSON string; return null when nothing usable.
export const parseViewModePref = (raw) => {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== 'object' || !VIEW_MODES.includes(obj.viewMode)) return null;
    return {
      viewMode: obj.viewMode,
      ezStep: Math.max(0, Number(obj.ezStep) || 0),
      updatedAt: Number(obj.updatedAt) || 0,
    };
  } catch {
    return null;
  }
};

export const makeViewModePref = (viewMode, ezStep, now = Date.now()) => ({
  viewMode: normalizeViewMode(viewMode),
  ezStep: Math.max(0, Number(ezStep) || 0),
  updatedAt: now,
});

// Live prescription preview visibility per workspace mode.
// Editor shows it stacked below the editor sections (scroll to the
// bottom), Split side-by-side, Preview alone, EZ only on its last
// Preview & Print step.
export const isLivePreviewVisible = (viewMode, ezStepId) => {
  if (viewMode === 'ez') return ezStepId === 'preview';
  return viewMode === 'editor' || viewMode === 'split' || viewMode === 'preview';
};

// Newer timestamp wins; ties keep local (this device just chose it).
export const pickViewModePref = (local, cloud) => {
  if (!local) return cloud || null;
  if (!cloud) return local;
  return cloud.updatedAt > local.updatedAt ? cloud : local;
};
