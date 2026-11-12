/** SPL1 / SPL1S invite tokens. Matches docs/test-vectors/invitetoken.json (and the Android codec). */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MACROS = 'https://script.google.com/macros/';
const CODE_RE = /^[A-Z0-9]{8}$/;

export interface InviteToken { url: string; code: string; signIn: boolean }

function crc16(bytes: number[]): number {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function b32encode(bytes: number[]): string {
  let out = '', bits = 0, n = 0;
  for (const b of bytes) {
    bits = (bits << 8) | b; n += 8;
    while (n >= 5) { n -= 5; out += B32[(bits >> n) & 31]; }
    bits &= (1 << n) - 1;
  }
  if (n > 0) out += B32[(bits << (5 - n)) & 31];
  return out;
}

function b32decode(s: string): number[] | null {
  let bits = 0, n = 0;
  const out: number[] = [];
  for (const ch of s.toUpperCase()) {
    const c = ch === 'O' ? '0' : ch === 'I' || ch === 'L' ? '1' : ch;
    const v = B32.indexOf(c);
    if (v < 0) return null;
    bits = (bits << 5) | v; n += 5;
    if (n >= 8) { n -= 8; out.push((bits >> n) & 255); bits &= (1 << n) - 1; }
  }
  return out;
}

export function encodeInvite(url: string, code: string, signIn = false): string {
  const full = !url.startsWith(MACROS);
  const path = new TextEncoder().encode(full ? url : url.slice(MACROS.length));
  const codeBytes = signIn ? [] : Array.from(new TextEncoder().encode(code.toUpperCase()));
  const body = [1, (signIn ? 1 : 0) | (full ? 2 : 0), path.length, ...path, ...codeBytes];
  const crc = crc16(body);
  return (signIn ? 'SPL1S-' : 'SPL1-') + b32encode([...body, crc >> 8, crc & 255]);
}

/** Returns null for anything malformed (bad prefix, characters, length or checksum). */
export function decodeInvite(token: string): InviteToken | null {
  const t = token.trim();
  const m = /^(SPL1S?)-(.*)$/i.exec(t);
  if (!m) return null;
  const prefixSignIn = m[1]!.toUpperCase() === 'SPL1S';
  const bytes = b32decode(m[2]!);
  if (!bytes || bytes.length < 5 || bytes[0] !== 1) return null;
  const body = bytes.slice(0, -2);
  if (crc16(body) !== ((bytes[bytes.length - 2]! << 8) | bytes[bytes.length - 1]!)) return null;
  const flags = body[1]!, len = body[2]!;
  const signIn = (flags & 1) === 1, full = (flags & 2) === 2;
  if (signIn !== prefixSignIn) return null;
  const rest = body.slice(3);
  if (rest.length !== len + (signIn ? 0 : 8)) return null;
  const dec = new TextDecoder('utf-8', { fatal: false });
  const path = dec.decode(Uint8Array.from(rest.slice(0, len)));
  const code = signIn ? '' : dec.decode(Uint8Array.from(rest.slice(len)));
  if (!signIn && !CODE_RE.test(code)) return null;
  return { url: full ? path : MACROS + path, code, signIn };
}

/** Finds a token inside a pasted link (`#SPL1-…`, `?t=SPL1-…`) or plain text. */
export function extractToken(text: string): string | null {
  return /SPL1S?-[0-9A-Za-z]+/i.exec(text)?.[0] ?? null;
}
