// Public prescription IDs (?rx=... links / QR codes).
//
// Old IDs were RX-1000..RX-9999 (9,000 possibilities, Math.random) — anyone
// could guess another patient's prescription link. New IDs carry 80 bits of
// crypto-randomness, so guessing is infeasible. Old RX-#### links already
// printed/shared keep resolving: lookup is by exact rx_id either way.

// Crockford-style base32 alphabet (no I, L, O, U — avoids look-alikes).
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ID_LENGTH = 16; // 16 chars * 5 bits = 80 bits

export function generateRxId(randomBytes) {
  let bytes;
  if (typeof randomBytes === 'function') {
    bytes = randomBytes(ID_LENGTH);
  } else if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    bytes = crypto.getRandomValues(new Uint8Array(ID_LENGTH));
  } else {
    // Very old browser fallback: still far larger space than RX-####.
    bytes = Array.from({ length: ID_LENGTH }, () => Math.floor(Math.random() * 256));
  }
  let body = '';
  for (let i = 0; i < ID_LENGTH; i++) {
    body += ALPHABET[bytes[i] % 32];
  }
  // Grouped for readability when printed: RX-XXXX-XXXX-XXXX-XXXX
  const grouped = body.match(/.{4}/g).join('-');
  return `RX-${grouped}`;
}

export function isLegacyRxId(rxId) {
  return /^RX-\d{4}$/i.test(String(rxId || '').trim());
}
