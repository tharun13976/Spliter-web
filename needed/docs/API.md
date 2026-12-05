# Spliter backend API (script v9 · apiVersion 1)

The backend is one Google Apps Script Web App (`backend/Code.gs`) bound to a Google Sheet. The Android app and the PWA talk to it the same way. Types for TypeScript: [`api/spliter-api.d.ts`](api/spliter-api.d.ts). Reference client: [`pwa/spliterClient.ts`](pwa/spliterClient.ts). Shared test data: [`test-vectors/`](test-vectors/).

An account is a **verified email address**. There are no usernames, no recovery codes, no admin-made reset codes and no shared group invite codes. Forgot password = a code emailed to the account.

## 1. Transport rules (these make it work from a browser)
- `POST <Web App URL ending in /exec>` with header `Content-Type: text/plain;charset=utf-8` and a **JSON string body** `{ "action": "...", ... }`. `text/plain` keeps it a CORS "simple request", so there is **no preflight** (Apps Script cannot answer `OPTIONS`).
- **No other headers** (no `Authorization`, no `application/json`), **no cookies**. The session token goes in the body (`"session"`).
- `fetch(url, { method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body, redirect: 'follow' })`. Apps Script answers with a redirect to `script.googleusercontent.com`; the browser follows it.
- The deployment must be **Execute as: Me**, **Who has access: Anyone** (not "Anyone with Google account": that returns an HTML sign-in page and breaks CORS).
- `GET <url>` returns `{ ok:true, data:{ message, version: 9, apiVersion: 1, accounts: true, identity: "email", mode } }`. Check it before showing a sign-in form: you need `accounts && identity === 'email' && version >= 9`. `mode` is `""` (undecided), `"SHARED"` or `"PERSONAL"` (section 6).
- Only trust URLs that look like `https://script.google.com/macros/s/<id>/exec` (or the Workspace form `.../macros/a/<domain>/s/<id>/exec`). A look-alike backend could collect passwords.
- Latency is 1-3 s per call and every write takes a script-wide lock: batch with `home` / `snapshot`, show progress, never poll fast.

## 2. Envelope
Success: `{ "ok": true, "data": ..., "apiVersion": 1, "scriptVersion": 9 }`
Failure: `{ "ok": false, "error": "human sentence", "code": "BAD_CODE", "apiVersion": 1, "scriptVersion": 9 }`

Branch on `code`, never on `error` text. All codes are in section 8.

**Idempotency.** Add `"requestId": "<8-64 chars [A-Za-z0-9_-]>"` to every write (`addExpense`, `updateExpense`, `deleteExpense`, `recordPayment`, `createGroup`, `joinGroup`). The same id within 10 minutes returns the first reply and nothing runs twice. One id per user action; reuse it on automatic retries. Do **not** blindly retry `sendEmailCode`, `verifyEmailCode` or `register`: a code or ticket is spent by the first attempt.

## 3. Identity, passwords and sessions
- **Per sheet.** An account exists inside one Google Sheet / Web App. The same email on another sheet is a different account.
- **Email rules** ([`test-vectors/emails.json`](test-vectors/emails.json)): trimmed and lower-cased; ≤ 254 characters; letters, digits and `. _ % + -` before the `@`. The **email key** decides identity: for `gmail.com` / `googlemail.com` dots and `+tags` are ignored and the domain is `gmail.com` (`a.s.h.a+x@googlemail.com` = `asha@gmail.com`); other domains keep dots and tags.
- **The password never leaves the device.** The client derives a 32-byte proof and sends only that:
  1. `identify {email}` → `salt` (32 hex chars = 16 random bytes, per account) and `iterations` (210 000). Unknown emails get a stable fake salt, so `salt` does not reveal whether an account exists (`exists` does; that is needed to choose sign-up or sign-in).
  2. `proof = hex(PBKDF2-HMAC-SHA256(utf8(NFKC(password)), hexDecode(salt), iterations, 32 bytes))`. The password is **not trimmed**.
  3. `login {email, proof}`. For a new account the client generates the salt with a CSPRNG and sends `register {ticket, salt, proof}`.
  - Cache the salt after a login; it only changes on password change / reset. If a login with the cached salt fails, call `identify` and retry once when the salt differs.
  - Test data: [`test-vectors/kdf.json`](test-vectors/kdf.json).
- **The server can't enforce password strength** (it never sees the password). Clients must: 8-128 characters, not equal to the email address or its local part (before `@`, case-insensitive), not on the common-password list ([`test-vectors/accounts.json`](test-vectors/accounts.json), [`pwa/rules.ts`](pwa/rules.ts)).
- **Session.** `register` / `login` / `recoverPassword` return `session.token` (64 hex). Store it (PWA: IndexedDB/localStorage; Android: Keystore-encrypted) and send it as `"session"` in every call. Sliding 30-day expiry (renewed on use, written at most hourly), hard cap 180 days. `changePassword` and `recoverPassword` end the other sessions.
- **Group-scoped calls** also send `"groupId"` (the server finds your membership from it). Account-level calls (`home`, `listSessions`, `listBills`, ...) need only `session`. Section 7 marks which is which.

## 4. Flows

### 4.1 Sign up (new email)
1. `identify {email}` → `exists:false` (if `true`, show sign-in).
2. `sendEmailCode {email, purpose:"signup"}` → `{sent:true, expiresInMinutes:10}`. If the email already has an account: `{sent:false, exists:true}` (show sign-in).
3. The person types the 6-digit code. `verifyEmailCode {email, purpose:"signup", code}` → `{ticket, email, expiresInMinutes:15}`. Wrong code → `BAD_CODE` (the message says how many tries are left); the 5th wrong try or 10 minutes → `CODE_EXPIRED`: ask for a new code.
4. Client chooses a password, makes a salt and proof, then `register {ticket, salt, proof, displayName?, deviceLabel?, platform?, invite?}` → signed in. The ticket works once.

```json
{ "action": "sendEmailCode", "email": "asha@gmail.com", "purpose": "signup" }
{ "action": "verifyEmailCode", "email": "asha@gmail.com", "purpose": "signup", "code": "482913" }
{ "ok": true, "data": { "ticket": "9f2c…(64 hex)", "email": "asha@gmail.com", "expiresInMinutes": 15 } }
{ "action": "register", "ticket": "9f2c…", "salt": "000102030405060708090a0b0c0d0e0f", "proof": "18465c…(64 hex)", "displayName": "Asha", "deviceLabel": "Chrome on Mac", "platform": "WEB" }
{ "ok": true, "data": {
    "account": { "accountId": "A3f9…", "email": "asha@gmail.com", "displayName": "Asha", "avatar": "", "color": "", "prefs": {} },
    "session": { "sessionId": "S…", "token": "…(64 hex)", "expiresAt": "2026-12-06T05:30:00.000Z" },
    "salt": "000102…0f", "memberships": [] } }
```


`displayName` defaults to the part of the email before `@`.

### 4.2 Sign in
1. `identify {email}` → `exists:true`, `salt`, `iterations` (skip when you have the cached salt).
2. `login {email, proof, deviceLabel?, platform?, invite?}` → same shape as `register`, with `memberships[]`.
3. Wrong password → `BAD_CREDENTIALS` (same answer for unknown emails). The 5th wrong password in 15 minutes → `ACCOUNT_LOCKED` for 15 minutes. A successful login clears the counter.

### 4.3 Forgot password
1. `sendEmailCode {email, purpose:"reset"}` → always `{sent:true, expiresInMinutes:10}` for a well-formed email. For an unknown email nothing is sent and the answer is identical.
2. `verifyEmailCode {email, purpose:"reset", code}` → `{ticket,…}`.
3. New salt + proof, then `recoverPassword {ticket, newSalt, newProof, deviceLabel?, platform?}` → signed in (same shape as `login`). **Every other session ends** and a lockout is cleared.

A `reset` code or ticket cannot be used for sign-up and the other way round (`CODE_EXPIRED` / `TICKET_INVALID`).

### 4.4 Joining with an invite while signing in
`register`, `login` accept `invite: "K7M2-QX9P"`. The sign-in always succeeds on its own; the reply then has either `joined: {groupId, userId, role, alreadyMember?, claimed?}` or `inviteError: {code, message}` (for example `INVITE_WRONG_ACCOUNT`). Show the error but keep the person signed in.

### 4.5 Changing the password / deleting the account
`changePassword {oldProof, newSalt, newProof}` (wrong current password counts toward the lockout). `deleteAccount {proof}` leaves every group, ends all sessions and frees the email; refused (`FORBIDDEN`) while you are admin of a group that still has other members. Personal-ledger data and bills are deleted; in shared groups the expenses stay under your name so balances remain right.

## 5. Invites (by email)
An invitation is **bound to one email address**, works **once** and for **7 days**. Only the account whose verified email matches can use it, so a forwarded email is useless.

- `inviteByEmail {groupId, emails[≤10], role?: Member|Manager|Sub, claimUserId?}` (admin; managers too when the group allows `managersInvite`, but only the admin may invite Manager/Sub) → `{results:[{email, status, inviteId?, code?, token?, link?, expiresAt?, accountExists?}], role, groupName}`. `status`:
  - `SENT`: the email went out. `code` is `K7M2-QX9P`, `token` is `SPL1-…` (carries the backend address, see [`pwa/invite.ts`](pwa/invite.ts)), `link` is `https://<app>/join#<token>` when the sheet owner set an app address (otherwise `""`).
  - `EMAIL_FAILED`: the invite exists but the email could not be sent (quota or permission). Hand `code`/`token` over yourself.
  - `ALREADY_MEMBER`, `INVALID` (not an email), `LIMIT` (30 invitation emails per group per day used up). These have no `inviteId`.
  - Open invites for the same address are replaced (the old code stops working). Duplicates in one call are folded. `claimUserId` makes the person take over an existing name-only member (exactly one email).
- The code is stored only as a keyed hash; it is returned **only** by `inviteByEmail` and `resendInvite`.
- `resendInvite {groupId, inviteId}` → new code and a new email (the old code dies). At most **5 sends** per invite (`RATE_LIMITED`), also works on an expired invite.
- `listInvites {groupId}` → `[{inviteId, email, role, status: PENDING|USED|EXPIRED|REVOKED|DECLINED, forName, createdBy, createdAt, expiresAt, sentCount, usedBy, usedAt}]`. `revokeInvite {groupId, inviteId}` for a `PENDING` one.
- `checkInvite {invite}` (no session) → `{groupName, role, expiresAt, invitedBy, memberCount, forName, email, hasAccount}`: show "Asha invited you to Goa trip" and pre-fill `email`; `hasAccount` tells whether to show sign-in or sign-up. 20 wrong codes in 10 minutes pause invite checks for 5 minutes for the whole sheet (`RATE_LIMITED`).
- `joinGroup {invite, name?}` (session) → `{groupId, userId, role, alreadyMember?, claimed?}`. Another account → `INVITE_WRONG_ACCOUNT`; the message contains the invited address masked (`b***@e***.org`) so the person knows which account to sign in with. Opening a used link again after joining is harmless (`alreadyMember`).
- An invitation to an existing account also appears in `home.invitations[]` with `kind:"email"`, `inviteId` and `expiresAt`; answer with `respondInvitation {inviteId, accept}` (accept joins; decline marks it `DECLINED` and the sender sees that).
- People you already share a group with can be added without email: `listPeople`, `addPeople {accountIds[], role?}` or `createGroup {invitePeople}` create pending **person** invitations (`kind:"person"` on Home, 14 days, a declined person is not asked again for 7 days); answer with `respondInvitation {groupId, accept}`; `cancelInvitation {targetUserId}` for the sender.

## 6. Sheet modes
One sheet is either **SHARED** (groups with several people) or **PERSONAL** (one person's own ledger), never both. The first `createGroup` decides (`kind:"PERSONAL"` → PERSONAL, anything else → SHARED) and `GET` shows it as `mode`.
- `WRONG_SHEET_MODE`: a shared sheet asked for a personal ledger or the reverse, or other people already have accounts on the sheet a personal ledger was asked for. Use a separate sheet.
- `PERSONAL_SHEET_TAKEN`: `register` on a personal sheet that already has its owner.
- A personal ledger has one member, no PIN, no invites (`inviteByEmail` etc. answer `VALIDATION`), budgets and `entryType: Income`.

## 7. Actions
Reads take no lock and run in parallel; writes are serialised. "S" = needs `session`; "G" = also `groupId`.

### Accounts
| action | needs | request | data |
|---|---|---|---|
| `identify` | – | `email` | `{exists, email, salt, iterations, kdf}` |
| `sendEmailCode` | – | `email, purpose: signup\|reset` | `{sent, expiresInMinutes}` or `{sent:false, exists:true}` |
| `verifyEmailCode` | – | `email, purpose, code` | `{ticket, email, expiresInMinutes}` |
| `register` | – | `ticket, salt, proof, displayName?, deviceLabel?, platform?, invite?` | `{account, session, salt, memberships[], joined?, inviteError?}` |
| `login` | – | `email, proof, deviceLabel?, platform?, invite?` | same |
| `recoverPassword` | – | `ticket, newSalt, newProof, deviceLabel?, platform?` | same |
| `checkInvite` | – | `invite` | `{groupName, role, expiresAt, invitedBy, memberCount, forName, email, hasAccount}` |
| `logout`, `logoutAll {keepCurrent?}` | S | | `{loggedOut:true}` |
| `listSessions` | S | | `[{sessionId, device, platform, createdAt, lastUsedAt, current}]` |
| `revokeSession` | S | `sessionId` | `{revoked:true}` |
| `changePassword` | S | `oldProof, newSalt, newProof` | `{changed:true, salt}` |
| `deleteAccount` | S | `proof` | `{deleted:true, groupsLeft}` |
| `updateProfile` | S | `displayName?, avatar?, color?, prefs?` | `{account}`; `prefs` keys: `theme, accent, dynamicColor, consent` |
| `home` | S | | `{account, invitations[], billsDue, groups[]}`: per group `spentPaise` (expenses only), `expenseCount`, `activeMembers`, `myBalancePaise`, `topPayer`, `userId`, `role`, `kind` |
| `exportMyData` | S | | `{exportedAt, account{email,…}, memberships, expenses, bills}` |

### Groups and money
| action | needs | notes |
|---|---|---|
| `createGroup` | S | `groupName, pin (4-8 digits), cycleType, settlementDay, adminName?, kind?:"PERSONAL", invitePeople?[], inviteEmails?[], inviteRole?` → `{groupId, userId, kind, invited?, emailInvites?}` (`emailInvites` has the `inviteByEmail` shape). The pin is not needed for PERSONAL. |
| `joinGroup` | S | `invite, name?` → section 5 |
| `snapshot` | G | **one call** for a group screen: `group, me, members, transactions, balances, suggestions, settlement, subAmounts, categories` |
| `getGroup`, `listUsers`, `getTransactions`, `getBalances` | G | single reads (prefer `snapshot`). `getGroup`/`snapshot.group` have no invite code; `canInvite` says whether to show invite UI |
| `addExpense`, `updateExpense`, `deleteExpense` | G | see types; blocked for members while the group is locked |
| `recordPayment` | G | a settle-up `from → to`; allowed while locked; payer, receiver or admin may delete it; cannot be edited |
| `setLock`, `updateSettlement`, `addUser`, `removeUser`, `closeCycle {pin}` | G | admin only (`addUser` creates a name-only member that an invite can claim) |
| `leaveGroup` | G | admin only when alone (`ADMIN_TRANSFER_REQUIRED` otherwise) |
| `setRole {targetUserId, role}`, `transferAdmin {toUserId, pin, newPin?}`, `setGroupSettings {managersInvite?}`, `renameMember {name, targetUserId?}` | G | admin (rename: self or admin). Exactly one Admin per group. Roles: `Admin\|Manager\|Member\|Sub` ([`test-vectors/roles.json`](test-vectors/roles.json)) |
| `setSubAmount {targetUserId, amountPaise}` | G | admin; per cycle. Maths: [`test-vectors/subshares.json`](test-vectors/subshares.json). Clients must not list sub-members in pickers |
| `inviteByEmail`, `resendInvite`, `listInvites`, `revokeInvite` | G | section 5 |
| `listPeople {groupId?}`, `addPeople`, `cancelInvitation`, `respondInvitation` | S (`addPeople`, `cancelInvitation`: G) | section 5 |
| `listBudgets`, `saveBudget {category, monthlyPaise}` | G | personal ledger only (`saveBudget`) |
| `listBills`, `saveBill`, `deleteBill {billId}`, `markBillPaid`, `skipBill` | S | bills belong to the account; due-date rules: [`test-vectors/bills.json`](test-vectors/bills.json) |

### Money and dates on the wire
- Send `amount` in **rupees** with ≤ 2 decimals. Read `amountPaise` (integer); never do float maths. `EXACT` split values are paise, `PERCENT` hundredths of a percent (10000 = 100 %), `SHARES` whole weights.
- Dates are plain `yyyy-MM-dd` strings. `balancePaise > 0` means the group owes the person. Payments count in balances but not in spending totals.
- Expected results: [`test-vectors/splits.json`](test-vectors/splits.json), [`test-vectors/balances.json`](test-vectors/balances.json).

## 8. Error codes
| code | when | client should |
|---|---|---|
| `AUTH_REQUIRED` | no or unknown session | go to sign-in |
| `SESSION_EXPIRED` | session ended or revoked (logout elsewhere, password change/reset, 30 days idle, 180 days max) | sign in again, keep the user's place |
| `BAD_CREDENTIALS` | wrong email/password (same answer for unknown emails), wrong current password | "Wrong email or password" |
| `ACCOUNT_LOCKED` | 5 wrong passwords in 15 minutes | wait 15 minutes, or use forgot password |
| `BAD_CODE` | the 6-digit code is wrong | let them retype; `error` says how many tries remain |
| `CODE_EXPIRED` | no live code for that email and purpose: older than 10 minutes, already used, or 5 wrong tries | send a new code |
| `TICKET_INVALID` | ticket spent, older than 15 minutes, unknown, or made for the other purpose | verify the email again |
| `EMAIL_TAKEN` | `register` for an email that got an account meanwhile | go to sign-in |
| `EMAIL_FAILED` | the script could not send the email (the sheet owner must authorise sending: sheet menu *Spliter → Send me a test email*) | tell the owner |
| `EMAIL_LIMIT` | the sheet owner's daily Google mail quota is used up | try tomorrow |
| `RATE_LIMITED` | code asked again within 30 s, more than 6 codes per hour for one email, too many requests, wrong invite codes, invite sent 5 times, 30 invitation emails per group per day | back off |
| `INVITE_INVALID` | unknown code (or the person it was made for left) | check the code |
| `INVITE_EXPIRED` | older than 7 days | ask for a new one (admin: `resendInvite`) |
| `INVITE_USED` | already redeemed | |
| `INVITE_REVOKED` | cancelled by the admin, or declined | |
| `INVITE_WRONG_ACCOUNT` | signed in as another email; `error` shows the right one masked | sign in with that email |
| `NOT_INVITED` | `respondInvitation` for an invitation that isn't yours | |
| `WRONG_SHEET_MODE`, `PERSONAL_SHEET_TAKEN` | section 6 | use a separate sheet |
| `FORBIDDEN` | not admin / not the payer / not a member | explain |
| `GROUP_LOCKED` | admin locked add/edit/delete | hide edit UI |
| `DUPLICATE` | same UPI transaction ID already added | |
| `NOT_FOUND` | expense, member, invite, session, bill | |
| `BAD_PIN` | wrong admin PIN | |
| `ROLE_INVALID`, `SUB_AMOUNT_TOO_HIGH`, `SUB_NOT_ALLOWED_IN_SPLIT`, `ADMIN_TRANSFER_REQUIRED` | role and sub-member rules | explain |
| `VALIDATION` | the request was wrong (bad email, missing field, …) | show `error` |
| `UNKNOWN_ACTION` | script older than the client | "ask the sheet owner to update the script" |
| `ERROR` | anything else | generic message + retry |

## 9. Limits
| what | limit |
|---|---|
| email code | 6 digits, valid 10 minutes, 5 wrong tries, new code at most every 30 s and 6 per hour per email |
| verify ticket | single use, 15 minutes |
| wrong passwords | 5 in 15 minutes locks that email for 15 minutes (`login`; `changePassword` and `deleteAccount` count separately per account) |
| invite | one email, one use, 7 days; resend at most 5 times; 10 emails per `inviteByEmail`; 30 invitation emails per group per day; 50 open invites per group |
| wrong invite codes | 20 per 10 minutes for the whole sheet pause checks for 5 minutes |
| sessions | 30 days sliding, 180 days maximum |
| Google quota | emails are sent from the sheet owner's account (MailApp daily quota); executions and simultaneous runs are limited and differ for consumer and Workspace accounts |

## 10. Security notes
- **Passwords never leave the device.** Only the PBKDF2 proof is sent (210 000 iterations, per-account random salt). The server stores `HMAC-SHA256(pepper, proof)`, where the `pepper` lives in Script Properties and **not** in the sheet, so a copy of the sheet alone cannot be used to attack passwords.
- **Only keyed hashes are stored:** password verifiers, session tokens, invite codes. Email codes and tickets live only in the script cache (short-lived) and are stored as hashes there too. Nothing can be read back from the sheet.
- The sheet **does** hold email addresses, names and expenses in plain text; anyone with edit access to the sheet can read them. Treat sheet access as admin access.
- A code proves the mailbox; a ticket proves the code was checked; neither is a login. A forgotten password is recovered only through the mailbox.
- Unknown emails get the same answers as known ones for `login`, `identify` (salt) and `sendEmailCode` with purpose `reset`, so these calls cannot be used to probe. `identify.exists` and `sendEmailCode` with purpose `signup` do tell whether an address has an account: that is needed to choose the right screen.
- Invites are useless without the matching verified email, so a forwarded or leaked invite email cannot be used by someone else. `INVITE_WRONG_ACCOUNT` only shows a masked address.
- Keep the session token out of URLs, logs and analytics. Sign out removes it on the server.

## 11. Versions and compatibility
- `scriptVersion` (9) grows with every backend release; `apiVersion` (1) changes only when old clients could misread a reply. Unknown fields must be ignored. Version 9 replaced username accounts: older clients cannot sign in to a v9 sheet and v9 clients need `identity: "email"`.
- Feature gates: edit/delete ≥ 4, lock and payer rule ≥ 5, uneven splits/payments/leave ≥ 6, accounts, `home`, `snapshot`, error codes, idempotency ≥ 7, roles, sub-members, bills, personal ledger ≥ 8, **email identity, email invites, sheet modes ≥ 9**.
- An old script answers `UNKNOWN_ACTION` for new actions: show update-script steps.

## 12. Try it
`docs/pwa/spike.html` is a one-page cross-origin test (check URL → identify → email code → verify → register → home → sign out). Open it from any static host (or `file://` in Chrome) and on a real iPhone in Safari before building the UI. `node --experimental-strip-types docs/pwa/verify.ts http://localhost:8801/exec` checks every shared test vector and runs the live flows against the mock backend (`node backend/test/serve.js 8801`, which keeps "sent" emails in memory: `GET /debug/code?email=` and `GET /debug/mails?to=`).
