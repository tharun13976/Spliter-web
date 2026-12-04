/**
 * Reads and writes the encrypted backup file the Android app uses (SPLITER4), using only WebCrypto.
 * File = "SPLITER4" ":" base64(salt16 || iv12 || ciphertext || tag16). Key = PBKDF2-HMAC-SHA256(utf8 passphrase, salt, 210000, 32 bytes).
 * The header text is the AES-GCM additional authenticated data. Verified against docs/test-vectors/backup.json.
 * Adapted from web/docs/pwa/backup.ts (AGENT_BUILD_SPEC.md §2.3, §13.1). SPLITER4 only; older SPLITER1-3 files are rejected by callers.
 *
 * A backup holds the memberships, the accounts to sign in to again (sheet address + email) and the theme. It never holds
 * passwords, sessions or consent.
 */
export const BACKUP_HEADER = 'SPLITER4';
const ITERATIONS = 210_000;

export interface BackupMembership {
  userId: string; baseUrl: string; groupId: string; groupName: string; isAdmin: boolean;
  /** Admin | Manager | Member | Sub (informational, the sheet decides). */
  role: string;
  /** true for a personal ledger. */
  personal?: boolean;
}
export interface BackupFile {
  v: 4; exportedAt: number; activeUserId: string; memberships: BackupMembership[];
  /** Sheets to sign in to again. No passwords, no sessions. */
  accounts: { baseUrl: string; email: string }[];
  theme?: { theme?: 'system' | 'light' | 'dark'; accent?: string; dynamicColor?: boolean };
}

const utf8 = (s: string) => new TextEncoder().encode(s);

async function deriveKey(passphrase: string, salt: Uint8Array, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', utf8(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

export async function decryptBackup(text: string, passphrase: string): Promise<BackupFile> {
  const t = text.trim();
  if (!t.startsWith(BACKUP_HEADER + ':')) throw new Error('This is not a Spliter backup');
  let raw: Uint8Array;
  try { raw = Uint8Array.from(atob(t.slice(BACKUP_HEADER.length + 1)), c => c.charCodeAt(0)); } catch { throw new Error('The backup is damaged'); }
  if (raw.length < 16 + 12 + 16) throw new Error('The backup is damaged');
  const key = await deriveKey(passphrase, raw.slice(0, 16), 'decrypt');
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(16, 28) as BufferSource, additionalData: utf8(BACKUP_HEADER) as BufferSource, tagLength: 128 }, key, raw.slice(28) as BufferSource);
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('Wrong passphrase or damaged backup');
  }
}

export async function encryptBackup(file: BackupFile, passphrase: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, 'encrypt');
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: utf8(BACKUP_HEADER) as BufferSource, tagLength: 128 }, key, utf8(JSON.stringify(file)) as BufferSource));
  const out = new Uint8Array(16 + 12 + sealed.length);
  out.set(salt, 0); out.set(iv, 16); out.set(sealed, 28);
  let bin = '';
  for (const b of out) bin += String.fromCharCode(b);
  return `${BACKUP_HEADER}:${btoa(bin)}`;
}
