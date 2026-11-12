/**
 * Spliter backend API (script v7, apiVersion 1). Copy this file into the PWA.
 * Every call is `POST <WebApp /exec URL>` with `Content-Type: text/plain;charset=utf-8` and a JSON body: { action, ...params }.
 * No other headers, no cookies. See docs/API.md for rules, errors and examples.
 */

/* ---------- envelope ---------- */
export type ErrorCode =
  | 'AUTH_REQUIRED'      // no/unknown session
  | 'SESSION_EXPIRED'    // session ended or was revoked: sign in again
  | 'BAD_CREDENTIALS'    // wrong username/password (or recovery code)
  | 'ACCOUNT_LOCKED'     // 5 wrong tries: wait 15 minutes
  | 'ACCOUNT_REQUIRED'   // legacy token login has been switched off for this sheet
  | 'USERNAME_TAKEN'
  | 'RATE_LIMITED'
  | 'FORBIDDEN'          // not allowed (not admin / not the payer / not a member)
  | 'GROUP_LOCKED'       // the admin locked adding, editing and deleting
  | 'DUPLICATE'          // e.g. the same UPI transaction ID was already added
  | 'NOT_FOUND'
  | 'BAD_PIN'            // wrong admin PIN for closeCycle
  | 'VALIDATION'         // the request was wrong; `error` is a human sentence
  | 'RESET_NOT_ALLOWED'  // createResetCode refused: not your member to reset
  | 'UNKNOWN_ACTION'     // the script is older than this client expects
  | 'ERROR';             // anything else

export interface Ok<T> { ok: true; data: T; apiVersion: number; scriptVersion: number }
export interface Fail { ok: false; error: string; code: ErrorCode; apiVersion: number; scriptVersion: number }
export type Reply<T> = Ok<T> | Fail;

/** GET <url> */
export interface Ping { message: string; version: number; apiVersion: number; accounts: boolean }

/* ---------- common request fields ---------- */
/** Sent on every authenticated call. `groupId` is required for anything that works inside a group. */
export interface Authed { session: string; groupId?: string }
/** Optional on every write: a retried request with the same id returns the first answer instead of running twice (10 minutes). 8-64 chars [A-Za-z0-9_-]. */
export interface Idempotent { requestId?: string }

/* ---------- accounts ---------- */
export type Role = 'Admin' | 'Manager' | 'Member' | 'Sub';
export interface Prefs { theme?: 'system' | 'light' | 'dark'; accent?: 'indigo' | 'teal' | 'rose' | 'amber' | 'green' | 'slate'; dynamicColor?: boolean; consent?: { policyVersion: string; acceptedAt: string; optional: Record<string, boolean> } }
export interface Account { accountId: string; username: string; displayName: string; avatar?: string; color?: string; prefs?: Prefs }
export interface SessionInfo { sessionId: string; token: string; expiresAt: string /* ISO */ }
export interface MembershipRef { userId: string; groupId: string; groupName: string; role: Role; isAdmin: boolean; kind?: 'GROUP' | 'PERSONAL'; inviteCode: string }
export interface LoginResult { account: Account; session: SessionInfo; salt: string; memberships: MembershipRef[]; legacyDeadline: string }
export interface RegisterResult { account: Account; session: SessionInfo; recoveryCode: string; salt: string; memberships: [] }

export interface CheckUsername { action: 'checkUsername'; username: string }
export interface CheckUsernameResult { valid: boolean; available: boolean; reason: string; suggestions: string[] }
export interface CheckInvite { action: 'checkInvite'; invite?: string; inviteCode?: string }
export interface CheckInviteResult { groupName: string; memberCount: number; legacy: boolean; role: Role; expiresAt?: string; invitedBy?: string; forName?: string; placeholders?: { userId: string; name: string }[] }
export interface Prelogin { action: 'prelogin'; username: string }
export interface PreloginResult { salt: string /* 32 hex */; iterations: number; kdf: 'PBKDF2-SHA256' }

/** proof = hex(PBKDF2-HMAC-SHA256(utf8(NFKC(password)), hexDecode(salt), iterations, 32 bytes)). The password itself is never sent. */
export interface Register { action: 'register'; username: string; displayName?: string; salt: string /* 32 hex, random */; proof: string /* 64 hex */; deviceLabel?: string; platform?: 'ANDROID' | 'WEB' }
export interface Login { action: 'login'; username: string; proof: string; deviceLabel?: string; platform?: 'ANDROID' | 'WEB' }
export interface Logout { action: 'logout'; session: string }
export interface LogoutAll { action: 'logoutAll'; session: string; keepCurrent?: boolean }
export interface ListSessions { action: 'listSessions'; session: string }
export interface SessionRow { sessionId: string; device: string; platform: string; createdAt: string; lastUsedAt: string; current: boolean }
export interface RevokeSession { action: 'revokeSession'; session: string; sessionId: string }
export interface ChangePassword { action: 'changePassword'; session: string; oldProof: string; newSalt: string; newProof: string }
export interface CreateResetCode { action: 'createResetCode'; targetUserId: string }
export interface RecoverPassword { action: 'recoverPassword'; username: string; recoveryCode: string; newSalt: string; newProof: string; deviceLabel?: string; platform?: 'ANDROID' | 'WEB' }
export interface RecoverResult { account: Account; session: SessionInfo; recoveryCode: string; salt: string; memberships: MembershipRef[] }
export interface NewRecoveryCode { action: 'newRecoveryCode'; session: string; proof: string }
export interface DeleteAccount { action: 'deleteAccount'; session: string; proof: string }
export interface LinkMemberships { action: 'linkMemberships'; session: string; links: { userId: string; token: string }[] }
export interface LinkResult { linked: string[]; failed: string[]; memberships: MembershipRef[] }

/* ---------- groups ---------- */
export interface GroupInfo {
  groupId: string; name: string; inviteCode: string; cycleType: 'MONTHLY' | 'TRIP'; settlementDay: number | null;
  cycleStart: string /* yyyy-MM-dd */; cycleNo: number; isAdmin: boolean; scriptVersion: number; locked: boolean; legacyDeadline: string;
  role?: Role; kind?: 'GROUP' | 'PERSONAL'; managersInvite?: boolean; legacyInviteOn?: boolean; canInvite?: boolean;
}
export interface HomeGroup extends GroupInfo {
  userId: string; role: Role;
  topPayer?: { userId: string; name: string; paidPaise: number } | null;
  spentPaise: number;       // expenses only, payments excluded
  expenseCount: number; activeMembers: number;
  myBalancePaise: number;   // + you get, - you owe
}
export interface Home { action: 'home'; session: string }
export interface Invitation { groupId: string; groupName: string; role: Role; invitedBy: string; invitedAt: string }
export interface HomeResult { account: Account; legacyDeadline: string; groups: HomeGroup[]; invitations?: Invitation[]; billsDue?: number }

export interface CreateGroup extends Idempotent { action: 'createGroup'; session: string; groupName: string; pin: string /* 4-8 digits */; cycleType?: 'MONTHLY' | 'TRIP'; settlementDay?: number; adminName?: string }
export interface JoinGroup extends Idempotent { action: 'joinGroup'; session: string; inviteCode: string; name?: string; claimUserId?: string }
export interface GroupRef { groupId: string; userId: string; inviteCode?: string; role?: Role; kind?: 'GROUP' | 'PERSONAL'; invited?: InviteResult; alreadyMember?: boolean; claimed?: boolean }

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
  checkUsername: [CheckUsername, CheckUsernameResult]; checkInvite: [CheckInvite, CheckInviteResult]; prelogin: [Prelogin, PreloginResult];
  register: [Register, RegisterResult]; login: [Login, LoginResult]; logout: [Logout, { loggedOut: true }]; logoutAll: [LogoutAll, { loggedOut: true }];
  listSessions: [ListSessions, SessionRow[]]; revokeSession: [RevokeSession, { revoked: true }];
  changePassword: [ChangePassword, { changed: true; salt: string }]; recoverPassword: [RecoverPassword, RecoverResult]; createResetCode: [CreateResetCode, { code: string; expiresAt: string; name: string }];
  newRecoveryCode: [NewRecoveryCode, { recoveryCode: string }]; deleteAccount: [DeleteAccount, { deleted: true; groupsLeft: number }];
  linkMemberships: [LinkMemberships, LinkResult];
  home: [Home, HomeResult]; snapshot: [Authed & { action: 'snapshot' }, Snapshot];
  getGroup: [Authed & { action: 'getGroup' }, GroupInfo]; listUsers: [Authed & { action: 'listUsers' }, Member[]];
  getTransactions: [Authed & { action: 'getTransactions'; paidBy?: string }, Txn[]]; getBalances: [Authed & { action: 'getBalances' }, BalanceRow[]];
  createGroup: [CreateGroup, GroupRef]; joinGroup: [JoinGroup, GroupRef];
  addExpense: [AddExpense, { transactionId: string }]; updateExpense: [UpdateExpense, { transactionId: string }];
  deleteExpense: [DeleteExpense, { deleted: string }]; recordPayment: [RecordPayment, { transactionId: string }];
  setLock: [SetLock, GroupInfo]; updateSettlement: [UpdateSettlement, GroupInfo]; addUser: [AddUser, { userId: string }];
  removeUser: [RemoveUser, true]; leaveGroup: [LeaveGroup, { left: true }]; closeCycle: [CloseCycle, { archived: number; nextCycleNo: number }];
}

/* ---------- v8: invites, people, roles, sub-members, profile, personal space, bills ---------- */
export interface CreateInvite extends Authed { action: 'createInvite'; role?: 'Member' | 'Manager' | 'Sub'; ttlHours?: 24 | 48 | 168; claimUserId?: string; note?: string }
export interface InviteCreated { inviteId: string; code: string /* K7M2-QX9P, shown once */; expiresAt: string; role: Role; groupName: string }
export interface InviteRow { inviteId: string; role: Role; note: string; status: 'PENDING' | 'USED' | 'EXPIRED' | 'REVOKED'; forName: string; createdBy: string; createdAt: string; expiresAt: string; usedBy: string; usedAt: string }
export interface Person { accountId: string; displayName: string; avatar: string; color: string; groupsInCommon: string[]; alreadyIn: boolean }
export interface InviteResult { invited: { accountId: string; userId: string }[]; skipped: { accountId: string; reason: 'NOT_KNOWN' | 'ALREADY_MEMBER' | 'ALREADY_INVITED' | 'RECENTLY_DECLINED' }[] }
export interface Settlement { totalPaise: number; subTotalPaise: number; poolPaise: number }
export type BillRepeat = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export interface Bill { billId: string; name: string; category: string; amountPaise: number; amountVaries: boolean; repeat: BillRepeat; interval: number; dueDate: string; remindTime: string /* HH:mm */; remindBeforeDays: number[]; defaultSpace: string; notes: string; active: boolean }
export interface SaveBill { action: 'saveBill'; session: string; billId?: string; name: string; category?: string; amountPaise?: number; amountVaries?: boolean; repeat?: BillRepeat; interval?: number; dueDate: string; remindMinutes?: number; remindBeforeDays?: number[]; defaultSpace?: string; notes?: string; active?: boolean }
export interface BillPayment { paymentId: string; billId: string; dueDate: string; paidAt: string; amountPaise: number; status: 'PAID' | 'SKIPPED'; spaceKind: string; spaceGroupId: string; txnId: string }
export interface MarkBillPaid { action: 'markBillPaid'; session: string; billId: string; dueDate: string; amountPaise?: number; spaceKind?: 'PERSONAL' | 'GROUP'; groupId?: string; txnId?: string; paidOn?: string }
export interface BillAdvance { nextDue?: string; completed?: boolean; txnId?: string; alreadyHandled?: boolean }

export interface ActionsV8 {
  createInvite: [CreateInvite, InviteCreated]; listInvites: [Authed & { action: 'listInvites' }, InviteRow[]]; revokeInvite: [Authed & { action: 'revokeInvite'; inviteId: string }, { revoked: true }];
  listPeople: [{ action: 'listPeople'; session: string; groupId?: string }, Person[]];
  addPeople: [Authed & { action: 'addPeople'; accountIds: string[]; role?: 'Member' | 'Manager' | 'Sub' }, InviteResult];
  cancelInvitation: [Authed & { action: 'cancelInvitation'; targetUserId: string }, { cancelled: true }];
  respondInvitation: [{ action: 'respondInvitation'; session: string; groupId: string; accept: boolean }, { groupId: string; userId: string; role: Role; accepted: boolean }];
  setRole: [Authed & { action: 'setRole'; targetUserId: string; role: 'Manager' | 'Member' | 'Sub' }, { userId: string; role: Role }];
  transferAdmin: [Authed & { action: 'transferAdmin'; toUserId: string; pin: string; newPin?: string }, { transferred: true; newAdminUserId: string }];
  setGroupSettings: [Authed & { action: 'setGroupSettings'; managersInvite?: boolean; legacyInviteOn?: false }, GroupInfo];
  renameMember: [Authed & { action: 'renameMember'; name: string; targetUserId?: string }, { userId: string; name: string }];
  setSubAmount: [Authed & { action: 'setSubAmount'; targetUserId: string; amountPaise: number }, { userId: string; amountPaise: number }];
  updateProfile: [{ action: 'updateProfile'; session: string; displayName?: string; avatar?: string; color?: string; prefs?: Prefs }, { account: Account }];
  listBudgets: [Authed & { action: 'listBudgets' }, { category: string; monthlyPaise: number }[]]; saveBudget: [Authed & { action: 'saveBudget'; category: string; monthlyPaise: number }, { category: string; monthlyPaise: number }];
  listBills: [{ action: 'listBills'; session: string }, { bills: Bill[]; payments: BillPayment[] }]; saveBill: [SaveBill, { billId: string }];
  deleteBill: [{ action: 'deleteBill'; session: string; billId: string }, { deleted: true }];
  markBillPaid: [MarkBillPaid, BillAdvance]; skipBill: [{ action: 'skipBill'; session: string; billId: string; dueDate: string }, BillAdvance];
  exportMyData: [{ action: 'exportMyData'; session: string }, unknown];
}
export type AllActions = Actions & ActionsV8;
