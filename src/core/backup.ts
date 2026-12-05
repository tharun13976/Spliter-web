/**
 * Reads and writes the encrypted backup file the Android app uses (SPLITER4), using only WebCrypto.
 * File = "SPLITER4" ":" base64(salt16 || iv12 || ciphertext || tag16). Key = PBKDF2-HMAC-SHA256(utf8 passphrase, salt, 210000, 32 bytes).
 * The header text is the AES-GCM additional authenticated data. Verified against docs/test-vectors/backup.json.
 * Adapted from needed/docs/pwa/backup.ts (AGENT_BUILD_SPEC.md §2.3, §13.1). SPLITER4 only; older SPLITER1-3 files are rejected by callers.
 *
 * A backup holds the memberships, the accounts to sign in to again (sheet address + email) and the theme. It never holds
 * passwords, sessions or consent.
 */
export const BACKUP_HEADER = 'SPLITER4';
const ITERATIONS = 210_000;

export interface BackupMembership {
  userId: string; baseUrl: string; groupId: string; groupName: string; isAdmin: boolean;
  /** Admin | Manager | Member | Sub (informational, the sheet decides). */
  role: 'Admin' | 'Manager' | 'Member' | 'Sub';
  /** true for a personal ledger. */
  personal?: boolean;
}
export interface BackupMessageMark {
  id: string;
  createdAt: number;
  direction: 'OUT' | 'IN';
  amountPaise: number;
  counterparty?: string;
  reference?: string;
  date?: string;
  source: 'PASTE' | 'SCREENSHOT_SCAN';
  status: 'TO_REVIEW' | 'ADDED' | 'SKIPPED';
  addedTo?: { backendId: string; groupId: string; transactionId: string };
}
export interface BackupFile {
  v: 4; exportedAt: number; activeUserId: string; memberships: BackupMembership[];
  /** Sheets to sign in to again. No passwords, no sessions. */
  accounts: { baseUrl: string; email: string }[];
  theme?: { theme?: 'system' | 'light' | 'dark'; accent?: string; dynamicColor?: boolean };
  messageMarks?: BackupMessageMark[];
}

const utf8 = (s: string) => new TextEncoder().encode(s);

function parseBackupPayload(value: unknown): BackupFile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Unsupported or damaged backup');
  const raw = value as Record<string, unknown>;
  const roles = ['Admin', 'Manager', 'Member', 'Sub'];
  if (raw.v !== 4 || !Number.isFinite(raw.exportedAt) || typeof raw.activeUserId !== 'string' ||
      !Array.isArray(raw.memberships) || !Array.isArray(raw.accounts)) {
    throw new Error('Unsupported or damaged backup');
  }

  const memberships: BackupMembership[] = raw.memberships.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Unsupported or damaged backup');
    const row = item as Record<string, unknown>;
    if (typeof row.userId !== 'string' || typeof row.baseUrl !== 'string' || typeof row.groupId !== 'string' ||
        typeof row.groupName !== 'string' || typeof row.isAdmin !== 'boolean' || !roles.includes(String(row.role)) ||
        (row.personal !== undefined && typeof row.personal !== 'boolean')) throw new Error('Unsupported or damaged backup');
    return { userId: row.userId, baseUrl: row.baseUrl, groupId: row.groupId, groupName: row.groupName,
      isAdmin: row.isAdmin, role: row.role as BackupMembership['role'], ...(row.personal === undefined ? {} : { personal: row.personal }) };
  });

  const accounts = raw.accounts.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Unsupported or damaged backup');
    const account = item as Record<string, unknown>;
    if (typeof account.baseUrl !== 'string' || typeof account.email !== 'string') throw new Error('Unsupported or damaged backup');
    return { baseUrl: account.baseUrl, email: account.email };
  });

  let theme: BackupFile['theme'];
  if (raw.theme !== undefined) {
    if (!raw.theme || typeof raw.theme !== 'object' || Array.isArray(raw.theme)) throw new Error('Unsupported or damaged backup');
    const value = raw.theme as Record<string, unknown>;
    if ((value.theme !== undefined && !['system', 'light', 'dark'].includes(String(value.theme))) ||
        (value.accent !== undefined && typeof value.accent !== 'string') ||
        (value.dynamicColor !== undefined && typeof value.dynamicColor !== 'boolean')) throw new Error('Unsupported or damaged backup');
    theme = {
      ...(value.theme === undefined ? {} : { theme: value.theme as NonNullable<BackupFile['theme']>['theme'] }),
      ...(value.accent === undefined ? {} : { accent: value.accent as string }),
      ...(value.dynamicColor === undefined ? {} : { dynamicColor: value.dynamicColor as boolean }),
    };
  }

  let messageMarks: BackupMessageMark[] | undefined;
  if (raw.messageMarks !== undefined) {
    if (!Array.isArray(raw.messageMarks)) throw new Error('Unsupported or damaged backup');
    messageMarks = raw.messageMarks.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Unsupported or damaged backup');
      const mark = item as Record<string, unknown>;
      if (typeof mark.id !== 'string' || !Number.isFinite(mark.createdAt) ||
          !['OUT', 'IN'].includes(String(mark.direction)) || !Number.isSafeInteger(mark.amountPaise) ||
          !['PASTE', 'SCREENSHOT_SCAN'].includes(String(mark.source)) ||
          !['TO_REVIEW', 'ADDED', 'SKIPPED'].includes(String(mark.status)) ||
          (mark.counterparty !== undefined && typeof mark.counterparty !== 'string') ||
          (mark.reference !== undefined && typeof mark.reference !== 'string') ||
          (mark.date !== undefined && typeof mark.date !== 'string')) throw new Error('Unsupported or damaged backup');
      let addedTo: BackupMessageMark['addedTo'];
      if (mark.addedTo !== undefined) {
        if (!mark.addedTo || typeof mark.addedTo !== 'object' || Array.isArray(mark.addedTo)) throw new Error('Unsupported or damaged backup');
        const target = mark.addedTo as Record<string, unknown>;
        if (typeof target.backendId !== 'string' || typeof target.groupId !== 'string' || typeof target.transactionId !== 'string') throw new Error('Unsupported or damaged backup');
        addedTo = { backendId: target.backendId, groupId: target.groupId, transactionId: target.transactionId };
      }
      return {
        id: mark.id, createdAt: mark.createdAt as number, direction: mark.direction as BackupMessageMark['direction'],
        amountPaise: mark.amountPaise as number,
        ...(mark.counterparty === undefined ? {} : { counterparty: mark.counterparty as string }),
        ...(mark.reference === undefined ? {} : { reference: mark.reference as string }),
        ...(mark.date === undefined ? {} : { date: mark.date as string }),
        source: mark.source as BackupMessageMark['source'], status: mark.status as BackupMessageMark['status'],
        ...(addedTo ? { addedTo } : {}),
      };
    });
  }

  return {
    v: 4, exportedAt: raw.exportedAt as number, activeUserId: raw.activeUserId,
    memberships, accounts, ...(theme ? { theme } : {}), ...(messageMarks ? { messageMarks } : {}),
  };
}

async function deriveKey(passphrase: string, salt: Uint8Array, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', utf8(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

export async function decryptBackup(text: string, passphrase: string): Promise<BackupFile> {
  const t = text.trim();
  if (/^SPLITER[1-3]:/.test(t)) throw new Error('Unsupported older backup');
  if (!t.startsWith(BACKUP_HEADER + ':')) throw new Error('This is not a Spliter backup');
  let raw: Uint8Array;
  try { raw = Uint8Array.from(atob(t.slice(BACKUP_HEADER.length + 1)), c => c.charCodeAt(0)); } catch { throw new Error('The backup is damaged'); }
  if (raw.length < 16 + 12 + 16) throw new Error('The backup is damaged');
  const key = await deriveKey(passphrase, raw.slice(0, 16), 'decrypt');
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(16, 28) as BufferSource, additionalData: utf8(BACKUP_HEADER) as BufferSource, tagLength: 128 }, key, raw.slice(28) as BufferSource);
    return parseBackupPayload(JSON.parse(new TextDecoder().decode(plain)));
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
