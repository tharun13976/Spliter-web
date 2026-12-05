/**
 * Invite tokens (SPL1-...) and invite codes. Same bytes as backend/test/invitetoken.js and InviteToken.kt.
 * Verified against docs/test-vectors/invitetoken.json. Adapted from needed/docs/pwa/invite.ts (AGENT_BUILD_SPEC.md §2.3).
 *
 * An invitation is made for one email address. The email carries the code (K7M2-QX9P) and a token that also holds the
 * backend address, so a person who installs the app can open the link or paste the token and land on the right sheet.
 *
 * bytes = [1][flags][len][path utf-8][8 code chars, invites only][crc16-ccitt-false, big-endian]
 * flags bit0 = sign-in link (address only), bit1 = the path is a full URL (local test backends)
 * text  = "SPL1-" (invite) or "SPL1S-" (sign-in) + Crockford base32, no padding
 */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GOOGLE = 'https://script.google.com/macros/';
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface DecodedToken { url: string; code: string; signIn: boolean }

function crc16(bytes: ArrayLike<number>): number {
  let crc = 0xffff;
  for (let k = 0; k < bytes.length; k++) {
    crc ^= bytes[k] << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function toB32(bytes: number[]): string {
  let bits = 0, acc = 0, out = '';
  for (const b of bytes) {
    acc = (acc << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(acc >> (bits - 5)) & 31]; bits -= 5; }
    acc &= (1 << bits) - 1;
  }
  if (bits) out += B32[(acc << (5 - bits)) & 31];
  return out;
}

function fromB32(text: string): number[] | null {
  const map = new Map<string, number>([...B32].map((c, i) => [c, i] as [string, number]));
  map.set('O', 0); map.set('I', 1); map.set('L', 1);
  let bits = 0, acc = 0;
  const out: number[] = [];
  for (const ch of text.toUpperCase()) {
    const v = map.get(ch);
    if (v === undefined) return null;
    acc = (acc << 5) | v; bits += 5;
    if (bits >= 8) { out.push((acc >> (bits - 8)) & 255); bits -= 8; acc &= (1 << bits) - 1; }
  }
  return out;
}

/** 'k7m2-qx9p' -> 'K7M2QX9P' (8 symbols) or null. The "O/I/L" typos are not guessed for codes: they are not in the alphabet. */
export function normalizeCode(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 8 && [...c].every(ch => CODE_ALPHABET.includes(ch)) ? c : null;
}
/** 'K7M2QX9P' -> 'K7M2-QX9P' */
export const formatCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export function encodeToken(url: string, code: string, signIn = false): string {
  const raw = !url.startsWith(GOOGLE);
  const path = new TextEncoder().encode(raw ? url : url.slice(GOOGLE.length));
  if (path.length > 255) throw new Error('address too long');
  const bytes = [1, (signIn ? 1 : 0) | (raw ? 2 : 0), path.length, ...path];
  if (!signIn) {
    const c = normalizeCode(code);
    if (!c) throw new Error('bad code');
    for (const ch of c) bytes.push(ch.charCodeAt(0));
  }
  const crc = crc16(bytes);
  bytes.push(crc >> 8, crc & 255);
  return (signIn ? 'SPL1S-' : 'SPL1-') + toB32(bytes);
}

/** null for a wrong prefix, characters, length, version or checksum. Case-insensitive. */
export function decodeToken(text: string): DecodedToken | null {
  const m = /^SPL1(S?)-([0-9A-Za-z]+)$/i.exec(text.trim());
  if (!m) return null;
  const bytes = fromB32(m[2]);
  if (!bytes || bytes.length < 5) return null;
  const crc = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
  if (crc16(bytes.slice(0, -2)) !== crc || bytes[0] !== 1) return null;
  const signIn = (bytes[1] & 1) === 1, raw = (bytes[1] & 2) === 2, len = bytes[2];
  const path = new TextDecoder().decode(Uint8Array.from(bytes.slice(3, 3 + len)));
  const rest = bytes.slice(3 + len, -2);
  if (signIn !== (m[1].toUpperCase() === 'S') || rest.length !== (signIn ? 0 : 8)) return null;
  const code = String.fromCharCode(...rest);
  if (!signIn && !normalizeCode(code)) return null;
  return { url: raw ? path : GOOGLE + path, code: signIn ? '' : code, signIn };
}

/**
 * Whatever a person pastes or opens: the whole email, a link such as https://app.example.org/join#SPL1-... or
 * spliter://join?t=SPL1-..., a bare token, or just the 8-symbol code. `url` is null when only a code was found
 * (the app then uses the backend it is already connected to).
 */
export function parseInvite(text: string): { url: string | null; code: string; signIn: boolean } | null {
  const tok = /SPL1S?-[0-9A-Za-z]+/i.exec(text)?.[0];
  if (tok) {
    const d = decodeToken(tok);
    if (d) return d;
  }
  const code = normalizeCode(text.trim());
  if (code) return { url: null, code, signIn: false };
  for (const w of text.split(/[\s"'<>()]+/)) {
    const c = /^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/.test(w) ? normalizeCode(w) : null;
    if (c) return { url: null, code: c, signIn: false };
  }
  return null;
}

/** The link the PWA publishes: https://<host>/join#<token>. The fragment never reaches a web server. */
export const webInviteLink = (host: string, token: string) => `https://${host}/join#${token}`;
/** The same token for the Android app. */
export const appInviteLink = (token: string) => `spliter://join?t=${encodeURIComponent(token)}`;
