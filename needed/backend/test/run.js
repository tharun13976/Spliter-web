// Accounts (email identity), sessions, groups. `node backend/test/run.js`
const assert = require('assert');
const { build, proofOf, randSalt, joinWith, signUp, signIn, codeFor, ITER } = require('./harness');
let passed = 0;
function t(name, fn) { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; } }
const MIN = 60 * 1000;

console.log('email identity');
t('GET reports email identity, version 9 and the sheet mode', () => {
  const b = build(); const g = b.get();
  assert.equal(g.data.accounts, true); assert.equal(g.data.apiVersion, 1); assert.equal(g.data.version, 9); assert.equal(g.data.identity, 'email'); assert.equal(g.data.mode, '');
});

t('sign-up: code by email -> verify -> register; the code is 6 digits and the account is the lower-cased address', () => {
  const b = build();
  const s = b.call({ action: 'sendEmailCode', email: 'Asha.K@Gmail.com', purpose: 'signup' });
  assert(s.ok && s.data.sent && s.data.expiresInMinutes === 10, JSON.stringify(s));
  assert.equal(b.mails.length, 1); assert.equal(b.mails[0].to, 'asha.k@gmail.com'); assert(/^Spliter code \d{6}$/.test(b.mails[0].subject));
  const code = codeFor(b, 'asha.k@gmail.com');
  const v = b.call({ action: 'verifyEmailCode', email: 'asha.k@gmail.com', purpose: 'signup', code }); assert(v.ok && v.data.ticket.length === 64, JSON.stringify(v));
  const salt = randSalt();
  const r = b.call({ action: 'register', ticket: v.data.ticket, displayName: 'Asha', salt, proof: proofOf('correct horse battery', salt, ITER), deviceLabel: 'Test phone', platform: 'ANDROID' });
  assert(r.ok, JSON.stringify(r)); assert.equal(r.data.account.email, 'asha.k@gmail.com'); assert.equal(r.data.session.token.length, 64); assert.deepEqual(r.data.memberships, []);
  assert(!('recoveryCode' in r.data), 'no recovery code any more: the email is the recovery');
});

t('identify says whether an account exists; unknown emails get a stable fake salt', () => {
  const b = build(); const r = signUp(b, 'asha@gmail.com', 'right password');
  const known = b.call({ action: 'identify', email: 'ASHA@gmail.com' }).data; assert(known.exists); assert.equal(known.salt, r.data.salt); assert.equal(known.iterations, 210000);
  const g1 = b.call({ action: 'identify', email: 'ghost@example.com' }).data, g2 = b.call({ action: 'identify', email: 'ghost@example.com' }).data;
  assert(!g1.exists); assert.equal(g1.salt, g2.salt); assert(/^[0-9a-f]{32}$/.test(g1.salt)); assert.notEqual(g1.salt, r.data.salt);
  assert.equal(b.call({ action: 'identify', email: 'not an email' }).code, 'VALIDATION');
});

t('one mailbox, one account: Gmail dots, +tags and googlemail.com are the same address', () => {
  const b = build(); assert(signUp(b, 'asha.k@gmail.com', 'right password').ok);
  ['ashak@gmail.com', 'a.s.h.a.k+tag@gmail.com', 'ASHAK@googlemail.com'].forEach(e => {
    const s = b.call({ action: 'sendEmailCode', email: e, purpose: 'signup' });
    assert(s.ok && s.data.sent === false && s.data.exists === true, e + ' ' + JSON.stringify(s));
  });
  assert.equal(b.mails.length, 1, 'no code is sent for an address that already has an account');
  assert(signUp(b, 'ashak@example.com', 'right password').ok, 'other domains keep dots and tags as they are');
  assert(signUp(b, 'ashak+x@example.com', 'right password').ok);
});

t('code rules: 5 wrong tries burn the code, 10 minutes expiry, 30 second pause between sends, 6 sends an hour', () => {
  const b = build(); const mail = 'bala@gmail.com';
  assert(b.call({ action: 'sendEmailCode', email: mail, purpose: 'signup' }).ok);
  assert.equal(b.call({ action: 'sendEmailCode', email: mail, purpose: 'signup' }).code, 'RATE_LIMITED', 'cooldown');
  const good = codeFor(b, mail), wrong = good === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) assert.equal(b.call({ action: 'verifyEmailCode', email: mail, purpose: 'signup', code: wrong }).code, 'BAD_CODE');
  assert.equal(b.call({ action: 'verifyEmailCode', email: mail, purpose: 'signup', code: wrong }).code, 'CODE_EXPIRED');
  assert.equal(b.call({ action: 'verifyEmailCode', email: mail, purpose: 'signup', code: good }).code, 'CODE_EXPIRED', 'the right code no longer works after too many wrong ones');
  b.advance(31 * 1000); assert(b.call({ action: 'sendEmailCode', email: mail, purpose: 'signup' }).ok);
  b.advance(11 * MIN); assert.equal(b.call({ action: 'verifyEmailCode', email: mail, purpose: 'signup', code: codeFor(b, mail) }).code, 'CODE_EXPIRED');
  for (let i = 0; i < 5; i++) { b.advance(40 * 1000); b.call({ action: 'sendEmailCode', email: mail, purpose: 'signup' }); }
  b.advance(40 * 1000); assert.equal(b.call({ action: 'sendEmailCode', email: mail, purpose: 'signup' }).code, 'RATE_LIMITED', 'hourly cap');
});

t('a ticket works once, only for its purpose, and only for 15 minutes', () => {
  const b = build(); const mail = 'chitra@gmail.com';
  b.call({ action: 'sendEmailCode', email: mail, purpose: 'signup' });
  const tk = b.call({ action: 'verifyEmailCode', email: mail, purpose: 'signup', code: codeFor(b, mail) }).data.ticket;
  const s1 = randSalt(), bad = { salt: s1, proof: proofOf('pw one 1234', s1, ITER) };
  assert.equal(b.call({ action: 'recoverPassword', ticket: tk, newSalt: bad.salt, newProof: bad.proof }).code, 'TICKET_INVALID', 'a signup ticket cannot reset a password');
  const ok = b.call({ action: 'register', ticket: tk, salt: bad.salt, proof: bad.proof }); assert(ok.ok, JSON.stringify(ok));
  assert.equal(b.call({ action: 'register', ticket: tk, salt: bad.salt, proof: bad.proof }).code, 'TICKET_INVALID', 'single use');
  b.advance(40 * 1000); b.call({ action: 'sendEmailCode', email: 'x@gmail.com', purpose: 'signup' });
  const old = b.call({ action: 'verifyEmailCode', email: 'x@gmail.com', purpose: 'signup', code: codeFor(b, 'x@gmail.com') }).data.ticket;
  b.advance(16 * MIN); assert.equal(b.call({ action: 'register', ticket: old, salt: bad.salt, proof: bad.proof }).code, 'TICKET_INVALID');
  assert.equal(b.call({ action: 'register', ticket: 'f'.repeat(64), salt: bad.salt, proof: bad.proof }).code, 'TICKET_INVALID');
  assert.equal(b.call({ action: 'register', ticket: tk, salt: 'zz', proof: 'zz' }).code, 'VALIDATION');
});

t('login works, wrong password and unknown email look the same, 5 failures lock the account', () => {
  const b = build(); signUp(b, 'asha@gmail.com', 'right password');
  const ok = signIn(b, 'asha@gmail.com', 'right password'); assert(ok.ok); assert.equal(ok.data.session.token.length, 64);
  const wrong = signIn(b, 'asha@gmail.com', 'wrong password'), ghost = signIn(b, 'nobody@gmail.com', 'wrong password');
  assert.equal(wrong.code, 'BAD_CREDENTIALS'); assert.equal(ghost.code, 'BAD_CREDENTIALS'); assert.equal(wrong.error, ghost.error);
  for (let i = 0; i < 4; i++) signIn(b, 'asha@gmail.com', 'nope ' + i);
  assert.equal(signIn(b, 'asha@gmail.com', 'right password').code, 'ACCOUNT_LOCKED');
  b.advance(16 * MIN);
  assert(signIn(b, 'asha@gmail.com', 'right password').ok, 'unlocks after 15 minutes');
});

t('the sheet never contains the password, the proof, a session token or an email code', () => {
  const b = build(); const mail = 'asha@gmail.com';
  b.call({ action: 'sendEmailCode', email: mail, purpose: 'signup' });
  const code = codeFor(b, mail), v = b.call({ action: 'verifyEmailCode', email: mail, purpose: 'signup', code }).data;
  const salt = randSalt(), proof = proofOf('super secret pw', salt, ITER);
  const r = b.call({ action: 'register', ticket: v.ticket, salt, proof });
  const dump = JSON.stringify(Object.values(b.sheets).map(s => s.data));
  assert(!dump.includes(proof) && !dump.includes('super secret pw') && !dump.includes(r.data.session.token) && !dump.includes(v.ticket) && !dump.includes('"' + code + '"'));
});

t('sessions: logout revokes, expiry, sliding renewal, list and revoke devices', () => {
  const b = build(); const a = signUp(b, 'asha@gmail.com', 'right password').data, other = signIn(b, 'asha@gmail.com', 'right password').data;
  assert.equal(b.call({ action: 'listSessions', session: a.session.token }).data.length, 2);
  assert(b.call({ action: 'logout', session: other.session.token }).ok);
  assert.equal(b.call({ action: 'home', session: other.session.token }).code, 'SESSION_EXPIRED');
  assert(b.call({ action: 'home', session: a.session.token }).ok);
  b.advance(29 * 86400000); assert(b.call({ action: 'home', session: a.session.token }).ok, 'still valid on day 29 and renewed');
  b.advance(29 * 86400000); assert(b.call({ action: 'home', session: a.session.token }).ok, 'sliding expiry kept it alive');
  b.advance(31 * 86400000); assert.equal(b.call({ action: 'home', session: a.session.token }).code, 'SESSION_EXPIRED');
  assert.equal(b.call({ action: 'home', session: 'garbage' }).code, 'AUTH_REQUIRED');
});

t('absolute session lifetime is capped at 180 days', () => {
  const b = build(); const a = signUp(b, 'asha@gmail.com', 'right password').data;
  for (let i = 0; i < 8; i++) { b.advance(25 * 86400000); const r = b.call({ action: 'home', session: a.session.token }); if (!r.ok) { assert(i >= 6, 'expired too early: ' + i); return; } }
  assert.fail('session should have expired by 200 days');
});

t('change password revokes other sessions; old password stops working', () => {
  const b = build(); const a = signUp(b, 'asha@gmail.com', 'old password 1').data, other = signIn(b, 'asha@gmail.com', 'old password 1').data;
  const ns = randSalt();
  const bad = b.call({ action: 'changePassword', session: a.session.token, oldProof: proofOf('not it', a.salt, ITER), newSalt: ns, newProof: proofOf('new password 2', ns, ITER) }); assert.equal(bad.code, 'BAD_CREDENTIALS');
  const ok = b.call({ action: 'changePassword', session: a.session.token, oldProof: proofOf('old password 1', a.salt, ITER), newSalt: ns, newProof: proofOf('new password 2', ns, ITER) }); assert(ok.ok, JSON.stringify(ok));
  assert.equal(b.call({ action: 'home', session: other.session.token }).code, 'SESSION_EXPIRED');
  assert(b.call({ action: 'home', session: a.session.token }).ok);
  assert(!signIn(b, 'asha@gmail.com', 'old password 1').ok); assert(signIn(b, 'asha@gmail.com', 'new password 2').ok);
});

t('forgot password: a code emailed to the account sets a new password and ends every session', () => {
  const b = build(); const mail = 'asha@gmail.com'; const a = signUp(b, mail, 'forgotten pw').data;
  b.advance(40 * 1000);
  assert(b.call({ action: 'sendEmailCode', email: mail, purpose: 'reset' }).ok);
  const tk = b.call({ action: 'verifyEmailCode', email: mail, purpose: 'reset', code: codeFor(b, mail) }).data.ticket, ns = randSalt();
  const ok = b.call({ action: 'recoverPassword', ticket: tk, newSalt: ns, newProof: proofOf('brand new pw', ns, ITER), deviceLabel: 'New phone' });
  assert(ok.ok, JSON.stringify(ok)); assert.equal(ok.data.account.email, mail);
  assert.equal(b.call({ action: 'home', session: a.session.token }).code, 'SESSION_EXPIRED');
  assert(signIn(b, mail, 'brand new pw').ok); assert(!signIn(b, mail, 'forgotten pw').ok);
  assert.equal(b.call({ action: 'recoverPassword', ticket: tk, newSalt: ns, newProof: proofOf('hijack pw 1', ns, ITER) }).code, 'TICKET_INVALID');
});

t('forgot password for an unknown email answers the same and sends nothing; proving the mailbox also clears a lock', () => {
  const b = build(); const before = b.mails.length;
  const r = b.call({ action: 'sendEmailCode', email: 'ghost@gmail.com', purpose: 'reset' }); assert(r.ok && r.data.sent === true); assert.equal(b.mails.length, before);
  signUp(b, 'asha@gmail.com', 'right password');
  for (let i = 0; i < 5; i++) signIn(b, 'asha@gmail.com', 'nope ' + i);
  assert.equal(signIn(b, 'asha@gmail.com', 'right password').code, 'ACCOUNT_LOCKED');
  b.advance(40 * 1000); b.call({ action: 'sendEmailCode', email: 'asha@gmail.com', purpose: 'reset' });
  const tk = b.call({ action: 'verifyEmailCode', email: 'asha@gmail.com', purpose: 'reset', code: codeFor(b, 'asha@gmail.com') }).data.ticket, ns = randSalt();
  assert(b.call({ action: 'recoverPassword', ticket: tk, newSalt: ns, newProof: proofOf('fresh start 1', ns, ITER) }).ok);
  assert(signIn(b, 'asha@gmail.com', 'fresh start 1').ok);
});

t('email problems are reported, not hidden: broken mail service and the daily quota', () => {
  const b = build(null, { mailBroken: true });
  assert.equal(b.call({ action: 'sendEmailCode', email: 'a@gmail.com', purpose: 'signup' }).code, 'EMAIL_FAILED');
  const q = build(null, { mailQuota: 1 });
  assert.equal(q.call({ action: 'sendEmailCode', email: 'a@gmail.com', purpose: 'signup' }).code, 'EMAIL_LIMIT');
});

console.log('sheet mode (shared groups or one personal ledger)');
t('a sheet is either shared groups or a personal ledger, never both', () => {
  const b = build(); const a = signUp(b, 'asha@gmail.com', 'right password').data;
  const p = b.call({ action: 'createGroup', session: a.session.token, groupName: 'My ledger', kind: 'PERSONAL', adminName: 'Asha' }); assert(p.ok, JSON.stringify(p));
  assert.equal(b.get().data.mode, 'PERSONAL');
  assert.equal(b.call({ action: 'createGroup', session: a.session.token, groupName: 'Goa', pin: '1234' }).code, 'WRONG_SHEET_MODE');
  assert.equal(signUp(b, 'bala@gmail.com', 'other password').code, 'PERSONAL_SHEET_TAKEN', 'nobody else can register on a personal sheet');
  const s = build(); const c = signUp(s, 'asha@gmail.com', 'right password').data;
  assert(s.call({ action: 'createGroup', session: c.session.token, groupName: 'Goa', pin: '1234' }).ok); assert.equal(s.get().data.mode, 'SHARED');
  assert.equal(s.call({ action: 'createGroup', session: c.session.token, groupName: 'Mine', kind: 'PERSONAL' }).code, 'WRONG_SHEET_MODE');
});

t('a personal ledger cannot be made on a sheet where other people already have accounts', () => {
  const b = build(); const a = signUp(b, 'asha@gmail.com', 'right password').data; signUp(b, 'bala@gmail.com', 'other password');
  assert.equal(b.call({ action: 'createGroup', session: a.session.token, groupName: 'Mine', kind: 'PERSONAL' }).code, 'WRONG_SHEET_MODE');
});

console.log('groups with accounts');
function setup() {
  const b = build();
  const asha = signUp(b, 'asha@gmail.com', 'asha password').data, bala = signUp(b, 'bala@gmail.com', 'bala password').data;
  const g = b.call({ action: 'createGroup', session: asha.session.token, groupName: 'Goa', pin: '1234', cycleType: 'TRIP' });
  return { b, asha, bala, g };
}
t('createGroup/joinGroup: no token handed out, no shared code, names default to the display name', () => {
  const { b, asha, bala, g } = setup(); assert(g.ok, JSON.stringify(g)); assert(!('token' in g.data) && !('inviteCode' in g.data));
  const inv = b.call({ action: 'inviteByEmail', session: asha.session.token, groupId: g.data.groupId, emails: ['bala@gmail.com'] }).data.results[0];
  const ci = b.call({ action: 'checkInvite', invite: inv.code.toLowerCase() }); assert.equal(ci.data.groupName, 'Goa'); assert.equal(ci.data.role, 'Member'); assert.equal(ci.data.email, 'bala@gmail.com'); assert.equal(ci.data.hasAccount, true);
  assert.equal(b.call({ action: 'checkInvite', invite: 'ZZZZ-ZZZZ' }).code, 'INVITE_INVALID');
  const j = b.call({ action: 'joinGroup', session: bala.session.token, invite: inv.code }); assert(j.ok, JSON.stringify(j));
  const again = b.call({ action: 'joinGroup', session: bala.session.token, invite: inv.code }); assert.equal(again.data.userId, j.data.userId); assert(again.data.alreadyMember);
  const snap = b.call({ action: 'snapshot', session: bala.session.token, groupId: g.data.groupId }); assert(snap.ok, JSON.stringify(snap));
  assert.deepEqual(snap.data.members.map(m => m.name), ['Asha', 'Bala']);
  assert.equal(snap.data.me.userId, j.data.userId);
  assert(!JSON.stringify(snap.data).includes('inviteCode'));
});

t('a session only works for groups the account belongs to', () => {
  const { b, asha, bala, g } = setup();
  assert.equal(b.call({ action: 'getGroup', session: bala.session.token, groupId: g.data.groupId }).code, 'FORBIDDEN');
  assert.equal(b.call({ action: 'getGroup', session: asha.session.token }).code, 'VALIDATION');
  assert.equal(b.call({ action: 'getGroup', userId: g.data.userId, token: 'x' }).code, 'AUTH_REQUIRED', 'the old userId + token way of signing in is gone');
  assert.equal(b.call({ action: 'setLock', session: asha.session.token, groupId: g.data.groupId, locked: true }).ok, true);
});

t('home returns every group with my balance in one call, payments are not spending', () => {
  const { b, asha, bala, g } = setup();
  const j = joinWith(b, asha.session.token, g.data.groupId, bala.session.token).data;
  const auth = { session: asha.session.token, groupId: g.data.groupId };
  assert(b.call(Object.assign({ action: 'addExpense', date: '2026-01-02', item: 'Dinner', amount: 100, paidBy: g.data.userId, splitAmong: [g.data.userId, j.userId] }, auth)).ok);
  assert(b.call({ action: 'recordPayment', session: bala.session.token, groupId: g.data.groupId, from: j.userId, to: g.data.userId, amount: 20, date: '2026-01-03' }).ok);
  const h = b.call({ action: 'home', session: asha.session.token }).data;
  assert.equal(h.groups.length, 1); const row = h.groups[0];
  assert.equal(row.spentPaise, 10000); assert.equal(row.expenseCount, 1); assert.equal(row.myBalancePaise, 3000); assert.equal(row.activeMembers, 2); assert.equal(row.isAdmin, true);
  const hb = b.call({ action: 'home', session: bala.session.token }).data.groups[0]; assert.equal(hb.myBalancePaise, -3000);
  const snap = b.call(Object.assign({ action: 'snapshot' }, auth)).data;
  assert.equal(snap.balances.reduce((s, x) => s + x.balancePaise, 0), 0);
  assert.deepEqual(snap.suggestions, [{ fromId: j.userId, from: 'Bala', toId: g.data.userId, to: 'Asha', paise: 3000 }]);
  assert.equal(snap.transactions[0].amountPaise, 10000);
});

t('retrying a write with the same requestId does not add twice', () => {
  const { b, asha, g } = setup();
  const req = { action: 'addExpense', session: asha.session.token, groupId: g.data.groupId, requestId: 'req-12345678', date: '2026-01-02', item: 'Tea', amount: 10, paidBy: g.data.userId, splitAmong: [g.data.userId] };
  const a = b.call(req), c = b.call(req); assert.equal(a.data.transactionId, c.data.transactionId);
  assert.equal(b.call({ action: 'getTransactions', session: asha.session.token, groupId: g.data.groupId }).data.length, 1);
  const d = b.call(Object.assign({}, req, { requestId: 'req-87654321' })); assert.notEqual(d.data.transactionId, a.data.transactionId);
});

t('leaving and deleting an account frees the email for a new sign-up', () => {
  const { b, asha, bala, g } = setup();
  const j = joinWith(b, asha.session.token, g.data.groupId, bala.session.token).data;
  assert.equal(b.call({ action: 'deleteAccount', session: asha.session.token, proof: proofOf('asha password', asha.salt, ITER) }).code, 'FORBIDDEN');
  assert.equal(b.call({ action: 'deleteAccount', session: bala.session.token, proof: proofOf('bad', bala.salt, ITER) }).code, 'BAD_CREDENTIALS');
  const del = b.call({ action: 'deleteAccount', session: bala.session.token, proof: proofOf('bala password', bala.salt, ITER) }); assert(del.ok); assert.equal(del.data.groupsLeft, 1);
  assert.equal(b.call({ action: 'home', session: bala.session.token }).code, 'SESSION_EXPIRED');
  assert(!signIn(b, 'bala@gmail.com', 'bala password').ok);
  assert.equal(b.call({ action: 'identify', email: 'bala@gmail.com' }).data.exists, false);
  const members = b.call({ action: 'listUsers', session: asha.session.token, groupId: g.data.groupId }).data;
  assert.equal(members.find(m => m.userId === j.userId).status, 'Inactive'); assert.equal(members.find(m => m.userId === j.userId).name, 'Bala');
  b.advance(40 * 1000); assert(signUp(b, 'bala@gmail.com', 'new password 1').ok, 'the address can sign up again');
  assert(!JSON.stringify(b.sheets.Accounts.data).includes('bala password'));
});

t('error codes: lock, forbidden, unknown action, envelope versions', () => {
  const { b, asha, bala, g } = setup();
  const j = joinWith(b, asha.session.token, g.data.groupId, bala.session.token).data;
  const bg = { session: bala.session.token, groupId: g.data.groupId };
  b.call({ action: 'setLock', session: asha.session.token, groupId: g.data.groupId, locked: true });
  assert.equal(b.call(Object.assign({ action: 'addExpense', date: '2026-01-02', item: 'x', amount: 1, paidBy: j.userId, splitAmong: [j.userId] }, bg)).code, 'GROUP_LOCKED');
  assert.equal(b.call(Object.assign({ action: 'setLock', locked: false }, bg)).code, 'FORBIDDEN');
  assert.equal(b.call({ action: 'nope' }).code, 'UNKNOWN_ACTION');
  const envelope = b.call({ action: 'nope' }); assert.equal(envelope.apiVersion, 1); assert.equal(envelope.scriptVersion, 9);
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
