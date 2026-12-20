// Fluid Responsive Print (doctor opt-in toggle, default OFF).
//
// OFF: existing fixed A4/Letter behaviour, untouched.
// ON:  @page { size: auto; margin: 0 }, container width 100%, font size
//      and padding in vw (clamped for readability), percentage column
//      widths — the layout auto-scales to whatever paper size the doctor
//      picks in the print dialog (A4, Letter, Legal, A5, ...).
//
// The prescription markup uses Tailwind arbitrary px text classes
// (text-[11px] etc.), so fluid mode maps each of those sizes to a
// proportional vw size: at A4 width (210mm ≈ 794px) 11px ≈ 1.386vw,
// i.e. the printed result on A4 looks the same as today, while smaller
// paper scales down and larger paper scales up, within clamp bounds.

export const FLUID_TEXT_SIZES_PX = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13];

// Tailwind named sizes used in the prescription paper.
export const FLUID_NAMED_TEXT_SIZES = {
  'text-xs': 12,
  'text-sm': 14,
  'text-base': 16,
  'text-lg': 18,
  'text-xl': 20,
};

const A4_WIDTH_PX = 794; // 210mm at 96dpi — the reference width.

export function isFluidPrintEnabled(printSettings) {
  return printSettings?.fluidPrint === true;
}

// px (at A4 width) -> clamp(min, vw, max). Min keeps small paper
// readable, max stops Legal/large paper from ballooning.
export function fluidFontSize(px) {
  const vw = ((px / A4_WIDTH_PX) * 100).toFixed(3);
  const min = Math.max(5, Math.round(px * 0.72 * 10) / 10);
  const max = Math.round(px * 1.45 * 10) / 10;
  return `clamp(${min}px, ${vw}vw, ${max}px)`;
}

function escapeClass(cls) {
  return cls.replace(/([[\].])/g, '\\$1');
}

// Extra @media print rules applied only in fluid mode. Kept free of
// fixed mm widths so nothing pins the layout to one paper size.
export function buildFluidPrintCss(medicineCount = 0) {
  const padding = medicineCount > 13
    ? '1.9vw 4.7vw 1.4vw 4.7vw'
    : medicineCount > 10
      ? '2.8vw 5.2vw 1.9vw 5.2vw'
      : '3.8vw 5.7vw 2.8vw 5.7vw';

  const textRules = [
    ...FLUID_TEXT_SIZES_PX.map((px) => {
      const cls = escapeClass(`text-[${px}px]`);
      return `          .prescription-paper.fluid-print .${cls} { font-size: ${fluidFontSize(px)} !important; }`;
    }),
    ...Object.entries(FLUID_NAMED_TEXT_SIZES).map(([cls, px]) =>
      `          .prescription-paper.fluid-print .${cls} { font-size: ${fluidFontSize(px)} !important; }`),
  ].join('\n');

  return `
          /* Fluid Print ON: paper size comes from the print dialog */
          .prescription-paper.fluid-print {
            width: 100% !important;
            max-width: 100% !important;
            min-width: 100% !important;
            height: 100vh !important;
            min-height: 100vh !important;
            max-height: none !important;
            padding: ${padding} !important;
            font-size: ${fluidFontSize(12)} !important;
            overflow: hidden !important;
          }
          /* Percentage columns: header/body/footer grids are already
             12-col percentage grids; keep tables fluid too. */
          .prescription-paper.fluid-print table {
            width: 100% !important;
            table-layout: auto !important;
          }
          .prescription-paper.fluid-print th,
          .prescription-paper.fluid-print td {
            width: auto !important;
          }
          /* QR / barcode scale with the paper, never overflow */
          .prescription-paper.fluid-print svg {
            max-width: 100% !important;
            height: auto !important;
          }
          /* Blank letterhead spaces scale with paper height, not mm */
          .prescription-paper.fluid-print .fluid-blank-header {
            height: 15vh !important;
            min-height: 15vh !important;
          }
          .prescription-paper.fluid-print .fluid-blank-footer {
            height: 8vh !important;
            min-height: 8vh !important;
          }
${textRules}
`;
}
