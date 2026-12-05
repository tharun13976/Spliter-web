// Runs backend/Code.gs in Node with a small in-memory stand-in for Sheets, Cache, Properties and Utilities.
// No dependencies: `node backend/test/run.js`
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');

function makeSheet(name) {
  return {
    name, data: [],
    appendRow(r) { this.data.push(r.slice()); },
    setFrozenRows() {},
    getLastRow() { return this.data.length; },
    getLastColumn() { return Math.max(1, ...this.data.map(r => r.length)); },
    getDataRange() { const w = this.getLastColumn(); return { getValues: () => this.data.map(r => { const c = r.slice(); while (c.length < w) c.push(''); return c; }) }; },
    getRange(r, c, nr, nc) {
      const s = this; nr = nr || 1; nc = nc || 1;
      return {
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((s.data[r - 1 + i] || [])[c - 1 + j] ?? ''); out.push(row); } return out; },
        setValue(v) { while (s.data.length < r) s.data.push([]); const row = s.data[r - 1]; while (row.length < c - 1) row.push(''); row[c - 1] = v; return this; },
        setNumberFormat() { return this; },
        clearContent() { if (s.data[r - 1]) s.data[r - 1][c - 1] = ''; return this; },
      };
    },
    deleteRow(i) { this.data.splice(i - 1, 1); },
  };
}

function build(preset, opts) {
  opts = opts || {};
  const sheets = {};
  Object.keys(preset || {}).forEach(n => { const s = makeSheet(n); s.data = preset[n].map(r => r.slice()); sheets[n] = s; });
  const props = Object.assign({}, opts.props || {});
  const cacheStore = new Map();
  const bytes = buf => [...buf].map(b => (b > 127 ? b - 256 : b));
  let now = opts.now ? new Date(opts.now) : null;
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length === 0 && now) super(now.getTime()); else super(...a); }
    static now() { return now ? now.getTime() : RealDate.now(); }
  }
  const mails = [];
  let quota = opts.mailQuota === undefined ? 100 : opts.mailQuota;
  const ctx = {
    console, Math, JSON, Date: FakeDate, String, Object, Array, parseInt, isNaN, RegExp, Error, Number, Boolean,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n)) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({
      get: k => { const e = cacheStore.get(k); return e && e.exp > FakeDate.now() ? e.v : null; },
      put: (k, v, ttl) => cacheStore.set(k, { v: String(v), exp: FakeDate.now() + (ttl || 600) * 1000 }),
      remove: k => cacheStore.delete(k),
    }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeDigest: (a, s) => bytes(crypto.createHash('sha256').update(s).digest()),
      computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()),
      DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      formatDate: d => d.toISOString().slice(0, 10),
    },
    Session: { getScriptTimeZone: () => 'UTC' },
    MailApp: {
      sendEmail: m => { if (opts.mailBroken) throw new Error('Service invoked too many times'); quota--; mails.push({ to: m.to, subject: m.subject, body: m.body }); },
      getRemainingDailyQuota: () => quota,
    },
    ScriptApp: { getService: () => ({ getUrl: () => opts.url || 'https://script.google.com/macros/s/TESTDEPLOYMENT/exec' }) },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: { JSON: 1 } },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), ctx);
  return {
    ctx, sheets, props, mails, tokenEmail: {},
    setOpt(k, v) { opts[k] = v; },
    setNow(d) { now = d ? new RealDate(d) : null; },
    advance(ms) { now = new RealDate((now ? now.getTime() : RealDate.now()) + ms); },
    call: o => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }).t),
    get: () => JSON.parse(ctx.doGet().t),
  };
}

// The same key derivation the apps use: PBKDF2-HMAC-SHA256(NFKC(password), salt bytes, 210000, 32 bytes) -> hex
function proofOf(password, saltHex, iterations) {
  return crypto.pbkdf2Sync(Buffer.from(String(password).normalize('NFKC'), 'utf8'), Buffer.from(saltHex, 'hex'), iterations || 210000, 32, 'sha256').toString('hex');
}
const randSalt = () => crypto.randomBytes(16).toString('hex');

const ITER = 1000; // fast for tests; the server never checks the iteration count, clients decide it

// The newest sign-in code emailed to this address
function codeFor(b, email) {
  const m = b.mails.filter(x => x.to === email.toLowerCase() && /Your Spliter code is \d{6}/.test(x.body)).pop();
  return m ? /Your Spliter code is (\d{6})/.exec(m.body)[1] : null;
}
// The whole sign-up the way an app does it: email -> code -> verify -> register
function signUp(b, email, password, extra) {
  email = email.toLowerCase();
  const s = b.call({ action: 'sendEmailCode', email, purpose: 'signup' });
  if (!s.ok || !s.data.sent) return s;
  const v = b.call({ action: 'verifyEmailCode', email, purpose: 'signup', code: codeFor(b, email) });
  if (!v.ok) return v;
  const salt = randSalt();
  const r = b.call(Object.assign({ action: 'register', ticket: v.data.ticket, displayName: email.split('@')[0][0].toUpperCase() + email.split('@')[0].slice(1), salt, proof: proofOf(password, salt, ITER), deviceLabel: 'Test phone', platform: 'ANDROID' }, extra || {}));
  if (r.ok) b.tokenEmail[r.data.session.token] = email;
  return r;
}
function signIn(b, email, password, extra) {
  const pre = b.call({ action: 'identify', email });
  const r = b.call(Object.assign({ action: 'login', email, proof: proofOf(password, pre.data.salt, ITER), deviceLabel: 'Second phone', platform: 'WEB' }, extra || {}));
  if (r.ok) b.tokenEmail[r.data.session.token] = email.toLowerCase();
  return r;
}

// The admin invites an email address, the account with that address joins with the code. Returns the joinGroup response.
function joinWith(b, adminToken, groupId, memberToken, inviteExtra, joinExtra) {
  const email = b.tokenEmail[memberToken];
  const inv = b.call(Object.assign({ action: 'inviteByEmail', session: adminToken, groupId, emails: [email] }, inviteExtra || {}));
  if (!inv.ok) return inv;
  const one = inv.data.results[0];
  return b.call(Object.assign({ action: 'joinGroup', session: memberToken, invite: one.code }, joinExtra || {}));
}

module.exports = { build, proofOf, randSalt, joinWith, signUp, signIn, codeFor, ITER };
