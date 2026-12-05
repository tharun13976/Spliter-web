/**
 * Backend transport client. Adapted from `needed/docs/pwa/spliterClient.ts` (AGENT_BUILD_SPEC.md §2.3, §4).
 *
 * Plain fetch + WebCrypto, no dependencies. `text/plain` + no custom headers keeps every call a CORS
 * "simple request" (Apps Script cannot answer a preflight). Writes get a requestId automatically so a
 * retry after a dropped connection cannot add an expense twice (§4.3). Never cache POST replies in a
 * service worker (§3.3) and never send a destination action without an explicit `groupId` coming from a
 * resolved `Space` — callers must build params from the destination `Space`, never from "whatever group
 * is open" (§3.1).
 */
import type {
  AllActions, ErrorCode, Fail, IdentifyResult, InviteEmailsResult, InviteRole, JoinResult, LoginResult,
  Ping, RecoverResult, RegisterResult, Reply, SendEmailCodeResult,
} from './spliter-api';
import { cleanCode } from '../core/rules';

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
  /** The code or ticket is gone: go back to "send me a new code". */
  get codeProblem() { return this.code === 'CODE_EXPIRED' || this.code === 'TICKET_INVALID'; }
}

/** Only real Apps Script Web App addresses: a look-alike backend could collect passwords. */
export const isScriptUrl = (u: string) => /^https:\/\/script\.google\.com\/macros\/(?:a\/[^/\s]+\/)?s\/[^/\s]+\/exec$/.test(u.trim());

/** A usable backend answers with email identity (script version 9 or newer). */
export const isEmailBackend = (p: Ping) => p.accounts === true && p.identity === 'email' && p.version >= 9;

const toHex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], x => parseInt(x, 16));

/** 16 random bytes as 32 hex chars: a new password salt. */
export const randomSaltHex = () => toHex(crypto.getRandomValues(new Uint8Array(16)));

/** One id per user action; reuse it when you retry the same write automatically. */
export const newRequestId = () => crypto.randomUUID();

/** proof = hex(PBKDF2-HMAC-SHA256(utf8(NFKC(password)), hexDecode(salt), iterations, 32 bytes)). The password is never sent. */
export async function pbkdf2Proof(password: string, saltHex: string, iterations = KDF_ITERATIONS): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex) as BufferSource, iterations }, key, 256);
  return toHex(bits);
}

/** A fresh salt plus the proof for a new password: what register, recoverPassword and changePassword need. */
export async function newPasswordProof(password: string): Promise<{ salt: string; proof: string }> {
  const salt = randomSaltHex();
  return { salt, proof: await pbkdf2Proof(password, salt) };
}

export interface ClientOptions {
  /** Called when the server says the session ended; show the sign-in screen. */
  onSessionEnded?: () => void;
  deviceLabel?: string;
  /** Override for tests */
  fetchImpl?: typeof fetch;
}

type Distribute<T> = T extends unknown ? Omit<T, 'action' | 'session'> & { session?: string } : never;
type Req<K extends keyof AllActions> = Distribute<AllActions[K][0]>;

const WRITES = new Set<string>(['addExpense', 'updateExpense', 'deleteExpense', 'recordPayment', 'createGroup', 'joinGroup']);
// Safe to send twice after a dropped connection: reads, and writes (they carry a requestId). Not the email-code and register steps.
const READS = new Set<string>(['identify', 'checkInvite', 'home', 'snapshot', 'getGroup', 'listUsers', 'getTransactions', 'getBalances', 'listInvites', 'listPeople', 'listBills', 'listBudgets', 'listSessions', 'exportMyData']);

export class SpliterClient {
  readonly baseUrl: string;
  session: string | null;
  private opts: ClientOptions;

  constructor(baseUrl: string, session: string | null = null, opts: ClientOptions = {}) {
    this.baseUrl = baseUrl.trim();
    this.session = session;
    this.opts = opts;
  }

  private get device() { return this.opts.deviceLabel ?? 'Web app'; }

  /** What the script says about itself. Accounts need `isEmailBackend(ping)`. */
  async ping(): Promise<Ping> {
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
  async call<K extends keyof AllActions>(action: K, params: Req<K> = {} as Req<K>, retry = true): Promise<AllActions[K][1]> {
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
      // Only calls that are safe to repeat are retried: reads, and writes that carry a requestId (set above)
      if (retry && (WRITES.has(action) || READS.has(action))) { await new Promise(r => setTimeout(r, 800)); return this.call(action, { ...(params as object), ...(body.requestId === undefined ? {} : { requestId: body.requestId }) } as Req<K>, false); }
      throw new SpliterError("Couldn't reach the server. Check your connection.", 'NETWORK');
    }
    let json: Reply<AllActions[K][1]>;
    try { json = await res.json(); } catch { throw new SpliterError('Invalid server response. Check the Web App deployment (Who has access: Anyone).', 'BAD_RESPONSE'); }
    if (!json.ok) {
      const f = json as Fail;
      const err = new SpliterError(f.error, f.code);
      if (err.sessionProblem && this.session) { this.session = null; this.opts.onSessionEnded?.(); }
      throw err;
    }
    return json.data;
  }

  /* ---- step 1 of everything ---- */

  /** Does this email have an account? Also gives the salt and iteration count for the password proof. */
  identify(email: string): Promise<IdentifyResult> { return this.call('identify', { email }); }

  /* ---- sign-up: email code, then password ---- */

  /** `{sent:false, exists:true}` means the email already has an account: show sign-in instead. */
  startSignUp(email: string): Promise<SendEmailCodeResult> { return this.call('sendEmailCode', { email, purpose: 'signup' }); }

  /** Checks the 6-digit code, then creates the account. `invite` (XXXX-XXXX) joins its group in the same call. */
  async finishSignUp(email: string, code: string, password: string, displayName?: string, invite?: string): Promise<RegisterResult> {
    const v = await this.call('verifyEmailCode', { email, purpose: 'signup', code: cleanCode(code) });
    const { salt, proof } = await newPasswordProof(password);
    const r = await this.call('register', { ticket: v.ticket, salt, proof, displayName, invite, deviceLabel: this.device, platform: 'WEB' });
    this.session = r.session.token;
    return r;
  }

  /* ---- sign-in ---- */

  /** `cachedSalt` (from the last login) saves one round trip; a stale salt is retried once with a fresh one. */
  async login(email: string, password: string, cachedSalt?: string, invite?: string): Promise<LoginResult> {
    const attempt = async (salt: string, iterations: number) =>
      this.call('login', { email, proof: await pbkdf2Proof(password, salt, iterations), invite, deviceLabel: this.device, platform: 'WEB' });
    let r: LoginResult;
    if (cachedSalt) {
      try { r = await attempt(cachedSalt, KDF_ITERATIONS); } catch (e) {
        if (!(e instanceof SpliterError) || e.code !== 'BAD_CREDENTIALS') throw e;
        const pre = await this.identify(email);
        if (pre.salt === cachedSalt) throw e;
        r = await attempt(pre.salt, pre.iterations);
      }
    } else {
      const pre = await this.identify(email);
      r = await attempt(pre.salt, pre.iterations);
    }
    this.session = r.session.token;
    return r;
  }

  /* ---- forgot password ---- */

  /** Always answers `{sent:true}` for a well-formed email, so addresses can't be probed. */
  startReset(email: string): Promise<SendEmailCodeResult> { return this.call('sendEmailCode', { email, purpose: 'reset' }); }

  /** Checks the code, sets the new password and signs this device in. Every other session ends. */
  async finishReset(email: string, code: string, newPassword: string): Promise<RecoverResult> {
    const v = await this.call('verifyEmailCode', { email, purpose: 'reset', code: cleanCode(code) });
    const { salt, proof } = await newPasswordProof(newPassword);
    const r = await this.call('recoverPassword', { ticket: v.ticket, newSalt: salt, newProof: proof, deviceLabel: this.device, platform: 'WEB' });
    this.session = r.session.token;
    return r;
  }

  /* ---- signed in ---- */

  /** Returns the new salt: keep it as the cached salt. */
  async changePassword(oldPassword: string, newPassword: string, currentSalt: string): Promise<string> {
    const n = await newPasswordProof(newPassword);
    await this.call('changePassword', { oldProof: await pbkdf2Proof(oldPassword, currentSalt), newSalt: n.salt, newProof: n.proof });
    return n.salt;
  }

  async deleteAccount(password: string, currentSalt: string): Promise<void> {
    await this.call('deleteAccount', { proof: await pbkdf2Proof(password, currentSalt) });
    this.session = null;
  }

  async logout(): Promise<void> {
    try { await this.call('logout', {}); } finally { this.session = null; }
  }

  /** Invite people by email (max 10). Each result says SENT, EMAIL_FAILED (share `code`/`token` by hand), ALREADY_MEMBER, INVALID or LIMIT. */
  inviteByEmail(groupId: string, emails: string[], role: InviteRole = 'Member'): Promise<InviteEmailsResult> {
    return this.call('inviteByEmail', { groupId, emails, role });
  }

  /** Redeem the code from an invite email. Only the account the invite was made for can. */
  joinGroup(invite: string): Promise<JoinResult> { return this.call('joinGroup', { invite }); }
}

/** A registry of one SpliterClient per backend (AGENT_BUILD_SPEC.md §3.1: a user may be signed in to several backends). */
export class ClientRegistry {
  private clients = new Map<string, SpliterClient>();

  get(backendId: string, baseUrl: string, session: string | null, opts: ClientOptions = {}): SpliterClient {
    let c = this.clients.get(backendId);
    if (!c) { c = new SpliterClient(baseUrl, session, opts); this.clients.set(backendId, c); }
    else if (session !== undefined) c.session = session;
    return c;
  }

  /** Pre-registers a client under a fixed id so `get()` returns it unchanged — used for Demo mode's in-memory adapter. */
  register(backendId: string, client: SpliterClient): void { this.clients.set(backendId, client); }

  drop(backendId: string): void { this.clients.delete(backendId); }
}

export const clientRegistry = new ClientRegistry();
