// Reference codec for Spliter invite / sign-in links. Kotlin (InviteToken.kt) and TypeScript must match it byte for byte.
//
// bytes = [0x01 version][flags][len][path utf-8][8 code chars, invites only][crc16 big-endian over everything before it]
//   flags bit0 = sign-in link (address only, no code); bit1 = "path" is a full URL (local test backends), not the part after
//   https://script.google.com/macros/
// text  = "SPL1-" (invite) or "SPL1S-" (sign-in) + Crockford base32 of the bytes (no padding)
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GOOGLE = 'https://script.google.com/macros/';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) { crc ^= b << 8; for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; }
  return crc;
}
function b32(bytes) {
  let bits = 0, acc = 0, out = '';
  for (const b of bytes) { acc = (acc << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(acc >> (bits - 5)) & 31]; bits -= 5; } acc &= (1 << bits) - 1; }
  if (bits) out += ALPHABET[(acc << (5 - bits)) & 31];
  return out;
}
function unb32(text) {
  const map = {}; [...ALPHABET].forEach((c, i) => { map[c] = i; }); Object.assign(map, { O: 0, I: 1, L: 1 });
  let bits = 0, acc = 0; const out = [];
  for (const ch of text.toUpperCase()) {
    if (!(ch in map)) return null;
    acc = (acc << 5) | map[ch]; bits += 5;
    if (bits >= 8) { out.push((acc >> (bits - 8)) & 255); bits -= 8; acc &= (1 << bits) - 1; }
  }
  return out;
}
function encode({ url, code, signIn }) {
  const raw = !url.startsWith(GOOGLE);
  const path = Buffer.from(raw ? url : url.slice(GOOGLE.length), 'utf8');
  if (path.length > 255) throw new Error('address too long');
  const bytes = [1, (signIn ? 1 : 0) | (raw ? 2 : 0), path.length, ...path];
  if (!signIn) { const c = String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 8 || [...c].some(ch => !CODE_ALPHABET.includes(ch))) throw new Error('bad code'); bytes.push(...Buffer.from(c, 'ascii')); }
  const crc = crc16(bytes); bytes.push(crc >> 8, crc & 255);
  return (signIn ? 'SPL1S-' : 'SPL1-') + b32(bytes);
}
// Returns { url, code, signIn } or null (bad prefix, characters, length, version or checksum)
function decode(text) {
  const m = /^SPL1(S?)-([0-9A-Za-z]+)$/i.exec(String(text).trim());
  if (!m) return null;
  const bytes = unb32(m[2]);
  if (!bytes || bytes.length < 5) return null;
  const crc = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
  if (crc16(bytes.slice(0, -2)) !== crc || bytes[0] !== 1) return null;
  const signIn = (bytes[1] & 1) === 1, raw = (bytes[1] & 2) === 2, len = bytes[2];
  const path = Buffer.from(bytes.slice(3, 3 + len)).toString('utf8');
  const rest = bytes.slice(3 + len, -2);
  if (signIn !== (m[1].toUpperCase() === 'S') || rest.length !== (signIn ? 0 : 8)) return null;
  const code = signIn ? '' : Buffer.from(rest).toString('ascii');
  if (!signIn && [...code].some(ch => !CODE_ALPHABET.includes(ch))) return null;
  return { url: raw ? path : GOOGLE + path, code, signIn };
}
module.exports = { encode, decode, crc16 };
