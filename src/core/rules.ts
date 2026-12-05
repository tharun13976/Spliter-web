/**
 * Email and password rules for sign-up (same as AccountRules.kt and the backend's emailKey_/validEmail_).
 * The server only sees a derived proof, so password rules are enforced here. Verified by tests against
 * docs/test-vectors/emails.json and accounts.json. Adapted from needed/docs/pwa/rules.ts (AGENT_BUILD_SPEC.md §2.3).
 */
export const MIN_PASSWORD = 8, MAX_PASSWORD = 128;

/** Must stay identical to `commonPasswords` in docs/test-vectors/accounts.json (tests check). */
export const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', '12345678', '123456789', '1234567890', '11111111', '00000000',
  'qwertyui', 'qwerty123', 'qwertyuiop', 'iloveyou', 'admin123', 'welcome1', 'welcome123', 'letmein1', 'abc12345', 'abcd1234',
  'monkey123', 'dragon123', 'football1', 'baseball1', 'sunshine1', 'princess1', 'master123', 'changeme', 'spliter123', 'india123',
  '123123123', '987654321', 'asdfghjk', 'zxcvbnm1', 'p@ssw0rd', 'p@ssword', 'pass1234', 'test1234', 'user1234', 'login123',
]);

const EMAIL = /^[a-z0-9._%+-]{1,64}@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** What is stored and shown: trimmed and lower-cased. */
export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

/**
 * The identity key: one mailbox = one account. For gmail.com / googlemail.com the dots and anything after "+" are ignored
 * (a.b+x@gmail.com = ab@gmail.com). Other domains keep dots and tags. '' when the address has no usable local part.
 */
export function emailKey(raw: string): string {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(normalizeEmail(raw));
  if (!m) return '';
  let local = m[1], domain = m[2];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.split('+')[0].replace(/\./g, '');
  return local ? `${local}@${domain}` : '';
}

export function isValidEmail(raw: string): boolean {
  const e = normalizeEmail(raw);
  return e.length <= 254 && EMAIL.test(e) && !/\.\./.test(e) && !/^\.|\.@/.test(e) && emailKey(e) !== '';
}

/** null = acceptable. */
export function emailProblem(raw: string): string | null {
  return isValidEmail(raw) ? null : 'Enter a valid email address';
}

/** The 6-digit code from the email; people paste it with spaces, so keep digits only. */
export const cleanCode = (raw: string) => raw.replace(/\D/g, '');

/** null = acceptable. Passwords are NOT trimmed: spaces count. Length is counted in UTF-16 units like Kotlin. */
export function passwordProblem(password: string, email = ''): string | null {
  if (password.length < MIN_PASSWORD) return `At least ${MIN_PASSWORD} characters`;
  if (password.length > MAX_PASSWORD) return `At most ${MAX_PASSWORD} characters`;
  const e = normalizeEmail(email);
  if (e) {
    const p = password.toLowerCase();
    if (p === e || p === e.split('@')[0]) return "Can't be the same as your email";
  }
  if (COMMON.has(password.toLowerCase())) return 'That password is too common';
  if (new Set(password).size === 1) return 'Use more than one kind of character';
  return null;
}

export type Strength = 'weak' | 'fair' | 'good' | 'strong';
export function strength(password: string, email = ''): Strength {
  if (passwordProblem(password, email) !== null) return 'weak';
  const classes = [/\p{Ll}/u, /\p{Lu}/u, /\p{Nd}/u, /[^\p{L}\p{Nd}]/u].filter(re => re.test(password)).length;
  const points = (password.length >= 10 ? 1 : 0) + (password.length >= 14 ? 1 : 0) + (classes >= 3 ? 1 : 0);
  return (['weak', 'fair', 'good', 'strong'] as const)[Math.min(points, 3)];
}
