// Minimal Code 128 (subset B) encoder — no dependency.
// Rx IDs are uppercase letters, digits and hyphens, all in subset B.
// Returns bar runs for SVG rendering plus the symbol values (for tests).

// Bar/space width patterns for values 0..106 (stop = 106, 13 modules).
export const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312',
  '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222',
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131',
  '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321',
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224',
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114',
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112',
  '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412',
  '211214', '211232', '2331112',
];

const START_B = 104;
const STOP = 106;

export function encodeCode128B(text) {
  const value = String(text || '');
  if (!value) return null;
  const data = [];
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code < 32 || code > 126) return null; // outside subset B
    data.push(code - 32);
  }
  let checksum = START_B;
  data.forEach((v, i) => { checksum += v * (i + 1); });
  checksum %= 103;
  const values = [START_B, ...data, checksum, STOP];

  // Flatten to bars: { x, width } in module units, quiet zones excluded.
  const bars = [];
  let x = 0;
  for (const v of values) {
    const pattern = CODE128_PATTERNS[v];
    for (let i = 0; i < pattern.length; i += 1) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) bars.push({ x, width: w });
      x += w;
    }
  }
  return { values, checksum, bars, modules: x };
}
