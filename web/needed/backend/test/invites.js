// Email invitations: bound to one address, one use, expiring, revocable. `node backend/test/invites.js`
const assert = require('assert');
const { build, proofOf, randSalt, signUp, signIn, codeFor, ITER } = require('./harness');
const token = require('./invitetoken');
let passed = 0;
function t(name, fn) { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; } }
const DAY = 86400000;

// asha runs the group; bala has an account; chitra and dev do not
function world(opts) {
  const b = build(null, opts);
  const asha = signUp(b, 'asha@gmail.com', 'asha password').data, bala = signUp(b, 'bala@gmail.com', 'bala password').data;
  const g = b.call({ action: 'createGroup', session: asha.session.token, groupName: 'Goa trip', pin: '1234', cycleType: 'TRIP' }).data;
  const call = (who, action, extra) => b.call(Object.assign({ action, session: who.session.token, groupId: g.groupId }, extra));
  return { b, asha, bala, g, call, invite: (emails, extra) => call(asha, 'inviteByEmail', Object.assign({ emails }, extra)) };
}
const mailTo = (b, email) => b.mails.filter(m => m.to === email).pop();

console.log('inviting by email');
t('an invite is emailed to one address; the sheet keeps only a hash of the code', () => {
  const { b, invite, g } = world();
  const r = invite(['Chitra@Gmail.com']); assert(r.ok, JSON.stringify(r));
  const x = r.data.results[0]; assert.equal(x.status, 'SENT'); assert.equal(x.email, 'chitra@gmail.com'); assert(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(x.code)); assert(x.token.startsWith('SPL1-'));
  const mail = mailTo(b, 'chitra@gmail.com');
  assert(/invited you to Goa trip/.test(mail.subject)); assert(mail.body.includes(x.token)); assert(mail.body.includes('chitra@gmail.com')); assert(mail.body.includes('Asha'));
  assert(!mail.body.includes('script.google.com') && !mail.body.includes(x.code), 'no web app address and no raw code in the email text');
  assert(!JSON.stringify(b.sheets.Invites.data).includes(x.code.replace('-', '')), 'the code is stored only as a hash');
  const dec = token.decode(x.token); assert.equal(dec.url, 'https://script.google.com/macros/s/TESTDEPLOYMENT/exec'); assert.equal(dec.code, x.code.replace('-', ''));
  assert.equal(token.encode({ url: dec.url, code: dec.code }), x.token, 'the script builds the same link the apps do');
  assert.equal(x.link, '', 'no web address set: only the invite text is in the email');
  b.props.APP_LINK_BASE = 'https://app.example.com/join';
  b.advance(1000); const y = b.call({ action: 'inviteByEmail', session: b.tokenEmail && Object.keys(b.tokenEmail)[0], groupId: g.groupId, emails: ['dev@gmail.com'] }).data.results[0];
  assert.equal(y.link, 'https://app.example.com/join#' + y.token); assert(mailTo(b, 'dev@gmail.com').body.includes('https://app.example.com/join#SPL1-'));
});

t('only the invited address can use it: other accounts are refused and told where it was sent', () => {
  const { b, asha, bala, call, invite, g } = world();
  const x = invite(['chitra@gmail.com']).data.results[0];
  const wrong = b.call({ action: 'joinGroup', session: bala.session.token, invite: x.code }); assert.equal(wrong.code, 'INVITE_WRONG_ACCOUNT'); assert(wrong.error.includes('c***@g***.com'));
  assert(!wrong.error.includes('chitra'), 'the address is masked');
  const chk = b.call({ action: 'checkInvite', invite: x.code }).data; assert.equal(chk.email, 'chitra@gmail.com'); assert.equal(chk.hasAccount, false); assert.equal(chk.groupName, 'Goa trip'); assert.equal(chk.invitedBy, 'Asha');
  assert(!JSON.stringify(chk).includes('script.google'));
  const chitra = signUp(b, 'chitra@gmail.com', 'chitra pass 1').data;
  const j = b.call({ action: 'joinGroup', session: chitra.session.token, invite: x.code }); assert(j.ok && j.data.role === 'Member', JSON.stringify(j));
  assert.equal(b.call({ action: 'joinGroup', session: chitra.session.token, invite: x.code }).data.alreadyMember, true, 'opening the link again is harmless');
  assert.equal(b.call({ action: 'joinGroup', session: bala.session.token, invite: x.code }).code, 'INVITE_USED', 'one use');
  assert.equal(b.call({ action: 'checkInvite', invite: x.code }).code, 'INVITE_USED');
  const list = call(asha, 'listInvites').data; assert.equal(list[0].status, 'USED'); assert.equal(list[0].usedBy, 'Chitra'); assert.equal(list[0].email, 'chitra@gmail.com');
});

t('Gmail variants of the invited address are the same mailbox', () => {
  const { b, bala, invite } = world();
  const x = invite(['b.a.l.a+goa@gmail.com']).data.results[0];
  assert.equal(x.status, 'SENT', 'bala has an account but is not in the group yet'); assert.equal(x.accountExists, true);
  assert(b.call({ action: 'joinGroup', session: bala.session.token, invite: x.code }).ok);
});

t('sign-up and sign-in can carry the invite: the person is in the group in the same call', () => {
  const { b, invite, g } = world();
  const x = invite(['chitra@gmail.com']).data.results[0];
  const r = signUp(b, 'chitra@gmail.com', 'chitra pass 1', { invite: x.code }); assert(r.ok, JSON.stringify(r));
  assert.equal(r.data.joined.groupId, g.groupId); assert.equal(r.data.memberships.length, 1); assert.equal(r.data.memberships[0].groupName, 'Goa trip');
  const y = invite(['dev@gmail.com']).data.results[0];
  const dev = signUp(b, 'dev@gmail.com', 'dev password 1').data;
  const l = signIn(b, 'dev@gmail.com', 'dev password 1', { invite: y.code }); assert(l.ok); assert.equal(l.data.joined.role, 'Member');
  const z = invite(['ravi@gmail.com']).data.results[0];
  const stranger = signUp(b, 'sita@gmail.com', 'sita password 1', { invite: z.code });
  assert(stranger.ok, 'the account is still created'); assert.equal(stranger.data.inviteError.code, 'INVITE_WRONG_ACCOUNT'); assert.deepEqual(stranger.data.memberships, []);
});

t('an invitation shows up for the account with that address even without the link; accept or decline', () => {
  const { b, asha, bala, call, invite, g } = world();
  const x = invite(['bala@gmail.com'], { role: 'Manager' }).data.results[0]; assert.equal(x.accountExists, true);
  const home = b.call({ action: 'home', session: bala.session.token }).data; assert.equal(home.invitations.length, 1);
  const inv = home.invitations[0]; assert.equal(inv.kind, 'email'); assert.equal(inv.groupName, 'Goa trip'); assert.equal(inv.role, 'Manager'); assert.equal(inv.invitedBy, 'Asha'); assert(inv.inviteId && inv.expiresAt);
  assert.equal(b.call({ action: 'home', session: asha.session.token }).data.invitations.length, 0);
  assert.equal(b.call({ action: 'respondInvitation', session: asha.session.token, inviteId: inv.inviteId, accept: true }).code, 'NOT_INVITED', 'only that address can answer');
  const ok = b.call({ action: 'respondInvitation', session: bala.session.token, inviteId: inv.inviteId, accept: true }); assert(ok.ok && ok.data.accepted && ok.data.role === 'Manager', JSON.stringify(ok));
  assert.equal(b.call({ action: 'home', session: bala.session.token }).data.invitations.length, 0);
  const y = invite(['bala@gmail.com']).data.results[0]; assert.equal(y.status, 'ALREADY_MEMBER');
  const w2 = world(); const z = w2.invite(['bala@gmail.com']).data.results[0];
  const id = w2.b.call({ action: 'home', session: w2.bala.session.token }).data.invitations[0].inviteId;
  assert.equal(w2.b.call({ action: 'respondInvitation', session: w2.bala.session.token, inviteId: id, accept: false }).data.accepted, false);
  assert.equal(w2.call(w2.asha, 'listInvites').data[0].status, 'DECLINED'); assert.equal(w2.b.call({ action: 'checkInvite', invite: z.code }).code, 'INVITE_REVOKED');
});

console.log('safety');
t('7 days to accept; revoking, expiry and the sheet-wide guess limit', () => {
  const { b, asha, call, invite } = world();
  const x = invite(['chitra@gmail.com']).data.results[0];
  b.advance(6 * DAY); assert(b.call({ action: 'checkInvite', invite: x.code }).ok);
  b.advance(2 * DAY); assert.equal(b.call({ action: 'checkInvite', invite: x.code }).code, 'INVITE_EXPIRED');
  const y = invite(['dev@gmail.com']).data.results[0];
  assert.equal(call(asha, 'revokeInvite', { inviteId: y.inviteId }).ok, true); assert.equal(b.call({ action: 'checkInvite', invite: y.code }).code, 'INVITE_REVOKED');
  assert.equal(call(asha, 'revokeInvite', { inviteId: y.inviteId }).code, 'VALIDATION', 'already closed');
  const ok = invite(['ravi@gmail.com']).data.results[0];
  for (let i = 0; i < 20; i++) b.call({ action: 'checkInvite', invite: 'AAAA-AAA' + 'ABCDEFGH'[i % 8] });
  assert.equal(b.call({ action: 'checkInvite', invite: ok.code }).code, 'RATE_LIMITED');
  b.advance(6 * 60 * 1000); assert.equal(b.call({ action: 'checkInvite', invite: ok.code }).ok, true);
});

t('inviting the same address again replaces the old invite (its code stops working); resend gives a fresh code', () => {
  const { b, asha, call, invite } = world();
  const a = invite(['chitra@gmail.com']).data.results[0], again = invite(['CHITRA@gmail.com']).data.results[0];
  assert.equal(b.call({ action: 'checkInvite', invite: a.code }).code, 'INVITE_REVOKED'); assert.equal(b.call({ action: 'checkInvite', invite: again.code }).ok, true);
  const rs = call(asha, 'resendInvite', { inviteId: again.inviteId }); assert(rs.ok && rs.data.status === 'SENT' && rs.data.code !== again.code, JSON.stringify(rs));
  assert.equal(b.call({ action: 'checkInvite', invite: again.code }).code, 'INVITE_INVALID', 'the old code is dead'); assert.equal(b.call({ action: 'checkInvite', invite: rs.data.code }).ok, true);
  assert.equal(b.mails.filter(m => m.to === 'chitra@gmail.com').length, 3);
  b.advance(8 * DAY); const late = call(asha, 'resendInvite', { inviteId: again.inviteId }); assert(late.ok, 'an expired invite can be sent again');
  for (let i = 0; i < 3; i++) call(asha, 'resendInvite', { inviteId: again.inviteId });
  assert.equal(call(asha, 'resendInvite', { inviteId: again.inviteId }).code, 'RATE_LIMITED', 'at most 5 sends per invite');
  assert.equal(call(asha, 'listInvites').data.find(i => i.inviteId === again.inviteId).sentCount, 5);
});

t('limits: 10 addresses per call, bad addresses reported, duplicates merged, 30 emails a day per group', () => {
  const { b, invite } = world();
  const r = invite(['a1@gmail.com', 'a1@gmail.com', 'not-an-email', 'a2@gmail.com']).data.results;
  assert.deepEqual(r.map(x => x.status), ['SENT', 'INVALID', 'SENT']);
  assert.equal(invite(Array.from({ length: 11 }, (_, i) => 'x' + i + '@gmail.com')).code, 'VALIDATION'); assert.equal(invite([]).code, 'VALIDATION');
  assert.equal(invite(['a@gmail.com'], { role: 'Owner' }).code, 'ROLE_INVALID');
  const statuses = [];
  for (let i = 0; i < 30; i++) statuses.push(invite(['bulk' + i + '@gmail.com']).data.results[0].status);
  assert(statuses.slice(0, 28).every(s => s === 'SENT')); assert.equal(statuses[29], 'LIMIT');
  b.advance(DAY + 1000); assert.equal(invite(['later@gmail.com']).data.results[0].status, 'SENT', 'the count resets after a day');
});

t('only the admin invites (managers when allowed, never as managers); members and sub-members see nothing', () => {
  const { b, asha, bala, call, g } = world();
  const bu = b.call({ action: 'snapshot', session: bala.session.token, groupId: g.groupId });
  assert.equal(call(bala, 'inviteByEmail', { emails: ['x@gmail.com'] }).code, 'FORBIDDEN', 'not a member yet');
  const j = b.call({ action: 'joinGroup', session: bala.session.token, invite: call(asha, 'inviteByEmail', { emails: ['bala@gmail.com'] }).data.results[0].code }).data;
  assert.equal(call(bala, 'inviteByEmail', { emails: ['x@gmail.com'] }).code, 'FORBIDDEN'); assert.equal(call(bala, 'listInvites').code, 'FORBIDDEN');
  const snap = b.call({ action: 'snapshot', session: bala.session.token, groupId: g.groupId }).data; assert.equal(snap.group.canInvite, false);
  assert(call(asha, 'setRole', { targetUserId: j.userId, role: 'Manager' }).ok);
  assert.equal(call(bala, 'inviteByEmail', { emails: ['x@gmail.com'] }).code, 'FORBIDDEN', 'managers cannot invite by default');
  assert(call(asha, 'setGroupSettings', { managersInvite: true }).data.managersInvite);
  assert.equal(call(bala, 'inviteByEmail', { emails: ['x@gmail.com'] }).data.results[0].status, 'SENT');
  assert.equal(call(bala, 'inviteByEmail', { emails: ['y@gmail.com'], role: 'Manager' }).code, 'FORBIDDEN', 'a manager cannot make managers');
  assert.equal(call(bala, 'listInvites').ok, true);
});

t('never into a personal ledger', () => {
  const b = build(), a = signUp(b, 'asha@gmail.com', 'asha password').data;
  const p = b.call({ action: 'createGroup', session: a.session.token, groupName: 'Mine', kind: 'PERSONAL' }).data;
  assert.equal(b.call({ action: 'inviteByEmail', session: a.session.token, groupId: p.groupId, emails: ['x@gmail.com'] }).code, 'VALIDATION');
});

t('if the email cannot be sent the invite still exists and the admin gets the text to share by hand', () => {
  const { b, invite } = world();
  b.setOpt('mailBroken', true);
  const x = invite(['chitra@gmail.com']).data.results[0]; assert.equal(x.status, 'EMAIL_FAILED'); assert(x.token.startsWith('SPL1-') && x.code);
  b.setOpt('mailBroken', false);
  const chk = b.call({ action: 'checkInvite', invite: x.code }); assert(chk.ok, 'the invite works even though the email failed');
});

t('an admin can invite an address to take over a name-only member', () => {
  const { b, asha, call, invite, g } = world();
  const ph = call(asha, 'addUser', { name: 'Chitra (no phone yet)' }).data;
  const x = invite(['chitra@gmail.com'], { claimUserId: ph.userId }).data.results[0];
  assert.equal(invite(['a@gmail.com', 'b@gmail.com'], { claimUserId: ph.userId }).code, 'VALIDATION', 'one address for one member');
  assert.equal(b.call({ action: 'checkInvite', invite: x.code }).data.forName, 'Chitra (no phone yet)');
  const chitra = signUp(b, 'chitra@gmail.com', 'chitra pass 1', { invite: x.code }).data;
  assert.equal(chitra.joined.userId, ph.userId); assert(chitra.joined.claimed);
  assert.equal(call(asha, 'inviteByEmail', { emails: ['z@gmail.com'], claimUserId: g.userId }).code, 'NOT_FOUND', 'only name-only members');
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
