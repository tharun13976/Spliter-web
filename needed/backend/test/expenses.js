// Expense, split, payment, lock, leave and archive scenarios, using account sessions.
const assert = require('assert');
const { build, proofOf, randSalt, joinWith, signUp } = require('./harness');
let passed = 0;
function t(name, fn) { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n' + (e.stack || e)); process.exitCode = 1; } }

function world() {
  const b = build();
  const reg = (u) => signUp(b, u + '@gmail.com', 'pw ' + u + ' 123').data;
  const A = reg('asha'), B = reg('bala'), C = reg('chitra');
  const g = b.call({ action: 'createGroup', session: A.session.token, groupName: 'Trip', pin: '1234', cycleType: 'TRIP' }).data;
  const jb = joinWith(b, A.session.token, g.groupId, B.session.token, {}, { name: 'Bala' }).data;
  const jc = joinWith(b, A.session.token, g.groupId, C.session.token, {}, { name: 'Chi' }).data;
  const who = (acct, uid) => ({ session: acct.session.token, groupId: g.groupId, uid });
  return { b, g, A: who(A, g.userId), B: who(B, jb.userId), C: who(C, jc.userId), accts: { A, B, C } };
}
const call = (b, w, action, extra) => b.call(Object.assign({ action, session: w.session, groupId: w.groupId }, extra));

t('split types: validation and balances sum to zero', () => {
  const { b, A, B, C } = world(); const all = [A.uid, B.uid, C.uid];
  const base = { date: '2026-01-02', item: 'Dinner', amount: 100, paidBy: A.uid, splitAmong: all };
  const add = (extra) => call(b, A, 'addExpense', Object.assign({}, base, extra));
  assert(add({}).ok);
  assert(add({ splitType: 'EXACT', splitValues: { [A.uid]: 5000, [B.uid]: 3000, [C.uid]: 2000 } }).ok);
  assert(/add up/.test(add({ splitType: 'EXACT', splitValues: { [A.uid]: 5000, [B.uid]: 3000, [C.uid]: 1000 } }).error));
  assert(add({ splitType: 'PERCENT', splitValues: { [A.uid]: 5000, [B.uid]: 3000, [C.uid]: 2000 } }).ok);
  assert(/100%/.test(add({ splitType: 'PERCENT', splitValues: { [A.uid]: 5000, [B.uid]: 3000, [C.uid]: 1000 } }).error));
  assert(add({ splitType: 'SHARES', splitValues: { [A.uid]: 2, [B.uid]: 1, [C.uid]: 1 } }).ok);
  assert(!add({ splitType: 'SHARES', splitValues: { [A.uid]: 0, [B.uid]: 1, [C.uid]: 1 } }).ok);
  assert(/twice/.test(add({ splitAmong: [A.uid, A.uid] }).error));
  const snap = call(b, A, 'snapshot').data;
  assert.equal(snap.balances.reduce((s, x) => s + x.balancePaise, 0), 0);
  assert.equal(snap.balances.find(x => x.userId === A.uid).totalPaidPaise, 40000);
});

t('payments: permissions, balances, allowed while locked, receiver can remove', () => {
  const { b, A, B, C } = world();
  assert(call(b, A, 'addExpense', { date: '2026-01-02', item: 'Dinner', amount: 90, paidBy: A.uid, splitAmong: [A.uid, B.uid, C.uid] }).ok);
  const before = call(b, A, 'snapshot').data.balances;
  const pay = (w, extra) => call(b, w, 'recordPayment', Object.assign({ from: B.uid, to: A.uid, amount: 20, date: '2026-01-03' }, extra));
  assert(pay(C, {}).code === 'FORBIDDEN' || !pay(C, {}).ok, 'a third person cannot record for Bala');
  assert(!pay(B, { to: B.uid }).ok);
  const ok = pay(B, {}); assert(ok.ok, JSON.stringify(ok));
  const after = call(b, A, 'snapshot').data.balances; const bal = (arr, id) => arr.find(x => x.userId === id).balancePaise;
  assert.equal(bal(after, B.uid), bal(before, B.uid) + 2000); assert.equal(bal(after, A.uid), bal(before, A.uid) - 2000);
  call(b, A, 'setLock', { locked: true });
  assert.equal(call(b, B, 'addExpense', { date: '2026-01-02', item: 'x', amount: 1, paidBy: B.uid, splitAmong: [B.uid] }).code, 'GROUP_LOCKED');
  const second = pay(B, { amount: 1 }); assert(second.ok, 'settle-ups are allowed while locked');
  assert(!call(b, C, 'deleteExpense', { transactionId: second.data.transactionId }).ok);
  assert(call(b, A, 'deleteExpense', { transactionId: second.data.transactionId }).ok);
  const tx = call(b, A, 'getTransactions').data.find(x => x.kind === 'PAYMENT');
  assert.equal(call(b, A, 'updateExpense', { transactionId: tx.id, date: '2026-01-02', item: 'x', amount: 5, paidBy: A.uid, splitAmong: [A.uid] }).ok, false);
});

t('edit/delete: payer or admin only; Deleted_Log keeps the row', () => {
  const { b, A, B, C } = world();
  const e = call(b, B, 'addExpense', { date: '2026-01-02', item: 'Taxi', amount: 30, paidBy: B.uid, splitAmong: [A.uid, B.uid] }).data.transactionId;
  const upd = (w) => call(b, w, 'updateExpense', { transactionId: e, date: '2026-01-02', item: 'Taxi 2', amount: 40, paidBy: B.uid, splitAmong: [A.uid, B.uid] });
  assert(!upd(C).ok); assert(upd(B).ok); assert(upd(A).ok);
  assert(!call(b, C, 'deleteExpense', { transactionId: e }).ok);
  assert(call(b, B, 'deleteExpense', { transactionId: e }).ok);
  assert.equal(b.sheets.Deleted_Log.data.length, 2);
});

t('leaveGroup: admin blocked while others remain; member leaves and loses access', () => {
  const { b, A, C } = world();
  assert(!call(b, A, 'leaveGroup').ok);
  assert(call(b, C, 'leaveGroup').ok);
  assert.equal(call(b, C, 'getGroup').code, 'FORBIDDEN');
});

t('closeCycle archives rows, balances and new columns, then starts a fresh cycle', () => {
  const { b, A, B, C } = world();
  assert(call(b, A, 'addExpense', { date: '2026-01-02', item: 'Dinner', amount: 30, paidBy: A.uid, splitAmong: [A.uid, B.uid, C.uid], splitType: 'SHARES', splitValues: { [A.uid]: 1, [B.uid]: 1, [C.uid]: 1 } }).ok);
  assert.equal(call(b, A, 'closeCycle', { pin: '0000' }).code, 'BAD_PIN');
  assert(!call(b, B, 'closeCycle', { pin: '1234' }).ok);
  const r = call(b, A, 'closeCycle', { pin: '1234' }); assert(r.ok, JSON.stringify(r));
  const h = b.sheets.Archive_Transactions.data[0];
  ['Kind', 'Split_Type', 'Split_Values', 'Cycle_No'].forEach(c => assert(h.includes(c), c));
  assert.equal(call(b, A, 'getTransactions').data.length, 0);
  assert.equal(call(b, A, 'getGroup').data.cycleNo, 2);
  assert.equal(b.sheets.Archive_Settlements.data.length, 4);
});

t('duplicate UPI reference is refused, also after the cycle is archived', () => {
  const { b, A } = world();
  const x = { date: '2026-01-02', item: 'Fuel', amount: 10, paidBy: A.uid, splitAmong: [A.uid], paymentRef: '425012345678', paymentMode: 'ONLINE', paymentApp: 'GPAY' };
  assert(call(b, A, 'addExpense', x).ok);
  assert.equal(call(b, A, 'addExpense', x).code, 'DUPLICATE');
  call(b, A, 'closeCycle', { pin: '1234' });
  assert.equal(call(b, A, 'addExpense', x).code, 'DUPLICATE');
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
