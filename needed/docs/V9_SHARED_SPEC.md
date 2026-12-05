# Spliter v9 – shared specification (identity, invitations, sheet modes)

**Status:** implemented in Android 9.0 and script **v9** (`backend/Code.gs`); the PWA follows ([`V9_WEB_PLAN.md`](V9_WEB_PLAN.md)). API version stays **1**.
v9 is a **clean-slate** release (there were no users yet): everything about usernames, recovery codes, admin reset codes, `userId`+token auth, 6-letter group codes and SPLITER1-3 backups is **gone**. Roles, permissions, sub-member maths, bills, personal finance rules and money-in/out are **unchanged** and still specified in [`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md) (sections 1, 5, 6, 7, 9c). Wire format, types and error codes: [`API.md`](API.md), [`api/spliter-api.d.ts`](api/spliter-api.d.ts).

---

## 0. Decisions

| # | Topic | Decision | Why |
|---|---|---|---|
| E1 | Identity | A **verified email address** + a password. Account = one email per sheet (`Email_Key`). | A Gmail address is something everybody has and it makes invitations safe. |
| E2 | Verification | The script emails a **6-digit code** (`MailApp`, sent from the sheet owner's Google account). Not Google Sign-In. | Sign-In needs a Cloud OAuth client and review; this works with only an Apps Script deployment. Upgrade path: add Sign-In later and keep the same accounts. |
| E3 | Invitations | The admin types **emails**; the script emails a one-time link. An invitation is **bound to that email**, single use, valid **7 days**. | A forwarded or leaked link is useless to anyone else. The Web App URL travels inside the link, so members never see it. |
| E4 | Join | `register`/`login` accept the invite and join in the same call. Existing accounts also see the invitation on Home. | Fewest steps: email → code → name+password → inside the group. |
| E5 | Sheet modes | A sheet is **SHARED** (groups) or **PERSONAL** (one account, the Ledger), never both. | The Ledger must stay private and on the user's own sheet. |
| E6 | Personal space name | **Ledger** (one constant per client). | Short, means "my own transactions". |
| E7 | Add destination | The Add screen asks where the entry goes: a group or My ledger. | One entry point for both kinds of spending. |
| E8 | Group settings | Inside the group (inner tab *Settings*), with *Members* next to it. | Settings belong to the group. |

---

## 1. Email identity

### 1.1 Normalising an email (`emailKey`)
Trim, lower-case. For `gmail.com` / `googlemail.com`: drop dots and any `+tag` in the local part, domain becomes `gmail.com`. Everything else: only trim + lower-case. The key must be identical in script, Android and web: vectors in [`test-vectors/emails.json`](test-vectors/emails.json).

### 1.2 Sign-up
```
identify {email}                          → {exists}
sendEmailCode {email, purpose:"signup"}   → {sent, expiresInMinutes}      (mail with 6 digits)
verifyEmailCode {email, purpose, code}    → {ticket, email}               (single use, 15 min)
register {ticket, displayName, salt, proof, deviceLabel, platform, invite?}
                                          → {account, session, salt, memberships[], joined?, inviteError?}
```
### 1.3 Sign-in, reset
- `login {email, proof, invite?}`; the salt comes from `identify` (the script answers with a fake salt for unknown emails). See [`API.md`](API.md).
- Forgot password: `sendEmailCode {purpose:"reset"}` → `verifyEmailCode` → `recoverPassword {ticket, salt, proof}`. For an unknown email the answer is identical and nothing is sent. Ends all other sessions.

### 1.4 Limits (script-enforced)
| What | Limit |
|---|---|
| Code | 6 digits, 10 min, 5 tries, 30 s between sends, 6 per hour per email |
| Ticket | 15 min, single use |
| Password | 5 wrong tries per email in 15 min → locked 15 min |
| Session | 30 days sliding, 180 days max |
| Invitation | 7 days, 5 resends, ≤ 10 emails per call, 30 emails per day per group |
| Email quota | Google's `MailApp` quota (≈100/day free account); script returns `EMAIL_LIMIT` / `EMAIL_FAILED` |

Client rules (the script never sees the password): ≥ 8 characters, not a common password, not equal to the email or its local part.

---

## 2. Invitations

### 2.1 Actions
`inviteByEmail {groupId, emails[≤10], role, claimUserId?}` → one result per address (`SENT` / `FAILED` / `ALREADY_MEMBER` …). `resendInvite {inviteId}`, `listInvites {groupId}` (status `PENDING` / `USED` / `EXPIRED` / `DECLINED`, email, sentCount), `revokeInvite {inviteId}`, `checkInvite {invite}` (no session; returns group name, inviter, role, **masked** email, `hasAccount`), `joinGroup {invite, name?}` (session; the account's `Email_Key` must equal the invite's), `respondInvitation {inviteId|groupId, accept}`. `home.invitations[]` has `kind: "person" | "email"`.

### 2.2 The token
`SPL1-` + Crockford base32 of (script path ‖ 8-character code) + CRC-16 (`invitetoken.json`). The script builds it itself (`inviteToken_`), using `ScriptApp.getService().getUrl()`. The email contains:
- the app link `spliter://join?t=SPL1-…`, and
- if the Script Property **`APP_LINK_BASE`** is set (for example `https://app.example.com/join`), an https link `…/join#SPL1-…`.
- the plain `SPL1-…` text as a fallback to paste.
The fragment (`#`) is never sent to a server and must be removed from the address bar after reading (`history.replaceState`).

### 2.3 Rules
- One email = one open invitation; re-inviting the same email revokes the older one.
- Redeeming with a different account → `INVITE_WRONG_ACCOUNT` (the message masks the invited address as `c***@g***.com`).
- A used, revoked or expired invitation → `INVITE_USED` / `INVITE_REVOKED` / `INVITE_EXPIRED`; a wrong code is throttled.
- `claimUserId` lets the admin tie the invitation to a name-only member (placeholder) so the invited person takes over that name's history.
- Pending invitations to **people you already share a group with** (`listPeople`/`addPeople`) are unchanged: they appear as `kind:"person"` and are accepted in-app.
- Admin sees pending/used/expired and can resend or cancel; managers only if `Managers_Invite`. Members see nothing about invitations.

### 2.4 What the sheet owner must do once
Run the sheet menu **Spliter → Send me a test email** (authorises `MailApp`), and (optionally) **Set the app web address** (`APP_LINK_BASE`). Without the permission, email actions fail with `EMAIL_FAILED`.

---

## 3. Sheet modes
`GET` returns `mode: "" | "SHARED" | "PERSONAL"`. The first `createGroup` decides it (`kind:"PERSONAL"` → PERSONAL, otherwise SHARED). Rules: a PERSONAL sheet accepts exactly one account (`PERSONAL_SHEET_TAKEN`); creating a group on a PERSONAL sheet or a personal space on a SHARED sheet → `WRONG_SHEET_MODE`. Clients check `mode` before showing a sign-in form and refuse to mix them (Android also checks its own memberships so one URL is never both).

The **Ledger** is the `PERSONAL` group on that sheet: entries are `Active_Transactions` rows with `Category` and `Entry_Type` (income / spend); bills, budgets and `Prefs_Json` live on the same sheet. Setup is a separate flow from joining a group: the user pastes the URL of *their own* script, creates the account (same email), and the Ledger tab works.

---

## 4. Client behaviour that must match
| Topic | Rule |
|---|---|
| Navigation | Home · Group · ➕ Add · Ledger · More. Group inner tabs: Balances · Expenses · Payments · Members · Settings. |
| Add destination | Chips: each group (default = the open one) + 📒 My ledger. Ledger → personal entry form (or "Set up your ledger" card). Personal entries always use the ledger membership. |
| Onboarding | Welcome → *Create a group* / *I was invited* / *Sign in* / *Restore* / *Demo*. Email is locked to the invited address on the invitation path. |
| Errors | Friendly text per code in `API.md` §errors; never show raw codes or the Web App URL to members. |
| Backup | `SPLITER4:` only (`backup.json`): memberships with role + ledger flag, accounts (URL + email), message marks, theme. |
| Consent | Policy **2026-11c**: email collection and email sending are described in the policy; consent screens unchanged otherwise. |

---

## 5. Test plan for the contract
| Vectors / checks | File |
|---|---|
| Email normalisation, validity, password-vs-email rules | `test-vectors/emails.json`, `accounts.json` |
| Key derivation (PBKDF2 proof) | `test-vectors/accounts.json` |
| Invite token encode/decode | `test-vectors/invitetoken.json` |
| SPLITER4 encrypt/decrypt | `test-vectors/backup.json` |
| Splits, balances, sub-member maths, bills, messages | `splits.json`, `balances.json`, `subshares.json`, `bills.json`, `categories.json`, `messages.json`, `roles.json` |
| Live flow against a mock | `node backend/test/serve.js` + `node --experimental-strip-types docs/pwa/verify.ts http://localhost:8787/exec` (19 checks) |

The mock exposes the "mailbox" so tests can read codes: `GET /debug/code?email=` and `GET /debug/mails?to=`. These helpers do **not** exist in the real script.
