/**
 * Proves the reference TypeScript code matches the backend and the Android app, using the shared test vectors.
 * Run from the repo root:   node --experimental-strip-types docs/pwa/verify.ts [http://localhost:8787/exec]
 * With a URL (start `node backend/test/serve.js 8787` first) it also runs the live flows: email sign-up, group, email invite,
 * second account joins, forgot password. The mock backend keeps the emails it "sends" in memory; this script reads the
 * code from GET <url>/../debug/code?email= and the invite from GET <url>/../debug/mails?to=. A real deployment has no such
 * endpoint: the code arrives in the person's mailbox.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { balances, shares, suggestions } from './money.ts';
import { COMMON, cleanCode, emailKey, emailProblem, isValidEmail, normalizeEmail, passwordProblem, strength } from './rules.ts';
import { SpliterClient, SpliterError, isEmailBackend, newPasswordProof, pbkdf2Proof } from './spliterClient.ts';
import { decodeToken, encodeToken, formatCode, normalizeCode, parseInvite, webInviteLink } from './invite.ts';
import { BACKUP_HEADER, decryptBackup, encryptBackup } from './backup.ts';

const vec = (name: string) => JSON.parse(readFileSync(new URL(`../test-vectors/${name}`, import.meta.url), 'utf8'));
let n = 0;
const ok = (name: string, fn: () => void | Promise<void>) => Promise.resolve(fn()).then(() => { n++; console.log('  ok  ' + name); });
const isErr = (code: string) => (e: unknown) => e instanceof SpliterError && e.code === code;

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
await ok('email rules match emails.json', () => {
  for (const c of vec('emails.json').cases) {
    assert.equal(isValidEmail(c.input), c.valid, c.input);
    assert.equal(emailProblem(c.input) === null, c.valid, c.input);
    if (c.valid) { assert.equal(normalizeEmail(c.input), c.email, c.input); assert.equal(emailKey(c.input), c.key, c.input); }
  }
});
await ok('password rules and strength match accounts.json (incl. the email rule)', () => {
  const v = vec('accounts.json');
  for (const c of v.passwordCases) {
    assert.equal(passwordProblem(c.password, c.email), c.problem, c.password);
    assert.equal(strength(c.password, c.email), c.strength, c.password);
  }
  assert.deepEqual([...COMMON].sort(), [...v.commonPasswords].sort(), 'common password lists are identical');
  assert.equal(cleanCode(' 123 456\n'), '123456');
});
await ok('invite tokens match invitetoken.json', () => {
  const v = vec('invitetoken.json');
  for (const c of v.valid) {
    assert.equal(encodeToken(c.url, c.code, c.signIn), c.token, c.name + ' (encode)');
    assert.deepEqual(decodeToken(c.token), { url: c.url, code: c.code, signIn: c.signIn }, c.name + ' (decode)');
  }
  assert.deepEqual(decodeToken(v.lowercaseAccepted.token), { url: v.lowercaseAccepted.url, code: v.lowercaseAccepted.code, signIn: false });
  for (const c of v.invalid) assert.equal(decodeToken(c.token), null, c.name);
});
await ok('invite codes and pasted text', () => {
  assert.equal(normalizeCode('k7m2-qx9p'), 'K7M2QX9P');
  assert.equal(normalizeCode('K7M2-QX9'), null);
  assert.equal(normalizeCode('K7M2-QX90'), null, '0 is not in the alphabet');
  assert.equal(formatCode('K7M2QX9P'), 'K7M2-QX9P');
  const v = vec('invitetoken.json').valid[0];
  const link = webInviteLink('app.example.org', v.token);
  assert.deepEqual(parseInvite(`Asha invited you.\nOpen ${link}\nor use code K7M2-QX9P`), { url: v.url, code: v.code, signIn: false });
  assert.deepEqual(parseInvite(`spliter://join?t=${encodeURIComponent(v.token)}`), { url: v.url, code: v.code, signIn: false });
  assert.deepEqual(parseInvite('  k7m2qx9p '), { url: null, code: 'K7M2QX9P', signIn: false });
  assert.deepEqual(parseInvite('use K7M2-QX9P to join'), { url: null, code: 'K7M2QX9P', signIn: false });
  assert.equal(parseInvite('hello there'), null);
});
await ok('backup file (SPLITER4) decrypts like the Android app and round-trips', async () => {
  const v = vec('backup.json');
  assert.ok(v.cases.length > 0);
  for (const c of v.cases) assert.deepEqual(await decryptBackup(c.text, v.passphrase), c.plain, c.name);
  await assert.rejects(decryptBackup(v.cases[0].text, 'wrong passphrase'), /Wrong passphrase/);
  await assert.rejects(decryptBackup('nope', 'x'), /not a Spliter backup/);
  await assert.rejects(decryptBackup('SPLITER3:AAAA', 'x'), /not a Spliter backup/, 'older formats are refused');
  const again = await encryptBackup(v.cases[0].plain, 'another passphrase');
  assert.ok(again.startsWith(BACKUP_HEADER + ':'));
  assert.deepEqual(await decryptBackup(again, 'another passphrase'), v.cases[0].plain);
});

const url = process.argv[2];
if (url) {
  const stamp = String(Date.now() % 100000000);
  const asha = `asha${stamp}@gmail.com`, bala = `bala${stamp}@example.org`, chitra = `chitra${stamp}@example.org`, stranger = `nobody${stamp}@example.org`;
  const pw = 'correct horse battery', pw2 = 'Tr1p-to-Goa-2026!';
  const get = async (path: string) => (await fetch(new URL(path, url))).json();
  const codeFor = async (email: string): Promise<string> => {
    const c = (await get(`../debug/code?email=${encodeURIComponent(email)}`)).code;
    assert.match(c ?? '', /^\d{6}$/, `a code was emailed to ${email}`);
    return c;
  };
  let ended = 0;
  const api = new SpliterClient(url, null, { onSessionEnded: () => { ended++; }, deviceLabel: 'verify.ts' });
  let ashaSalt = '', groupId = '', ashaUserId = '';

  await ok(`ping reports an email backend (${url})`, async () => {
    const p = await api.ping();
    assert.ok(isEmailBackend(p), JSON.stringify(p));
    assert.equal(p.version, 9); assert.equal(p.apiVersion, 1); assert.equal(p.identity, 'email');
  });

  await ok('identify: unknown email has a stable fake salt', async () => {
    const a = await api.identify(asha), b = await api.identify(asha.toUpperCase());
    assert.equal(a.exists, false); assert.equal(a.email, asha);
    assert.equal(a.kdf, 'PBKDF2-SHA256'); assert.equal(a.iterations, 210000);
    assert.match(a.salt, /^[0-9a-f]{32}$/); assert.equal(a.salt, b.salt);
  });

  await ok('sign-up: wrong code, right code, ticket is single use, register', async () => {
    const s = await api.startSignUp(asha);
    assert.deepEqual(s, { sent: true, expiresInMinutes: 10 });
    await assert.rejects(api.startSignUp(asha), isErr('RATE_LIMITED'), '30 second cooldown between codes');
    const code = await codeFor(asha), wrong = code === '000000' ? '111111' : '000000';
    await assert.rejects(api.call('verifyEmailCode', { email: asha, purpose: 'signup', code: wrong }), isErr('BAD_CODE'));
    const v = await api.call('verifyEmailCode', { email: asha, purpose: 'signup', code });
    assert.equal(v.email, asha); assert.equal(v.expiresInMinutes, 15);
    const { salt, proof } = await newPasswordProof(pw);
    const reg = await api.call('register', { ticket: v.ticket, salt, proof, displayName: 'Asha', deviceLabel: 'verify.ts', platform: 'WEB' });
    api.session = reg.session.token; ashaSalt = reg.salt;
    assert.equal(reg.account.email, asha); assert.equal(reg.account.displayName, 'Asha'); assert.deepEqual(reg.memberships, []);
    assert.equal(reg.salt, salt);
    const { salt: s2, proof: p2 } = await newPasswordProof(pw);
    await assert.rejects(new SpliterClient(url).call('register', { ticket: v.ticket, salt: s2, proof: p2 }), isErr('TICKET_INVALID'), 'a spent ticket is dead');
    await assert.rejects(new SpliterClient(url).call('register', { ticket: 'f'.repeat(64), salt: s2, proof: p2 }), isErr('TICKET_INVALID'));
    await assert.rejects(new SpliterClient(url).call('verifyEmailCode', { email: asha, purpose: 'signup', code }), isErr('CODE_EXPIRED'), 'a spent code is dead');
  });

  await ok('one mailbox is one account (Gmail dots and +tags)', async () => {
    const variant = `a.s.h.a${stamp}+trip@googlemail.com`;
    assert.equal(emailKey(variant), emailKey(asha));
    const anon = new SpliterClient(url);
    assert.deepEqual(await anon.startSignUp(variant), { sent: false, exists: true });
    const id = await anon.identify(variant);
    assert.equal(id.exists, true); assert.equal(id.salt, ashaSalt);
    await assert.rejects(anon.call('sendEmailCode', { email: 'not an email', purpose: 'signup' }), isErr('VALIDATION'));
  });

  await ok('group, expense and home', async () => {
    const g = await api.call('createGroup', { groupName: 'Web trip', pin: '1234', cycleType: 'TRIP' });
    groupId = g.groupId; ashaUserId = g.userId;
    assert.equal(g.kind, 'GROUP');
    const exp = await api.call('addExpense', { groupId, date: '2026-01-02', item: 'Tea', amount: 12.5, paidBy: g.userId, splitAmong: [g.userId] });
    assert.ok(exp.transactionId);
    const home = await api.call('home', {});
    assert.equal(home.groups[0].spentPaise, 1250); assert.deepEqual(home.invitations, []);
    assert.equal(home.account.email, asha);
    const snap = await api.call('snapshot', { groupId }); assert.equal(snap.transactions[0].amountPaise, 1250);
    assert.equal(snap.group.canInvite, true); assert.equal('inviteCode' in snap.group, false, 'there is no shared invite code any more');
    assert.equal((await api.ping()).mode, 'SHARED');
  });

  await ok('sheet modes: a shared sheet refuses a personal ledger', async () => {
    await assert.rejects(api.call('createGroup', { groupName: 'My money', kind: 'PERSONAL' }), isErr('WRONG_SHEET_MODE'));
  });

  let code = '', inviteId = '';
  await ok('invite by email: only the invited address can join, once', async () => {
    const r = await api.inviteByEmail(groupId, [bala, `  ${bala.toUpperCase()} `, 'nope', asha]);
    assert.equal(r.groupName, 'Web trip'); assert.equal(r.role, 'Member');
    const by = Object.fromEntries(r.results.map(x => [x.email, x]));
    assert.equal(by[bala].status, 'SENT'); assert.equal(by[bala].accountExists, false);
    assert.equal(by.nope.status, 'INVALID'); assert.equal(by[asha].status, 'ALREADY_MEMBER');
    assert.equal(r.results.length, 3, 'the duplicate address was folded into one');
    code = by[bala].code!; inviteId = by[bala].inviteId!;
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(decodeToken(by[bala].token!)?.code, normalizeCode(code), 'the token carries the same code');

    const mails: { to: string; body: string }[] = await get(`../debug/mails?to=${encodeURIComponent(bala)}`);
    const inv = parseInvite(mails[mails.length - 1].body);
    assert.equal(inv?.code, normalizeCode(code), 'the code can be read from the email text');

    const pre = await new SpliterClient(url).call('checkInvite', { invite: inv!.code });
    assert.deepEqual([pre.groupName, pre.role, pre.email, pre.hasAccount, pre.invitedBy], ['Web trip', 'Member', bala, false, 'Asha']);
    const list = await api.call('listInvites', { groupId });
    assert.equal(list[0].status, 'PENDING'); assert.equal(list[0].email, bala); assert.equal(list[0].sentCount, 1);

    // somebody else with an account cannot use it, and is told which address it was for (masked)
    const other = new SpliterClient(url, null, { deviceLabel: 'stranger' });
    await other.startSignUp(stranger);
    await other.finishSignUp(stranger, await codeFor(stranger), pw, 'Stranger');
    await assert.rejects(other.joinGroup(code), (e: unknown) => e instanceof SpliterError && e.code === 'INVITE_WRONG_ACCOUNT' && /b\*\*\*@e\*\*\*\.org/.test(e.message));

    // the invited person signs up with the code in the same call
    const b = new SpliterClient(url, null, { deviceLabel: 'bala phone' });
    await b.startSignUp(bala);
    const reg = await b.finishSignUp(bala, await codeFor(bala), pw, 'Bala', code);
    assert.equal(reg.joined?.groupId, groupId); assert.equal(reg.joined?.role, 'Member'); assert.equal(reg.memberships.length, 1);
    assert.equal(reg.inviteError, undefined);
    assert.equal((await api.call('listInvites', { groupId }))[0].status, 'USED');
    await assert.rejects(new SpliterClient(url).call('checkInvite', { invite: code }), isErr('INVITE_USED'));
    await assert.rejects(other.joinGroup('AAAA-AAAA'), isErr('INVITE_INVALID'));
    const members = await b.call('listUsers', { groupId });
    assert.deepEqual(members.filter(m => m.status === 'Active').map(m => m.name).sort(), ['Asha', 'Bala']);
  });

  await ok('invite for an existing account: resend, then accept from home', async () => {
    const r = await api.inviteByEmail(groupId, [stranger]);
    assert.equal(r.results[0].status, 'SENT'); assert.equal(r.results[0].accountExists, true);
    const s = new SpliterClient(url, null, { deviceLabel: 'stranger again' });
    await s.login(stranger, pw);
    const home = await s.call('home', {});
    const inv = home.invitations.flatMap(i => (i.kind === 'email' ? [i] : []))[0];
    assert.ok(inv && inv.inviteId === r.results[0].inviteId, 'the email invite shows up on Home');
    assert.ok(inv.expiresAt);
    const re = await api.call('resendInvite', { groupId, inviteId: r.results[0].inviteId! });
    assert.equal(re.status, 'SENT'); assert.notEqual(re.code, r.results[0].code);
    await assert.rejects(s.joinGroup(r.results[0].code!), isErr('INVITE_INVALID'), 'the first code died when the invite was sent again');
    const done = await s.call('respondInvitation', { inviteId: inv.inviteId, accept: true });
    assert.equal(done.accepted, true); assert.equal(done.groupId, groupId);
    await s.logout();
  });

  await ok('sign-in: cached salt, wrong password counts, second device', async () => {
    const other = new SpliterClient(url, null, { deviceLabel: 'second' });
    const login = await other.login(asha, pw, ashaSalt); assert.equal(login.memberships.length, 1); assert.equal(login.memberships[0].isAdmin, true);
    const stale = new SpliterClient(url, null, { deviceLabel: 'stale salt' });
    assert.equal((await stale.login(asha.toUpperCase(), pw, 'ab'.repeat(16))).account.email, asha, 'a stale cached salt is repaired');
    await assert.rejects(new SpliterClient(url).login(asha, 'wrong password!'), isErr('BAD_CREDENTIALS'));
    await assert.rejects(new SpliterClient(url).login(stranger + 'x', 'wrong password!'), isErr('BAD_CREDENTIALS'), 'same answer for an unknown email');
    const sessions = await other.call('listSessions', {});
    assert.ok(sessions.length >= 3 && sessions.some(s => s.current));
    await other.call('logoutAll', { keepCurrent: true });
    assert.equal((await other.call('listSessions', {})).length, 1);
  });

  await ok('forgot password: code, ticket, new password; old sessions end', async () => {
    const anon = new SpliterClient(url, null, { deviceLabel: 'recovery' });
    assert.deepEqual(await anon.startReset(`ghost${stamp}@example.org`), { sent: true, expiresInMinutes: 10 }, 'unknown email gets the same answer');
    assert.equal((await get(`../debug/code?email=ghost${stamp}%40example.org`)).code, null, 'and nothing is sent');
    assert.deepEqual(await anon.startReset(asha), { sent: true, expiresInMinutes: 10 });
    const code = await codeFor(asha);
    await assert.rejects(anon.call('verifyEmailCode', { email: asha, purpose: 'signup', code }), isErr('CODE_EXPIRED'), 'a reset code is not a sign-up code');
    const r = await anon.finishReset(asha, code, pw2);
    assert.equal(r.account.email, asha); assert.equal(r.memberships.length, 1);
    assert.equal((await anon.call('home', {})).groups.length, 1);
    await assert.rejects(api.call('home', {}), isErr('SESSION_EXPIRED'));
    assert.equal(ended, 1, 'onSessionEnded fired');
    await assert.rejects(new SpliterClient(url).login(asha, pw), isErr('BAD_CREDENTIALS'), 'the old password is gone');
    const again = new SpliterClient(url);
    assert.equal((await again.login(asha, pw2)).account.accountId, r.account.accountId);
    const changed = await again.changePassword(pw2, pw, r.salt);
    assert.match(changed, /^[0-9a-f]{32}$/);
    assert.equal((await new SpliterClient(url).login(asha, pw, changed)).account.email, asha);
    await again.logout();
  });

  await ok('lockout: 5 wrong passwords lock the email, a reset clears it', async () => {
    const victim = `lock${stamp}@example.org`, c = new SpliterClient(url);
    await c.startSignUp(victim);
    await c.finishSignUp(victim, await codeFor(victim), pw);
    for (let i = 0; i < 5; i++) await assert.rejects(new SpliterClient(url).login(victim, 'wrong password ' + i), isErr('BAD_CREDENTIALS'));
    await assert.rejects(new SpliterClient(url).login(victim, pw), isErr('ACCOUNT_LOCKED'));
    await c.startReset(victim);
    const r = await c.finishReset(victim, await codeFor(victim), pw2);
    assert.equal(r.account.email, victim);
    assert.equal((await new SpliterClient(url).login(victim, pw2)).account.email, victim, 'the lockout is cleared');
  });
}
console.log(`\n${n} checks passed`);
