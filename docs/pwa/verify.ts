/**
 * Proves the reference TypeScript code matches the backend and the Android app, using the shared test vectors.
 * Run from the repo root:   node --experimental-strip-types docs/pwa/verify.ts [http://localhost:8787/exec]
 * With a URL (start `node backend/test/serve.js` first) it also runs a live register -> group -> home -> logout flow.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { balances, shares, suggestions } from './money.ts';
import { COMMON, passwordProblem, strength, usernameKey, usernameProblem } from './rules.ts';
import { SpliterClient, SpliterError, pbkdf2Proof } from './spliterClient.ts';
import { parseInvite, plainInvite, webInviteLink } from './invite.ts';
import { decryptBackup } from './backup.ts';

const vec = (name: string) => JSON.parse(readFileSync(new URL(`../test-vectors/${name}`, import.meta.url), 'utf8'));
let n = 0;
const ok = (name: string, fn: () => void | Promise<void>) => Promise.resolve(fn()).then(() => { n++; console.log('  ok  ' + name); });

await ok('key derivation matches kdf.json (incl. NFKC, emoji)', async () => {
  for (const c of vec('kdf.json').cases) assert.equal(await pbkdf2Proof(c.password, c.saltHex, c.iterations), c.proofHex, c.name);
});
await ok('splits match splits.json', () => {
  for (const c of vec('splits.json').cases) assert.deepEqual(shares(c.total, c.ids, c.type, c.values), c.expected, c.name);
});
await ok('balances and suggested payments match balances.json', () => {
  for (const s of vec('balances.json').scenarios) {
    const bal = balances(s.members, s.txns);
    assert.deepEqual(bal, s.expected.balances, s.name + ' balances');
    assert.deepEqual(suggestions(bal), s.expected.suggestions, s.name + ' suggestions');
  }
});
await ok('username rules match usernames.json', () => {
  for (const c of vec('usernames.json').cases) {
    assert.equal(usernameKey(c.input), c.key, c.input);
    assert.equal(usernameProblem(c.input) === null, c.valid, c.input);
  }
});
await ok('password rules and strength match accounts.json', () => {
  const v = vec('accounts.json');
  for (const c of v.passwordCases) {
    assert.equal(passwordProblem(c.password, c.username), c.problem, c.password);
    assert.equal(strength(c.password, c.username), c.strength, c.password);
  }
  assert.deepEqual([...COMMON].sort(), [...v.commonPasswords].sort(), 'common password lists are identical');
});

await ok('invite parsing matches invites.json', () => {
  for (const c of vec('invites.json').cases) assert.deepEqual(parseInvite(c.input), c.expected, c.name);
  const u = 'https://script.google.com/macros/s/AKfycbxABC123/exec';
  assert.deepEqual(parseInvite(webInviteLink('app.example.org', u, 'K7M2QX')), { url: u, code: 'K7M2QX' });
  assert.deepEqual(parseInvite(plainInvite(u, 'K7M2QX')), { url: u, code: 'K7M2QX' });
});
await ok('backup files (SPLITER1, 2 and 3) decrypt like the Android app', async () => {
  const v = vec('backup.json');
  for (const c of v.cases) assert.deepEqual(await decryptBackup(c.text, v.passphrase), c.plain, c.name);
  await assert.rejects(decryptBackup(v.cases[1].text, 'wrong passphrase'), /Wrong passphrase/);
  await assert.rejects(decryptBackup('nope', 'x'), /not a Spliter backup/);
});

const url = process.argv[2];
if (url) {
  const user = 'pwa' + Date.now() % 100000000, pw = 'correct horse battery';
  await ok(`live flow against ${url}`, async () => {
    let ended = 0;
    const api = new SpliterClient(url, null, { onSessionEnded: () => { ended++; }, deviceLabel: 'verify.ts' });
    const p = await api.ping(); assert.equal(p.accounts, true);
    const chk = await api.call('checkUsername', { username: user }); assert.equal(chk.available, true);
    const reg = await api.register(user, 'PWA Tester', pw);
    assert.match(reg.recoveryCode, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    const g = await api.call('createGroup', { groupName: 'Web trip', pin: '1234', cycleType: 'TRIP' });
    const exp = await api.call('addExpense', { groupId: g.groupId, date: '2026-01-02', item: 'Tea', amount: 12.5, paidBy: g.userId, splitAmong: [g.userId] });
    assert.ok(exp.transactionId);
    const home = await api.call('home', {}); assert.equal(home.groups[0].spentPaise, 1250);
    const snap = await api.call('snapshot', { groupId: g.groupId }); assert.equal(snap.transactions[0].amountPaise, 1250);
    // a second "browser" signs in with the cached-salt shortcut, then the first one is signed out everywhere
    const other = new SpliterClient(url, null, { deviceLabel: 'second' });
    const login = await other.login(user, pw, reg.salt); assert.equal(login.memberships.length, 1);
    await other.call('logoutAll', { session: other.session! });
    await assert.rejects(api.call('home', {}), (e: unknown) => e instanceof SpliterError && e.code === 'SESSION_EXPIRED');
    assert.equal(ended, 1, 'onSessionEnded fired');
    await assert.rejects(new SpliterClient(url).login(user, 'wrong password!'), (e: unknown) => e instanceof SpliterError && e.code === 'BAD_CREDENTIALS');
  });
}
console.log(`\n${n} checks passed`);
