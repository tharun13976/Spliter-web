/**
 * Username and password rules for sign-up (same as AccountRules.kt; the backend enforces the username rules).
 * The server only sees a derived proof, so password rules are enforced here. Verified by verify.ts against docs/test-vectors.
 */
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,23}$/;
const RESERVED = new Set(['admin', 'administrator', 'root', 'spliter', 'support', 'system', 'null', 'undefined']);
export const MIN_PASSWORD = 8, MAX_PASSWORD = 128;

/** Must stay identical to `commonPasswords` in docs/test-vectors/accounts.json (verify.ts checks). */
export const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', '12345678', '123456789', '1234567890', '11111111', '00000000',
  'qwertyui', 'qwerty123', 'qwertyuiop', 'iloveyou', 'admin123', 'welcome1', 'welcome123', 'letmein1', 'abc12345', 'abcd1234',
  'monkey123', 'dragon123', 'football1', 'baseball1', 'sunshine1', 'princess1', 'master123', 'changeme', 'spliter123', 'india123',
  '123123123', '987654321', 'asdfghjk', 'zxcvbnm1', 'p@ssw0rd', 'p@ssword', 'pass1234', 'test1234', 'user1234', 'login123',
]);

export const usernameKey = (raw: string) => raw.trim().toLowerCase();

/** null = acceptable. */
export function usernameProblem(raw: string): string | null {
  const k = usernameKey(raw);
  if (!k) return 'Choose a username';
  if (k.length < 3) return 'At least 3 characters';
  if (k.length > 24) return 'At most 24 characters';
  if (!USERNAME.test(k)) return 'Use letters, digits, dot, dash or underscore, starting with a letter or digit';
  if (RESERVED.has(k)) return 'That name is reserved';
  return null;
}

/** null = acceptable. Passwords are NOT trimmed: spaces count. Length is counted in UTF-16 units like Kotlin. */
export function passwordProblem(password: string, username = ''): string | null {
  if (password.length < MIN_PASSWORD) return `At least ${MIN_PASSWORD} characters`;
  if (password.length > MAX_PASSWORD) return `At most ${MAX_PASSWORD} characters`;
  if (username.trim() && password.toLowerCase() === usernameKey(username)) return "Can't be the same as your username";
  if (COMMON.has(password.toLowerCase())) return 'That password is too common';
  if (new Set(password).size === 1) return 'Use more than one kind of character';
  return null;
}

export type Strength = 'weak' | 'fair' | 'good' | 'strong';
export function strength(password: string, username = ''): Strength {
  if (passwordProblem(password, username) !== null) return 'weak';
  const classes = [/\p{Ll}/u, /\p{Lu}/u, /\p{Nd}/u, /[^\p{L}\p{Nd}]/u].filter(re => re.test(password)).length;
  const points = (password.length >= 10 ? 1 : 0) + (password.length >= 14 ? 1 : 0) + (classes >= 3 ? 1 : 0);
  return (['weak', 'fair', 'good', 'strong'] as const)[Math.min(points, 3)];
}
