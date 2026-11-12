/**
 * Reference client for the Spliter backend, for the PWA. Plain fetch + WebCrypto, no dependencies.
 * Copy it (and ../api/spliter-api.d.ts, money.ts, rules.ts) into the PWA. See docs/API.md for the rules this follows.
 */
import type { Actions, ErrorCode, Fail, LoginResult, RegisterResult, RecoverResult, Reply } from '../api/spliter-api.d.ts';

export const KDF_ITERATIONS = 210_000;

export class SpliterError extends Error {
  code: ErrorCode | 'NETWORK' | 'BAD_RESPONSE';
  constructor(message: string, code: ErrorCode | 'NETWORK' | 'BAD_RESPONSE') {
    super(message);
    this.name = 'SpliterError';
    this.code = code;
  }
  /** Send the user to the sign-in screen. */
  get sessionProblem() { return this.code === 'SESSION_EXPIRED' || this.code === 'AUTH_REQUIRED'; }
}

/** Only real Apps Script Web App addresses: a look-alike backend could collect passwords. */
export const isScriptUrl = (u: string) => /^https:\/\/script\.google\.com\/macros\/s\/[^/\s]+\/exec$/.test(u.trim());

const toHex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], x => parseInt(x, 16));

/** 16 random bytes as 32 hex chars: a new account's password salt. */
export const randomSaltHex = () => toHex(crypto.getRandomValues(new Uint8Array(16)));

/** One id per user action; reuse it when you retry the same write automatically. */
export const newRequestId = () => crypto.randomUUID();

/** proof = hex(PBKDF2-HMAC-SHA256(utf8(NFKC(password)), hexDecode(salt), iterations, 32 bytes)). The password is never sent. */
export async function pbkdf2Proof(password: string, saltHex: string, iterations = KDF_ITERATIONS): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations }, key, 256);
  return toHex(bits);
}

export interface ClientOptions {
  /** Called when the server says the session ended; show the sign-in screen. */
  onSessionEnded?: () => void;
  deviceLabel?: string;
  /** Override for tests */
  fetchImpl?: typeof fetch;
}

export class SpliterClient {
  readonly baseUrl: string;
  session: string | null;
  private opts: ClientOptions;

  constructor(baseUrl: string, session: string | null = null, opts: ClientOptions = {}) {
    this.baseUrl = baseUrl.trim();
    this.session = session;
    this.opts = opts;
  }

  /** What the script says about itself. Accounts need `version >= 7 && accounts`. */
  async ping(): Promise<{ message: string; version: number; apiVersion: number; accounts: boolean }> {
    let res: Response;
    try { res = await (this.opts.fetchImpl ?? fetch)(this.baseUrl, { redirect: 'follow' }); } catch { throw new SpliterError("Couldn't reach that address", 'NETWORK'); }
    const j = await res.json().catch(() => null);
    if (!j?.ok) throw new SpliterError("This doesn't look like a Spliter backend", 'BAD_RESPONSE');
    return j.data;
  }

  /**
   * Typed call. `text/plain` + no custom headers keeps it a CORS "simple request" (Apps Script cannot answer a preflight).
   * Writes get a requestId automatically so a retry after a dropped connection cannot add an expense twice.
   */
  async call<K extends keyof Actions>(action: K, params: Omit<Actions[K][0], 'action' | 'session'> & { session?: string } = {} as never, retry = true): Promise<Actions[K][1]> {
    const body: Record<string, unknown> = { action, ...(params as object) };
    if (this.session && body.session === undefined) body.session = this.session;
    if (WRITES.has(action) && body.requestId === undefined) body.requestId = newRequestId();
    let res: Response;
    try {
      res = await (this.opts.fetchImpl ?? fetch)(this.baseUrl, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
      });
    } catch {
      if (retry) { await new Promise(r => setTimeout(r, 800)); return this.call(action, params, false); }
      throw new SpliterError("Couldn't reach the server. Check your connection.", 'NETWORK');
    }
    let json: Reply<Actions[K][1]>;
    try { json = await res.json(); } catch { throw new SpliterError('Invalid server response. Check the Web App deployment (Who has access: Anyone).', 'BAD_RESPONSE'); }
    if (!json.ok) {
      const f = json as Fail;
      const err = new SpliterError(f.error, f.code);
      if (err.sessionProblem && this.session) { this.session = null; this.opts.onSessionEnded?.(); }
      throw err;
    }
    return json.data;
  }

  /* ---- account flows (they do the key derivation for you) ---- */

  async register(username: string, displayName: string, password: string): Promise<RegisterResult> {
    const salt = randomSaltHex();
    const r = await this.call('register', { username, displayName, salt, proof: await pbkdf2Proof(password, salt), deviceLabel: this.opts.deviceLabel ?? 'Web app', platform: 'WEB' });
    this.session = r.session.token;
    return r;
  }

  /** `cachedSalt` (from the last login) saves one round trip; a stale salt is retried once with a fresh one. */
  async login(username: string, password: string, cachedSalt?: string): Promise<LoginResult> {
    const attempt = async (salt: string, iterations: number) =>
      this.call('login', { username, proof: await pbkdf2Proof(password, salt, iterations), deviceLabel: this.opts.deviceLabel ?? 'Web app', platform: 'WEB' });
    let r: LoginResult;
    if (cachedSalt) {
      try { r = await attempt(cachedSalt, KDF_ITERATIONS); } catch (e) {
        if (!(e instanceof SpliterError) || e.code !== 'BAD_CREDENTIALS') throw e;
        const pre = await this.call('prelogin', { username });
        if (pre.salt === cachedSalt) throw e;
        r = await attempt(pre.salt, pre.iterations);
      }
    } else {
      const pre = await this.call('prelogin', { username });
      r = await attempt(pre.salt, pre.iterations);
    }
    this.session = r.session.token;
    return r;
  }

  async recoverPassword(username: string, recoveryCode: string, newPassword: string): Promise<RecoverResult> {
    const newSalt = randomSaltHex();
    const r = await this.call('recoverPassword', { username, recoveryCode, newSalt, newProof: await pbkdf2Proof(newPassword, newSalt), deviceLabel: this.opts.deviceLabel ?? 'Web app', platform: 'WEB' });
    this.session = r.session.token;
    return r;
  }

  async changePassword(oldPassword: string, newPassword: string, currentSalt: string): Promise<string> {
    const newSalt = randomSaltHex();
    await this.call('changePassword', { oldProof: await pbkdf2Proof(oldPassword, currentSalt), newSalt, newProof: await pbkdf2Proof(newPassword, newSalt) });
    return newSalt; // keep it as the cached salt
  }

  async logout(): Promise<void> {
    try { await this.call('logout', {}); } finally { this.session = null; }
  }
}

const WRITES = new Set<string>(['addExpense', 'updateExpense', 'deleteExpense', 'recordPayment', 'createGroup', 'joinGroup']);
