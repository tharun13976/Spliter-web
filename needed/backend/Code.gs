/**
 * Spliter backend. Deploy: Extensions > Apps Script > paste > Deploy > Web app
 * (Execute as: Me, Who has access: Anyone). Bound to the spreadsheet used as DB.
 * Sheets are auto-created on first call.
 */
var SCRIPT_VERSION = 9;
// API_VERSION changes only when the request/response format changes in a way old clients can't read
var API_VERSION = 1;
var KDF_ITERATIONS = 210000;
var SESSION_DAYS = 30, SESSION_MAX_DAYS = 180;

var PAY_COLS = ['Payment_Mode', 'Payment_App', 'Payment_App_Name', 'Payment_Ref', 'Payee', 'Entry_Source', 'Verified_By_User'];
var AUDIT_COLS = ['Updated_By', 'Updated_At'];
// Kind: EXPENSE (default) or PAYMENT (a recorded settle-up). Split_Type: EQUAL (default) | EXACT | PERCENT | SHARES.
// Category / Entry_Type: optional label, and Income (personal spaces only)
var KIND_COLS = ['Kind', 'Split_Type', 'Split_Values', 'Category', 'Entry_Type'];
var CATEGORIES = ['Food', 'Groceries', 'Milk & newspaper', 'Rent', 'Electricity', 'Water', 'Internet & phone', 'Transport', 'Fuel', 'Health', 'Shopping', 'Entertainment', 'Travel', 'Education', 'EMI & loans', 'Insurance', 'Other', 'Salary', 'Other income'];
var INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
var INVITE_TTL_HOURS = 168;
var INVITATION_DAYS = 14, DECLINE_BLOCK_DAYS = 7;
// Email identity: a 6-digit code (10 minutes, 5 tries) proves the mailbox; the ticket it earns is single-use and lasts 15 minutes
var EMAIL_CODE_MINUTES = 10, EMAIL_CODE_TRIES = 5, TICKET_MINUTES = 15, EMAIL_CODES_PER_HOUR = 6;
var INVITE_EMAILS_PER_CALL = 10, INVITE_EMAILS_PER_DAY = 30, INVITE_RESENDS = 5;
var GOOGLE_MACROS = 'https://script.google.com/macros/', CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
// One table for every permission. Mirrored by Permissions.kt / permissions.ts and exported to docs/test-vectors/roles.json.
var PERMS = {
  view: ['Admin', 'Manager', 'Member', 'Sub'], add: ['Admin', 'Manager', 'Member', 'Sub'],
  addWhenLocked: ['Admin', 'Manager'], editOwn: ['Admin', 'Manager', 'Member', 'Sub'], editAny: ['Admin', 'Manager'],
  recordPaymentFor: ['Admin', 'Manager'], invite: ['Admin'], addPeople: ['Admin'], addPlaceholder: ['Admin'],
  seeScript: ['Admin'], setRole: ['Admin'], removeMember: ['Admin'], setSubAmount: ['Admin'], lock: ['Admin'],
  closeCycle: ['Admin'], transferAdmin: ['Admin'], profile: ['Admin', 'Manager', 'Member', 'Sub'], admin: ['Admin']
};
var PAY_APPS = ['GPAY', 'PHONEPE', 'PAYTM', 'BHIM', 'AMAZONPAY', 'CRED', 'WHATSAPP', 'BANK_APP', 'OTHER_UPI', 'CASH', 'CARD', 'OTHER'];

var SHEETS = {
  Groups: ['Group_ID', 'Group_Name', 'Admin_User_ID', 'Admin_PIN_Hash', 'Cycle_Type', 'Settlement_Day', 'Cycle_Start_Date', 'Cycle_No', 'Created_At', 'Locked', 'Locked_At', 'Kind', 'Managers_Invite'],
  Users: ['User_ID', 'Group_ID', 'Name', 'Status', 'Role', 'Joined_At', 'Account_ID', 'Placeholder', 'Invited_By', 'Invited_At'],
  Accounts: ['Account_ID', 'Email', 'Email_Key', 'Display_Name', 'Salt', 'Verifier', 'Status', 'Created_At', 'Last_Login_At', 'Password_Changed_At', 'Avatar', 'Color', 'Prefs_Json'],
  Sessions: ['Session_ID', 'Account_ID', 'Token_Verifier', 'Device_Label', 'Platform', 'Created_At', 'Last_Used_At', 'Expires_At', 'Revoked_At'],
  Active_Transactions: ['Transaction_ID', 'Group_ID', 'Date', 'Item_Name', 'Total_Amount', 'Paid_By', 'Split_Among', 'Created_By', 'Created_At'].concat(PAY_COLS, AUDIT_COLS, KIND_COLS),
  Archive_Settlements: ['Archive_Date', 'Group_ID', 'Cycle_No', 'User_ID', 'Total_Paid', 'Total_Share', 'Final_Balance', 'Role', 'Fixed_Paise'],
  Archive_Transactions: ['Transaction_ID', 'Group_ID', 'Date', 'Item_Name', 'Total_Amount', 'Paid_By', 'Split_Among', 'Created_By', 'Created_At', 'Cycle_No'].concat(PAY_COLS, AUDIT_COLS, KIND_COLS),
  Deleted_Log: ['Deleted_At', 'Deleted_By', 'Group_ID', 'Transaction_ID', 'Date', 'Item_Name', 'Total_Amount', 'Paid_By', 'Split_Among', 'Payment_Ref', 'Created_By'],
  // An invitation for one email address. Only a keyed hash of the code is stored, so the code can't be read back from the sheet.
  Invites: ['Invite_ID', 'Group_ID', 'Code_Hash', 'Role', 'Target_User_ID', 'Created_By', 'Created_At', 'Expires_At', 'Used_By', 'Used_At', 'Revoked_At', 'Note', 'Email', 'Email_Key', 'Sent_At', 'Sent_Count', 'Declined_At'],
  // What the admin fixed for a sub-member in one cycle (the rest is split among the regular members)
  Sub_Amounts: ['Group_ID', 'Cycle_No', 'User_ID', 'Amount_Paise', 'Set_By', 'Set_At'],
  // Bills (personal sheet). Anchor: day of month (MONTHLY) or MMDD (YEARLY) so a bill due on the 31st returns to the 31st after February.
  Bills: ['Bill_ID', 'Account_ID', 'Name', 'Category', 'Amount_Paise', 'Amount_Varies', 'Repeat', 'Interval', 'Anchor', 'Due_Date', 'Remind_Minutes', 'Remind_Before_Days', 'Default_Space', 'Notes', 'Active', 'Created_At', 'Updated_At', 'Deleted_At'],
  Bill_Payments: ['Payment_ID', 'Bill_ID', 'Account_ID', 'Due_Date', 'Paid_At', 'Amount_Paise', 'Status', 'Space_Kind', 'Space_Group_ID', 'Txn_ID'],
  Budgets: ['Group_ID', 'Category', 'Monthly_Paise']
};

// Actions that only read. They skip the script lock (so they run in parallel) and may reuse sheet reads within one request.
var READ_ACTIONS = { identify: 1, sendEmailCode: 1, verifyEmailCode: 1, checkInvite: 1, getGroup: 1, getTransactions: 1, getBalances: 1, listUsers: 1, listSessions: 1, home: 1, snapshot: 1, listInvites: 1, listPeople: 1, listBills: 1, listBudgets: 1, exportMyData: 1 };
var memoOn_ = false, memo_ = {};

function doPost(e) {
  var lock = null;
  try {
    var req = JSON.parse(e.postData.contents);
    var fn = ACTIONS[req.action];
    if (!fn) fail_('UNKNOWN_ACTION', 'Unknown action');
    var isRead = !!READ_ACTIONS[req.action];
    memoOn_ = isRead; memo_ = {};
    if (!isRead) {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
      // A retried write (flaky mobile network) with the same requestId returns the first answer instead of running twice
      var idem = idemKey_(req);
      if (idem) { var hit = CacheService.getScriptCache().get(idem); if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON); }
    }
    var out = JSON.stringify({ ok: true, data: fn(req), apiVersion: API_VERSION, scriptVersion: SCRIPT_VERSION });
    if (!isRead && idem) CacheService.getScriptCache().put(idem, out, 600);
    return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), code: codeOf_(err), apiVersion: API_VERSION, scriptVersion: SCRIPT_VERSION });
  } finally {
    memoOn_ = false; memo_ = {};
    if (lock) lock.releaseLock();
  }
}

function doGet() { return json_({ ok: true, data: { message: 'Spliter backend running', version: SCRIPT_VERSION, apiVersion: API_VERSION, accounts: true, identity: 'email', mode: sheetMode_() } }); }

function idemKey_(req) {
  var id = String(req.requestId || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return null;
  return 'idem:' + String(req.session ? verifier_(req.session).slice(0, 16) : req.userId || '') + ':' + id;
}
function fail_(code, message) { var e = new Error(message); e.code = code; throw e; }
// Older code paths throw plain messages; map them to codes so clients never have to parse text
function codeOf_(err) {
  if (err && err.code) return err.code;
  var m = String((err && err.message) || err);
  if (/Not authorized/.test(m)) return 'AUTH_REQUIRED';
  if (/Admin only|Only the person|Only the payer|can only record|cannot be removed|cannot leave/.test(m)) return 'FORBIDDEN';
  if (/locked by the admin/.test(m)) return 'GROUP_LOCKED';
  if (/already added|listed twice/.test(m)) return 'DUPLICATE';
  if (/not found|Invalid invite/i.test(m)) return 'NOT_FOUND';
  if (/Incorrect PIN/.test(m)) return 'BAD_PIN';
  if (/^Missing |must |Select |Invalid|positive|add up|Pick |PIN /.test(m)) return 'VALIDATION';
  return 'ERROR';
}

var ACTIONS = {
  /* ---------- accounts: the email address is the identity ---------- */
  // Shows which group an invite opens before anyone signs in. The code is checked by hash; the email it was sent to is shown so the app can fill it in.
  checkInvite: function (r) {
    rate_('inv', 120, 600);
    var code = normCode_(r.invite);
    if (code.length !== 8) inviteBad_('INVITE_INVALID', 'This invite is not valid.');
    var u = usableInvite_(code), us = users_(u.group.Group_ID);
    var by = us.filter(function (x) { return x.User_ID === u.inv.Created_By; })[0];
    var target = u.inv.Target_User_ID ? us.filter(function (x) { return x.User_ID === u.inv.Target_User_ID; })[0] : null;
    return {
      groupName: u.group.Group_Name, role: u.inv.Role, expiresAt: new Date(u.inv.Expires_At).toISOString(), invitedBy: by ? by.Name : '',
      memberCount: us.filter(function (x) { return x.Status === 'Active'; }).length, forName: target ? target.Name : '',
      email: String(u.inv.Email || ''), hasAccount: !!(u.inv.Email_Key && accountByEmail_(u.inv.Email_Key))
    };
  },

  // Step 1 of every sign-in or sign-up: is there an account for this email? Also the salt for the password proof (a fake but stable one for unknown emails).
  identify: function (r) {
    rate_('idn', 600, 600);
    var e = emailOf_(r.email), a = accountByEmail_(e.key);
    return { exists: !!a, email: e.email, salt: a ? String(a.Salt) : hmacHex_('salt:' + e.key, pepper_()).slice(0, 32), iterations: KDF_ITERATIONS, kdf: 'PBKDF2-SHA256' };
  },

  // Emails a 6-digit code. purpose 'signup' (new account) or 'reset' (forgot password). A reset for an unknown email answers the same, so addresses can't be probed.
  sendEmailCode: function (r) {
    need_(r, ['email', 'purpose']);
    var e = emailOf_(r.email), purpose = String(r.purpose);
    if (['signup', 'reset'].indexOf(purpose) < 0) fail_('VALIDATION', 'Unknown purpose');
    var cache = CacheService.getScriptCache(), a = accountByEmail_(e.key);
    if (purpose === 'signup' && a) return { sent: false, exists: true };
    if (cache.get('ecd:' + purpose + ':' + e.key)) fail_('RATE_LIMITED', 'A code was just sent. Wait 30 seconds before asking again.');
    rate_('ec:' + e.key, EMAIL_CODES_PER_HOUR, 3600);
    cache.put('ecd:' + purpose + ':' + e.key, '1', 30);
    if (purpose === 'reset' && !a) return { sent: true, expiresInMinutes: EMAIL_CODE_MINUTES };
    var code = newEmailCode_();
    cache.put('ec:' + purpose + ':' + e.key, JSON.stringify({ h: emailCodeHash_(e.key, purpose, code), n: 0 }), EMAIL_CODE_MINUTES * 60);
    sendMail_(e.email, 'Spliter code ' + code,
      'Your Spliter code is ' + code + '\n\nIt works for ' + EMAIL_CODE_MINUTES + ' minutes. ' +
      (purpose === 'reset' ? 'Use it to choose a new password.' : 'Use it to finish creating your account.') +
      '\n\nIf you did not ask for this, ignore this email. Nobody can use the code without your mailbox.');
    return { sent: true, expiresInMinutes: EMAIL_CODE_MINUTES };
  },

  // Checks the code and hands back a one-time ticket that register or recoverPassword spends
  verifyEmailCode: function (r) {
    need_(r, ['email', 'purpose', 'code']);
    var e = emailOf_(r.email), purpose = String(r.purpose), cache = CacheService.getScriptCache(), key = 'ec:' + purpose + ':' + e.key;
    var rec = parseJson_(cache.get(key));
    if (!rec || !rec.h) fail_('CODE_EXPIRED', 'That code has expired. Ask for a new one.');
    var given = emailCodeHash_(e.key, purpose, String(r.code || '').replace(/\D/g, ''));
    if (!safeEq_(rec.h, given)) {
      rec.n = (rec.n || 0) + 1;
      if (rec.n >= EMAIL_CODE_TRIES) { cache.remove(key); fail_('CODE_EXPIRED', 'Too many wrong codes. Ask for a new one.'); }
      cache.put(key, JSON.stringify(rec), EMAIL_CODE_MINUTES * 60);
      fail_('BAD_CODE', 'That code is not right. ' + (EMAIL_CODE_TRIES - rec.n) + ' tries left.');
    }
    cache.remove(key);
    var ticket = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    cache.put('tk:' + verifier_(ticket), JSON.stringify({ email: e.email, purpose: purpose }), TICKET_MINUTES * 60);
    return { ticket: ticket, email: e.email, expiresInMinutes: TICKET_MINUTES };
  },

  // New account for a verified email. [invite] (optional) joins the group in the same call.
  register: function (r) {
    need_(r, ['ticket', 'salt', 'proof']);
    checkSecret_(r.salt, r.proof);
    var t = takeTicket_(r.ticket, 'signup');
    rate_('reg', 60, 3600);
    if (accountByEmail_(t.key)) fail_('EMAIL_TAKEN', 'That email already has an account. Sign in instead.');
    if (sheetMode_() === 'PERSONAL' && rows_('Accounts').some(function (a) { return a.Status === 'Active'; })) fail_('PERSONAL_SHEET_TAKEN', 'This is a personal ledger sheet and it already has its owner.');
    var id = 'A' + id_(), now = new Date();
    var display = safeText_(String(r.displayName || '').trim().slice(0, 40)) || t.email.split('@')[0];
    appendByHeader_(sheet_('Accounts'), {
      Account_ID: id, Email: t.email, Email_Key: t.key, Display_Name: display, Salt: r.salt, Verifier: verifier_(r.proof),
      Status: 'Active', Created_At: now, Last_Login_At: now, Password_Changed_At: now
    });
    var acct = accountById_(id);
    return signedIn_(acct, r, { salt: r.salt });
  },

  login: function (r) {
    need_(r, ['email', 'proof']);
    var e = emailOf_(r.email), a = accountByEmail_(e.key);
    guardAttempts_('login:' + e.key, a && safeEq_(String(a.Verifier), verifier_(String(r.proof))));
    setCells_('Accounts', 'Account_ID', a.Account_ID, { Last_Login_At: new Date() });
    return signedIn_(a, r, { salt: String(a.Salt) });
  },

  logout: function (r) {
    var s = sessionFromToken_(r.session);
    revokeSessions_(s.account.Account_ID, null, s.row.Session_ID);
    return { loggedOut: true };
  },

  logoutAll: function (r) {
    var s = sessionFromToken_(r.session);
    revokeSessions_(s.account.Account_ID, r.keepCurrent === true ? s.row.Session_ID : null, null);
    return { loggedOut: true };
  },

  listSessions: function (r) {
    var s = sessionFromToken_(r.session);
    return rows_('Sessions').filter(function (x) { return x.Account_ID === s.account.Account_ID && !x.Revoked_At && new Date(x.Expires_At) > new Date(); }).map(function (x) {
      return { sessionId: x.Session_ID, device: String(x.Device_Label || ''), platform: String(x.Platform || ''), createdAt: new Date(x.Created_At).toISOString(), lastUsedAt: new Date(x.Last_Used_At).toISOString(), current: x.Session_ID === s.row.Session_ID };
    });
  },

  revokeSession: function (r) {
    var s = sessionFromToken_(r.session);
    need_(r, ['sessionId']);
    var mine = rows_('Sessions').filter(function (x) { return x.Session_ID === r.sessionId && x.Account_ID === s.account.Account_ID; })[0];
    if (!mine) fail_('NOT_FOUND', 'Session not found');
    revokeSessions_(s.account.Account_ID, null, r.sessionId);
    return { revoked: true };
  },

  changePassword: function (r) {
    var s = sessionFromToken_(r.session);
    need_(r, ['oldProof', 'newSalt', 'newProof']);
    checkSecret_(r.newSalt, r.newProof);
    guardAttempts_('cp:' + s.account.Account_ID, safeEq_(String(s.account.Verifier), verifier_(String(r.oldProof))), 'The current password is wrong');
    setCells_('Accounts', 'Account_ID', s.account.Account_ID, { Salt: r.newSalt, Verifier: verifier_(r.newProof), Password_Changed_At: new Date() });
    revokeSessions_(s.account.Account_ID, s.row.Session_ID, null);
    return { changed: true, salt: r.newSalt };
  },

  // Forgot password: a code emailed to the account (purpose "reset") earns a ticket that sets a new password. Old sessions stop working.
  recoverPassword: function (r) {
    need_(r, ['ticket', 'newSalt', 'newProof']);
    checkSecret_(r.newSalt, r.newProof);
    var t = takeTicket_(r.ticket, 'reset'), a = accountByEmail_(t.key);
    if (!a) fail_('NOT_FOUND', 'There is no account for that email.');
    setCells_('Accounts', 'Account_ID', a.Account_ID, { Salt: r.newSalt, Verifier: verifier_(r.newProof), Password_Changed_At: new Date(), Last_Login_At: new Date() });
    CacheService.getScriptCache().remove('lock:login:' + t.key); CacheService.getScriptCache().remove('fail:login:' + t.key);
    revokeSessions_(a.Account_ID, null, null);
    return signedIn_(accountById_(a.Account_ID), r, { salt: r.newSalt });
  },

  // Deletes the account: leaves every group, ends every session, frees the email. Expenses keep the member's name so balances stay right.
  deleteAccount: function (r) {
    var s = sessionFromToken_(r.session);
    need_(r, ['proof']);
    guardAttempts_('cp:' + s.account.Account_ID, safeEq_(String(s.account.Verifier), verifier_(String(r.proof))), 'The password is wrong');
    var mine = rows_('Users').filter(function (u) { return u.Account_ID === s.account.Account_ID && u.Status === 'Active'; });
    mine.forEach(function (u) {
      if (u.Role === 'Admin' && users_(u.Group_ID).some(function (x) { return x.Status === 'Active' && x.User_ID !== u.User_ID; })) {
        fail_('FORBIDDEN', 'You are the admin of a group that still has other members. Remove them first, then delete your account.');
      }
    });
    mine.forEach(function (u) { setCells_('Users', 'User_ID', u.User_ID, { Status: 'Inactive' }); });
    rows_('Users').filter(function (u) { return u.Account_ID === s.account.Account_ID && (u.Status === 'Invited' || u.Status === 'Declined'); })
      .forEach(function (u) { setCells_('Users', 'User_ID', u.User_ID, { Status: 'Inactive' }); });
    // Bills belong to the account and go with it; personal spaces (one member) are wiped, shared groups keep their expenses
    deleteRowsWhere_('Bills', function (b) { return b.Account_ID === s.account.Account_ID; });
    deleteRowsWhere_('Bill_Payments', function (b) { return b.Account_ID === s.account.Account_ID; });
    var groupsNow = rows_('Groups');
    mine.forEach(function (u) {
      var g = groupsNow.filter(function (x) { return x.Group_ID === u.Group_ID; })[0];
      if (!isPersonal_(g)) return;
      deleteRowsWhere_('Active_Transactions', function (t) { return t.Group_ID === g.Group_ID; });
      deleteRowsWhere_('Archive_Transactions', function (t) { return t.Group_ID === g.Group_ID; });
      deleteRowsWhere_('Budgets', function (b) { return b.Group_ID === g.Group_ID; });
    });
    revokeSessions_(s.account.Account_ID, null, null);
    setCells_('Accounts', 'Account_ID', s.account.Account_ID, { Email: 'deleted-' + s.account.Account_ID, Email_Key: '', Display_Name: '', Salt: '', Verifier: '', Status: 'Deleted', Avatar: '', Color: '', Prefs_Json: '' });
    return { deleted: true, groupsLeft: mine.length };
  },

  /* ---------- groups ---------- */
  createGroup: function (r) {
    need_(r, ['groupName']);
    var acct = sessionFromToken_(r.session).account;
    var personal = r.kind === 'PERSONAL';
    var pin = String(r.pin || '');
    if (personal) pin = String(100000 + Math.floor(Math.random() * 900000));
    else if (!/^\d{4,8}$/.test(pin)) fail_('VALIDATION', 'PIN must be 4-8 digits');
    claimMode_(personal ? 'PERSONAL' : 'SHARED', acct);
    var type = personal ? 'TRIP' : (r.cycleType === 'TRIP' ? 'TRIP' : 'MONTHLY');
    var day = type === 'MONTHLY' ? clampDay_(r.settlementDay) : '';
    var salt = Utilities.getUuid().slice(0, 8);
    var gid = 'G' + id_(), uid = 'U' + id_(), now = new Date();
    appendByHeader_(sheet_('Groups'), {
      Group_ID: gid, Group_Name: safeText_(r.groupName), Admin_User_ID: uid, Admin_PIN_Hash: salt + ':' + hash_(salt + pin),
      Cycle_Type: type, Settlement_Day: day, Cycle_Start_Date: fmt_(now), Cycle_No: 1, Created_At: now,
      Kind: personal ? 'PERSONAL' : 'GROUP', Managers_Invite: ''
    });
    var name = safeText_(String(r.adminName || acct.Display_Name || '').trim().slice(0, 40));
    if (!name) fail_('VALIDATION', 'Missing adminName');
    appendByHeader_(sheet_('Users'), { User_ID: uid, Group_ID: gid, Name: name, Status: 'Active', Role: 'Admin', Joined_At: now, Account_ID: acct.Account_ID });
    var out = { groupId: gid, userId: uid, kind: personal ? 'PERSONAL' : 'GROUP' };
    if (!personal) {
      var g = rows_('Groups').filter(function (x) { return x.Group_ID === gid; })[0];
      if (r.invitePeople && r.invitePeople.length) out.invited = invitePeople_(g, acct.Account_ID, 'Admin', r.invitePeople, r.inviteRole, uid);
      if (r.inviteEmails && r.inviteEmails.length) out.emailInvites = inviteEmails_({ group: g, user: { User_ID: uid, Role: 'Admin', Name: name }, account: acct }, r.inviteEmails, r.inviteRole, '');
    }
    return out;
  },

  // Joins with the code from an invite email. Only the account whose email the invite was made for can use it.
  joinGroup: function (r) {
    need_(r, ['invite']);
    rate_('join', 120, 600);
    var acct = sessionFromToken_(r.session).account;
    return redeemByCode_(acct, normCode_(r.invite), r);
  },

  getGroup: function (r) {
    var c = auth_(r);
    return groupInfo_(c.group, c.user);
  },

  updateSettlement: function (r) {
    var c = auth_(r, true);
    var type = r.cycleType === 'TRIP' ? 'TRIP' : 'MONTHLY';
    setCells_('Groups', 'Group_ID', c.group.Group_ID, { Cycle_Type: type, Settlement_Day: type === 'MONTHLY' ? clampDay_(r.settlementDay) : '' });
    return groupInfo_(rows_('Groups').filter(function (x) { return x.Group_ID === c.group.Group_ID; })[0], c.user);
  },

  setLock: function (r) {
    var c = auth_(r, true);
    var locked = r.locked === true || r.locked === 'true';
    setCells_('Groups', 'Group_ID', c.group.Group_ID, { Locked: locked ? 'Y' : '', Locked_At: locked ? new Date() : '' });
    return groupInfo_(rows_('Groups').filter(function (x) { return x.Group_ID === c.group.Group_ID; })[0], c.user);
  },

  listUsers: function (r) {
    var c = auth_(r);
    var accs = accMap_();
    return users_(c.group.Group_ID).map(function (u) { return publicUser_(u, accs); });
  },

  // A name-only member (for people who haven't installed the app yet). Whoever joins with an invite made for it can claim it.
  addUser: function (r) {
    var c = auth_(r, 'addPlaceholder');
    notPersonal_(c);
    need_(r, ['name']);
    var uid = 'U' + id_();
    appendByHeader_(sheet_('Users'), { User_ID: uid, Group_ID: c.group.Group_ID, Name: safeText_(r.name), Status: 'Active', Role: 'Member', Joined_At: new Date(), Placeholder: 'Y' });
    return { userId: uid };
  },

  removeUser: function (r) {
    var c = auth_(r, 'removeMember');
    need_(r, ['targetUserId']);
    if (r.targetUserId === c.user.User_ID) throw new Error('Admin cannot be removed');
    var t = users_(c.group.Group_ID).filter(function (u) { return u.User_ID === r.targetUserId; })[0];
    if (!t) throw new Error('User not found');
    setCells_('Users', 'User_ID', t.User_ID, { Status: 'Inactive' });
    return true;
  },

  addExpense: function (r) {
    var c = auth_(r);
    checkUnlocked_(c);
    personalDefaults_(c, r);
    var v = validateExpense_(c, r, null);
    var tid = 'T' + id_();
    var sh = sheet_('Active_Transactions');
    appendByHeader_(sh, {
      Transaction_ID: tid, Group_ID: c.group.Group_ID, Date: v.date, Item_Name: v.item, Total_Amount: v.amount,
      Paid_By: r.paidBy, Split_Among: v.split.join(','), Created_By: c.user.User_ID, Created_At: new Date(),
      Payment_Mode: v.pay.mode, Payment_App: v.pay.app, Payment_App_Name: v.pay.appName, Payment_Ref: '', Payee: v.pay.payee,
      Entry_Source: v.pay.source, Verified_By_User: v.pay.verified,
      Kind: 'EXPENSE', Split_Type: v.splitType, Split_Values: v.splitValues, Category: v.category, Entry_Type: v.entryType
    });
    if (v.pay.ref) setRef_(sh, sh.getLastRow(), v.pay.ref);
    return { transactionId: tid };
  },

  // A settle-up: "from" paid "to". Stored as a PAYMENT that the balance maths treats as an expense paid by "from" and owed by "to".
  // Allowed while the group is locked, because settling up is what the lock is for.
  recordPayment: function (r) {
    var c = auth_(r);
    notPersonal_(c);
    need_(r, ['from', 'to', 'amount', 'date']);
    if (r.from === r.to) throw new Error('A person cannot pay themselves');
    if (!can_(c.user.Role, 'recordPaymentFor') && r.from !== c.user.User_ID) fail_('FORBIDDEN', 'You can only record payments that you made');
    var amount = Math.round(Number(r.amount) * 100) / 100;
    if (!(amount > 0)) throw new Error('Amount must be positive');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) throw new Error('Invalid date');
    var active = {}, names = {};
    users_(c.group.Group_ID).forEach(function (u) { names[u.User_ID] = u.Name; if (u.Status === 'Active') active[u.User_ID] = true; });
    if (!active[r.from] || !active[r.to]) throw new Error('Both people must be active members');
    var pay = payment_(r);
    if (pay.ref) {
      var dup = findByRef_(c.group.Group_ID, pay.ref, null);
      if (dup) throw new Error('This payment was already added (' + dup.Item_Name + ' on ' + fmtCell_(dup.Date) + ')');
    }
    var note = safeText_(String(r.note || '').slice(0, 60));
    var tid = 'T' + id_();
    var sh = sheet_('Active_Transactions');
    appendByHeader_(sh, {
      Transaction_ID: tid, Group_ID: c.group.Group_ID, Date: String(r.date), Item_Name: note || 'Settle-up payment', Total_Amount: amount,
      Paid_By: r.from, Split_Among: r.to, Created_By: c.user.User_ID, Created_At: new Date(),
      Payment_Mode: pay.mode, Payment_App: pay.app, Payment_App_Name: pay.appName, Payment_Ref: '', Payee: safeText_(names[r.to] || ''),
      Entry_Source: 'MANUAL_ENTRY', Verified_By_User: '', Kind: 'PAYMENT', Split_Type: 'EQUAL', Split_Values: ''
    });
    if (pay.ref) setRef_(sh, sh.getLastRow(), pay.ref);
    return { transactionId: tid };
  },

  // Self-leave: the member becomes inactive and the token stops working. Expenses stay so everyone's balances remain correct.
  leaveGroup: function (r) {
    var c = auth_(r);
    if (c.user.Role === 'Admin') {
      var others = users_(c.group.Group_ID).filter(function (u) { return u.Status === 'Active' && u.User_ID !== c.user.User_ID; });
      if (others.length) fail_('ADMIN_TRANSFER_REQUIRED', 'The admin cannot leave while other people are in the group. Transfer the admin role first, or remove them.');
    }
    setCells_('Users', 'User_ID', c.user.User_ID, { Status: 'Inactive' });
    return { left: true };
  },

  updateExpense: function (r) {
    var c = auth_(r);
    checkUnlocked_(c);
    need_(r, ['transactionId']);
    var found = findTxn_(c.group.Group_ID, r.transactionId);
    if (found.row.Kind === 'PAYMENT') throw new Error('Recorded payments cannot be edited. Delete it and record it again.');
    canModify_(c, found.row);
    personalDefaults_(c, r);
    var v = validateExpense_(c, r, found.row);
    var sh = sheet_('Active_Transactions'), h = headers_(sh);
    var vals = {
      Date: v.date, Item_Name: v.item, Total_Amount: v.amount, Paid_By: r.paidBy, Split_Among: v.split.join(','),
      Payment_Mode: v.pay.mode, Payment_App: v.pay.app, Payment_App_Name: v.pay.appName, Payee: v.pay.payee,
      Updated_By: c.user.User_ID, Updated_At: new Date(),
      Kind: 'EXPENSE', Split_Type: v.splitType, Split_Values: v.splitValues, Category: v.category, Entry_Type: v.entryType
    };
    Object.keys(vals).forEach(function (k) { sh.getRange(found.index, h.indexOf(k) + 1).setValue(vals[k]); });
    setRef_(sh, found.index, v.pay.ref);
    return { transactionId: r.transactionId };
  },

  deleteExpense: function (r) {
    var c = auth_(r);
    need_(r, ['transactionId']);
    var found = findTxn_(c.group.Group_ID, r.transactionId);
    if (found.row.Kind === 'PAYMENT') {
      // The payer, the receiver (to dispute it) or the admin may remove a recorded payment, even while the group is locked
      var to = String(found.row.Split_Among);
      if (!can_(c.user.Role, 'recordPaymentFor') && found.row.Paid_By !== c.user.User_ID && to !== c.user.User_ID) {
        throw new Error('Only the payer, the person paid, or the admin can remove this payment');
      }
    } else {
      checkUnlocked_(c);
      canModify_(c, found.row);
    }
    var t = found.row;
    var log = sheet_('Deleted_Log');
    log.appendRow([
      new Date(), c.user.User_ID, t.Group_ID, t.Transaction_ID, fmtCell_(t.Date), t.Item_Name, t.Total_Amount,
      t.Paid_By, t.Split_Among, '', t.Created_By
    ]);
    if (t.Payment_Ref) log.getRange(log.getLastRow(), 10).setNumberFormat('@').setValue(String(t.Payment_Ref));
    sheet_('Active_Transactions').deleteRow(found.index);
    return { deleted: r.transactionId };
  },

  getTransactions: function (r) {
    var c = auth_(r);
    return txns_(c.group.Group_ID).filter(function (t) { return !r.paidBy || t.paidBy === r.paidBy; });
  },

  getBalances: function (r) {
    var c = auth_(r);
    return balances_(c.group.Group_ID);
  },

  // Everything the Home screen needs for every group of this account in one call
  home: function (r) {
    var s = sessionFromToken_(r.session);
    var users = rows_('Users'), groups = rows_('Groups'), ts = rows_('Active_Transactions'), subs = rows_('Sub_Amounts');
    var mine = users.filter(function (u) { return u.Account_ID === s.account.Account_ID && u.Status === 'Active'; });
    var today = fmt_(new Date());
    return {
      account: publicAccount_(s.account),
      invitations: invitationsOf_(s.account, users, groups),
      billsDue: rows_('Bills').filter(function (b) { return b.Account_ID === s.account.Account_ID && !b.Deleted_At && String(b.Active) !== 'N' && fmtCell_(b.Due_Date) <= today; }).length,
      groups: mine.map(function (u) {
        var g = groups.filter(function (x) { return x.Group_ID === u.Group_ID; })[0];
        if (!g) return null;
        var gTs = ts.filter(function (t) { return t.Group_ID === g.Group_ID; }).map(txnFrom_);
        var gUs = users.filter(function (x) { return x.Group_ID === g.Group_ID; });
        var fixed = fixedMap_(subs, g.Group_ID, Number(g.Cycle_No) || 1);
        var bal = balancesFrom_(gUs, gTs, fixed);
        var me = bal.filter(function (b) { return b.userId === u.User_ID; })[0];
        var top = bal.filter(function (b) { return b.role !== 'Sub' && b.totalPaidPaise > 0; }).sort(function (a, b) { return b.totalPaidPaise - a.totalPaidPaise; })[0];
        var spending = gTs.filter(function (t) { return t.kind !== 'PAYMENT'; });
        var info = groupInfo_(g, u);
        info.userId = u.User_ID; info.role = u.Role;
        info.spentPaise = spending.reduce(function (a, t) { return a + t.amountPaise; }, 0);
        info.expenseCount = spending.length;
        info.activeMembers = gUs.filter(function (x) { return x.Status === 'Active' && x.Role !== 'Sub'; }).length;
        info.myBalancePaise = me ? me.balancePaise : 0;
        info.topPayer = top ? { userId: top.userId, name: top.name, paidPaise: top.totalPaidPaise } : null;
        return info;
      }).filter(Boolean)
    };
  },

  // One call with everything a group screen needs (group, people, expenses, balances, suggested payments, sub-member amounts)
  snapshot: function (r) {
    var c = auth_(r);
    var gid = c.group.Group_ID, us = users_(gid), ts = txns_(gid), accs = accMap_();
    var fixed = fixedMap_(rows_('Sub_Amounts'), gid, Number(c.group.Cycle_No) || 1);
    var bal = balancesFrom_(us, ts, fixed);
    return {
      group: groupInfo_(c.group, c.user), me: { userId: c.user.User_ID, role: c.user.Role },
      members: us.map(function (u) { return publicUser_(u, accs); }), transactions: ts, balances: bal, suggestions: suggestions_(bal),
      settlement: settlementFrom_(us, ts, fixed), subAmounts: fixed, categories: CATEGORIES
    };
  },

  closeCycle: function (r) {
    var c = auth_(r, 'closeCycle');
    if (!isPersonal_(c.group) && !checkPin_(c.group, r.pin)) throw new Error('Incorrect PIN');
    var gid = c.group.Group_ID;
    var bal = balances_(gid);
    var now = new Date(), cycleNo = Number(c.group.Cycle_No) || 1;
    var arch = sheet_('Archive_Settlements');
    bal.forEach(function (b) {
      appendByHeader_(arch, { Archive_Date: fmt_(now), Group_ID: gid, Cycle_No: cycleNo, User_ID: b.userId, Total_Paid: b.totalPaid, Total_Share: b.totalShare, Final_Balance: b.finalBalance, Role: b.role, Fixed_Paise: b.role === 'Sub' ? b.fixedPaise : '' });
    });
    var sh = sheet_('Active_Transactions'), at = sheet_('Archive_Transactions');
    var data = sh.getDataRange().getValues(), h = data[0];
    for (var i = data.length - 1; i >= 1; i--) {
      if (data[i][h.indexOf('Group_ID')] === gid) {
        var o = {};
        h.forEach(function (k, j) { o[k] = data[i][j]; });
        o.Cycle_No = cycleNo;
        appendByHeader_(at, o);
        if (o.Payment_Ref !== '' && o.Payment_Ref !== undefined) {
          at.getRange(at.getLastRow(), headers_(at).indexOf('Payment_Ref') + 1).setNumberFormat('@').setValue(String(o.Payment_Ref));
        }
        sh.deleteRow(i + 1);
      }
    }
    setCells_('Groups', 'Group_ID', gid, { Cycle_No: cycleNo + 1, Cycle_Start_Date: fmt_(now) });
    return { archived: bal.length, nextCycleNo: cycleNo + 1 };
  },

  /* ---------- v8: one-time invites ---------- */
  // The code is returned once and only its hash is stored, so a lost invite has to be cancelled and created again.
  // Invite people by email address (up to 10 at a time). Each gets a one-time invitation that only that email address can use.
  inviteByEmail: function (r) {
    var c = auth_(r, 'invite');
    notPersonal_(c);
    need_(r, ['emails']);
    return inviteEmails_(c, r.emails, r.role, r.claimUserId);
  },

  // A fresh code and a fresh email for an invitation that is still open (the old code stops working)
  resendInvite: function (r) {
    var c = auth_(r, 'invite');
    notPersonal_(c);
    need_(r, ['inviteId']);
    var inv = rows_('Invites').filter(function (i) { return i.Invite_ID === r.inviteId && i.Group_ID === c.group.Group_ID; })[0];
    if (!inv || !inv.Email) fail_('NOT_FOUND', 'Invite not found');
    if (['PENDING', 'EXPIRED'].indexOf(inviteState_(inv)) < 0) fail_('VALIDATION', 'This invite is no longer open');
    if ((Number(inv.Sent_Count) || 1) >= INVITE_RESENDS) fail_('RATE_LIMITED', 'This invite was already sent ' + INVITE_RESENDS + ' times. Create a new one later.');
    capInviteEmails_(c.group.Group_ID, 1);
    var code = freshCode_(), exp = new Date(Date.now() + INVITE_TTL_HOURS * 3600000);
    setCells_('Invites', 'Invite_ID', inv.Invite_ID, { Code_Hash: inviteHash_(code), Expires_At: exp });
    var sent = mailInvite_(c, inv, code, exp);
    return { inviteId: inv.Invite_ID, status: sent ? 'SENT' : 'EMAIL_FAILED', code: code.slice(0, 4) + '-' + code.slice(4), token: inviteToken_(code), expiresAt: exp.toISOString() };
  },

  listInvites: function (r) {
    var c = auth_(r, 'invite');
    var gid = c.group.Group_ID, us = users_(gid);
    var nameOf = function (id) { var u = us.filter(function (x) { return x.User_ID === id; })[0]; return u ? u.Name : ''; };
    return rows_('Invites').filter(function (i) { return i.Group_ID === gid; })
      .sort(function (a, b) { return new Date(b.Created_At) - new Date(a.Created_At); }).slice(0, 100)
      .map(function (i) {
        var used = i.Used_By ? us.filter(function (x) { return x.Account_ID === i.Used_By; })[0] : null;
        return {
          inviteId: i.Invite_ID, email: String(i.Email || ''), role: i.Role, status: inviteState_(i), forName: nameOf(i.Target_User_ID), createdBy: nameOf(i.Created_By),
          createdAt: new Date(i.Created_At).toISOString(), expiresAt: new Date(i.Expires_At).toISOString(), sentCount: Number(i.Sent_Count) || 0,
          usedBy: used ? used.Name : '', usedAt: i.Used_At ? new Date(i.Used_At).toISOString() : ''
        };
      });
  },

  revokeInvite: function (r) {
    var c = auth_(r, 'invite');
    need_(r, ['inviteId']);
    var inv = rows_('Invites').filter(function (i) { return i.Invite_ID === r.inviteId && i.Group_ID === c.group.Group_ID; })[0];
    if (!inv) fail_('NOT_FOUND', 'Invite not found');
    if (inviteState_(inv) !== 'PENDING') fail_('VALIDATION', 'This invite is no longer open');
    setCells_('Invites', 'Invite_ID', inv.Invite_ID, { Revoked_At: new Date() });
    return { revoked: true };
  },

  /* ---------- v8: people you already know (pending invitations) ---------- */
  listPeople: function (r) {
    var s = sessionFromToken_(r.session);
    var people = peopleOf_(s.account.Account_ID), already = {};
    if (r.groupId) users_(r.groupId).forEach(function (u) { if (u.Account_ID && (u.Status === 'Active' || (u.Status === 'Invited' && invitationFresh_(u)))) already[u.Account_ID] = true; });
    return Object.keys(people).map(function (id) { var p = people[id]; p.alreadyIn = !!already[id]; return p; })
      .sort(function (a, b) { return a.displayName.toLowerCase() < b.displayName.toLowerCase() ? -1 : 1; }).slice(0, 200);
  },

  addPeople: function (r) {
    var c = auth_(r, 'addPeople');
    notPersonal_(c);
    need_(r, ['accountIds']);
    return invitePeople_(c.group, c.account.Account_ID, c.user.Role, r.accountIds, r.role, c.user.User_ID);
  },

  cancelInvitation: function (r) {
    var c = auth_(r, 'addPeople');
    need_(r, ['targetUserId']);
    var t = users_(c.group.Group_ID).filter(function (u) { return u.User_ID === r.targetUserId && u.Status === 'Invited'; })[0];
    if (!t) fail_('NOT_FOUND', 'Invitation not found');
    setCells_('Users', 'User_ID', t.User_ID, { Status: 'Inactive' });
    return { cancelled: true };
  },

  // Accept or decline. Either a person-to-person invitation (groupId) or an email invitation for my address (inviteId).
  respondInvitation: function (r) {
    var s = sessionFromToken_(r.session), acct = s.account, accept = r.accept === true || r.accept === 'true';
    if (r.inviteId) {
      var inv = rows_('Invites').filter(function (i) { return i.Invite_ID === r.inviteId && i.Email_Key && i.Email_Key === acct.Email_Key; })[0];
      if (!inv) fail_('NOT_INVITED', 'You have no invitation like that');
      var st = inviteState_(inv);
      if (st === 'EXPIRED') fail_('INVITE_EXPIRED', 'This invite has expired. Ask for a new one.');
      if (st !== 'PENDING') fail_(st === 'USED' ? 'INVITE_USED' : 'INVITE_REVOKED', 'This invite is no longer open.');
      if (!accept) { setCells_('Invites', 'Invite_ID', inv.Invite_ID, { Declined_At: new Date() }); return { inviteId: inv.Invite_ID, accepted: false }; }
      var g = rows_('Groups').filter(function (x) { return x.Group_ID === inv.Group_ID; })[0];
      if (!g) fail_('INVITE_INVALID', 'This invite is not valid.');
      var done = redeemInvite_(inv, g, acct, r);
      done.accepted = true;
      return done;
    }
    need_(r, ['groupId']);
    var u = rows_('Users').filter(function (x) { return x.Group_ID === r.groupId && x.Account_ID === acct.Account_ID && x.Status === 'Invited'; })[0];
    if (!u) fail_('NOT_INVITED', 'You have no invitation to this group');
    if (!invitationFresh_(u)) fail_('INVITE_EXPIRED', 'This invitation has expired. Ask for a new one.');
    if (accept) setCells_('Users', 'User_ID', u.User_ID, { Status: 'Active', Joined_At: new Date() });
    else setCells_('Users', 'User_ID', u.User_ID, { Status: 'Declined', Invited_At: new Date() });
    return { groupId: r.groupId, userId: u.User_ID, role: u.Role, accepted: accept };
  },

  /* ---------- v8: roles, one admin, settings ---------- */
  setRole: function (r) {
    var c = auth_(r, 'setRole');
    notPersonal_(c);
    need_(r, ['targetUserId', 'role']);
    if (['Manager', 'Member', 'Sub'].indexOf(r.role) < 0) fail_('ROLE_INVALID', 'Pick Manager, Member or Sub-member. Use "Transfer admin" to change the admin.');
    var t = users_(c.group.Group_ID).filter(function (u) { return u.User_ID === r.targetUserId && u.Status === 'Active'; })[0];
    if (!t) fail_('NOT_FOUND', 'Member not found');
    if (t.Role === 'Admin') fail_('ROLE_INVALID', 'The admin role can only be handed over with "Transfer admin"');
    setCells_('Users', 'User_ID', t.User_ID, { Role: r.role });
    return { userId: t.User_ID, role: r.role };
  },

  // Exactly one admin: the role moves and the old admin becomes a manager. The admin can set a new PIN at the same time.
  transferAdmin: function (r) {
    var c = auth_(r, 'transferAdmin');
    notPersonal_(c);
    need_(r, ['toUserId', 'pin']);
    if (!checkPin_(c.group, r.pin)) fail_('BAD_PIN', 'Incorrect PIN');
    var t = users_(c.group.Group_ID).filter(function (u) { return u.User_ID === r.toUserId && u.Status === 'Active'; })[0];
    if (!t || t.User_ID === c.user.User_ID) fail_('NOT_FOUND', 'Pick another member');
    if (!t.Account_ID) fail_('VALIDATION', 'The new admin needs a Spliter account. Invite them first.');
    if (t.Role === 'Sub') fail_('ROLE_INVALID', 'Make them a regular member first');
    var upd = { Admin_User_ID: t.User_ID };
    if (r.newPin) {
      if (!/^\d{4,8}$/.test(String(r.newPin))) fail_('VALIDATION', 'PIN must be 4-8 digits');
      var salt = Utilities.getUuid().slice(0, 8);
      upd.Admin_PIN_Hash = salt + ':' + hash_(salt + String(r.newPin));
    }
    setCells_('Users', 'User_ID', t.User_ID, { Role: 'Admin' });
    setCells_('Users', 'User_ID', c.user.User_ID, { Role: 'Manager' });
    setCells_('Groups', 'Group_ID', c.group.Group_ID, upd);
    return { transferred: true, newAdminUserId: t.User_ID };
  },

  setGroupSettings: function (r) {
    var c = auth_(r, 'admin');
    notPersonal_(c);
    var upd = {};
    if (r.managersInvite !== undefined) upd.Managers_Invite = r.managersInvite === true ? 'Y' : '';
    if (Object.keys(upd).length) setCells_('Groups', 'Group_ID', c.group.Group_ID, upd);
    return groupInfo_(rows_('Groups').filter(function (x) { return x.Group_ID === c.group.Group_ID; })[0], c.user);
  },

  // Your own name in a group; the admin can rename anyone
  renameMember: function (r) {
    var c = auth_(r);
    need_(r, ['name']);
    var target = r.targetUserId || c.user.User_ID;
    if (target !== c.user.User_ID && !can_(c.user.Role, 'setRole')) fail_('FORBIDDEN', 'Only the admin can rename other people');
    var t = users_(c.group.Group_ID).filter(function (u) { return u.User_ID === target && u.Status !== 'Inactive'; })[0];
    if (!t) fail_('NOT_FOUND', 'Member not found');
    var name = safeText_(String(r.name).trim().slice(0, 40));
    if (!name) fail_('VALIDATION', 'Missing name');
    setCells_('Users', 'User_ID', target, { Name: name });
    return { userId: target, name: name };
  },

  /* ---------- v8: sub-members ---------- */
  setSubAmount: function (r) {
    var c = auth_(r, 'setSubAmount');
    notPersonal_(c);
    need_(r, ['targetUserId', 'amountPaise']);
    var gid = c.group.Group_ID, cycle = Number(c.group.Cycle_No) || 1;
    var amount = Number(r.amountPaise);
    if (!(amount >= 0) || Math.round(amount) !== amount || amount > 1e11) fail_('VALIDATION', 'Amount must be zero or more');
    var us = users_(gid);
    var t = us.filter(function (u) { return u.User_ID === r.targetUserId && u.Status === 'Active' && u.Role === 'Sub'; })[0];
    if (!t) fail_('NOT_FOUND', 'Sub-member not found');
    var total = txns_(gid).filter(function (x) { return x.kind !== 'PAYMENT'; }).reduce(function (a, x) { return a + x.amountPaise; }, 0);
    var fixed = fixedMap_(rows_('Sub_Amounts'), gid, cycle), others = 0;
    Object.keys(fixed).forEach(function (id) { if (id !== t.User_ID) others += fixed[id]; });
    if (others + amount > total) fail_('SUB_AMOUNT_TOO_HIGH', 'The fixed amounts cannot be more than the total spent so far');
    var sh = sheet_('Sub_Amounts'), v = sh.getDataRange().getValues(), h = v[0];
    var gi = h.indexOf('Group_ID'), ci = h.indexOf('Cycle_No'), ui = h.indexOf('User_ID'), done = false;
    for (var i = 1; i < v.length && !done; i++) {
      if (v[i][gi] === gid && Number(v[i][ci]) === cycle && v[i][ui] === t.User_ID) {
        ['Amount_Paise', 'Set_By', 'Set_At'].forEach(function (k, j) { sh.getRange(i + 1, h.indexOf(k) + 1).setValue([amount, c.user.User_ID, new Date()][j]); });
        done = true;
      }
    }
    if (!done) appendByHeader_(sh, { Group_ID: gid, Cycle_No: cycle, User_ID: t.User_ID, Amount_Paise: amount, Set_By: c.user.User_ID, Set_At: new Date() });
    return { userId: t.User_ID, amountPaise: amount };
  },

  /* ---------- v8: profile ---------- */
  updateProfile: function (r) {
    var s = sessionFromToken_(r.session), upd = {};
    if (r.displayName !== undefined) {
      var dn = safeText_(String(r.displayName).trim().slice(0, 40));
      if (!dn) fail_('VALIDATION', 'Name cannot be empty');
      upd.Display_Name = dn;
    }
    if (r.avatar !== undefined) {
      var av = String(r.avatar);
      if (av.length > 16 || /[\u0000-\u001f<>]/.test(av)) fail_('VALIDATION', 'Pick an emoji as your avatar');
      upd.Avatar = av;
    }
    if (r.color !== undefined) {
      if (r.color !== '' && !/^#[0-9A-Fa-f]{6}$/.test(String(r.color))) fail_('VALIDATION', 'Invalid colour');
      upd.Color = String(r.color);
    }
    if (r.prefs !== undefined) upd.Prefs_Json = JSON.stringify(cleanPrefs_(r.prefs, s.account.Prefs_Json));
    if (Object.keys(upd).length) setCells_('Accounts', 'Account_ID', s.account.Account_ID, upd);
    return { account: publicAccount_(accountById_(s.account.Account_ID)) };
  },

  /* ---------- v8: budgets, bills (personal sheet) ---------- */
  listBudgets: function (r) {
    var c = auth_(r);
    return rows_('Budgets').filter(function (b) { return b.Group_ID === c.group.Group_ID; }).map(function (b) { return { category: b.Category, monthlyPaise: Number(b.Monthly_Paise) }; });
  },

  saveBudget: function (r) {
    var c = auth_(r);
    if (!isPersonal_(c.group)) fail_('VALIDATION', 'Budgets are for personal spaces');
    need_(r, ['category', 'monthlyPaise']);
    if (CATEGORIES.indexOf(r.category) < 0) fail_('VALIDATION', 'Unknown category');
    var amt = Number(r.monthlyPaise);
    if (!(amt >= 0) || Math.round(amt) !== amt || amt > 1e11) fail_('VALIDATION', 'Invalid amount');
    var sh = sheet_('Budgets'), v = sh.getDataRange().getValues(), h = v[0], gi = h.indexOf('Group_ID'), ci = h.indexOf('Category'), at = -1;
    for (var i = 1; i < v.length; i++) if (v[i][gi] === c.group.Group_ID && v[i][ci] === r.category) at = i + 1;
    if (at > 0 && amt === 0) sh.deleteRow(at);
    else if (at > 0) sh.getRange(at, h.indexOf('Monthly_Paise') + 1).setValue(amt);
    else if (amt > 0) appendByHeader_(sh, { Group_ID: c.group.Group_ID, Category: r.category, Monthly_Paise: amt });
    return { category: r.category, monthlyPaise: amt };
  },

  listBills: function (r) {
    var s = sessionFromToken_(r.session), me = s.account.Account_ID;
    var bills = rows_('Bills').filter(function (b) { return b.Account_ID === me && !b.Deleted_At; });
    var ids = {};
    bills.forEach(function (b) { ids[b.Bill_ID] = true; });
    var pays = rows_('Bill_Payments').filter(function (p) { return ids[p.Bill_ID]; })
      .sort(function (a, b) { return new Date(b.Paid_At) - new Date(a.Paid_At); }).slice(0, 100)
      .map(function (p) {
        return { paymentId: p.Payment_ID, billId: p.Bill_ID, dueDate: fmtCell_(p.Due_Date), paidAt: new Date(p.Paid_At).toISOString(), amountPaise: Number(p.Amount_Paise) || 0, status: p.Status, spaceKind: p.Space_Kind, spaceGroupId: String(p.Space_Group_ID || ''), txnId: String(p.Txn_ID || '') };
      });
    return { bills: bills.map(billOut_), payments: pays };
  },

  saveBill: function (r) {
    var s = sessionFromToken_(r.session), me = s.account.Account_ID;
    need_(r, ['name', 'dueDate']);
    var due = parseYmd_(r.dueDate);
    if (!due) fail_('VALIDATION', 'Invalid due date');
    var repeat = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].indexOf(r.repeat) >= 0 ? r.repeat : 'NONE';
    var amount = Math.round(Number(r.amountPaise) || 0), varies = r.amountVaries === true;
    if (amount < 0 || amount > 1e11) fail_('VALIDATION', 'Invalid amount');
    if (!varies && amount <= 0) fail_('VALIDATION', 'Enter the amount, or choose "amount varies"');
    var mins = r.remindMinutes === undefined ? 540 : parseInt(r.remindMinutes, 10);
    if (!(mins >= 0 && mins <= 1439)) fail_('VALIDATION', 'Invalid reminder time');
    var before = [];
    (r.remindBeforeDays === undefined ? [0] : r.remindBeforeDays).forEach(function (d) { d = parseInt(d, 10); if (d >= 0 && d <= 30 && before.indexOf(d) < 0) before.push(d); });
    before.sort(function (a, b) { return a - b; });
    var space = /^(PERSONAL|G[0-9a-f]{10})$/.test(String(r.defaultSpace || '')) ? String(r.defaultSpace) : 'PERSONAL';
    var vals = {
      Name: safeText_(String(r.name).slice(0, 60)), Category: CATEGORIES.indexOf(r.category) >= 0 ? r.category : 'Other', Amount_Paise: amount, Amount_Varies: varies ? 'Y' : '',
      Repeat: repeat, Interval: Math.min(60, Math.max(1, parseInt(r.interval, 10) || 1)), Anchor: repeat === 'MONTHLY' ? due.d : repeat === 'YEARLY' ? due.m * 100 + due.d : '',
      Due_Date: ymd_(due.y, due.m, due.d), Remind_Minutes: mins, Remind_Before_Days: before.slice(0, 4).join(';'), Default_Space: space,
      Notes: safeText_(String(r.notes || '').slice(0, 200)), Active: r.active === false ? 'N' : 'Y', Updated_At: new Date()
    };
    if (!vals.Name) fail_('VALIDATION', 'Missing name');
    if (r.billId) {
      myBill_(me, r.billId);
      setCells_('Bills', 'Bill_ID', r.billId, vals);
      return { billId: r.billId };
    }
    if (rows_('Bills').filter(function (b) { return b.Account_ID === me && !b.Deleted_At; }).length >= 200) fail_('VALIDATION', 'You have reached the limit of 200 bills');
    var id = 'B' + id_();
    vals.Bill_ID = id; vals.Account_ID = me; vals.Created_At = new Date();
    appendByHeader_(sheet_('Bills'), vals);
    return { billId: id };
  },

  deleteBill: function (r) {
    var s = sessionFromToken_(r.session);
    need_(r, ['billId']);
    myBill_(s.account.Account_ID, r.billId);
    setCells_('Bills', 'Bill_ID', r.billId, { Active: 'N', Deleted_At: new Date() });
    return { deleted: true };
  },

  // Records that a bill was paid and moves it to its next due date. The expense in a personal space on this sheet is created in the same call;
  // for a group (possibly on another sheet) the app creates it first and passes the txnId.
  markBillPaid: function (r) {
    var s = sessionFromToken_(r.session), me = s.account.Account_ID;
    need_(r, ['billId', 'dueDate']);
    var b = myBill_(me, r.billId), due = fmtCell_(b.Due_Date);
    if (String(r.dueDate) !== due) return { alreadyHandled: true, nextDue: due };
    var amount = r.amountPaise === undefined ? Number(b.Amount_Paise) || 0 : Math.round(Number(r.amountPaise));
    if (!(amount >= 0) || amount > 1e11) fail_('VALIDATION', 'Invalid amount');
    var kind = r.spaceKind === 'PERSONAL' ? 'PERSONAL' : r.spaceKind === 'GROUP' ? 'GROUP' : '', txnId = String(r.txnId || '').slice(0, 20);
    if (kind === 'PERSONAL' && r.groupId) {
      if (!(amount > 0)) fail_('VALIDATION', 'Enter the amount you paid');
      txnId = ACTIONS.addExpense({ session: r.session, groupId: r.groupId, date: String(r.paidOn || fmt_(new Date())), item: b.Name, amount: amount / 100, paidBy: 'self', splitAmong: ['self'], category: b.Category, entryType: 'Expense' }).transactionId;
    }
    appendByHeader_(sheet_('Bill_Payments'), {
      Payment_ID: 'P' + id_(), Bill_ID: b.Bill_ID, Account_ID: me, Due_Date: due, Paid_At: new Date(), Amount_Paise: amount, Status: 'PAID',
      Space_Kind: kind, Space_Group_ID: String(r.groupId || '').slice(0, 20), Txn_ID: txnId
    });
    return advanceBill_(b, due, txnId);
  },

  skipBill: function (r) {
    var s = sessionFromToken_(r.session), me = s.account.Account_ID;
    need_(r, ['billId', 'dueDate']);
    var b = myBill_(me, r.billId), due = fmtCell_(b.Due_Date);
    if (String(r.dueDate) !== due) return { alreadyHandled: true, nextDue: due };
    appendByHeader_(sheet_('Bill_Payments'), { Payment_ID: 'P' + id_(), Bill_ID: b.Bill_ID, Account_ID: me, Due_Date: due, Paid_At: new Date(), Amount_Paise: 0, Status: 'SKIPPED' });
    return advanceBill_(b, due, '');
  },

  // Everything the account holds, as one JSON document (the "download my data" right in the privacy policy)
  exportMyData: function (r) {
    var s = sessionFromToken_(r.session), me = s.account.Account_ID;
    var mine = rows_('Users').filter(function (u) { return u.Account_ID === me; }), ids = {}, gids = {};
    mine.forEach(function (u) { ids[u.User_ID] = true; gids[u.Group_ID] = u; });
    var groups = rows_('Groups');
    return {
      exportedAt: new Date().toISOString(),
      account: { email: s.account.Email, displayName: s.account.Display_Name, createdAt: new Date(s.account.Created_At).toISOString(), avatar: String(s.account.Avatar || ''), prefs: parseJson_(s.account.Prefs_Json) },
      memberships: mine.map(function (u) { var g = groups.filter(function (x) { return x.Group_ID === u.Group_ID; })[0]; return { groupId: u.Group_ID, groupName: g ? g.Group_Name : '', role: u.Role, status: u.Status, name: u.Name }; }),
      expenses: rows_('Active_Transactions').filter(function (t) { return ids[t.Paid_By] || ids[t.Created_By]; }).map(txnFrom_),
      bills: rows_('Bills').filter(function (b) { return b.Account_ID === me && !b.Deleted_At; }).map(billOut_)
    };
  }
};

/* ---------- calculation (integer paise; mirrors SettlementCalculator.kt) ---------- */
function balances_(gid) {
  var g = rows_('Groups').filter(function (x) { return x.Group_ID === gid; })[0];
  return balancesFrom_(users_(gid), txns_(gid), fixedMap_(rows_('Sub_Amounts'), gid, g ? Number(g.Cycle_No) || 1 : 1));
}
function fixedMap_(subRows, gid, cycleNo) {
  var out = {};
  subRows.forEach(function (x) { if (x.Group_ID === gid && Number(x.Cycle_No) === cycleNo) out[x.User_ID] = Number(x.Amount_Paise) || 0; });
  return out;
}
function balancesFrom_(us, ts, fixed) { return calc_(us, ts, fixed).rows; }
function settlementFrom_(us, ts, fixed) { return calc_(us, ts, fixed).settlement; }
// Largest-remainder split of [total] by [weights]; always adds up to total (ties go to the earlier index, like shares_)
function allocate_(total, weights) {
  var sum = weights.reduce(function (a, b) { return a + b; }, 0), out = weights.map(function () { return 0; });
  if (!(sum > 0) || !(total > 0)) return out;
  var parts = weights.map(function (w, i) { var num = total * w; return { i: i, q: Math.floor(num / sum), r: num % sum }; });
  var left = total - parts.reduce(function (a, p) { return a + p.q; }, 0);
  parts.slice().sort(function (a, b) { return b.r - a.r || a.i - b.i; }).slice(0, left).forEach(function (p) { p.q += 1; });
  parts.forEach(function (p) { out[p.i] = p.q; });
  return out;
}
// Sub-members pay a fixed amount set by the admin; the rest of the total is split among everyone else in proportion to their normal shares.
// Recorded payments (settle-ups) are applied last, on top of the final shares.
function calc_(us, ts, fixed) {
  fixed = fixed || {};
  var paid = {}, share = {}, payPaid = {}, payShare = {}, total = 0;
  ts.forEach(function (t) {
    var amt = t.amountPaise, sh = shares_(amt, t.splitAmong, t.splitType, t.splitValuesJson);
    if (t.kind === 'PAYMENT') {
      payPaid[t.paidBy] = (payPaid[t.paidBy] || 0) + amt;
      Object.keys(sh).forEach(function (id) { payShare[id] = (payShare[id] || 0) + sh[id]; });
    } else {
      total += amt;
      paid[t.paidBy] = (paid[t.paidBy] || 0) + amt;
      Object.keys(sh).forEach(function (id) { share[id] = (share[id] || 0) + sh[id]; });
    }
  });
  var subs = us.filter(function (u) { return u.Role === 'Sub'; }), fx = {};
  var settlement = { totalPaise: total, subTotalPaise: 0, poolPaise: total };
  var finalShare = share;
  if (subs.length) {
    var left = total;
    subs.forEach(function (u) { var f = Math.min(Math.max(0, Number(fixed[u.User_ID]) || 0), left); fx[u.User_ID] = f; left -= f; });
    var reg = us.filter(function (u) { return u.Role !== 'Sub' && (share[u.User_ID] || 0) > 0; });
    var weights = reg.map(function (u) { return share[u.User_ID]; });
    if (!weights.some(function (w) { return w > 0; })) {
      reg = us.filter(function (u) { return u.Role !== 'Sub' && u.Status === 'Active'; });
      weights = reg.map(function () { return 1; });
    }
    var alloc = allocate_(left, weights);
    finalShare = {};
    reg.forEach(function (u, i) { finalShare[u.User_ID] = alloc[i]; });
    subs.forEach(function (u) { finalShare[u.User_ID] = fx[u.User_ID]; });
    settlement = { totalPaise: total, subTotalPaise: total - left, poolPaise: left };
  }
  var rows = us.filter(function (u) { return u.Status === 'Active' || paid[u.User_ID] || finalShare[u.User_ID] || payPaid[u.User_ID] || payShare[u.User_ID]; })
    .map(function (u) {
      var p = (paid[u.User_ID] || 0) + (payPaid[u.User_ID] || 0), sh = (finalShare[u.User_ID] || 0) + (payShare[u.User_ID] || 0);
      return {
        userId: u.User_ID, name: u.Name, totalPaid: p / 100, totalShare: sh / 100, finalBalance: (p - sh) / 100,
        totalPaidPaise: p, totalSharePaise: sh, balancePaise: p - sh, role: u.Role || 'Member', fixedPaise: u.Role === 'Sub' ? fx[u.User_ID] || 0 : 0
      };
    });
  return { rows: rows, settlement: settlement };
}
// Fewest-transfers suggestion: biggest debtor pays biggest creditor. Same order and tie-breaks as SettlementCalculator.kt.
function suggestions_(bal) {
  var d = bal.filter(function (b) { return b.balancePaise < 0; }).map(function (b) { return { id: b.userId, name: b.name, amt: -b.balancePaise }; });
  var c = bal.filter(function (b) { return b.balancePaise > 0; }).map(function (b) { return { id: b.userId, name: b.name, amt: b.balancePaise }; });
  d.sort(function (a, b) { return b.amt - a.amt; });
  c.sort(function (a, b) { return b.amt - a.amt; });
  var out = [], i = 0, j = 0;
  while (i < d.length && j < c.length) {
    var amt = Math.min(d[i].amt, c[j].amt);
    out.push({ fromId: d[i].id, from: d[i].name, toId: c[j].id, to: c[j].name, paise: amt });
    d[i].amt -= amt; c[j].amt -= amt;
    if (d[i].amt === 0) i++;
    if (c[j].amt === 0) j++;
  }
  return out;
}

/* ---------- helpers ---------- */
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
var ensured_ = {};
function sheet_(name) {
  var s = ss_().getSheetByName(name);
  if (!s) {
    s = ss_().insertSheet(name);
    s.appendRow(SHEETS[name]);
    s.setFrozenRows(1);
    ensured_[name] = true;
  } else if (!ensured_[name]) {
    // Migration: add any columns introduced by newer script versions
    var h = headers_(s);
    SHEETS[name].forEach(function (col) {
      if (h.indexOf(col) < 0) {
        s.getRange(1, h.length + 1).setValue(col);
        h.push(col);
      }
    });
    ensured_[name] = true;
  }
  return s;
}
function headers_(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; }
function appendByHeader_(sh, obj) {
  sh.appendRow(headers_(sh).map(function (k) { return obj[k] === undefined ? '' : obj[k]; }));
}
function validateExpense_(c, r, original) {
  need_(r, ['date', 'item', 'amount', 'paidBy', 'splitAmong']);
  var amount = Math.round(Number(r.amount) * 100) / 100;
  if (!(amount > 0)) throw new Error('Amount must be positive');
  var split = r.splitAmong;
  if (!split || !split.length) throw new Error('Select at least one person to split with');
  var seen = {};
  split.forEach(function (x) { if (seen[x]) throw new Error('A person is listed twice in the split'); seen[x] = true; });
  var active = {};
  users_(c.group.Group_ID).forEach(function (u) { if (u.Status === 'Active') active[u.User_ID] = true; });
  // When editing, people who were removed since can stay on the expense they were already part of
  var was = {};
  if (original) {
    was[original.Paid_By] = true;
    String(original.Split_Among).split(',').forEach(function (x) { was[x] = true; });
  }
  if (!active[r.paidBy] && !(original && r.paidBy === original.Paid_By)) throw new Error('Payer must be an active member');
  split.forEach(function (s) { if (!active[s] && !was[s]) throw new Error('Invalid person in split'); });
  var sp = splitValues_(r, split, Math.round(amount * 100));
  var roleOf = {};
  users_(c.group.Group_ID).forEach(function (u) { roleOf[u.User_ID] = u.Role; });
  split.forEach(function (s) {
    if (roleOf[s] === 'Sub' && !was[s]) fail_('SUB_NOT_ALLOWED_IN_SPLIT', 'Sub-members are not part of the split. The admin sets their amount at settlement.');
  });
  var pay = payment_(r);
  if (pay.ref) {
    var dup = findByRef_(c.group.Group_ID, pay.ref, original ? original.Transaction_ID : null);
    if (dup) throw new Error('This payment was already added (' + dup.Item_Name + ' on ' + fmtCell_(dup.Date) + ')');
  }
  var category = CATEGORIES.indexOf(r.category) >= 0 ? r.category : '';
  var entryType = r.entryType === 'Income' && isPersonal_(c.group) ? 'Income' : 'Expense';
  return { amount: amount, split: split, pay: pay, date: String(r.date), item: safeText_(r.item), splitType: sp.type, splitValues: sp.json, category: category, entryType: entryType };
}
// Validates how an expense is divided. EXACT = paise per person, PERCENT = hundredths of a percent (total 10000), SHARES = whole-number weights.
function splitValues_(r, split, totalPaise) {
  var type = ['EXACT', 'PERCENT', 'SHARES'].indexOf(r.splitType) >= 0 ? r.splitType : 'EQUAL';
  if (type === 'EQUAL') return { type: 'EQUAL', json: '' };
  var raw = r.splitValues || {}, vals = {}, sum = 0;
  split.forEach(function (id) {
    var n = Number(raw[id]);
    if (!(n >= 1) || Math.round(n) !== n) throw new Error('Every person in an uneven split needs a positive whole-number value');
    vals[id] = n;
    sum += n;
  });
  if (type === 'EXACT' && sum !== totalPaise) throw new Error('The amounts must add up to the total');
  if (type === 'PERCENT' && sum !== 10000) throw new Error('The percentages must add up to 100%');
  return { type: type, json: JSON.stringify(vals) };
}
// Everyone's share in paise, always adding up to the total. Mirrors SplitMath.kt.
function shares_(totalPaise, ids, type, valuesJson) {
  var out = {};
  if (!ids.length) return out;
  var vals = null;
  try { vals = valuesJson ? JSON.parse(valuesJson) : null; } catch (e) { vals = null; }
  if (type === 'EXACT' && vals) {
    ids.forEach(function (id) { out[id] = (out[id] || 0) + (Number(vals[id]) || 0); });
    return out;
  }
  if ((type === 'PERCENT' || type === 'SHARES') && vals) {
    var weights = ids.map(function (id) { return Number(vals[id]) || 0; });
    var sum = weights.reduce(function (a, b) { return a + b; }, 0);
    if (sum > 0) {
      var parts = weights.map(function (w, i) { var num = totalPaise * w; return { i: i, q: Math.floor(num / sum), r: num % sum }; });
      var left = totalPaise - parts.reduce(function (a, p) { return a + p.q; }, 0);
      parts.slice().sort(function (a, b) { return b.r - a.r || a.i - b.i; }).slice(0, left).forEach(function (p) { p.q += 1; });
      parts.forEach(function (p) { out[ids[p.i]] = (out[ids[p.i]] || 0) + p.q; });
      return out;
    }
  }
  var base = Math.floor(totalPaise / ids.length), rem = totalPaise - base * ids.length;
  ids.forEach(function (id, i) { out[id] = (out[id] || 0) + base + (i < rem ? 1 : 0); });
  return out;
}
function findTxn_(gid, tid) {
  var sh = sheet_('Active_Transactions'), v = sh.getDataRange().getValues(), h = v[0];
  var ti = h.indexOf('Transaction_ID'), gi = h.indexOf('Group_ID');
  for (var i = 1; i < v.length; i++) {
    if (v[i][ti] === tid && v[i][gi] === gid) {
      var o = {};
      h.forEach(function (k, j) { o[k] = v[i][j]; });
      return { row: o, index: i + 1 };
    }
  }
  throw new Error('Expense not found. It may be in a closed cycle or already deleted.');
}
function canModify_(c, row) {
  var own = row.Paid_By === c.user.User_ID;
  if (!can_(c.user.Role, 'editAny') && !(own && can_(c.user.Role, 'editOwn'))) fail_('FORBIDDEN', 'Only the person who paid for this expense, a manager or the admin can change it');
}
// A locked group freezes add / edit / delete for members; the admin and managers can still make changes
function checkUnlocked_(c) {
  if (String(c.group.Locked) === 'Y' && !can_(c.user.Role, 'addWhenLocked')) throw new Error('This group is locked by the admin. Ask them to unlock it.');
}
function can_(role, action, group) {
  var allowed = PERMS[action];
  if (!allowed) return false;
  if (allowed.indexOf(role) >= 0) return true;
  // The admin can let managers invite people
  return role === 'Manager' && !!group && String(group.Managers_Invite) === 'Y' && (action === 'invite' || action === 'addPeople' || action === 'addPlaceholder');
}
function isPersonal_(g) { return !!g && String(g.Kind) === 'PERSONAL'; }
function notPersonal_(c) { if (isPersonal_(c.group)) fail_('VALIDATION', 'This is not available in a personal space.'); }
// A personal space has one person who pays and owns every expense
function personalDefaults_(c, r) {
  if (!isPersonal_(c.group)) return;
  r.paidBy = c.user.User_ID; r.splitAmong = [c.user.User_ID]; r.splitType = 'EQUAL'; r.splitValues = {};
}
function setRef_(sh, rowIndex, ref) {
  var col = headers_(sh).indexOf('Payment_Ref') + 1;
  var cell = sh.getRange(rowIndex, col);
  if (ref) cell.setNumberFormat('@').setValue(ref); else cell.clearContent();
}
function payment_(r) {
  var mode = r.paymentMode === 'ONLINE' ? 'ONLINE' : 'MANUAL';
  var app = PAY_APPS.indexOf(r.paymentApp) >= 0 ? r.paymentApp : '';
  var ref = String(r.paymentRef || '').trim();
  if (ref && !/^[A-Za-z0-9_\-]{6,40}$/.test(ref)) throw new Error('Invalid payment reference');
  var source = ['SCREENSHOT_SCAN', 'SMS'].indexOf(r.entrySource) >= 0 ? r.entrySource : 'MANUAL_ENTRY';
  return {
    mode: mode, app: app, ref: ref,
    appName: safeText_(String(r.paymentAppName || '').slice(0, 40)),
    payee: safeText_(String(r.payee || '').slice(0, 60)),
    source: source, verified: source !== 'MANUAL_ENTRY' && r.verified === true ? 'Y' : ''
  };
}
function findByRef_(gid, ref, exceptId) {
  var all = rows_('Active_Transactions').concat(rows_('Archive_Transactions'));
  return all.filter(function (t) { return t.Group_ID === gid && String(t.Payment_Ref) === ref && t.Transaction_ID !== exceptId; })[0];
}

function rows_(name) {
  if (memoOn_ && memo_[name]) return memo_[name];
  var v = sheet_(name).getDataRange().getValues(), h = v[0];
  var out = v.slice(1).map(function (row) {
    var o = {};
    h.forEach(function (k, i) { o[k] = row[i]; });
    return o;
  });
  if (memoOn_) memo_[name] = out;
  return out;
}
function setCells_(sheetName, keyCol, keyVal, vals) {
  var sh = sheet_(sheetName), v = sh.getDataRange().getValues(), h = v[0], k = h.indexOf(keyCol);
  for (var i = 1; i < v.length; i++) {
    if (v[i][k] === keyVal) {
      Object.keys(vals).forEach(function (c) { sh.getRange(i + 1, h.indexOf(c) + 1).setValue(vals[c]); });
      return;
    }
  }
  throw new Error('Row not found');
}
function users_(gid) { return rows_('Users').filter(function (u) { return u.Group_ID === gid; }); }
function publicUser_(u, accs) {
  accs = accs || accMap_();
  var a = u.Account_ID ? accs[u.Account_ID] : null;
  return { userId: u.User_ID, name: u.Name, status: u.Status, role: u.Role || 'Member', placeholder: u.Placeholder === 'Y', avatar: a ? String(a.Avatar || '') : '', color: a ? String(a.Color || '') : '' };
}
function accMap_() {
  var m = {};
  rows_('Accounts').forEach(function (a) { m[a.Account_ID] = a; });
  return m;
}
function txns_(gid) {
  return rows_('Active_Transactions').filter(function (t) { return t.Group_ID === gid; }).map(txnFrom_)
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
}
function txnFrom_(t) {
  return {
    id: t.Transaction_ID, date: fmtCell_(t.Date), item: t.Item_Name, amount: Number(t.Total_Amount), amountPaise: Math.round(Number(t.Total_Amount) * 100),
    paidBy: t.Paid_By, splitAmong: String(t.Split_Among).split(',').filter(String),
    paymentMode: t.Payment_Mode || 'MANUAL', paymentApp: String(t.Payment_App || ''), paymentAppName: String(t.Payment_App_Name || ''),
    paymentRef: String(t.Payment_Ref || ''), payee: String(t.Payee || ''), entrySource: t.Entry_Source || 'MANUAL_ENTRY',
    verified: t.Verified_By_User === 'Y', createdBy: String(t.Created_By || ''), edited: !!t.Updated_At,
    kind: t.Kind === 'PAYMENT' ? 'PAYMENT' : 'EXPENSE', splitType: String(t.Split_Type || 'EQUAL'),
    splitValues: parseJson_(t.Split_Values), splitValuesJson: String(t.Split_Values || ''),
    category: String(t.Category || ''), entryType: t.Entry_Type === 'Income' ? 'Income' : 'Expense'
  };
}
function parseJson_(s) { try { return s ? JSON.parse(s) : {}; } catch (e) { return {}; } }
function groupInfo_(g, user) {
  return {
    groupId: g.Group_ID, name: g.Group_Name, cycleType: g.Cycle_Type,
    settlementDay: g.Settlement_Day === '' ? null : Number(g.Settlement_Day),
    cycleStart: fmtCell_(g.Cycle_Start_Date), cycleNo: Number(g.Cycle_No),
    isAdmin: user.Role === 'Admin', role: user.Role || 'Member', kind: isPersonal_(g) ? 'PERSONAL' : 'GROUP',
    managersInvite: String(g.Managers_Invite) === 'Y', canInvite: !isPersonal_(g) && can_(user.Role, 'invite', g),
    scriptVersion: SCRIPT_VERSION, locked: String(g.Locked) === 'Y'
  };
}
// Who is calling? A session plus the groupId (or the userId of one of this account's memberships).
// [need] is a permission from PERMS (true = admin only).
function auth_(r, need) {
  var s = sessionFromToken_(r.session);
  var us = rows_('Users'), u;
  if (r.groupId) u = us.filter(function (x) { return x.Account_ID === s.account.Account_ID && x.Group_ID === r.groupId && x.Status === 'Active'; })[0];
  else if (r.userId) u = us.filter(function (x) { return x.User_ID === r.userId && x.Account_ID === s.account.Account_ID && x.Status === 'Active'; })[0];
  else fail_('VALIDATION', 'Missing groupId');
  if (!u) fail_('FORBIDDEN', 'You are not a member of this group');
  var c = { user: u, group: rows_('Groups').filter(function (x) { return x.Group_ID === u.Group_ID; })[0], account: s.account };
  if (need) {
    var perm = need === true ? 'admin' : need;
    if (!can_(c.user.Role, perm, c.group)) fail_('FORBIDDEN', perm === 'admin' ? 'Admin only' : 'You do not have permission to do that');
  }
  return c;
}
function checkPin_(g, pin) {
  var p = String(g.Admin_PIN_Hash).split(':');
  return hash_(p[0] + String(pin)) === p[1];
}
function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function need_(r, keys) {
  keys.forEach(function (k) {
    if (r[k] === undefined || r[k] === null || r[k] === '') throw new Error('Missing ' + k);
  });
}
function clampDay_(d) { d = parseInt(d, 10); return isNaN(d) ? 1 : Math.min(28, Math.max(1, d)); }
function id_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
// Prevents spreadsheet formula injection
function safeText_(v) { v = String(v).trim(); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function fmt_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function fmtCell_(v) { return v instanceof Date ? fmt_(v) : String(v); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- accounts, sessions, rate limits ---------- */
var pepper_cache_ = null;

// Email identity. The key makes one mailbox one account: lower-case, and for Gmail the dots and +tags are ignored (a.b+x@gmail.com = ab@gmail.com).
// Shared test data: docs/test-vectors/emails.json
function emailKey_(raw) {
  var m = /^([^@\s]+)@([^@\s]+)$/.exec(String(raw || '').trim().toLowerCase());
  if (!m) return '';
  var local = m[1], domain = m[2];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.split('+')[0].replace(/\./g, '');
  return local ? local + '@' + domain : '';
}
function validEmail_(raw) {
  var e = String(raw || '').trim().toLowerCase();
  return e.length <= 254 && /^[a-z0-9._%+\-]{1,64}@([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(e) && !/\.\./.test(e) && !/^\.|\.@/.test(e) && emailKey_(e) !== '';
}
function emailOf_(raw) {
  var e = String(raw || '').trim().toLowerCase();
  if (!validEmail_(e)) fail_('VALIDATION', 'Enter a valid email address');
  return { email: e, key: emailKey_(e) };
}
function maskEmail_(e) {
  var m = /^(.)(.*)@(.)(.*)(\.[^.]+)$/.exec(String(e || ''));
  return m ? m[1] + '***@' + m[3] + '***' + m[5] : '***';
}
function checkSecret_(salt, proof) {
  if (!/^[0-9a-f]{32}$/.test(String(salt)) || !/^[0-9a-f]{64}$/.test(String(proof))) fail_('VALIDATION', 'Invalid password data. Update the app and try again.');
}
// A secret that exists only in Script Properties, never in the sheet: a copy of the sheet alone can't be used to attack passwords or tokens
function pepper_() {
  if (pepper_cache_) return pepper_cache_;
  var p = PropertiesService.getScriptProperties(), v = p.getProperty('PEPPER');
  if (!v) { v = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('PEPPER', v); }
  return (pepper_cache_ = v);
}
function hmacHex_(value, key) {
  return Utilities.computeHmacSha256Signature(String(value), String(key)).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function verifier_(secret) { return hmacHex_(secret, pepper_()); }
function safeEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function normCode_(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function newEmailCode_() { return ('000000' + (parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 1000000)).slice(-6); }
function emailCodeHash_(key, purpose, code) { return hmacHex_('ec:' + purpose + ':' + key + ':' + code, pepper_()); }
// A ticket is a random handle kept only in the script cache; spending it deletes it
function takeTicket_(ticket, purpose) {
  var cache = CacheService.getScriptCache(), k = 'tk:' + verifier_(String(ticket)), rec = parseJson_(cache.get(k));
  if (!rec || rec.purpose !== purpose) fail_('TICKET_INVALID', 'Your email check expired. Verify your email again.');
  cache.remove(k);
  return { email: rec.email, key: emailKey_(rec.email) };
}
function sendMail_(to, subject, body) {
  var left;
  try { left = MailApp.getRemainingDailyQuota(); } catch (e) { fail_('EMAIL_FAILED', mailProblem_(e)); }
  if (left < 2) fail_('EMAIL_LIMIT', 'The sheet owner has used up the daily email limit. Try again tomorrow.');
  try { MailApp.sendEmail({ to: to, subject: subject, body: body, name: 'Spliter' }); }
  catch (e) { fail_('EMAIL_FAILED', mailProblem_(e)); }
}
// Says what is wrong in words the sheet owner can act on (the real Google message is kept in the log and appended)
function mailProblem_(e) {
  var m = String((e && e.message) || e || '');
  try { console.error('Spliter email failed: ' + m); } catch (x) { /* logging is best effort */ }
  var why = /authori[sz]|permission|scope|script\.send_mail/i.test(m)
    ? 'The script is not allowed to send email yet. Sheet owner: open the sheet, use the menu Spliter, Send me a test email, accept the permission, then Deploy, Manage deployments, Edit, New version.'
    : /invalid email|not a valid/i.test(m) ? 'That email address is not valid.'
    : /too many|quota|limit/i.test(m) ? 'The sheet owner has reached Google\'s email limit. Try again tomorrow.'
    : 'The email could not be sent.';
  return why + ' (Google said: ' + m.slice(0, 140) + ')';
}
// What a sign-in or registration returns: the account, a new session and everything the person belongs to. An invite code joins its group in the same call.
function signedIn_(acct, r, extra) {
  var out = { account: publicAccount_(acct), session: newSession_(acct, r), salt: extra.salt };
  if (r.invite) {
    try { out.joined = redeemByCode_(acct, normCode_(r.invite), r); }
    catch (e) { out.inviteError = { code: codeOf_(e), message: String(e.message || e) }; }
  }
  out.memberships = membershipsOf_(acct.Account_ID);
  return out;
}
// One sheet is either for shared groups or for one person's own ledger, never both. The first group made decides.
function sheetMode_() { return PropertiesService.getScriptProperties().getProperty('MODE') || ''; }
function claimMode_(want, acct) {
  var cur = sheetMode_();
  if (cur && cur !== want) fail_('WRONG_SHEET_MODE', want === 'PERSONAL' ? 'This sheet already runs shared groups. Use your own separate sheet for your personal ledger.' : 'This sheet is a personal ledger. Use a different sheet for groups.');
  if (want === 'PERSONAL') {
    var active = rows_('Accounts').filter(function (a) { return a.Status === 'Active'; });
    if (active.length > 1 || (active.length === 1 && active[0].Account_ID !== acct.Account_ID)) fail_('WRONG_SHEET_MODE', 'Other people already have accounts on this sheet. Use your own separate sheet for your personal ledger.');
  }
  if (!cur) PropertiesService.getScriptProperties().setProperty('MODE', want);
}
function rate_(key, limit, ttlSec) {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('rl:' + key) || 0) + 1;
  cache.put('rl:' + key, String(n), ttlSec);
  if (n > limit) fail_('RATE_LIMITED', 'Too many requests. Please wait a few minutes and try again.');
  return n;
}
// 5 wrong tries in 15 minutes locks that email for 15 minutes. The same message is used whether or not the account exists.
function guardAttempts_(key, ok, wrongMessage) {
  var cache = CacheService.getScriptCache();
  if (cache.get('lock:' + key)) fail_('ACCOUNT_LOCKED', 'Too many wrong attempts. Try again in 15 minutes.');
  if (ok) { cache.remove('fail:' + key); return; }
  var n = Number(cache.get('fail:' + key) || 0) + 1;
  cache.put('fail:' + key, String(n), 900);
  if (n >= 5) cache.put('lock:' + key, '1', 900);
  fail_('BAD_CREDENTIALS', wrongMessage || 'Wrong email or password');
}
function accountByEmail_(key) {
  if (!key) return null;
  return rows_('Accounts').filter(function (a) { return a.Email_Key === key && a.Status === 'Active'; })[0] || null;
}
function accountById_(id) { return rows_('Accounts').filter(function (a) { return a.Account_ID === id; })[0] || null; }
function publicAccount_(a) { return { accountId: a.Account_ID, email: a.Email, displayName: a.Display_Name, avatar: String(a.Avatar || ''), color: String(a.Color || ''), prefs: parseJson_(a.Prefs_Json) }; }
function membershipsOf_(accountId) {
  var groups = rows_('Groups');
  return rows_('Users').filter(function (u) { return u.Account_ID === accountId && u.Status === 'Active'; }).map(function (u) {
    var g = groups.filter(function (x) { return x.Group_ID === u.Group_ID; })[0];
    return { userId: u.User_ID, groupId: u.Group_ID, groupName: g ? g.Group_Name : '', role: u.Role, isAdmin: u.Role === 'Admin', kind: isPersonal_(g) ? 'PERSONAL' : 'GROUP' };
  });
}
function addDays_(d, n) { return new Date(d.getTime() + n * 86400000); }
function newSession_(acct, r) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var now = new Date(), sid = 'S' + id_(), exp = addDays_(now, SESSION_DAYS);
  appendByHeader_(sheet_('Sessions'), {
    Session_ID: sid, Account_ID: acct.Account_ID, Token_Verifier: verifier_(token),
    Device_Label: safeText_(String(r.deviceLabel || '').slice(0, 40)), Platform: ['ANDROID', 'WEB'].indexOf(r.platform) >= 0 ? r.platform : 'OTHER',
    Created_At: now, Last_Used_At: now, Expires_At: exp
  });
  return { sessionId: sid, token: token, expiresAt: exp.toISOString() };
}
function sessionFromToken_(token) {
  if (!token) fail_('AUTH_REQUIRED', 'Not authorized');
  var v = verifier_(token), now = new Date();
  var sh = sheet_('Sessions'), data = sh.getDataRange().getValues(), h = data[0], iv = h.indexOf('Token_Verifier');
  for (var i = 1; i < data.length; i++) {
    if (!safeEq_(data[i][iv], v)) continue;
    var o = {};
    h.forEach(function (k, j) { o[k] = data[i][j]; });
    if (o.Revoked_At || new Date(o.Expires_At) < now) fail_('SESSION_EXPIRED', 'Your session ended. Please sign in again.');
    var acct = accountById_(o.Account_ID);
    if (!acct || acct.Status !== 'Active') fail_('SESSION_EXPIRED', 'Your session ended. Please sign in again.');
    // Slide the expiry forward, but write at most once an hour
    if (now - new Date(o.Last_Used_At) > 3600000) {
      try {
        var max = addDays_(new Date(o.Created_At), SESSION_MAX_DAYS), next = addDays_(now, SESSION_DAYS);
        sh.getRange(i + 1, h.indexOf('Last_Used_At') + 1).setValue(now);
        sh.getRange(i + 1, h.indexOf('Expires_At') + 1).setValue(next > max ? max : next);
      } catch (e) { /* not worth failing a request over */ }
    }
    return { row: o, index: i + 1, account: acct };
  }
  fail_('AUTH_REQUIRED', 'Not authorized');
}
// Revokes every live session of an account, except [exceptId]; or only [onlyId] when given
function revokeSessions_(accountId, exceptId, onlyId) {
  var sh = sheet_('Sessions'), data = sh.getDataRange().getValues(), h = data[0];
  var ia = h.indexOf('Account_ID'), ir = h.indexOf('Revoked_At'), is = h.indexOf('Session_ID'), now = new Date();
  for (var i = 1; i < data.length; i++) {
    if (data[i][ia] !== accountId || data[i][ir]) continue;
    if (exceptId && data[i][is] === exceptId) continue;
    if (onlyId && data[i][is] !== onlyId) continue;
    sh.getRange(i + 1, ir + 1).setValue(now);
  }
}
/* ---------- v8 helpers: invites, people, preferences, bills ---------- */
function inviteHash_(code) { return hmacHex_('invite:' + normCode_(code), pepper_()); }
// 8 characters from 32 symbols = 40 bits. Uses the random bytes of a UUID; bytes with fixed version/variant bits are skipped.
function newInviteCode_() {
  var hex = Utilities.getUuid().replace(/-/g, ''), pos = [0, 1, 2, 3, 4, 5, 10, 11], out = '';
  pos.forEach(function (p) { out += INVITE_ALPHABET.charAt(parseInt(hex.substr(p * 2, 2), 16) % 32); });
  return out;
}
function inviteState_(inv) {
  if (inv.Revoked_At) return 'REVOKED';
  if (inv.Declined_At) return 'DECLINED';
  if (inv.Used_At) return 'USED';
  if (new Date(inv.Expires_At) < new Date()) return 'EXPIRED';
  return 'PENDING';
}
// Wrong codes are counted for the whole sheet (Apps Script can't see client IPs): 20 misses in 10 minutes pause invite checks for 5 minutes.
function inviteBad_(code, message) {
  if (code === 'INVITE_INVALID') {
    var cache = CacheService.getScriptCache(), n = Number(cache.get('invbad') || 0) + 1;
    cache.put('invbad', String(n), 600);
    if (n >= 20) cache.put('invlock', '1', 300);
  }
  fail_(code, message);
}
function usableInvite_(code) {
  if (CacheService.getScriptCache().get('invlock')) fail_('RATE_LIMITED', 'Too many wrong invite codes. Wait a few minutes and try again.');
  var h = inviteHash_(code);
  var inv = rows_('Invites').filter(function (i) { return safeEq_(i.Code_Hash, h); })[0];
  if (!inv) inviteBad_('INVITE_INVALID', 'This invite is not valid.');
  var st = inviteState_(inv);
  if (st === 'REVOKED' || st === 'DECLINED') fail_('INVITE_REVOKED', 'This invite was cancelled. Ask for a new one.');
  if (st === 'USED') fail_('INVITE_USED', 'This invite was already used. Ask for a new one.');
  if (st === 'EXPIRED') fail_('INVITE_EXPIRED', 'This invite has expired. Ask for a new one.');
  var group = rows_('Groups').filter(function (g) { return g.Group_ID === inv.Group_ID; })[0];
  if (!group) fail_('INVITE_INVALID', 'This invite is not valid.');
  return { inv: inv, group: group };
}
function redeemByCode_(acct, code, r) {
  // Opening the same link again after joining is harmless
  var h = inviteHash_(code), used = rows_('Invites').filter(function (i) { return safeEq_(i.Code_Hash, h) && i.Used_By === acct.Account_ID; })[0];
  if (used) {
    var back = users_(used.Group_ID).filter(function (x) { return x.Account_ID === acct.Account_ID && x.Status === 'Active'; })[0];
    if (back) return { groupId: used.Group_ID, userId: back.User_ID, role: back.Role, alreadyMember: true };
  }
  var u = usableInvite_(code);
  return redeemInvite_(u.inv, u.group, acct, r);
}
// The invitation was made for one email address: only the account with that (verified) address can use it
function redeemInvite_(inv, g, acct, r) {
  if (inv.Email_Key && inv.Email_Key !== acct.Email_Key) fail_('INVITE_WRONG_ACCOUNT', 'This invite was sent to ' + maskEmail_(inv.Email) + '. Sign in with that email address.');
  var all = users_(g.Group_ID);
  var existing = all.filter(function (x) { return x.Account_ID === acct.Account_ID && x.Status === 'Active'; })[0];
  if (existing) return { groupId: g.Group_ID, userId: existing.User_ID, role: existing.Role, alreadyMember: true };
  var now = new Date(), uid, role = inv.Role, claimed = false;
  if (inv.Target_User_ID) {
    var ph = all.filter(function (x) { return x.User_ID === inv.Target_User_ID && x.Placeholder === 'Y' && x.Status === 'Active'; })[0];
    if (!ph) fail_('INVITE_INVALID', 'The person this invite was made for is no longer in the group.');
    setCells_('Users', 'User_ID', ph.User_ID, { Account_ID: acct.Account_ID, Placeholder: '' });
    uid = ph.User_ID; role = ph.Role || 'Member'; claimed = true;
  } else {
    var pending = all.filter(function (x) { return x.Account_ID === acct.Account_ID && x.Status === 'Invited'; })[0];
    if (pending) {
      setCells_('Users', 'User_ID', pending.User_ID, { Status: 'Active', Role: role, Joined_At: now });
      uid = pending.User_ID;
    } else {
      var name = safeText_(String((r && r.name) || acct.Display_Name || '').trim().slice(0, 40));
      if (!name) fail_('VALIDATION', 'Missing name');
      uid = 'U' + id_();
      appendByHeader_(sheet_('Users'), { User_ID: uid, Group_ID: g.Group_ID, Name: name, Status: 'Active', Role: role, Joined_At: now, Account_ID: acct.Account_ID });
    }
  }
  setCells_('Invites', 'Invite_ID', inv.Invite_ID, { Used_By: acct.Account_ID, Used_At: now });
  return { groupId: g.Group_ID, userId: uid, role: role, claimed: claimed };
}
function freshCode_() {
  var code, hash, tries = 0;
  do { code = newInviteCode_(); hash = inviteHash_(code); tries++; } while (rows_('Invites').some(function (i) { return i.Code_Hash === hash; }) && tries < 20);
  return code;
}
// Same bytes as backend/test/invitetoken.js and InviteToken.kt: [1][flags][len][path][8 code chars][crc16], Crockford base32, prefix SPL1-
function crc16_(bytes) {
  var crc = 0xffff;
  bytes.forEach(function (b) { crc ^= b << 8; for (var i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; });
  return crc;
}
function b32_(bytes) {
  var bits = 0, acc = 0, out = '';
  bytes.forEach(function (b) { acc = (acc << 8) | b; bits += 8; while (bits >= 5) { out += CROCKFORD.charAt((acc >> (bits - 5)) & 31); bits -= 5; } acc &= (1 << bits) - 1; });
  if (bits) out += CROCKFORD.charAt((acc << (5 - bits)) & 31);
  return out;
}
function utf8Bytes_(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 128) out.push(c);
    else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
    else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
  }
  return out;
}
function inviteToken_(code) {
  var url = ScriptApp.getService().getUrl(), raw = url.indexOf(GOOGLE_MACROS) !== 0, path = utf8Bytes_(raw ? url : url.slice(GOOGLE_MACROS.length));
  var bytes = [1, raw ? 2 : 0, path.length].concat(path);
  String(code).split('').forEach(function (ch) { bytes.push(ch.charCodeAt(0)); });
  var crc = crc16_(bytes); bytes.push(crc >> 8, crc & 255);
  return 'SPL1-' + b32_(bytes);
}
function appLink_(token) {
  var base = PropertiesService.getScriptProperties().getProperty('APP_LINK_BASE');
  return base ? base.replace(/[#?].*$/, '') + '#' + token : '';
}
// Caps how many invitation emails one group can send per day (the sheet owner's mail quota is shared by everyone)
function capInviteEmails_(gid, n) {
  var cache = CacheService.getScriptCache(), k = 'invd:' + gid, used = Number(cache.get(k) || 0);
  if (used + n > INVITE_EMAILS_PER_DAY) fail_('RATE_LIMITED', 'This group already sent ' + INVITE_EMAILS_PER_DAY + ' invitation emails today. Try again tomorrow.');
  cache.put(k, String(used + n), 86400);
}
function roleLabel_(role) { return role === 'Sub' ? 'a sub-member' : role === 'Manager' ? 'a manager' : 'a member'; }
// Sends the invitation email; false (not an error) when email could not be sent, so the admin can still share the invite text by hand
function mailInvite_(c, inv, code, exp) {
  var token = inviteToken_(code), link = appLink_(token), who = c.user.Name || 'Someone';
  var body = who + ' invited you to join "' + c.group.Group_Name + '" on Spliter as ' + roleLabel_(inv.Role) + '.\n\n' +
    'To join:\n1. Install Spliter on your phone.\n' +
    (link ? '2. Open this link: ' + link + '\n   or copy the text below, open Spliter and tap "I was invited":\n' : '2. Copy the text below, open Spliter and tap "I was invited":\n') +
    '   ' + token + '\n' +
    '3. Sign in or create your account with this email address: ' + inv.Email + '\n\n' +
    'This invitation works only for ' + inv.Email + ', only once, and until ' + fmt_(exp) + '. Nobody else can use it, even if they receive this message.\n' +
    'If you do not know ' + who + ', ignore this email.';
  try {
    sendMail_(inv.Email, who + ' invited you to ' + c.group.Group_Name + ' on Spliter', body);
    setCells_('Invites', 'Invite_ID', inv.Invite_ID, { Sent_At: new Date(), Sent_Count: (Number(inv.Sent_Count) || 0) + 1 });
    return true;
  } catch (e) {
    if (codeOf_(e) === 'EMAIL_LIMIT' || codeOf_(e) === 'EMAIL_FAILED') return false;
    throw e;
  }
}
// Creates one invitation per email address and emails each. Results say what happened to each address.
function inviteEmails_(c, emails, role, claimUserId) {
  role = String(role || 'Member');
  if (['Member', 'Manager', 'Sub'].indexOf(role) < 0) fail_('ROLE_INVALID', 'Pick Member, Manager or Sub-member');
  if (role !== 'Member' && c.user.Role !== 'Admin') fail_('FORBIDDEN', 'Only the admin can invite managers or sub-members');
  var gid = c.group.Group_ID, target = '';
  if (claimUserId) {
    var ph = users_(gid).filter(function (u) { return u.User_ID === claimUserId && u.Placeholder === 'Y' && u.Status === 'Active'; })[0];
    if (!ph) fail_('NOT_FOUND', 'That member was already claimed');
    target = ph.User_ID; role = ph.Role || 'Member';
  }
  var seen = {}, list = [];
  (emails || []).forEach(function (raw) { var e = String(raw || '').trim().toLowerCase(), k = emailKey_(e); if (!e || (k && seen[k])) return; if (k) seen[k] = true; list.push({ raw: String(raw).trim(), email: e, key: k }); });
  if (!list.length) fail_('VALIDATION', 'Enter at least one email address');
  if (list.length > INVITE_EMAILS_PER_CALL) fail_('VALIDATION', 'Invite up to ' + INVITE_EMAILS_PER_CALL + ' people at a time');
  if (target && list.length !== 1) fail_('VALIDATION', 'Use one email address for a member who is already in the list');
  var open = rows_('Invites').filter(function (i) { return i.Group_ID === gid && inviteState_(i) === 'PENDING'; });
  if (open.length + list.length > 50) fail_('VALIDATION', 'Too many open invites. Cancel some first.');
  var us = users_(gid), accs = rows_('Accounts'), results = [];
  list.forEach(function (x) {
    if (!validEmail_(x.email)) { results.push({ email: x.raw, status: 'INVALID' }); return; }
    var acct = accs.filter(function (a) { return a.Email_Key === x.key && a.Status === 'Active'; })[0];
    if (acct && us.some(function (u) { return u.Account_ID === acct.Account_ID && u.Status === 'Active'; })) { results.push({ email: x.email, status: 'ALREADY_MEMBER' }); return; }
    try { capInviteEmails_(gid, 1); } catch (e) { results.push({ email: x.email, status: 'LIMIT' }); return; }
    open.filter(function (i) { return i.Email_Key === x.key; }).forEach(function (i) { setCells_('Invites', 'Invite_ID', i.Invite_ID, { Revoked_At: new Date() }); });
    var code = freshCode_(), now = new Date(), id = 'I' + id_(), exp = new Date(now.getTime() + INVITE_TTL_HOURS * 3600000);
    appendByHeader_(sheet_('Invites'), {
      Invite_ID: id, Group_ID: gid, Code_Hash: inviteHash_(code), Role: role, Target_User_ID: target, Created_By: c.user.User_ID,
      Created_At: now, Expires_At: exp, Email: x.email, Email_Key: x.key, Sent_Count: 0
    });
    var inv = rows_('Invites').filter(function (i) { return i.Invite_ID === id; })[0];
    var sent = mailInvite_(c, inv, code, exp);
    results.push({ email: x.email, status: sent ? 'SENT' : 'EMAIL_FAILED', inviteId: id, code: code.slice(0, 4) + '-' + code.slice(4), token: inviteToken_(code), link: appLink_(inviteToken_(code)), expiresAt: exp.toISOString(), accountExists: !!acct });
  });
  return { results: results, role: role, groupName: c.group.Group_Name };
}
function invitationFresh_(u) { return new Date(u.Invited_At).getTime() > Date.now() - INVITATION_DAYS * 86400000; }
// People who share at least one (non-personal) group with this account. Sub-members stay out of the list.
function peopleOf_(me) {
  var groups = rows_('Groups'), users = rows_('Users'), accs = accMap_(), names = {}, out = {};
  users.forEach(function (u) {
    if (u.Account_ID !== me || u.Status !== 'Active') return;
    var g = groups.filter(function (x) { return x.Group_ID === u.Group_ID; })[0];
    if (g && !isPersonal_(g)) names[g.Group_ID] = g.Group_Name;
  });
  users.forEach(function (u) {
    if (!u.Account_ID || u.Account_ID === me || !names[u.Group_ID] || u.Status !== 'Active' || u.Role === 'Sub') return;
    var a = accs[u.Account_ID];
    if (!a || a.Status !== 'Active') return;
    var p = out[u.Account_ID] || (out[u.Account_ID] = { accountId: a.Account_ID, displayName: String(a.Display_Name || u.Name), avatar: String(a.Avatar || ''), color: String(a.Color || ''), groupsInCommon: [] });
    if (p.groupsInCommon.indexOf(names[u.Group_ID]) < 0) p.groupsInCommon.push(names[u.Group_ID]);
  });
  return out;
}
// Adds known people to a group as pending invitations: they only join after accepting.
function invitePeople_(g, callerAccountId, callerRole, accountIds, role, inviterUserId) {
  role = role || 'Member';
  if (['Member', 'Manager', 'Sub'].indexOf(role) < 0) fail_('ROLE_INVALID', 'Pick Member, Manager or Sub-member');
  if (role !== 'Member' && callerRole !== 'Admin') fail_('FORBIDDEN', 'Only the admin can invite managers or sub-members');
  var people = peopleOf_(callerAccountId), all = users_(g.Group_ID), now = new Date(), invited = [], skipped = [];
  (accountIds || []).slice(0, 30).forEach(function (id) {
    if (!people[id]) { skipped.push({ accountId: id, reason: 'NOT_KNOWN' }); return; }
    var rows = all.filter(function (u) { return u.Account_ID === id; });
    if (rows.some(function (u) { return u.Status === 'Active'; })) { skipped.push({ accountId: id, reason: 'ALREADY_MEMBER' }); return; }
    if (rows.some(function (u) { return u.Status === 'Invited' && invitationFresh_(u); })) { skipped.push({ accountId: id, reason: 'ALREADY_INVITED' }); return; }
    if (rows.some(function (u) { return u.Status === 'Declined' && new Date(u.Invited_At).getTime() > now.getTime() - DECLINE_BLOCK_DAYS * 86400000; })) { skipped.push({ accountId: id, reason: 'RECENTLY_DECLINED' }); return; }
    rows.forEach(function (u) { if (u.Status === 'Invited' || u.Status === 'Declined') setCells_('Users', 'User_ID', u.User_ID, { Status: 'Inactive' }); });
    var uid = 'U' + id_();
    appendByHeader_(sheet_('Users'), { User_ID: uid, Group_ID: g.Group_ID, Name: safeText_(people[id].displayName), Status: 'Invited', Role: role, Account_ID: id, Invited_By: inviterUserId, Invited_At: now });
    invited.push({ accountId: id, userId: uid });
  });
  return { invited: invited, skipped: skipped };
}
// Everything waiting for this account: invitations from people it knows (kind person) and email invitations sent to its address (kind email)
function invitationsOf_(acct, users, groups) {
  var out = users.filter(function (u) { return u.Account_ID === acct.Account_ID && u.Status === 'Invited' && invitationFresh_(u); }).map(function (u) {
    var g = groups.filter(function (x) { return x.Group_ID === u.Group_ID; })[0];
    if (!g) return null;
    var by = users.filter(function (x) { return x.User_ID === u.Invited_By; })[0];
    return { kind: 'person', groupId: g.Group_ID, groupName: g.Group_Name, role: u.Role, invitedBy: by ? by.Name : '', invitedAt: new Date(u.Invited_At).toISOString() };
  }).filter(Boolean);
  rows_('Invites').filter(function (i) { return i.Email_Key && i.Email_Key === acct.Email_Key && inviteState_(i) === 'PENDING'; }).forEach(function (i) {
    var g = groups.filter(function (x) { return x.Group_ID === i.Group_ID; })[0];
    if (!g) return;
    var by = users.filter(function (x) { return x.User_ID === i.Created_By; })[0];
    out.push({ kind: 'email', inviteId: i.Invite_ID, groupId: g.Group_ID, groupName: g.Group_Name, role: i.Role, invitedBy: by ? by.Name : '', invitedAt: new Date(i.Created_At).toISOString(), expiresAt: new Date(i.Expires_At).toISOString() });
  });
  return out;
}
// Only known keys are stored, so this field can't be used to keep arbitrary data in the sheet
function cleanPrefs_(p, current) {
  var out = parseJson_(current);
  if (p === null || typeof p !== 'object') fail_('VALIDATION', 'Invalid preferences');
  if (p.theme !== undefined) { if (['system', 'light', 'dark'].indexOf(p.theme) < 0) fail_('VALIDATION', 'Invalid theme'); out.theme = p.theme; }
  if (p.accent !== undefined) { if (['indigo', 'teal', 'rose', 'amber', 'green', 'slate'].indexOf(p.accent) < 0) fail_('VALIDATION', 'Invalid accent colour'); out.accent = p.accent; }
  if (p.dynamicColor !== undefined) out.dynamicColor = p.dynamicColor === true;
  if (p.consent !== undefined) {
    var c = p.consent || {}, opt = {};
    ['notificationCapture', 'smsInbox', 'billReminders', 'camera', 'invitationNotices'].forEach(function (k) { if (c.optional && c.optional[k] !== undefined) opt[k] = c.optional[k] === true; });
    out.consent = { policyVersion: String(c.policyVersion || '').slice(0, 16), acceptedAt: String(c.acceptedAt || '').slice(0, 32), optional: opt };
  }
  if (JSON.stringify(out).length > 2048) fail_('VALIDATION', 'Preferences are too large');
  return out;
}
function myBill_(accountId, billId) {
  var b = rows_('Bills').filter(function (x) { return x.Bill_ID === billId && x.Account_ID === accountId && !x.Deleted_At; })[0];
  if (!b) fail_('NOT_FOUND', 'Bill not found');
  return b;
}
function billOut_(b) {
  var m = Number(b.Remind_Minutes) || 0;
  return {
    billId: b.Bill_ID, name: b.Name, category: b.Category, amountPaise: Number(b.Amount_Paise) || 0, amountVaries: b.Amount_Varies === 'Y',
    repeat: b.Repeat || 'NONE', interval: Number(b.Interval) || 1, dueDate: fmtCell_(b.Due_Date),
    remindTime: ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2),
    remindBeforeDays: String(b.Remind_Before_Days === undefined ? '' : b.Remind_Before_Days).split(';').filter(String).map(Number),
    defaultSpace: b.Default_Space || 'PERSONAL', notes: String(b.Notes || ''), active: String(b.Active) !== 'N', anchor: Number(b.Anchor) || 0
  };
}
function advanceBill_(b, due, txnId) {
  var next = nextDue_(b.Repeat, b.Interval, due, b.Anchor);
  if (!next) { setCells_('Bills', 'Bill_ID', b.Bill_ID, { Active: 'N', Updated_At: new Date() }); return { nextDue: '', completed: true, txnId: txnId }; }
  setCells_('Bills', 'Bill_ID', b.Bill_ID, { Due_Date: next, Updated_At: new Date() });
  return { nextDue: next, completed: false, txnId: txnId };
}
function parseYmd_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return null;
  var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]), dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y: y, m: mo, d: d };
}
function ymd_(y, m, d) { return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); }
function daysIn_(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
// Next due date. MONTHLY keeps the anchor day (31st -> Feb 28/29 -> Mar 31); YEARLY keeps month+day (29 Feb -> 28 Feb -> 29 Feb). NONE returns null.
function nextDue_(repeat, interval, due, anchor) {
  var p = parseYmd_(due);
  if (!p) return null;
  interval = Math.min(60, Math.max(1, parseInt(interval, 10) || 1));
  if (repeat === 'DAILY' || repeat === 'WEEKLY') {
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d + interval * (repeat === 'WEEKLY' ? 7 : 1)));
    return ymd_(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  if (repeat === 'MONTHLY') {
    var total = p.y * 12 + (p.m - 1) + interval, y = Math.floor(total / 12), m = total % 12 + 1;
    return ymd_(y, m, Math.min(parseInt(anchor, 10) || p.d, daysIn_(y, m)));
  }
  if (repeat === 'YEARLY') {
    var a = parseInt(anchor, 10), mm = a ? Math.floor(a / 100) : p.m, dd = a ? a % 100 : p.d, y2 = p.y + interval;
    return ymd_(y2, mm, Math.min(dd, daysIn_(y2, mm)));
  }
  return null;
}
function deleteRowsWhere_(sheetName, pred) {
  var sh = sheet_(sheetName), v = sh.getDataRange().getValues(), h = v[0];
  for (var i = v.length - 1; i >= 1; i--) {
    var o = {};
    h.forEach(function (k, j) { o[k] = v[i][j]; });
    if (pred(o)) sh.deleteRow(i + 1);
  }
}

/* ---------- sheet menu (owner tools) ---------- */
function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('Spliter').addItem('Send me a test email', 'spliterTestEmail').addItem('Set the app web address (optional)', 'spliterSetAppLink').addToUi();
  } catch (e) { /* not opened from a sheet */ }
}
// Also the way to authorise email sending the first time: run it once and accept the permission prompt
function spliterTestEmail() {
  var ui = SpreadsheetApp.getUi(), me = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({ to: me, subject: 'Spliter test email', body: 'Spliter can send email from this sheet. Invitations and sign-up codes will arrive from this address.' });
  ui.alert('Sent to ' + me + '. Emails you can still send today: ' + MailApp.getRemainingDailyQuota() + '.');
}
// Where invitation links open, e.g. https://app.example.com/join . Leave empty to put only the invite text in the email.
function spliterSetAppLink() {
  var ui = SpreadsheetApp.getUi(), res = ui.prompt('App web address', 'Address of your Spliter web app (https://…/join), or empty:', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  var v = String(res.getResponseText() || '').trim();
  if (v && !/^https:\/\/[^\s]+$/.test(v)) { ui.alert('That is not an https address.'); return; }
  PropertiesService.getScriptProperties().setProperty('APP_LINK_BASE', v);
  ui.alert(v ? 'Saved.' : 'Cleared.');
}
