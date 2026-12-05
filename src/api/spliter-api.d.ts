/**
 * Spliter backend API (script v9, apiVersion 1). Copied from ../docs/api/spliter-api.d.ts (AGENT_BUILD_SPEC.md §2.2/2.3).
 * Every call is `POST <WebApp /exec URL>` with `Content-Type: text/plain;charset=utf-8` and a JSON body: { action, ...params }.
 * No other headers, no cookies. An account is identified by a verified email address. See docs/api/API.md for rules, errors and examples.
 */

/* ---------- envelope ---------- */
export type ErrorCode =
  | 'AUTH_REQUIRED'          // no/unknown session
  | 'SESSION_EXPIRED'        // session ended or was revoked: sign in again
  | 'BAD_CREDENTIALS'        // wrong email/password (same answer for unknown emails)
  | 'ACCOUNT_LOCKED'         // 5 wrong passwords: wait 15 minutes
  | 'BAD_CODE'               // the 6-digit email code is wrong (tries left are in `error`)
  | 'CODE_EXPIRED'           // the email code expired (10 min) or 5 wrong tries used up: ask for a new one
  | 'TICKET_INVALID'         // the verify ticket was already used, expired (15 min) or is for another purpose
  | 'EMAIL_TAKEN'           // register: that email already has an account
  | 'EMAIL_FAILED'           // the script could not send the email (sheet owner must authorise sending)
  | 'EMAIL_LIMIT'            // the sheet owner's daily email quota is used up
  | 'RATE_LIMITED'           // too many requests / code cooldown / resend limit / daily invite-email cap
  | 'INVITE_INVALID'         // unknown invite code
  | 'INVITE_EXPIRED'         // older than 7 days
  | 'INVITE_USED'            // already redeemed
  | 'INVITE_REVOKED'         // cancelled or declined
  | 'INVITE_WRONG_ACCOUNT'   // the invite was made for another email; `error` contains it masked (a***@g***.com)
  | 'NOT_INVITED'            // respondInvitation: no such invitation for this account
  | 'WRONG_SHEET_MODE'       // SHARED sheet used for a personal ledger, or the other way round
  | 'PERSONAL_SHEET_TAKEN'   // register: this personal sheet already has its owner
  | 'FORBIDDEN'              // not allowed (not admin / not the payer / not a member)
  | 'GROUP_LOCKED'           // the admin locked adding, editing and deleting
  | 'DUPLICATE'              // e.g. the same UPI transaction ID was already added
  | 'NOT_FOUND'
  | 'BAD_PIN'                // wrong admin PIN
  | 'ROLE_INVALID'
  | 'SUB_AMOUNT_TOO_HIGH'
  | 'SUB_NOT_ALLOWED_IN_SPLIT'
  | 'ADMIN_TRANSFER_REQUIRED' // the admin cannot leave while others remain
  | 'VALIDATION'             // the request was wrong; `error` is a human sentence
  | 'UNKNOWN_ACTION'         // the script is older than this client expects
  | 'ERROR';                 // anything else

export interface Ok<T> { ok: true; data: T; apiVersion: number; scriptVersion: number }
export interface Fail { ok: false; error: string; code: ErrorCode; apiVersion: number; scriptVersion: number }
export type Reply<T> = Ok<T> | Fail;

/** 'SHARED' = groups, 'PERSONAL' = one person's own ledger, '' = not decided yet (the first createGroup decides). */
export type SheetMode = '' | 'SHARED' | 'PERSONAL';
/** GET <url> */
export interface Ping { message: string; version: number; apiVersion: number; accounts: boolean; identity: 'email'; mode: SheetMode }

/* ---------- common request fields ---------- */
/** Sent on every authenticated call. `groupId` is required for anything that works inside a group. */
export interface Authed { session: string; groupId?: string }
/** Optional on every write: a retried request with the same id returns the first answer instead of running twice (10 minutes). 8-64 chars [A-Za-z0-9_-]. */
export interface Idempotent { requestId?: string }

/* ---------- accounts ---------- */
export type Role = 'Admin' | 'Manager' | 'Member' | 'Sub';
export interface Prefs { theme?: 'system' | 'light' | 'dark'; accent?: 'indigo' | 'teal' | 'rose' | 'amber' | 'green' | 'slate'; dynamicColor?: boolean; consent?: { policyVersion: string; acceptedAt: string; optional: Record<string, boolean> } }
export interface Account { accountId: string; email: string /* trimmed, lower-case, as typed otherwise */; displayName: string; avatar: string; color: string; prefs: Prefs }
export interface SessionInfo { sessionId: string; token: string; expiresAt: string /* ISO */ }
export interface MembershipRef { userId: string; groupId: string; groupName: string; role: Role; isAdmin: boolean; kind: 'GROUP' | 'PERSONAL' }
export type Platform = 'ANDROID' | 'WEB';

/** What register, login and recoverPassword return. */
export interface JoinResult { groupId: string; userId: string; role: Role; alreadyMember?: boolean; claimed?: boolean }
export interface AuthResult {
  account: Account; session: SessionInfo;
  salt: string;                              // cache it: the next login can skip `identify`
  memberships: MembershipRef[];
  joined?: JoinResult;                       // only when `invite` was sent and worked
  inviteError?: { code: ErrorCode; message: string }; // the sign-in worked, the invite did not (e.g. INVITE_WRONG_ACCOUNT)
}
export type RegisterResult = AuthResult;
export type LoginResult = AuthResult;
export type RecoverResult = AuthResult;

/** Step 1 of every sign-in or sign-up. Unknown emails get a stable fake salt, so addresses can't be probed through `salt`. */
export interface Identify { action: 'identify'; email: string }
export interface IdentifyResult { exists: boolean; email: string /* normalised */; salt: string /* 32 hex */; iterations: number; kdf: 'PBKDF2-SHA256' }

export type EmailPurpose = 'signup' | 'reset';
/** Emails a 6-digit code. 30 s between sends, 6 per hour per email. */
export interface SendEmailCode { action: 'sendEmailCode'; email: string; purpose: EmailPurpose }
export type SendEmailCodeResult =
  | { sent: true; expiresInMinutes: number }   // also the answer for 'reset' with an unknown email (nothing was sent)
  | { sent: false; exists: true };             // 'signup' for an email that already has an account
export interface VerifyEmailCode { action: 'verifyEmailCode'; email: string; purpose: EmailPurpose; code: string }
/** The ticket is single use and lasts 15 minutes. register spends a 'signup' ticket, recoverPassword a 'reset' ticket. */
export interface VerifyEmailCodeResult { ticket: string; email: string; expiresInMinutes: number }

export interface CheckInvite { action: 'checkInvite'; invite: string /* XXXX-XXXX, any case, dash optional */ }
export interface CheckInviteResult { groupName: string; role: Role; expiresAt: string; invitedBy: string; memberCount: number; forName: string; email: string; hasAccount: boolean }

/** proof = hex(PBKDF2-HMAC-SHA256(utf8(NFKC(password)), hexDecode(salt), iterations, 32 bytes)). The password itself is never sent. */
export interface Register { action: 'register'; ticket: string; salt: string /* 32 hex, random */; proof: string /* 64 hex */; displayName?: string; deviceLabel?: string; platform?: Platform; invite?: string }
export interface Login { action: 'login'; email: string; proof: string; deviceLabel?: string; platform?: Platform; invite?: string }
export interface Logout { action: 'logout'; session: string }
export interface LogoutAll { action: 'logoutAll'; session: string; keepCurrent?: boolean }
export interface ListSessions { action: 'listSessions'; session: string }
export interface SessionRow { sessionId: string; device: string; platform: string; createdAt: string; lastUsedAt: string; current: boolean }
export interface RevokeSession { action: 'revokeSession'; session: string; sessionId: string }
export interface ChangePassword { action: 'changePassword'; session: string; oldProof: string; newSalt: string; newProof: string }
/** Forgot password: ticket from verifyEmailCode with purpose 'reset'. Ends every other session and clears the lockout. */
export interface RecoverPassword { action: 'recoverPassword'; ticket: string; newSalt: string; newProof: string; deviceLabel?: string; platform?: Platform }
export interface DeleteAccount { action: 'deleteAccount'; session: string; proof: string }

/* ---------- groups ---------- */
export interface GroupInfo {
  groupId: string; name: string; cycleType: 'MONTHLY' | 'TRIP'; settlementDay: number | null;
  cycleStart: string /* yyyy-MM-dd */; cycleNo: number; isAdmin: boolean; scriptVersion: number; locked: boolean;
  role: Role; kind: 'GROUP' | 'PERSONAL'; managersInvite: boolean; canInvite: boolean;
}
export interface HomeGroup extends GroupInfo {
  userId: string; role: Role;
  topPayer?: { userId: string; name: string; paidPaise: number } | null;
  spentPaise: number;       // expenses only, payments excluded
  expenseCount: number; activeMembers: number;
  myBalancePaise: number;   // + you get, - you owe
}
export interface Home { action: 'home'; session: string }
/** 'person': invited by someone who shares a group with you (answer with respondInvitation {groupId}). 'email': an email invite sent to your address (answer with {inviteId}). */
export type Invitation =
  | { kind: 'person'; groupId: string; groupName: string; role: Role; invitedBy: string; invitedAt: string }
  | { kind: 'email'; inviteId: string; groupId: string; groupName: string; role: Role; invitedBy: string; invitedAt: string; expiresAt: string };
export interface HomeResult { account: Account; groups: HomeGroup[]; invitations: Invitation[]; billsDue: number }

/** Needs a session. The first createGroup claims the sheet: PERSONAL for kind 'PERSONAL', SHARED otherwise (WRONG_SHEET_MODE / PERSONAL_SHEET_TAKEN when it doesn't fit). */
export interface CreateGroup extends Idempotent {
  action: 'createGroup'; session: string; groupName: string; pin?: string /* 4-8 digits, required unless kind is PERSONAL */;
  cycleType?: 'MONTHLY' | 'TRIP'; settlementDay?: number; adminName?: string; kind?: 'PERSONAL';
  invitePeople?: string[] /* accountIds from listPeople */; inviteEmails?: string[]; inviteRole?: InviteRole;
}
export interface GroupRef { groupId: string; userId: string; kind: 'GROUP' | 'PERSONAL'; invited?: InviteResult; emailInvites?: InviteEmailsResult }
/** Redeems an invite code. Only the account whose email the invite was made for can use it (INVITE_WRONG_ACCOUNT otherwise). */
export interface JoinGroup extends Idempotent { action: 'joinGroup'; session: string; invite: string; name?: string }

export interface Member { userId: string; name: string; status: 'Active' | 'Inactive' | 'Invited' | 'Declined'; role: Role; placeholder: boolean; avatar?: string; color?: string }
export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENT' | 'SHARES';
export type TxnKind = 'EXPENSE' | 'PAYMENT';
export interface Txn {
  id: string; date: string /* yyyy-MM-dd, plain date, no timezone */; item: string;
  amount: number /* rupees, legacy */; amountPaise: number;
  paidBy: string; splitAmong: string[];
  splitType: SplitType; splitValues: Record<string, number>; // EXACT = paise, PERCENT = 1/100 %, SHARES = weights
  kind: TxnKind;                                              // PAYMENT: paidBy paid splitAmong[0]
  category?: string; entryType?: 'Expense' | 'Income';
  paymentMode: 'ONLINE' | 'MANUAL'; paymentApp: string; paymentAppName: string; paymentRef: string; payee: string;
  entrySource: 'MANUAL_ENTRY' | 'SCREENSHOT_SCAN' | 'SMS'; verified: boolean; createdBy: string; edited: boolean;
}
export interface BalanceRow { userId: string; name: string; totalPaidPaise: number; totalSharePaise: number; balancePaise: number; totalPaid: number; totalShare: number; finalBalance: number; role?: Role; fixedPaise?: number }
export interface Suggestion { fromId: string; from: string; toId: string; to: string; paise: number }
export interface Snapshot { group: GroupInfo; me: { userId: string; role: Role }; members: Member[]; transactions: Txn[]; balances: BalanceRow[]; suggestions: Suggestion[]; settlement?: Settlement; categories?: string[] }

export interface ExpenseFields {
  date: string; item: string; amount: number /* rupees, 2 decimals */; paidBy: string; splitAmong: string[];
  category?: string; entryType?: 'Expense' | 'Income'; // Income only in personal spaces
  splitType?: SplitType; splitValues?: Record<string, number>;
  paymentMode?: 'ONLINE' | 'MANUAL'; paymentApp?: string; paymentAppName?: string; paymentRef?: string; payee?: string;
  entrySource?: 'MANUAL_ENTRY' | 'SCREENSHOT_SCAN' | 'SMS'; verified?: boolean;
}
export interface AddExpense extends ExpenseFields, Authed, Idempotent { action: 'addExpense' }
export interface UpdateExpense extends ExpenseFields, Authed, Idempotent { action: 'updateExpense'; transactionId: string }
export interface DeleteExpense extends Authed, Idempotent { action: 'deleteExpense'; transactionId: string }
export interface RecordPayment extends Authed, Idempotent { action: 'recordPayment'; from: string; to: string; amount: number; date: string; note?: string; paymentRef?: string; paymentMode?: 'ONLINE' | 'MANUAL' }
export interface SetLock extends Authed { action: 'setLock'; locked: boolean }
export interface UpdateSettlement extends Authed { action: 'updateSettlement'; cycleType: 'MONTHLY' | 'TRIP'; settlementDay?: number }
export interface AddUser extends Authed { action: 'addUser'; name: string }
export interface RemoveUser extends Authed { action: 'removeUser'; targetUserId: string }
export interface LeaveGroup extends Authed { action: 'leaveGroup' }
export interface CloseCycle extends Authed { action: 'closeCycle'; pin: string }

/** action name -> [request, response data]. Use it to type a generic `call()` */
export interface Actions {
  identify: [Identify, IdentifyResult]; sendEmailCode: [SendEmailCode, SendEmailCodeResult]; verifyEmailCode: [VerifyEmailCode, VerifyEmailCodeResult];
  checkInvite: [CheckInvite, CheckInviteResult];
  register: [Register, RegisterResult]; login: [Login, LoginResult]; logout: [Logout, { loggedOut: true }]; logoutAll: [LogoutAll, { loggedOut: true }];
  listSessions: [ListSessions, SessionRow[]]; revokeSession: [RevokeSession, { revoked: true }];
  changePassword: [ChangePassword, { changed: true; salt: string }]; recoverPassword: [RecoverPassword, RecoverResult];
  deleteAccount: [DeleteAccount, { deleted: true; groupsLeft: number }];
  home: [Home, HomeResult]; snapshot: [Authed & { action: 'snapshot' }, Snapshot];
  getGroup: [Authed & { action: 'getGroup' }, GroupInfo]; listUsers: [Authed & { action: 'listUsers' }, Member[]];
  getTransactions: [Authed & { action: 'getTransactions'; paidBy?: string }, Txn[]]; getBalances: [Authed & { action: 'getBalances' }, BalanceRow[]];
  createGroup: [CreateGroup, GroupRef]; joinGroup: [JoinGroup, JoinResult];
  addExpense: [AddExpense, { transactionId: string }]; updateExpense: [UpdateExpense, { transactionId: string }];
  deleteExpense: [DeleteExpense, { deleted: string }]; recordPayment: [RecordPayment, { transactionId: string }];
  setLock: [SetLock, GroupInfo]; updateSettlement: [UpdateSettlement, GroupInfo]; addUser: [AddUser, { userId: string }];
  removeUser: [RemoveUser, true]; leaveGroup: [LeaveGroup, { left: true }]; closeCycle: [CloseCycle, { archived: number; nextCycleNo: number }];
}

/* ---------- invites (by email), people, roles, sub-members, profile, personal space, bills ---------- */
export type InviteRole = 'Member' | 'Manager' | 'Sub';
/** Up to 10 emails per call, 30 invitation emails per group per day. Each invite is for one email address, works once and for 7 days. Managers/Sub need the admin. */
export interface InviteByEmail extends Authed { action: 'inviteByEmail'; groupId: string; emails: string[]; role?: InviteRole; claimUserId?: string /* a name-only member this person takes over; needs exactly one email */ }
export type InviteEmailStatus = 'SENT' | 'EMAIL_FAILED' | 'ALREADY_MEMBER' | 'INVALID' | 'LIMIT';
export interface InviteEmailResult {
  email: string; status: InviteEmailStatus;
  /** Present for SENT and EMAIL_FAILED. With EMAIL_FAILED the admin can still hand over `code`/`token`/`link` by hand. They are returned only here (and by resendInvite). */
  inviteId?: string; code?: string /* K7M2-QX9P */; token?: string /* SPL1-... */; link?: string /* '' unless the sheet owner set APP_LINK_BASE */; expiresAt?: string; accountExists?: boolean;
}
export interface InviteEmailsResult { results: InviteEmailResult[]; role: InviteRole; groupName: string }
export interface ResendInvite extends Authed { action: 'resendInvite'; groupId: string; inviteId: string }
export interface ResendInviteResult { inviteId: string; status: 'SENT' | 'EMAIL_FAILED'; code: string; token: string; expiresAt: string }
export interface InviteRow {
  inviteId: string; email: string; role: Role; status: 'PENDING' | 'USED' | 'EXPIRED' | 'REVOKED' | 'DECLINED';
  forName: string; createdBy: string; createdAt: string; expiresAt: string; sentCount: number; usedBy: string; usedAt: string;
}
export interface Person { accountId: string; displayName: string; avatar: string; color: string; groupsInCommon: string[]; alreadyIn: boolean }
export interface InviteResult { invited: { accountId: string; userId: string }[]; skipped: { accountId: string; reason: 'NOT_KNOWN' | 'ALREADY_MEMBER' | 'ALREADY_INVITED' | 'RECENTLY_DECLINED' }[] }
export interface Settlement { totalPaise: number; subTotalPaise: number; poolPaise: number }
export type BillRepeat = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export interface Bill { billId: string; name: string; category: string; amountPaise: number; amountVaries: boolean; repeat: BillRepeat; interval: number; dueDate: string; remindTime: string /* HH:mm */; remindBeforeDays: number[]; defaultSpace: string; notes: string; active: boolean; anchor: number }
export interface SaveBill { action: 'saveBill'; session: string; billId?: string; name: string; category?: string; amountPaise?: number; amountVaries?: boolean; repeat?: BillRepeat; interval?: number; dueDate: string; remindMinutes?: number; remindBeforeDays?: number[]; defaultSpace?: string; notes?: string; active?: boolean }
export interface BillPayment { paymentId: string; billId: string; dueDate: string; paidAt: string; amountPaise: number; status: 'PAID' | 'SKIPPED'; spaceKind: string; spaceGroupId: string; txnId: string }
export interface MarkBillPaid { action: 'markBillPaid'; session: string; billId: string; dueDate: string; amountPaise?: number; spaceKind?: 'PERSONAL' | 'GROUP'; groupId?: string; txnId?: string; paidOn?: string }
export interface BillAdvance { nextDue?: string; completed?: boolean; txnId?: string; alreadyHandled?: boolean }

export interface ExportData {
  exportedAt: string; account: { email: string; displayName: string; createdAt: string; avatar: string; prefs: Prefs };
  memberships: { groupId: string; groupName: string; role: Role; status: string; name: string }[]; expenses: Txn[]; bills: Bill[];
}

export interface ActionsV8 {
  inviteByEmail: [InviteByEmail, InviteEmailsResult]; resendInvite: [ResendInvite, ResendInviteResult];
  listInvites: [Authed & { action: 'listInvites' }, InviteRow[]]; revokeInvite: [Authed & { action: 'revokeInvite'; inviteId: string }, { revoked: true }];
  listPeople: [{ action: 'listPeople'; session: string; groupId?: string }, Person[]];
  addPeople: [Authed & { action: 'addPeople'; accountIds: string[]; role?: InviteRole }, InviteResult];
  cancelInvitation: [Authed & { action: 'cancelInvitation'; targetUserId: string }, { cancelled: true }];
  /** Email invitation: send `inviteId` (accepting joins, declining marks the invite DECLINED). Person invitation: send `groupId`. */
  respondInvitation: [
    { action: 'respondInvitation'; session: string; accept: boolean } & ({ inviteId: string; groupId?: undefined } | { groupId: string; inviteId?: undefined }),
    { groupId?: string; userId?: string; role?: Role; accepted: boolean; inviteId?: string; alreadyMember?: boolean; claimed?: boolean }
  ];
  setRole: [Authed & { action: 'setRole'; targetUserId: string; role: InviteRole }, { userId: string; role: Role }];
  transferAdmin: [Authed & { action: 'transferAdmin'; toUserId: string; pin: string; newPin?: string }, { transferred: true; newAdminUserId: string }];
  setGroupSettings: [Authed & { action: 'setGroupSettings'; managersInvite?: boolean }, GroupInfo];
  renameMember: [Authed & { action: 'renameMember'; name: string; targetUserId?: string }, { userId: string; name: string }];
  setSubAmount: [Authed & { action: 'setSubAmount'; targetUserId: string; amountPaise: number }, { userId: string; amountPaise: number }];
  updateProfile: [{ action: 'updateProfile'; session: string; displayName?: string; avatar?: string; color?: string; prefs?: Prefs }, { account: Account }];
  listBudgets: [Authed & { action: 'listBudgets' }, { category: string; monthlyPaise: number }[]]; saveBudget: [Authed & { action: 'saveBudget'; category: string; monthlyPaise: number }, { category: string; monthlyPaise: number }];
  listBills: [{ action: 'listBills'; session: string }, { bills: Bill[]; payments: BillPayment[] }]; saveBill: [SaveBill, { billId: string }];
  deleteBill: [{ action: 'deleteBill'; session: string; billId: string }, { deleted: true }];
  markBillPaid: [MarkBillPaid, BillAdvance]; skipBill: [{ action: 'skipBill'; session: string; billId: string; dueDate: string }, BillAdvance];
  exportMyData: [{ action: 'exportMyData'; session: string }, ExportData];
}
export type AllActions = Actions & ActionsV8;
