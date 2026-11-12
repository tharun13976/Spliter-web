/**
 * Reads the encrypted backup file the Android app writes (SPLITER3, and the older SPLITER2 / SPLITER1), using only WebCrypto.
 * File = HEADER ":" base64(salt16 || iv12 || ciphertext || tag16). Key = PBKDF2-HMAC-SHA256(utf8 passphrase, salt, 210000, 32 bytes).
 * The header text is the AES-GCM additional authenticated data. Verified against docs/test-vectors/backup.json.
 */
export interface BackupMembership {
  userId: string; token: string; baseUrl: string; groupId: string; groupName: string; inviteCode: string; isAdmin: boolean;
  /** SPLITER3: Admin | Manager | Member | Sub (informational, the sheet decides) and true for a personal-money space. */
  role?: string; personal?: boolean;
}
export interface BackupFile {
  v: number; exportedAt: number; activeUserId: string; memberships: BackupMembership[];
  /** SPLITER2: sheets to sign in to again. No passwords, no sessions. */
  accounts?: { baseUrl: string; username: string }[];
  /** SPLITER3: the look. Consent is never in a backup, so a new device asks again. */
  theme?: { theme?: 'system' | 'light' | 'dark'; accent?: string; dynamicColor?: boolean };
}

export async function decryptBackup(text: string, passphrase: string): Promise<BackupFile> {
  const t = text.trim();
  const header = ['SPLITER3', 'SPLITER2', 'SPLITER1'].find(h => t.startsWith(h + ':'));
  if (!header) throw new Error('This is not a Spliter backup');
  const raw = Uint8Array.from(atob(t.slice(header.length + 1)), c => c.charCodeAt(0));
  if (raw.length < 16 + 12 + 16) throw new Error('The backup is damaged');
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: raw.slice(0, 16), iterations: 210_000 }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(16, 28), additionalData: new TextEncoder().encode(header), tagLength: 128 }, key, raw.slice(28));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('Wrong passphrase or damaged backup');
  }
}
