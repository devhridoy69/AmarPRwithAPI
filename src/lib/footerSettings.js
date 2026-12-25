// Prescription footer visibility rules.
//
// Admin controls the footer per doctor (`show_footer`, default on).
// - Admin on / unset: printed footer always shows (current behavior,
//   doctor has no footer card in Pad Settings).
// - Admin off: blank footer space for the pre-printed pad, and the
//   doctor gets a Footer card in Pad Settings to turn the printed
//   footer back on/off and set the blank-space height in mm.
// The doctor's choice is stored as `footerOverrideShow` in the
// per-doctor print settings. It stays undefined until the doctor
// actually toggles it, so existing doctors keep the exact current
// behavior (blank space) with no sudden change.

export const DEFAULT_FOOTER_HEIGHT_MM = 25;
export const MIN_FOOTER_HEIGHT_MM = 0;
export const MAX_FOOTER_HEIGHT_MM = 80;

export function isAdminFooterOff(adminShowFooter) {
  return adminShowFooter === false;
}

export function resolveShowFooter(adminShowFooter, footerOverrideShow) {
  if (!isAdminFooterOff(adminShowFooter)) return true;
  return footerOverrideShow === true;
}

export function clampFooterHeightMm(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_FOOTER_HEIGHT_MM;
  return Math.min(MAX_FOOTER_HEIGHT_MM, Math.max(MIN_FOOTER_HEIGHT_MM, Math.round(num)));
}
