// Writes docs/test-vectors/*.json from the backend (the source of truth for money maths and username rules).
// Kotlin tests and the PWA's tests read the same files, so every client computes exactly what the sheet computes.
// Run: node backend/test/gen-vectors.js
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { build, proofOf } = require('./harness');
const out = path.join(__dirname, '..', '..', 'docs', 'test-vectors');
fs.mkdirSync(out, { recursive: true });
const write = (name, obj) => fs.writeFileSync(path.join(out, name), JSON.stringify(obj, null, 2) + '\n');
const b = build();
const c = b.ctx;

// 1. split maths
const ids3 = ['A', 'B', 'C'];
const splitCases = [
  { name: 'equal, remainder to first', total: 10000, ids: ids3, type: 'EQUAL', values: {} },
  { name: 'equal, one person', total: 1, ids: ['A'], type: 'EQUAL', values: {} },
  { name: 'equal, 1 paisa between 3', total: 1, ids: ids3, type: 'EQUAL', values: {} },
  { name: 'exact as typed', total: 10000, ids: ids3, type: 'EXACT', values: { A: 5000, B: 3000, C: 2000 } },
  { name: 'percent 33.33 x2 + 33.34', total: 10001, ids: ids3, type: 'PERCENT', values: { A: 3333, B: 3333, C: 3334 } },
  { name: 'percent 50/30/20', total: 9999, ids: ids3, type: 'PERCENT', values: { A: 5000, B: 3000, C: 2000 } },
  { name: 'shares 1:1:1 on 10 paise, leftover to first', total: 10, ids: ids3, type: 'SHARES', values: { A: 1, B: 1, C: 1 } },
  { name: 'shares 2:1:1', total: 10000, ids: ids3, type: 'SHARES', values: { A: 2, B: 1, C: 1 } },
  { name: 'shares 1:2 on 100 paise (largest remainder)', total: 100, ids: ['A', 'B'], type: 'SHARES', values: { A: 1, B: 2 } },
  { name: 'shares 3:5:7 on 12345', total: 12345, ids: ids3, type: 'SHARES', values: { A: 3, B: 5, C: 7 } },
  { name: 'shares 1:99:1 on 999999', total: 999999, ids: ids3, type: 'SHARES', values: { A: 1, B: 99, C: 1 } },
  { name: 'missing values fall back to equal', total: 100, ids: ids3, type: 'PERCENT', values: {} },
];
splitCases.forEach(k => {
  const r = c.shares_(k.total, k.ids, k.type, Object.keys(k.values).length ? JSON.stringify(k.values) : '');
  k.expected = Object.fromEntries(k.ids.map(i => [i, r[i]]));
  assert(Object.values(k.expected).reduce((a, x) => a + x, 0) === k.total, k.name);
});
function assert(ok, m) { if (!ok) throw new Error('vector invariant failed: ' + m); }
write('splits.json', { about: 'shares_(total paise, ids, type, values) -> paise per person. EXACT = paise, PERCENT = hundredths of a percent, SHARES = whole weights. Always sums to total.', cases: splitCases });

// 2. balances + suggested payments (members in listUsers order; txns as returned by the API)
const members = [{ userId: 'U1', name: 'Asha', active: true }, { userId: 'U2', name: 'Bala', active: true }, { userId: 'U3', name: 'Chitra', active: true }, { userId: 'U4', name: 'Dev', active: false }];
const tx = (id, paid, amount, split, extra) => Object.assign({ id, date: '2026-01-0' + id.slice(1), item: id, amountPaise: amount, paidBy: paid, splitAmong: split, splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE' }, extra || {});
const balScenarios = [
  { name: 'equal dinner', members, txns: [tx('T1', 'U1', 9000, ['U1', 'U2', 'U3'])] },
  { name: 'mixed splits and a payment', members, txns: [
    tx('T1', 'U1', 120000, ['U1', 'U2', 'U3']),
    tx('T2', 'U2', 24000, ['U2', 'U3', 'U1'], { splitType: 'EXACT', splitValues: { U2: 10000, U3: 7000, U1: 7000 } }),
    tx('T3', 'U1', 36000, ['U1', 'U2', 'U3'], { splitType: 'SHARES', splitValues: { U1: 2, U2: 1, U3: 1 } }),
    tx('T4', 'U3', 9000, ['U1', 'U2', 'U3'], { splitType: 'PERCENT', splitValues: { U1: 4000, U2: 3000, U3: 3000 } }),
    tx('T5', 'U2', 10000, ['U1'], { kind: 'PAYMENT' }),
  ] },
  { name: 'removed member with activity stays listed', members, txns: [tx('T1', 'U4', 5000, ['U1', 'U4'])] },
  { name: 'nothing yet', members, txns: [] },
];
balScenarios.forEach(s => {
  const us = s.members.map(m => ({ User_ID: m.userId, Name: m.name, Status: m.active ? 'Active' : 'Inactive' }));
  const ts = s.txns.map(t => Object.assign({}, t, { splitValuesJson: Object.keys(t.splitValues).length ? JSON.stringify(t.splitValues) : '' }));
  const bal = c.balancesFrom_(us, ts);
  s.expected = {
    balances: bal.map(x => ({ userId: x.userId, name: x.name, paidPaise: x.totalPaidPaise, sharePaise: x.totalSharePaise, balancePaise: x.balancePaise })),
    suggestions: c.suggestions_(bal),
  };
  assert(s.expected.balances.reduce((a, x) => a + x.balancePaise, 0) === 0, s.name);
});
write('balances.json', { about: 'members + txns -> balances (paise) and suggested payments. Payments (kind PAYMENT) count in balances. Order of members is the order of listUsers.', scenarios: balScenarios });

// 3. email addresses: one mailbox = one account
const emails = ['asha@gmail.com', 'Asha.K@Gmail.com', 'a.s.h.a+tag@gmail.com', 'asha@googlemail.com', 'ASHA@EXAMPLE.ORG', ' asha@example.org ', 'a.b+c@example.org', 'first.last@sub.example.co.in', "o'neil@example.com",
  'asha', 'asha@', '@gmail.com', 'asha@gmail', 'asha@@gmail.com', 'as ha@gmail.com', 'asha@gmail..com', '.asha@gmail.com', 'asha.@gmail.com', 'a@b.c', 'asha@-example.com', 'asha@example.com.', '', 'x'.repeat(65) + '@gmail.com', 'ünï@gmail.com',
  '+@gmail.com', '...@gmail.com', 'asha@exa mple.com'];
write('emails.json', { about: 'Email rules. valid: accepted address. email: trimmed + lower-cased (what is stored and shown). key: the identity key; one mailbox = one account. For gmail.com/googlemail.com the dots and anything after + are ignored and the domain is gmail.com; other domains keep dots and tags. Max 254 characters.',
  cases: emails.map(e => ({ input: e, valid: c.validEmail_(e), email: c.validEmail_(e) ? e.trim().toLowerCase() : null, key: c.validEmail_(e) ? c.emailKey_(e) : null })) });

// 4. key derivation
const kdfCases = [
  { name: 'plain ascii', password: 'correct horse battery staple', saltHex: '000102030405060708090a0b0c0d0e0f', iterations: 210000 },
  { name: 'unicode is NFKC-normalised first (full-width letters)', password: 'ｐａｓｓｗｏｒｄ１２３', saltHex: 'ffeeddccbbaa99887766554433221100', iterations: 210000 },
  { name: 'accents: composed and decomposed give the same proof', password: 'caf\u00e9 au lait 42', saltHex: '0f0e0d0c0b0a09080706050403020100', iterations: 210000 },
  { name: 'decomposed form of the same password', password: 'cafe\u0301 au lait 42', saltHex: '0f0e0d0c0b0a09080706050403020100', iterations: 210000 },
  { name: 'emoji and spaces', password: '  p@ss w0rd 🔐  ', saltHex: 'a1a2a3a4a5a6a7a8a9aaabacadaeafb0', iterations: 210000 },
  { name: 'low iterations for fast tests', password: 'test password', saltHex: '00000000000000000000000000000001', iterations: 1000 },
];
kdfCases.forEach(k => { k.proofHex = proofOf(k.password, k.saltHex, k.iterations); });
assert(kdfCases[2].proofHex === kdfCases[3].proofHex, 'NFKC composed == decomposed');
write('kdf.json', { about: 'proof = hex(PBKDF2-HMAC-SHA256(utf8(NFKC(password)), salt bytes = hex-decoded saltHex, iterations, 32 bytes)). Passwords are NOT trimmed. The server only ever sees the proof.', cases: kdfCases });
// 5. encrypted backup (SPLITER4). Fixed salt/iv so the file is reproducible.
function seal(header, plain, pass, saltHex, ivHex) {
  const salt = Buffer.from(saltHex, 'hex'), iv = Buffer.from(ivHex, 'hex');
  const key = crypto.pbkdf2Sync(Buffer.from(pass, 'utf8'), salt, 210000, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  c.setAAD(Buffer.from(header));
  const ct = Buffer.concat([c.update(Buffer.from(plain, 'utf8')), c.final(), c.getAuthTag()]);
  return header + ':' + Buffer.concat([salt, iv, ct]).toString('base64');
}
const mem = (userId, groupName, isAdmin, role, extra) => Object.assign({ userId, baseUrl: 'https://script.google.com/macros/s/AKfycbxDEMO/exec', groupId: 'G' + userId, groupName, isAdmin, role }, extra || {});
const v4plain = {
  v: 4, exportedAt: 1700000000000, activeUserId: 'U5', theme: { theme: 'dark', accent: 'teal', dynamicColor: false },
  memberships: [mem('U5', 'Flat', true, 'Admin'), mem('U6', 'Goa', false, 'Sub'), mem('U7', 'My ledger', true, 'Admin', { personal: true, baseUrl: 'https://script.google.com/macros/s/AKfycbxOWNSHEET/exec' })],
  accounts: [{ baseUrl: 'https://script.google.com/macros/s/AKfycbxDEMO/exec', email: 'asha@gmail.com' }, { baseUrl: 'https://script.google.com/macros/s/AKfycbxOWNSHEET/exec', email: 'asha@gmail.com' }],
};
write('backup.json', {
  about: 'AES-256-GCM, key = PBKDF2-HMAC-SHA256(utf8 passphrase, 16-byte salt, 210000, 32 bytes), 12-byte IV, header text is the additional authenticated data. File = HEADER ":" base64(salt || iv || ciphertext || 16-byte tag). SPLITER4 holds each membership (with role and an optional personal flag), the accounts to sign in to again (sheet address + email, never passwords or sessions), the theme and the on-phone Added/Skipped marks. Consent, passwords and sessions are never included. Older SPLITER1-3 files (user names, tokens) are not supported.',
  passphrase: 'correct horse battery',
  cases: [
    { name: 'SPLITER4 (email accounts, roles, personal ledger, theme)', text: seal('SPLITER4', JSON.stringify(v4plain), 'correct horse battery', '0f1e2d3c4b5a69788796a5b4c3d2e1f0', 'b0b1b2b3b4b5b6b7b8b9babb'), plain: v4plain },
  ],
});
// 6. v8: permission table, sub-member shares, bill due dates, categories
const ROLE_LIST = ['Admin', 'Manager', 'Member', 'Sub'];
const actions = Object.keys(c.PERMS).filter(a => a !== 'admin');
write('roles.json', {
  about: 'can_(role, action, group). Role = Admin|Manager|Member|Sub. managersInvite = the group setting that lets Managers invite/add people. Exactly one Admin per group. leave is not in the table: everyone may leave, except the Admin while others remain (transfer first).',
  roles: ROLE_LIST, actions,
  cases: ROLE_LIST.flatMap(role => actions.flatMap(action => [false, true].map(managersInvite => ({ role, action, managersInvite, allowed: c.can_(role, action, { Managers_Invite: managersInvite ? 'Y' : '' }) })))),
});

const U = (id, role, status) => ({ User_ID: id, Name: id, Status: status || 'Active', Role: role });
const E = (id, paid, amount, split, extra) => Object.assign({ id, amountPaise: amount, paidBy: paid, splitAmong: split, splitType: 'EQUAL', splitValues: {}, splitValuesJson: '', kind: 'EXPENSE' }, extra || {});
const regs3 = [U('A', 'Admin'), U('B', 'Member'), U('C', 'Manager')];
const subScenarios = [
  { name: 'your example: 13000 total, 3000 fixed, 10000 split among 3', users: regs3.concat([U('S', 'Sub')]), txns: [E('T1', 'A', 1300000, ['A', 'B', 'C'])], fixed: { S: 300000 } },
  { name: 'no fixed amount yet: sub-member owes nothing', users: regs3.concat([U('S', 'Sub')]), txns: [E('T1', 'A', 1300000, ['A', 'B', 'C'])], fixed: {} },
  { name: 'sub-member paid 1000 and owes 200', users: regs3.concat([U('S', 'Sub')]), txns: [E('T1', 'S', 100000, ['A', 'B', 'C'])], fixed: { S: 20000 } },
  { name: 'unequal splits are scaled in proportion', users: regs3.concat([U('S', 'Sub')]), txns: [E('T1', 'A', 100000, ['A', 'B', 'C'], { splitType: 'SHARES', splitValues: { A: 2, B: 1, C: 1 }, splitValuesJson: JSON.stringify({ A: 2, B: 1, C: 1 }) }), E('T2', 'B', 50000, ['B', 'C'])], fixed: { S: 30000 } },
  { name: 'two sub-members, a settle-up payment is applied last', users: regs3.concat([U('S', 'Sub'), U('T', 'Sub')]), txns: [E('T1', 'A', 90000, ['A', 'B', 'C']), E('T2', 'B', 10000, ['A'], { kind: 'PAYMENT' })], fixed: { S: 10000, T: 5000 } },
  { name: 'fixed amounts above the total are capped in order', users: regs3.concat([U('S', 'Sub'), U('T', 'Sub')]), txns: [E('T1', 'A', 10000, ['A', 'B', 'C'])], fixed: { S: 8000, T: 8000 } },
  { name: 'one paisa rounding: 100 paise, 1 fixed, 3 members', users: regs3.concat([U('S', 'Sub')]), txns: [E('T1', 'A', 100, ['A', 'B', 'C'])], fixed: { S: 1 } },
  { name: 'no sub-members: identical to the plain calculation', users: regs3, txns: [E('T1', 'A', 1000, ['A', 'B', 'C'])], fixed: {} },
];
subScenarios.forEach(s => {
  const out = c.calc_(s.users, s.txns, s.fixed);
  s.expected = { settlement: out.settlement, balances: out.rows.map(x => ({ userId: x.userId, role: x.role, paidPaise: x.totalPaidPaise, sharePaise: x.totalSharePaise, balancePaise: x.balancePaise, fixedPaise: x.fixedPaise })) };
  assert(s.expected.balances.reduce((a, x) => a + x.balancePaise, 0) === 0, s.name);
});
write('subshares.json', {
  about: 'calc_(users, txns, fixed). T = all expenses (payments excluded). Sub-members pay min(fixed, remaining total) in order; the rest P = T - sum(fixed) is split among everyone else by largest remainder, weighted by their normal shares (equal weights if they have none). Settle-up payments are added afterwards. Users in listUsers order.',
  scenarios: subScenarios,
});

const billCases = [
  ['MONTHLY', 1, '2026-01-31', 31], ['MONTHLY', 1, '2026-02-28', 31], ['MONTHLY', 1, '2028-01-31', 31], ['MONTHLY', 1, '2028-02-29', 31], ['MONTHLY', 3, '2026-11-15', 15], ['MONTHLY', 1, '2026-12-05', 5], ['MONTHLY', 12, '2026-03-10', 10],
  ['YEARLY', 1, '2028-02-29', 229], ['YEARLY', 1, '2029-02-28', 229], ['YEARLY', 4, '2024-02-29', 229], ['YEARLY', 1, '2026-12-31', 1231],
  ['WEEKLY', 1, '2026-02-23', ''], ['WEEKLY', 2, '2026-12-25', ''], ['DAILY', 1, '2026-02-28', ''], ['DAILY', 1, '2028-02-28', ''], ['DAILY', 30, '2026-12-15', ''], ['NONE', 1, '2026-02-28', ''],
].map(([repeat, interval, due, anchor]) => ({ repeat, interval, due, anchor, next: c.nextDue_(repeat, interval, due, anchor) }));
write('bills.json', { about: 'nextDue(repeat, interval, due, anchor) -> next due date or null. anchor: day of month for MONTHLY, MMDD (e.g. 229) for YEARLY, ignored otherwise. The anchor is set from the first due date and never changes, so a bill due on the 31st goes 31 Jan -> 28 Feb -> 31 Mar.', cases: billCases });
write('categories.json', { about: 'Fixed category list shared by every client (order matters for display). The last two are income categories.', categories: c.CATEGORIES, income: ['Salary', 'Other income'] });
const tok = require('./invitetoken');
const goog = 'https://script.google.com/macros/s/AKfycbxDEMOdeploymentId1234567890abcdefghijklmnopqrstuvwxyz/exec';
const tokenValid = [
  { name: 'invite for a Google deployment', url: goog, code: 'K7M2QX9P', signIn: false },
  { name: 'sign-in link (address only)', url: goog, code: '', signIn: true },
  { name: 'invite for a local test backend (full URL)', url: 'http://localhost:8787/exec', code: 'ABCDEFGH', signIn: false },
  { name: 'code with the highest and lowest symbols', url: goog, code: '22222222', signIn: false },
  { name: 'workspace domain deployment', url: 'https://script.google.com/macros/a/macros/example.com/s/AKfycbyWORKSPACE/exec', code: 'ZZZZ9999', signIn: false },
].map(k => ({ ...k, token: tok.encode(k) }));
const good = tokenValid[0].token;
const flip = s => s.slice(0, -1) + (s.slice(-1) === '0' ? '1' : '0');
write('invitetoken.json', {
  about: 'SPL1-<base32> invite, SPL1S-<base32> sign-in link. bytes = [1][flags: 1=sign-in, 2=full URL][len][path][8 code chars (invites)][crc16-ccitt-false BE]; base32 = Crockford, no padding; decode ignores case, maps O->0 and I/L->1. Share as https://<host>/join#<token> or spliter://join?t=<token>. See backend/test/invitetoken.js.',
  valid: tokenValid,
  lowercaseAccepted: { token: good.toLowerCase(), url: goog, code: 'K7M2QX9P' },
  invalid: [
    { name: 'checksum broken', token: flip(good) }, { name: 'truncated', token: good.slice(0, 20) }, { name: 'wrong prefix', token: 'SPL2-' + good.slice(5) },
    { name: 'sign-in prefix on an invite', token: 'SPL1S-' + good.slice(5) }, { name: 'bad character', token: good.slice(0, 10) + '!' + good.slice(11) }, { name: 'empty payload', token: 'SPL1-' },
  ].map(x => ({ ...x, decoded: tok.decode(x.token) })),
});
console.log('wrote vectors to', out);
