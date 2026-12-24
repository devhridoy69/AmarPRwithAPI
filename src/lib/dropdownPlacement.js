// Viewport-aware placement for the medicine search dropdown.
// Tablet bug: it flipped upward with a fixed 320px height even when the
// space above (under the fixed header) was smaller, clipping the top.
export function computeDropdownPlacement({
  inputTop,
  inputBottom,
  viewportHeight,
  desiredHeight = 320,
  topReserve = 72, // fixed header height + gap
  bottomReserve = 16,
  gap = 6,
  minHeight = 140,
}) {
  const spaceAbove = Math.max(0, inputTop - topReserve - gap);
  const spaceBelow = Math.max(0, viewportHeight - inputBottom - bottomReserve - gap);
  // Prefer below when it fits comfortably or is the larger side.
  const opensUp = spaceBelow < Math.min(desiredHeight, 240) && spaceAbove > spaceBelow;
  const available = opensUp ? spaceAbove : spaceBelow;
  return {
    opensUp,
    maxHeight: Math.max(minHeight, Math.min(desiredHeight, available)),
  };
}
