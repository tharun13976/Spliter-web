# Spliter backend API (script v7 · apiVersion 1)

The backend is one Google Apps Script Web App (`backend/Code.gs`) bound to a Google Sheet. Both the Android app and the PWA talk to it the same way. Types for TypeScript: [`api/spliter-api.d.ts`](api/spliter-api.d.ts). Shared test data: [`test-vectors/`](test-vectors/).

## 1. Transport rules (these make it work from a browser)
- `POST <Web App URL ending in /exec>` with header `Content-Type: text/plain;charset=utf-8` and a **JSON string body**. Using `text/plain` keeps it a CORS "simple request", so there is **no preflight** (Apps Script cannot answer `OPTIONS`).
- **No other headers** (no `Authorization`, no `application/json`), **no cookies**. The session token goes in the body.
- `fetch(url, { method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body, redirect: 'follow' })`. Apps Script answers with a redirect to `script.googleusercontent.com`; the browser follows it.
- The deployment must be **Execute as: Me**, **Who has access: Anyone** (not "Anyone with Google account": that returns an HTML sign-in page / 401 and breaks CORS).
- `GET <url>` returns `{ ok:true, data:{ message, version, apiVersion, accounts } }`. Use it to check a pasted URL and the script version before showing a login form (`version >= 7` and `accounts: true` are needed).
- Only trust URLs that look like `https://script.google.com/macros/s/<id>/exec` (warn on anything else: a look-alike backend could collect passwords).
- Latency is 1-3 s per call and every write takes a script-wide lock, so: batch with `home` / `snapshot`, show progress, never poll fast.

## 2. Envelope
Success: `{ "ok": true, "data": ..., "apiVersion": 1, "scriptVersion": 7 }`
Failure: `{ "ok": false, "error": "human sentence", "code": "VALIDATION", "apiVersion": 1, "scriptVersion": 7 }`

Branch on `code`, never on `error` text. Codes:

| code | meaning | client should |
|---|---|---|
| `AUTH_REQUIRED` | no or unknown session | go to sign-in |
| `SESSION_EXPIRED` | session ended/revoked (logout elsewhere, password change, 30 days idle, 180 days max) | sign-in, keep the user's place |
| `BAD_CREDENTIALS` | wrong username/password, current password, or recovery code | show "Wrong username or password" (same text for unknown users) |
| `ACCOUNT_LOCKED` | 5 wrong tries in 15 min | tell the user to wait 15 minutes |
| `ACCOUNT_REQUIRED` | the sheet owner switched off legacy token login | show sign-up/sign-in |
| `USERNAME_TAKEN` | | suggest another |
| `RATE_LIMITED` | too many requests | back off a few minutes |
| `FORBIDDEN` | not admin / not payer / not a member / admin can't leave | explain |
| `GROUP_LOCKED` | admin locked add/edit/delete | explain, hide edit UI |
| `DUPLICATE` | same UPI ID already added, etc. | explain |
| `NOT_FOUND` | invite code, expense, placeholder | |
| `BAD_PIN` | wrong admin PIN | |
| `VALIDATION` | the request was wrong | show `error` |
| `UNKNOWN_ACTION` | script older than the client | "ask the admin to update the script" |
| `ERROR` | anything else | generic message + retry |

## 3. Authentication model
- **Per sheet.** An account (username + password) exists inside one Google Sheet / Web App. The same username on another sheet is a different account.
- **The password never leaves the device.** The client derives a 32-byte proof and sends only that:
  1. `prelogin {username}` → `salt` (32 hex chars = 16 random bytes, per account) and `iterations` (210 000). Unknown usernames get a stable fake salt, so usernames can't be probed.
  2. `proof = hex(PBKDF2-HMAC-SHA256(utf8(NFKC(password)), hexDecode(salt), iterations, 32 bytes))`. The password is **not trimmed**.
  3. `login {username, proof}`.
  - Registering: generate `salt` with a CSPRNG (16 bytes → 32 hex), compute the proof, `register {username, salt, proof}`.
  - Cache the salt after a successful login; it only changes on password change/recovery.
  - Test data: [`test-vectors/kdf.json`](test-vectors/kdf.json).
- The server stores `HMAC-SHA256(pepper, proof)` where `pepper` lives in Script Properties (not in the sheet). The sheet owner and anyone with a copy of the sheet cannot read passwords.
- **The server can't enforce password strength** (it never sees the password). Clients must: ≥ 8 characters, ≤ 128, not equal to the username, not on the common-password list ([`test-vectors/accounts.json`](test-vectors/accounts.json)).
- **Session**: `login`/`register`/`recoverPassword` return `session.token` (64 hex chars). Store it (PWA: IndexedDB/localStorage; Android: Keystore-encrypted). Send it as `"session"` in every call. Sliding 30-day expiry (renewed on use, at most hourly), hard cap 180 days.
- **Group-scoped calls** also send `"groupId"` (the `userId` of the membership is derived on the server). Account-level calls (`home`, `listSessions`, ...) need only `session`.
- **Recovery code**: shown once at sign-up (`XXXX-XXXX-XXXX-XXXX`). Make the user confirm they saved it. `recoverPassword` uses it to set a new password and returns a **new** recovery code.
- Someone who can edit the Google Sheet can also issue a one-time reset code from the sheet menu "Spliter → Reset a password…".
- Legacy members (joined before accounts) use `userId` + `token` instead of `session` until the sheet owner sets `LEGACY_AUTH_CUTOFF` (Script Property, `yyyy-MM-dd`); `legacyDeadline` in replies tells apps when. New clients should not use legacy auth except to call `linkMemberships`.

## 4. Idempotency
Add `"requestId": "<8-64 chars [A-Za-z0-9_-]>"` to every **write** (`addExpense`, `updateExpense`, `deleteExpense`, `recordPayment`, `createGroup`, `joinGroup`). If the same id is sent again within 10 minutes the first reply is returned and nothing runs twice. Generate one id per user action and reuse it on automatic retries.

## 5. Actions
Reads take no lock and run in parallel; writes are serialised.

### Accounts (no session needed)
| action | request | data |
|---|---|---|
| `checkUsername` | `username` | `{valid, available, reason, suggestions[]}` for the live sign-up check |
| `checkInvite` | `inviteCode` | `{groupName, memberCount, placeholders:[{userId,name}]}` - show "You're joining X"; placeholders are name-only members you may claim |
| `prelogin` | `username` | `{salt, iterations, kdf}` |
| `register` | `username, salt, proof, displayName?, deviceLabel?, platform?` | `{account, session, recoveryCode, salt, memberships:[]}` |
| `login` | `username, proof, deviceLabel?, platform?` | `{account, session, salt, memberships[], legacyDeadline}` |
| `recoverPassword` | `username, recoveryCode, newSalt, newProof` | like login + new `recoveryCode`; all other sessions end. `recoveryCode` may also be an admin-issued reset code (see `createResetCode`) |

Username rules: case-insensitive, stored lowercase, 3-24 of `a-z 0-9 . _ -`, first character `a-z 0-9`, not reserved (`admin, administrator, root, spliter, support, system, null, undefined`) ([`test-vectors/usernames.json`](test-vectors/usernames.json)).

### Accounts (session)
`createResetCode {targetUserId}` (admin only): returns `{code, expiresAt, name}`, a single-use 15-minute code the member types into *Forgot password*. Error `RESET_NOT_ALLOWED` when the target is in a group you don't administer, has a personal space, or is yourself. Share it out of band.

`logout`, `logoutAll {keepCurrent?}`, `listSessions`, `revokeSession {sessionId}`, `changePassword {oldProof,newSalt,newProof}` (ends other sessions), `newRecoveryCode {proof}`, `deleteAccount {proof}` (leaves every group, ends sessions, frees the username; refused while you are admin of a group that still has other members), `linkMemberships {links:[{userId,token}]}` (moves legacy members onto the account), `home`.

### Groups and money (session + `groupId`)
| action | notes |
|---|---|
| `home` | **one call** for every group of the account: group info + `spentPaise` (expenses only), `expenseCount`, `activeMembers`, `myBalancePaise`, `userId`, `role` |
| `snapshot` | **one call** for a group screen: `group, me, members, transactions, balances, suggestions` |
| `createGroup` | `groupName, pin, cycleType, settlementDay, adminName?` → `{groupId,userId,inviteCode}` |
| `joinGroup` | `inviteCode, name?, claimUserId?` → `{groupId,userId,inviteCode, alreadyMember?, claimed?}` |
| `getGroup`, `listUsers`, `getTransactions`, `getBalances` | single reads (prefer `snapshot`) |
| `addExpense` / `updateExpense` / `deleteExpense` | see types. Add/edit/delete are blocked for members while locked |
| `recordPayment` | a settle-up `from → to`; allowed while locked; payer, receiver or admin may delete it; cannot be edited |
| `setLock`, `updateSettlement`, `addUser`, `removeUser`, `closeCycle {pin}` | admin only |
| `leaveGroup` | member leaves; admin only if alone |

### v8 additions (script version 8, `apiVersion` still 1; everything is additive)
Full design: [`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md). Roles are `Admin | Manager | Member | Sub`; permissions in [`test-vectors/roles.json`](test-vectors/roles.json). New error codes: `INVITE_INVALID, INVITE_EXPIRED, INVITE_USED, INVITE_REVOKED, NOT_INVITED, SUB_AMOUNT_TOO_HIGH, SUB_NOT_ALLOWED_IN_SPLIT, ADMIN_TRANSFER_REQUIRED, ROLE_INVALID`.

| action | request (+ `session`, `groupId` unless noted) | data / notes |
|---|---|---|
| `checkInvite` (**changed**, no session) | `invite` (8-char one-time code, any case, dash optional; the 6-letter legacy code still works while the admin keeps it on) | `{groupName, role, expiresAt, invitedBy, memberCount, forName, legacy}` (legacy adds `placeholders`) |
| `joinGroup` (**changed**) | `inviteCode` (the one-time code), `name?`; session required for one-time codes | `{groupId, userId, role, alreadyMember?, claimed?}`; the code is consumed. `createGroup` no longer returns a shared code for accounts (`inviteCode: ""`) |
| `createInvite` (Admin, Manager if allowed) | `role: Member\|Manager\|Sub`, `ttlHours: 24\|48\|168`, `claimUserId?`, `note?` | `{inviteId, code: "K7M2-QX9P", expiresAt, role, groupName}`. **The code is returned only here.** |
| `listInvites`, `revokeInvite {inviteId}` | | invites with `status: PENDING\|USED\|EXPIRED\|REVOKED`, never the code |
| `listPeople` (session only, `groupId?`) | | people sharing a group with me: `{accountId, displayName, avatar, color, groupsInCommon[], alreadyIn}` |
| `addPeople {accountIds[], role?}`, `createGroup {invitePeople[], inviteRole?}` | | creates pending invitations: `{invited:[{accountId,userId}], skipped:[{accountId,reason}]}` |
| `respondInvitation {groupId, accept}` (session only), `cancelInvitation {targetUserId}` | | `home.invitations[]` lists mine: `{groupId, groupName, role, invitedBy, invitedAt}` (14 days) |
| `setRole {targetUserId, role: Manager\|Member\|Sub}`, `transferAdmin {toUserId, pin, newPin?}`, `setGroupSettings {managersInvite?, legacyInviteOn?: false}`, `renameMember {name, targetUserId?}` | | Admin only (rename: self or admin). Exactly one Admin per group |
| `setSubAmount {targetUserId, amountPaise}` | | Admin; stored per cycle. `snapshot.settlement = {totalPaise, subTotalPaise, poolPaise}`; each balance has `role` and `fixedPaise`. Maths: [`test-vectors/subshares.json`](test-vectors/subshares.json) |
| `updateProfile {displayName?, avatar?, color?, prefs?}` (session only) | | `prefs` keys: `theme, accent, dynamicColor, consent`. Account now has `avatar, color, prefs` |
| `createGroup {kind: "PERSONAL", groupName}` | | personal space: no PIN/invite, one person; `addExpense` accepts `category`, `entryType: Expense\|Income` (income only here) |
| `listBudgets`, `saveBudget {category, monthlyPaise}` | personal space only | |
| `listBills`, `saveBill`, `deleteBill {billId}`, `markBillPaid`, `skipBill` (session only) | `saveBill`: `name, category, amountPaise, amountVaries, repeat NONE\|DAILY\|WEEKLY\|MONTHLY\|YEARLY, interval, dueDate, remindMinutes (0-1439), remindBeforeDays[], defaultSpace, notes, active` | `markBillPaid {billId, dueDate, amountPaise?, spaceKind: PERSONAL\|GROUP, groupId?, txnId?, paidOn?}` is a no-op (`alreadyHandled`) when `dueDate` is no longer the bill's due date. Due-date rules: [`test-vectors/bills.json`](test-vectors/bills.json) |
| `exportMyData` (session only) | | account, memberships, expenses I paid or created, bills |
| `home` (**extended**) | | adds `invitations[]`, `billsDue`, per-group `kind`, `topPayer`; `activeMembers` excludes sub-members |

Members of any role receive `inviteCode: ""` in `getGroup`/`snapshot`; only the Admin of a group that still has its legacy code gets it. Sub-members are returned in `members`/`balances` with `role: "Sub"` so names resolve in expenses and settle-up suggestions; **clients must not list them** in member pickers, the leaderboard or Home.

### Money and dates on the wire
- Send `amount` in **rupees** with ≤ 2 decimals (`12.5`). Read `amountPaise` (integer) everywhere; never do float maths. `EXACT` split values are paise, `PERCENT` are hundredths of a percent (10000 = 100 %), `SHARES` are whole weights.
- Dates are plain `yyyy-MM-dd` strings (no time zone). `cycleStart` too.
- Balances: `balancePaise > 0` means the group owes the person. Payments count in balances but not in spending totals.
- Rounding rules and expected results: [`test-vectors/splits.json`](test-vectors/splits.json), [`test-vectors/balances.json`](test-vectors/balances.json).

## 6. Versions and compatibility
- `scriptVersion` (7) grows with every backend release; `apiVersion` (1) changes only when old clients could misread a reply. Unknown fields must be ignored.
- Feature gates in the apps: edit/delete ≥ 4, lock and payer rule ≥ 5, uneven splits/payments/leave ≥ 6, **accounts, `home`, `snapshot`, error codes, idempotency ≥ 7**.
- An old script answers `UNKNOWN_ACTION` for new actions: show update-script steps.

## 7. Quotas and limits (Google Apps Script)
Daily execution time and simultaneous-execution limits apply and differ for consumer and Workspace accounts. Keep calls few (`home` instead of N × 3 calls), cache the last snapshot for offline reading, and avoid auto-refresh loops. A sheet holds ~10 million cells; very large groups should close cycles regularly.

## 8. Try it
`docs/pwa/spike.html` is a one-page cross-origin test (check URL → register → login → home → logout). Open it from any static host (or `file://` in Chrome) and on a real iPhone in Safari before building the UI.
