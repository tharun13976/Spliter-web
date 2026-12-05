// Pending invitations, roles, sub-members, profile, personal space, bills. `node backend/test/v8.js` (email invites: invites.js)
const assert = require('assert');
const { build, proofOf, randSalt, joinWith, signUp, signIn, ITER } = require('./harness');
let passed = 0;
function t(name, fn) { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; } }

function world(names) {
  const b = build();
  const reg = u => signUp(b, u + '@gmail.com', 'pw ' + u + ' 123').data;
  const accts = {};
  (names || ['asha', 'bala', 'chitra']).forEach(n => { accts[n] = reg(n); });
  const first = (names || ['asha'])[0];
  const g = b.call({ action: 'createGroup', session: accts[first].session.token, groupName: 'Goa', pin: '1234', cycleType: 'TRIP' }).data;
  const me = { [first]: { uid: g.userId, token: accts[first].session.token } };
  (names || ['asha', 'bala', 'chitra']).slice(1).forEach(n => {
    const j = joinWith(b, accts[first].session.token, g.groupId, accts[n].session.token); assert(j.ok, JSON.stringify(j));
    me[n] = { uid: j.data.userId, token: accts[n].session.token };
  });
  const call = (who, action, extra) => b.call(Object.assign({ action, session: me[who].token, groupId: g.groupId }, extra));
  return { b, g, accts, me, call };
}
const snap = (w, who) => w.call(who, 'snapshot').data;
// A personal ledger lives on its own sheet with a single account
function personalWorld(name) {
  const b = build(), acct = signUp(b, name + '@gmail.com', 'pw ' + name + ' 123').data;
  return { b, acct, tok: acct.session.token };
}

console.log('people you know and pending invitations');
t('listPeople only shows people from my groups; adding creates a pending invitation, nobody is added silently', () => {
  const w = world(['asha', 'bala', 'chitra']); const { b, call } = w;
  const dev = signUp(b, 'dev@gmail.com', 'dev password 1').data;
  const people = b.call({ action: 'listPeople', session: w.accts.asha.session.token }).data;
  assert.deepEqual(people.map(p => p.displayName), ['Bala', 'Chitra']); assert.deepEqual(people[0].groupsInCommon, ['Goa']);
  assert(!('email' in people[0]) && !('username' in people[0]), 'people never show an email address');
  // asha opens a second group and picks bala
  const g2 = b.call({ action: 'createGroup', session: w.accts.asha.session.token, groupName: 'Flat', pin: '1234', invitePeople: [accountId(b, 'bala'), accountId(b, 'dev')], inviteRole: 'Member' });
  assert(g2.ok, JSON.stringify(g2));
  assert.equal(g2.data.invited.invited.length, 1, 'bala is known, dev is a stranger'); assert.equal(g2.data.invited.skipped[0].reason, 'NOT_KNOWN');
  const s = b.call({ action: 'snapshot', session: w.accts.asha.session.token, groupId: g2.data.groupId }).data;
  assert.deepEqual(s.balances.map(x => x.name), ['Asha'], 'invited people are not in the balances');
  const home = b.call({ action: 'home', session: w.accts.bala.session.token }).data;
  assert.equal(home.groups.length, 1); assert.equal(home.invitations.length, 1); assert.equal(home.invitations[0].groupName, 'Flat'); assert.equal(home.invitations[0].invitedBy, 'Asha');
  assert.equal(b.call({ action: 'getGroup', session: w.accts.bala.session.token, groupId: g2.data.groupId }).code, 'FORBIDDEN', 'not a member until accepted');
  const acc = b.call({ action: 'respondInvitation', session: w.accts.bala.session.token, groupId: g2.data.groupId, accept: true }); assert(acc.ok && acc.data.accepted);
  assert.equal(b.call({ action: 'home', session: w.accts.bala.session.token }).data.groups.length, 2);
  assert.equal(b.call({ action: 'home', session: w.accts.bala.session.token }).data.invitations.length, 0);
});

t('decline blocks a new invitation for 7 days; invitations expire after 14 days; admin can cancel', () => {
  const w = world(['asha', 'bala', 'chitra']); const { b } = w;
  const ids = n => accountId(b, n);
  const g2 = b.call({ action: 'createGroup', session: w.accts.asha.session.token, groupName: 'Flat', pin: '1234', invitePeople: [ids('bala'), ids('chitra')] }).data;
  assert.equal(b.call({ action: 'respondInvitation', session: w.accts.bala.session.token, groupId: g2.groupId, accept: false }).data.accepted, false);
  const again = b.call({ action: 'addPeople', session: w.accts.asha.session.token, groupId: g2.groupId, accountIds: [ids('bala')] }).data;
  assert.equal(again.skipped[0].reason, 'RECENTLY_DECLINED');
  b.advance(8 * 86400000);
  assert.equal(b.call({ action: 'addPeople', session: w.accts.asha.session.token, groupId: g2.groupId, accountIds: [ids('bala')] }).data.invited.length, 1);
  assert(b.call({ action: 'respondInvitation', session: w.accts.chitra.session.token, groupId: g2.groupId, accept: true }).ok, 'day 8 is still inside the 14 days');
  const late = b.call({ action: 'createGroup', session: w.accts.asha.session.token, groupName: 'Late', pin: '1234', invitePeople: [ids('bala')] }).data;
  b.advance(15 * 86400000);
  assert.equal(b.call({ action: 'respondInvitation', session: w.accts.bala.session.token, groupId: late.groupId, accept: true }).code, 'INVITE_EXPIRED');
  assert.equal(b.call({ action: 'home', session: w.accts.bala.session.token }).data.invitations.length, 0, 'expired invitations disappear');
  const g3 = b.call({ action: 'createGroup', session: w.accts.asha.session.token, groupName: 'Third', pin: '1234', invitePeople: [ids('bala')] }).data;
  const uid = b.sheets.Users.data.slice(1).find(r => r[1] === g3.groupId && r[3] === 'Invited')[0];
  assert(b.call({ action: 'cancelInvitation', session: w.accts.asha.session.token, groupId: g3.groupId, targetUserId: uid }).ok);
  assert.equal(b.call({ action: 'respondInvitation', session: w.accts.bala.session.token, groupId: g3.groupId, accept: true }).code, 'NOT_INVITED');
});

console.log('roles');
t('permission table: manager edits anyone and adds when locked, member and sub only their own', () => {
  const w = world(['asha', 'bala', 'chitra', 'dev']); const { call, me } = w;
  call('asha', 'setRole', { targetUserId: me.bala.uid, role: 'Manager' });
  call('asha', 'setRole', { targetUserId: me.dev.uid, role: 'Sub' });
  const exp = who => call(who, 'addExpense', { date: '2026-01-02', item: 'Tea', amount: 30, paidBy: me[who].uid, splitAmong: [me.asha.uid, me.bala.uid, me.chitra.uid] });
  const e = exp('chitra').data.transactionId, d = exp('dev').data.transactionId;
  const edit = (who, id, paidBy) => call(who, 'updateExpense', { transactionId: id, date: '2026-01-02', item: 'Edited', amount: 40, paidBy, splitAmong: [me.asha.uid, me.bala.uid, me.chitra.uid] });
  assert(edit('bala', e, me.chitra.uid).ok, 'manager edits anyone');
  assert.equal(edit('dev', e, me.chitra.uid).code, 'FORBIDDEN', 'sub cannot edit other people');
  assert(edit('dev', d, me.dev.uid).ok, 'sub edits their own');
  assert.equal(call('chitra', 'deleteExpense', { transactionId: d }).code, 'FORBIDDEN');
  assert(call('bala', 'deleteExpense', { transactionId: d }).ok, 'manager deletes anyone');
  call('asha', 'setLock', { locked: true });
  assert(exp('bala').ok, 'manager adds while locked'); assert.equal(exp('chitra').code, 'GROUP_LOCKED'); assert.equal(exp('dev').code, 'GROUP_LOCKED');
  assert.equal(call('bala', 'setLock', { locked: false }).code, 'FORBIDDEN'); assert.equal(call('bala', 'setRole', { targetUserId: me.chitra.uid, role: 'Manager' }).code, 'FORBIDDEN');
  assert.equal(call('bala', 'closeCycle', { pin: '1234' }).code, 'FORBIDDEN'); assert.equal(call('bala', 'removeUser', { targetUserId: me.chitra.uid }).code, 'FORBIDDEN');
  assert(call('bala', 'recordPayment', { from: me.chitra.uid, to: me.asha.uid, amount: 5, date: '2026-01-03' }).ok, 'manager records for others');
  assert.equal(call('chitra', 'recordPayment', { from: me.asha.uid, to: me.chitra.uid, amount: 5, date: '2026-01-03' }).code, 'FORBIDDEN');
});

t('exactly one admin: setRole refuses Admin, transfer needs the PIN, the old admin becomes a manager and may leave', () => {
  const w = world(['asha', 'bala', 'chitra']); const { call, me, b } = w;
  assert.equal(call('asha', 'setRole', { targetUserId: me.bala.uid, role: 'Admin' }).code, 'ROLE_INVALID');
  assert.equal(call('asha', 'transferAdmin', { toUserId: me.bala.uid, pin: '9999' }).code, 'BAD_PIN');
  assert.equal(call('asha', 'leaveGroup').code, 'ADMIN_TRANSFER_REQUIRED');
  const ph = call('asha', 'addUser', { name: 'NoPhone' }).data.userId;
  assert.equal(call('asha', 'transferAdmin', { toUserId: ph, pin: '1234' }).code, 'VALIDATION', 'placeholders have no account');
  assert(call('asha', 'transferAdmin', { toUserId: me.bala.uid, pin: '1234', newPin: '5678' }).ok);
  const s = snap(w, 'bala'); assert.deepEqual(s.members.filter(m => m.role === 'Admin').map(m => m.name), ['Bala']); assert.equal(s.members.find(m => m.name === 'Asha').role, 'Manager');
  assert.equal(call('asha', 'closeCycle', { pin: '5678' }).code, 'FORBIDDEN');
  assert(call('bala', 'closeCycle', { pin: '5678' }).ok, 'new PIN works for the new admin');
  assert(call('asha', 'leaveGroup').ok);
  assert.equal(b.sheets.Groups.data[1][b.sheets.Groups.data[0].indexOf('Admin_User_ID')], me.bala.uid);
});

console.log('sub-members');
t('your example: 13000 total, 3000 fixed for the sub-member, 10000 split among the others', () => {
  const w = world(['asha', 'bala', 'chitra', 'dev']); const { call, me } = w;
  call('asha', 'setRole', { targetUserId: me.dev.uid, role: 'Sub' });
  const all3 = [me.asha.uid, me.bala.uid, me.chitra.uid];
  assert(call('asha', 'addExpense', { date: '2026-01-02', item: 'Villa', amount: 13000, paidBy: me.asha.uid, splitAmong: all3 }).ok);
  let s = snap(w, 'asha'); assert.equal(s.settlement.poolPaise, 1300000); assert.equal(s.balances.find(x => x.userId === me.dev.uid).totalSharePaise, 0);
  assert.equal(call('asha', 'setSubAmount', { targetUserId: me.dev.uid, amountPaise: 300000 }).ok, true);
  s = snap(w, 'asha');
  assert.deepEqual(s.settlement, { totalPaise: 1300000, subTotalPaise: 300000, poolPaise: 1000000 });
  const share = id => s.balances.find(x => x.userId === me[id].uid).totalSharePaise;
  assert.deepEqual([share('asha'), share('bala'), share('chitra'), share('dev')], [333334, 333333, 333333, 300000]);
  assert.equal(s.balances.reduce((a, x) => a + x.balancePaise, 0), 0);
  assert.equal(s.balances.find(x => x.userId === me.dev.uid).role, 'Sub'); assert.equal(s.balances.find(x => x.userId === me.dev.uid).fixedPaise, 300000);
  assert.deepEqual(s.suggestions.reduce((a, x) => a + x.paise, 0), 1300000 - 333334);
});

t('sub-members can pay, are refused in splits, amounts are capped, only the admin sets them, archive records them', () => {
  const w = world(['asha', 'bala', 'dev']); const { call, me, b } = w;
  call('asha', 'setRole', { targetUserId: me.dev.uid, role: 'Sub' });
  const r = call('asha', 'addExpense', { date: '2026-01-02', item: 'x', amount: 10, paidBy: me.asha.uid, splitAmong: [me.asha.uid, me.dev.uid] }); assert.equal(r.code, 'SUB_NOT_ALLOWED_IN_SPLIT');
  assert(call('dev', 'addExpense', { date: '2026-01-02', item: 'Taxi', amount: 1000, paidBy: me.dev.uid, splitAmong: [me.asha.uid, me.bala.uid] }).ok);
  assert.equal(call('asha', 'setSubAmount', { targetUserId: me.dev.uid, amountPaise: 100001 }).code, 'SUB_AMOUNT_TOO_HIGH');
  assert.equal(call('bala', 'setSubAmount', { targetUserId: me.dev.uid, amountPaise: 100 }).code, 'FORBIDDEN');
  assert.equal(call('asha', 'setSubAmount', { targetUserId: me.bala.uid, amountPaise: 100 }).code, 'NOT_FOUND');
  assert(call('asha', 'setSubAmount', { targetUserId: me.dev.uid, amountPaise: 40000 }).ok); assert(call('asha', 'setSubAmount', { targetUserId: me.dev.uid, amountPaise: 20000 }).ok);
  assert.equal(b.sheets.Sub_Amounts.data.length, 2, 'updated in place');
  const s = snap(w, 'asha'); const dev = s.balances.find(x => x.userId === me.dev.uid);
  assert.equal(dev.balancePaise, 100000 - 20000, 'paid 1000, owes the fixed 200');
  assert.equal(s.balances.reduce((a, x) => a + x.balancePaise, 0), 0);
  call('asha', 'closeCycle', { pin: '1234' });
  const arch = b.sheets.Archive_Settlements.data, h = arch[0], row = arch.slice(1).find(r => r[h.indexOf('User_ID')] === me.dev.uid);
  assert.equal(row[h.indexOf('Role')], 'Sub'); assert.equal(row[h.indexOf('Fixed_Paise')], 20000);
  assert.equal(snap(w, 'asha').settlement.subTotalPaise, 0, 'amounts belong to the closed cycle');
});

t('property: balances always sum to zero with subs, caps and mixed split types', () => {
  let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const { calc } = ctxCalc();
  for (let k = 0; k < 500; k++) {
    const regs = 2 + rnd(4), subs = rnd(3), ids = []; const us = [];
    for (let i = 0; i < regs; i++) { ids.push('R' + i); us.push({ User_ID: 'R' + i, Name: 'R' + i, Status: 'Active', Role: i ? 'Member' : 'Admin' }); }
    for (let i = 0; i < subs; i++) us.push({ User_ID: 'S' + i, Name: 'S' + i, Status: 'Active', Role: 'Sub' });
    const all = us.map(u => u.User_ID), ts = []; let total = 0;
    for (let i = 0; i < 1 + rnd(6); i++) {
      const amt = 1 + rnd(500000), split = ids.filter(() => rnd(3) > 0); if (!split.length) split.push(ids[0]);
      total += amt; ts.push({ amountPaise: amt, paidBy: all[rnd(all.length)], splitAmong: split, splitType: 'EQUAL', splitValuesJson: '', kind: 'EXPENSE' });
    }
    if (rnd(2)) ts.push({ amountPaise: 100 + rnd(900), paidBy: ids[0], splitAmong: [ids[1]], splitType: 'EQUAL', splitValuesJson: '', kind: 'PAYMENT' });
    const fixed = {}; us.filter(u => u.Role === 'Sub').forEach(u => { fixed[u.User_ID] = rnd(total); });
    const out = calc(us, ts, fixed);
    assert.equal(out.rows.reduce((a, x) => a + x.balancePaise, 0), 0, 'sum case ' + k);
    assert.equal(out.rows.reduce((a, x) => a + x.totalSharePaise, 0) - out.rows.reduce((a, x) => a + x.totalPaidPaise, 0), 0);
    assert(out.settlement.subTotalPaise <= total && out.settlement.poolPaise + out.settlement.subTotalPaise === total);
  }
});

console.log('profile and preferences');
t('updateProfile keeps only known keys, syncs theme + consent, and shows up on members', () => {
  const w = world(['asha', 'bala']); const { b } = w; const tok = w.accts.bala.session.token;
  const r = b.call({ action: 'updateProfile', session: tok, displayName: ' Bala K ', avatar: '🦊', color: '#FF8800', prefs: { theme: 'dark', accent: 'teal', dynamicColor: true, consent: { policyVersion: '2026-11', acceptedAt: '2026-11-04T10:00:00Z', optional: { billReminders: true, evil: true } }, junk: 'x' } });
  assert(r.ok, JSON.stringify(r)); assert.equal(r.data.account.displayName, 'Bala K'); assert.deepEqual(r.data.account.prefs, { theme: 'dark', accent: 'teal', dynamicColor: true, consent: { policyVersion: '2026-11', acceptedAt: '2026-11-04T10:00:00Z', optional: { billReminders: true } } });
  assert.equal(b.call({ action: 'updateProfile', session: tok, prefs: { theme: 'neon' } }).code, 'VALIDATION');
  assert.equal(b.call({ action: 'updateProfile', session: tok, color: 'red' }).code, 'VALIDATION');
  assert.equal(b.call({ action: 'updateProfile', session: tok, avatar: 'x'.repeat(40) }).code, 'VALIDATION');
  assert.equal(b.call({ action: 'updateProfile', session: tok, displayName: '=HYPERLINK(1)' }).data.account.displayName, "'=HYPERLINK(1)");
  const m = snap(w, 'asha').members.find(x => x.userId === w.me.bala.uid); assert.equal(m.avatar, '🦊'); assert.equal(m.color, '#FF8800');
  const lg = signIn(b, 'bala@gmail.com', 'pw bala 123');
  assert.equal(lg.data.account.prefs.accent, 'teal', 'prefs come back at sign-in');
});

t('renameMember: self or admin only', () => {
  const w = world(['asha', 'bala', 'chitra']); const { call, me } = w;
  assert(call('bala', 'renameMember', { name: 'Balu' }).ok);
  assert.equal(call('bala', 'renameMember', { targetUserId: me.chitra.uid, name: 'X' }).code, 'FORBIDDEN');
  assert(call('asha', 'renameMember', { targetUserId: me.chitra.uid, name: 'Chi' }).ok);
  assert.deepEqual(snap(w, 'asha').members.map(m => m.name), ['Asha', 'Balu', 'Chi']);
});

console.log('personal space, budgets, categories');
t('personal space: one person, income + categories, no invites/payments, budgets, wipe on account deletion', () => {
  const { b, tok } = personalWorld('asha');
  const sw = world(['asha']), sb = sw.b, stok = sw.accts.asha.session.token; // a shared sheet, for the checks that need a group
  const p = b.call({ action: 'createGroup', session: tok, groupName: 'My money', kind: 'PERSONAL' }); assert(p.ok, JSON.stringify(p));
  assert(!('inviteCode' in p.data)); const pid = p.data.groupId;
  const add = (extra) => b.call(Object.assign({ action: 'addExpense', session: tok, groupId: pid, date: '2026-01-05', item: 'Milk', amount: 55, paidBy: 'ignored', splitAmong: ['ignored'], category: 'Milk & newspaper' }, extra));
  assert(add({}).ok); assert(add({ item: 'Salary', amount: 50000, category: 'Salary', entryType: 'Income' }).ok);
  const s = b.call({ action: 'snapshot', session: tok, groupId: pid }).data;
  assert.equal(s.group.kind, 'PERSONAL'); assert.equal(s.transactions.length, 2); assert.equal(s.transactions[0].category, 'Milk & newspaper'); assert.equal(s.transactions.find(x => x.item === 'Salary').entryType, 'Income');
  assert.equal(s.transactions[0].paidBy, p.data.userId); assert(s.categories.includes('Rent'));
  assert.equal(sb.call({ action: 'addExpense', session: stok, groupId: sw.g.groupId, date: '2026-01-05', item: 'Salary', amount: 5, paidBy: sw.me.asha.uid, splitAmong: [sw.me.asha.uid], entryType: 'Income' }).ok, true);
  assert.equal(sb.call({ action: 'snapshot', session: stok, groupId: sw.g.groupId }).data.transactions[0].entryType, 'Expense', 'income only in personal spaces');
  assert.equal(b.call({ action: 'recordPayment', session: tok, groupId: pid, from: 'a', to: 'b', amount: 1, date: '2026-01-05' }).code, 'VALIDATION');
  assert.equal(b.call({ action: 'addUser', session: tok, groupId: pid, name: 'X' }).code, 'VALIDATION');
  assert.equal(sb.call({ action: 'saveBudget', session: stok, groupId: sw.g.groupId, category: 'Food', monthlyPaise: 100 }).code, 'VALIDATION');
  assert(b.call({ action: 'saveBudget', session: tok, groupId: pid, category: 'Food', monthlyPaise: 500000 }).ok);
  assert(b.call({ action: 'saveBudget', session: tok, groupId: pid, category: 'Food', monthlyPaise: 600000 }).ok); assert(b.call({ action: 'saveBudget', session: tok, groupId: pid, category: 'Rent', monthlyPaise: 1000000 }).ok);
  assert.deepEqual(b.call({ action: 'listBudgets', session: tok, groupId: pid }).data, [{ category: 'Food', monthlyPaise: 600000 }, { category: 'Rent', monthlyPaise: 1000000 }]);
  assert.equal(b.call({ action: 'saveBudget', session: tok, groupId: pid, category: 'Food', monthlyPaise: 0 }).ok, true); assert.equal(b.call({ action: 'listBudgets', session: tok, groupId: pid }).data.length, 1);
  assert(b.call({ action: 'closeCycle', session: tok, groupId: pid }).ok, 'no PIN for a personal space');
  assert.equal(b.call({ action: 'home', session: tok }).data.groups.find(x => x.groupId === pid).kind, 'PERSONAL');
  // delete: admin of the shared group has only herself left? make it leave-able
  const solo = personalWorld('asha'); const st = solo.tok;
  const pp = solo.b.call({ action: 'createGroup', session: st, groupName: 'Mine', kind: 'PERSONAL' }).data;
  solo.b.call({ action: 'addExpense', session: st, groupId: pp.groupId, date: '2026-01-05', item: 'Tea', amount: 10 });
  const del = solo.b.call({ action: 'deleteAccount', session: st, proof: proofOf('pw asha 123', solo.acct.salt, 1000) }); assert(del.ok, JSON.stringify(del));
  assert.equal(solo.b.sheets.Active_Transactions.data.length, 1, 'personal expenses are wiped (header row only)');
});

console.log('bills');
t('next due dates: month ends keep the anchor day, leap years, intervals, one-off', () => {
  const { ctx } = build();
  const n = (rep, iv, due, anchor) => ctx.nextDue_(rep, iv, due, anchor);
  assert.equal(n('MONTHLY', 1, '2026-01-31', 31), '2026-02-28'); assert.equal(n('MONTHLY', 1, '2026-02-28', 31), '2026-03-31');
  assert.equal(n('MONTHLY', 1, '2028-01-31', 31), '2028-02-29'); assert.equal(n('MONTHLY', 3, '2026-11-15', 15), '2027-02-15');
  assert.equal(n('MONTHLY', 1, '2026-12-05', 5), '2027-01-05'); assert.equal(n('YEARLY', 1, '2028-02-29', 229), '2029-02-28'); assert.equal(n('YEARLY', 1, '2029-02-28', 229), '2030-02-28');
  assert.equal(n('YEARLY', 4, '2024-02-29', 229), '2028-02-29'); assert.equal(n('WEEKLY', 2, '2026-12-25', ''), '2027-01-08'); assert.equal(n('DAILY', 1, '2026-02-28', ''), '2026-03-01');
  assert.equal(n('NONE', 1, '2026-02-28', ''), null); assert.equal(n('MONTHLY', 1, 'nope', 1), null);
});

t('bills: create, list, validation, mark paid into personal space, skip, pause, delete; scoped to the account', () => {
  const { b, tok } = personalWorld('asha');
  const sw = world(['asha', 'bala']); // another sheet: a different account's bills are never visible
  const pid = b.call({ action: 'createGroup', session: tok, groupName: 'Mine', kind: 'PERSONAL' }).data.groupId;
  const save = (extra, s) => b.call(Object.assign({ action: 'saveBill', session: s || tok, name: 'Electricity', category: 'Electricity', amountPaise: 85000, dueDate: '2026-01-31', repeat: 'MONTHLY', remindMinutes: 8 * 60 + 30, remindBeforeDays: [1, 0, 1], defaultSpace: 'PERSONAL' }, extra));
  const a = save({}); assert(a.ok, JSON.stringify(a));
  assert.equal(save({ dueDate: '2026-02-30' }).code, 'VALIDATION'); assert.equal(save({ amountPaise: 0 }).code, 'VALIDATION'); assert(save({ amountPaise: 0, amountVaries: true, name: 'Milk' }).ok);
  assert.equal(save({ remindMinutes: 1440 }).code, 'VALIDATION'); assert.equal(save({ name: '' }).code, 'VALIDATION');
  let l = b.call({ action: 'listBills', session: tok }).data; assert.equal(l.bills.length, 2);
  const bill = l.bills.find(x => x.name === 'Electricity'); assert.equal(bill.remindTime, '08:30'); assert.deepEqual(bill.remindBeforeDays, [0, 1]); assert.equal(bill.dueDate, '2026-01-31'); assert.equal(bill.repeat, 'MONTHLY');
  const other = sw.b.call({ action: 'saveBill', session: sw.accts.asha.session.token, name: 'Rent', category: 'Rent', amountPaise: 1000, dueDate: '2026-01-31', repeat: 'MONTHLY' }).data;
  assert.equal(sw.b.call({ action: 'listBills', session: sw.accts.bala.session.token }).data.bills.length, 0); assert.equal(sw.b.call({ action: 'deleteBill', session: sw.accts.bala.session.token, billId: other.billId }).code, 'NOT_FOUND');
  const paid = b.call({ action: 'markBillPaid', session: tok, billId: bill.billId, dueDate: '2026-01-31', amountPaise: 90000, spaceKind: 'PERSONAL', groupId: pid, paidOn: '2026-01-30' });
  assert(paid.ok, JSON.stringify(paid)); assert.equal(paid.data.nextDue, '2026-02-28'); assert(paid.data.txnId);
  const ex = b.call({ action: 'getTransactions', session: tok, groupId: pid }).data[0]; assert.equal(ex.item, 'Electricity'); assert.equal(ex.amountPaise, 90000); assert.equal(ex.category, 'Electricity'); assert.equal(ex.date, '2026-01-30');
  const again = b.call({ action: 'markBillPaid', session: tok, billId: bill.billId, dueDate: '2026-01-31', amountPaise: 90000, spaceKind: 'PERSONAL', groupId: pid }); assert(again.data.alreadyHandled, 'a retry never pays twice');
  assert.equal(b.call({ action: 'getTransactions', session: tok, groupId: pid }).data.length, 1);
  const sk = b.call({ action: 'skipBill', session: tok, billId: bill.billId, dueDate: '2026-02-28' }); assert.equal(sk.data.nextDue, '2026-03-31');
  l = b.call({ action: 'listBills', session: tok }).data; assert.deepEqual(l.payments.map(p => p.status).sort(), ['PAID', 'SKIPPED']);
  const one = save({ name: 'Once', repeat: 'NONE', dueDate: '2026-03-01' }).data.billId;
  const done = b.call({ action: 'markBillPaid', session: tok, billId: one, dueDate: '2026-03-01', spaceKind: 'GROUP', groupId: sw.g.groupId, txnId: 'T123' }); assert(done.data.completed);
  assert.equal(b.call({ action: 'listBills', session: tok }).data.bills.find(x => x.billId === one).active, false);
  assert(save({ billId: bill.billId, active: false, name: 'Electricity (paused)' }).ok); assert.equal(b.call({ action: 'listBills', session: tok }).data.bills.find(x => x.billId === bill.billId).active, false);
  assert(b.call({ action: 'deleteBill', session: tok, billId: bill.billId }).ok); assert.equal(b.call({ action: 'listBills', session: tok }).data.bills.some(x => x.billId === bill.billId), false);
});

t('home counts bills that are due; exportMyData returns the account, expenses and bills', () => {
  const w = world(['asha']); const { b } = w; const tok = w.accts.asha.session.token;
  b.call({ action: 'saveBill', session: tok, name: 'Rent', category: 'Rent', amountPaise: 1000000, dueDate: '2026-01-01', repeat: 'MONTHLY' });
  b.call({ action: 'saveBill', session: tok, name: 'Later', category: 'Other', amountPaise: 100, dueDate: '2099-01-01' });
  assert.equal(b.call({ action: 'home', session: tok }).data.billsDue, 1);
  const ex = b.call({ action: 'exportMyData', session: tok }).data;
  assert.equal(ex.account.email, 'asha@gmail.com'); assert.equal(ex.bills.length, 2); assert.equal(ex.memberships[0].role, 'Admin'); assert(!JSON.stringify(ex).match(/Verifier|Salt|Token_Verifier/));
});

function accountId(b, name) { return b.sheets.Accounts.data.slice(1).find(r => r[1] === name + '@gmail.com')[0]; }
function ctxCalc() { const { ctx } = build(); return { calc: ctx.calc_ }; }

console.log('\n' + passed + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
