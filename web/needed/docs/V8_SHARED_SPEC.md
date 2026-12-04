# Spliter v8 – shared specification (backend, roles, maths)

> **Superseded in part by [`V9_SHARED_SPEC.md`](V9_SHARED_SPEC.md):** accounts, invitations (§3, D1, D7, D9), usernames and recovery codes are replaced by email identity and email invitations. Roles, sub-member maths, bills, personal finance and money-in/out below are still valid.

**Status:** plan, nothing here is built yet. Script **v8** · API version stays **1** (every change is additive) · Android **8.0** · PWA follows.
Read this first. The two implementation plans build on it:
- [`V8_ANDROID_PLAN.md`](V8_ANDROID_PLAN.md) – Android app + `backend/Code.gs`
- [`V9_WEB_PLAN.md`](V9_WEB_PLAN.md) – React/TypeScript PWA (you implement this one)

Everything not mentioned here stays as in `API.md` / `FEATURES.md` (v7).

---

## 0. Decisions I made for you (change them before building if you disagree)

| # | Topic | Decision | Why |
|---|---|---|---|
| D1 | Hiding the Web App URL | Members never see or type it. An invite is **one opaque link/QR/text** that carries the address inside it. The real protection is that the **code is one-time and expires**, not that the URL is secret. | A phone has to know the address to reach the sheet, so it can't be truly secret from a technical person. With one-time codes the URL alone is useless. |
| D2 | "Add existing people to a new group" | Works for people on the **same Google Sheet** (accounts are per sheet). Added people get a **pending invitation** they accept or decline; they are not added silently. | Silent adding = anyone can drop you into a group. Also needed for Play's user-data rules. |
| D3 | Sub-member share | Admin sets a **fixed amount** per sub-member for the cycle. The rest is split among regular members **in proportion to their normal shares** (equal splits → equal shares). See §5. | Matches your 13000 / 3000 / 10000 example and also works with unequal splits. |
| D4 | Who sees sub-members | Not listed in the member list, the split picker, the leaderboard or Home. Admin and Manager see them in Members → "Sub-members". Regular members see one line: "Includes ₹3,000 for 1 sub-member". The server still returns them (with `role: "Sub"`) so names resolve in expenses and settle-up suggestions; **clients must not list them**. | "Not listed in the all-user listing". |
| D5 | Manager | Edits/deletes **any** expense, adds expenses while the group is locked, records payments for others. Cannot change roles, lock, close the cycle, transfer admin or delete the group. | "Manage expense" only. |
| D6 | "Only one admin" | Exactly **one Admin per group**. Admin can **transfer** the role (PIN needed); the old admin becomes Manager. Nobody can be made a second admin. | Reading of "user profile change support – only one admin". Tell me if you meant something else. |
| D7 | Personal finance | A **Personal space** is a one-member group of kind `PERSONAL` on the **user's own Google Sheet**, running the same `Code.gs`. The user creates an account on that sheet (the app offers to reuse the same username and password). | No second backend, same login, same expense engine. |
| D8 | Bills | Stored in the personal sheet (so Android and web see the same bills). **Reminders fire on the device** (Android notifications). iPhone gets "Add to Calendar" (.ics) because web push needs a server we don't have. | No Spliter server exists. |
| D9 | Old shared 6-letter group code | Kept only for existing groups, **switched off by default for new groups**; admin can turn it off per group. New invites are always one-time. | Smooth migration. |
| D10 | Theme | Per-device setting (mode + accent), also saved to the account so web and phone match. | Light touch. |

---

## 1. Roles and permissions

Role is stored per group membership: `Admin` · `Manager` · `Member` · `Sub`.

| Action | Admin | Manager | Member | Sub-member |
|---|:-:|:-:|:-:|:-:|
| See dashboard, expenses, own balance | ✔ | ✔ | ✔ | ✔ |
| Add expense (group open) | ✔ | ✔ | ✔ | ✔ |
| Add expense (group **locked**) | ✔ | ✔ | ✘ | ✘ |
| Edit / delete **own** (paid-by me) expense | ✔ | ✔ | ✔ | ✔ |
| Edit / delete **anyone's** expense | ✔ | ✔ | ✘ | ✘ |
| Record a payment for someone else | ✔ | ✔ | ✘ | ✘ |
| Create / see invites, see invite codes | ✔ | optional¹ | ✘ | ✘ |
| Add people from my other groups | ✔ | optional¹ | ✘ | ✘ |
| Add a placeholder member | ✔ | optional¹ | ✘ | ✘ |
| See Web App URL, script tools | ✔ | ✘ | ✘ | ✘ |
| Change someone's role / remove member | ✔ | ✘ | ✘ | ✘ |
| Set sub-member fixed amounts | ✔ | ✘ | ✘ | ✘ |
| Lock / unlock group | ✔ | ✘ | ✘ | ✘ |
| Close cycle (PIN) | ✔ | ✘ | ✘ | ✘ |
| Transfer admin (PIN) | ✔ | ✘ | ✘ | ✘ |
| Leave group | only after transferring | ✔ | ✔ | ✔ |
| Edit own profile | ✔ | ✔ | ✔ | ✔ |

¹ Group setting **"Managers can invite"** (`Managers_Invite`), off by default.

The permission matrix is also published as `docs/test-vectors/roles.json` so Kotlin, TypeScript and the script are tested against the same table. **The server enforces everything; the apps only hide buttons.**

---

## 2. Sheet changes (all additive, script upgrades them in `sheet_()` like v7 did)

| Sheet | New columns / rows |
|---|---|
| `Users` | `Invited_By`, `Invited_At` (avatar and colour live on the account). `Role` now `Admin\|Manager\|Member\|Sub`. `Status` adds `Invited` (waiting for the person to accept) and `Declined`. |
| `Groups` | `Kind` (`GROUP` default, or `PERSONAL`), `Managers_Invite`, `Legacy_Invite_On`. `Invite_Code` stays (legacy only). |
| `Active_Transactions` | `Category` (text, optional), `Entry_Type` (`Expense` default, or `Income`, personal only). |
| `Archive_Settlements` | `Role`, `Fixed_Paise` (so archived cycles show sub-member amounts). |
| `Accounts` | `Avatar`, `Color`, `Prefs_Json` (theme etc., max 2 KB). |
| **`Invites`** (new) | `Invite_ID, Group_ID, Code_Hash, Role, Target_User_ID, Created_By, Created_At, Expires_At, Used_By, Used_At, Revoked_At, Note` |
| **`Sub_Amounts`** (new) | `Group_ID, Cycle_No, User_ID, Amount_Paise, Set_By, Set_At` |
| **`Bills`** (new, personal sheet) | `Bill_ID, Account_ID, Name, Category, Amount_Paise, Amount_Varies, Repeat, Interval, Anchor, Due_Date, Remind_Minutes, Remind_Before_Days, Default_Space, Notes, Active, Created_At, Updated_At, Deleted_At` (reminder time is stored as minutes after midnight, before-days as `0;1;3`, and the anchor as an integer, so Google Sheets never reinterprets them as dates) |
| **`Bill_Payments`** (new) | `Payment_ID, Bill_ID, Due_Date, Paid_At, Amount_Paise, Status (PAID\|SKIPPED), Space_Kind (PERSONAL\|GROUP), Space_Group_ID, Txn_ID` |
| **`Budgets`** (new, personal) | `Group_ID, Category, Monthly_Paise` |

Migration: existing rows get `Role` unchanged (`Admin`/`Member`), `Kind=GROUP`, `Legacy_Invite_On=Y` for **existing** groups, `N` for new ones. Nothing is deleted.

---

## 3. Invites (one-time, no URL for members)

### 3.1 The invite
Admin taps **Invite someone** and picks:
- **Role:** Member (default) · Manager · Sub-member.
- **Expires:** 24 hours · 48 hours (default) · 7 days.
- Optional **"This is for <placeholder name>"** – the person takes over that placeholder's past expenses.
- Optional note ("For Ravi") – shown only to the admin in the invite list.

The script generates a code `K7M2-QX9P` (8 chars, alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 40 bits) and stores **only `HMAC(pepper, code)`** in `Invites.Code_Hash`. The admin sees the code **once**, at creation. A lost invite is revoked and re-created.

Rules: single use, `Expires_At` enforced on the server, revocable, usable only by a signed-in (or signing-up) account that is not already a member. If the target role/placeholder is no longer valid, the join fails with a clear error.

### 3.2 What the admin shares: the **invite link**
```
https://<webAppHost>/join#SPL1-<payload>          ← tap in any browser/app, opens Spliter
spliter://join?t=SPL1-<payload>                   ← Android deep link
SPL1-<payload>                                    ← plain text, can be pasted into "Join a group"
```
`payload` = Base32 (Crockford, no padding) of:
`[0x01 version][len][UTF-8: path after "https://script.google.com/macros/"  e.g. "s/AKfy…/exec"][8 code chars]` + 2-char checksum (CRC-16 → base32).
- The **fragment (`#…`)** is used on the web so the token is never sent to a server or logged.
- The invite message text is: *"Join “Goa trip” on Spliter. Link: … (valid until Fri 7 Nov, one use only)"*. It contains **no raw script URL**.
- Also shown as a **QR code** (same string) for in-person joining.
- `docs/test-vectors/invitetoken.json` holds encode/decode/checksum cases for Kotlin and TypeScript.

### 3.3 Joining (member's view)
1. Tap the link (or paste the text / scan the QR).
2. App decodes the token → `checkInvite` → shows *"You've been invited to **Goa trip** by **Anita** as **Member**. Valid until …"*. No URL anywhere.
3. Sign-up/sign-in step (existing "Your account" component) → `joinGroup { invite }` → the code is consumed.
4. Errors: `INVITE_INVALID`, `INVITE_EXPIRED`, `INVITE_USED`, `INVITE_REVOKED`. Opening the same link again after joining returns `alreadyMember: true` instead of an error.

### 3.4 Admin's invite list
Shows pending (code hidden, "expires in 1 d 3 h", **Revoke**), used (who, when), expired. Admin can **Share again** only for invites created in this session (code still in memory); otherwise "create a new one".

### 3.5 Where the URL is still visible
Only to the **admin** (More → Group → Script tools) and in the **backup file** (encrypted). Members' screens, share texts, notifications and logs do not show it.
For signing in on a new phone a member has no URL, so **More → Account → "Sign in on another device"** shows a *sign-in link/QR* (`SPL1S-<payload>`: address only, **not a credential**, the password is still required).

### 3.6 Abuse limits
`checkInvite`/`joinGroup` with a wrong code: after 20 failures in 10 minutes the sheet refuses invite checks for 5 minutes (`RATE_LIMITED`), because Apps Script cannot see client IPs. Real invites are 40-bit, so guessing is not practical.

### 3.7 Legacy code
`Legacy_Invite_On=Y` groups still accept URL + 6-letter code. Admin sees a card "Switch to one-time invites" with a toggle **Turn off the old shared code**. Android/PWA never show the legacy code to non-admins.

---

## 4. Adding people you already know (pending invitations)

Use case: *Anita is in "Flat" and creates "Goa trip"; she picks Ravi and Meena from a list instead of sending links.*

- `listPeople` (session) → people who share **at least one group with me on this sheet**: `{ accountId, displayName, avatar, color, groupsInCommon: ["Flat"] }`. No usernames or other data. Capped at 200, sorted by recent.
- `createGroup { …, invitePeople: [accountId], inviteRole }` and `addPeople { groupId, accountIds[], role }` create `Users` rows with `Status=Invited`, `Invited_By`, `Account_ID`.
- Invited people are **not** in splits, balances or lists. They see **Invitations** on Home: *"Anita invited you to Goa trip (Member) · Accept / Decline"* (`home` returns `invitations[]`). `respondInvitation { groupId, accept }`. Pending invitations expire after 14 days.
- Admin can cancel (`cancelInvitation`). Declined invitations can't be re-sent for 7 days.
- Android may check for new invitations when the app opens and in the daily background check (only if the user turned on "Notify me about invitations").
- People on a *different* sheet can't be listed (separate databases). The UI says so: *"Not here? Send an invite link instead."*

---

## 5. Sub-member maths (**calculation restructure**)

A **Sub-member** has an account and a membership with `Role=Sub`. They can add expenses (as payer) but are **never in `Split_Among`** (the server rejects it). Their cost is a **fixed amount** that the admin sets per cycle.

For one cycle, all values in **paise** (integers):

```
T   = sum of Total_Amount of all expenses in the cycle (any payer, incl. sub-member payers)
s_i = normal share of regular member i from the existing split engine   (Σ s_i = T)
F_k = fixed amount for sub-member k (Sub_Amounts; default 0)             (ΣF ≤ T, else SUB_AMOUNT_TOO_HIGH)
P   = T − ΣF                                                              (the pool for regular members)

r_i = largest-remainder allocation of P with weights s_i                  (Σ r_i = P exactly)
share_k = F_k

balance_i = paid_i − r_i  (+ recorded payments, as today)
balance_k = paid_k − F_k  (+ recorded payments)
Σ balances = 0                                                            (invariant, tested)
```
If `T = 0` every share is 0. If every regular `s_i` is 0 but `P > 0` (cannot happen unless all splits are among subs, which is rejected) → error.

**Worked example (yours):** T = 13 000, 3 regular members with equal splits (s = 4 333.33 each), sub-member fixed F = 3 000 → P = 10 000 → each regular member's share **3 333.33** (rounding: 3 333.34 / 3 333.33 / 3 333.33). Sub-member share 3 000. If the sub-member also paid 1 000 of the bills, their balance is 1 000 − 3 000 = −2 000.

Where it shows:
- **Settlement screen** (Admin): *Sub-member amounts* card with a field per sub-member, live preview of everyone's new share, and a line "Pool for members: ₹10 000 of ₹13 000". **Save** writes `Sub_Amounts` (editable until the cycle closes).
- **Dashboard** (everyone): "Includes ₹3 000 for 1 sub-member" (only when F > 0). Until the admin sets amounts the sub-member's share is 0 and the card says "Admin hasn't set sub-member amounts yet".
- **Close cycle** archives each sub-member row with `Role=Sub`, `Fixed_Paise`.
- `snapshot`/`getBalances` return `settlement: { totalPaise, subTotalPaise, poolPaise, subAmounts: [{userId, amountPaise}] }` (sub names only for Admin/Manager/self).
- Reference implementation: `balancesFrom_()` in `Code.gs`, `money.ts`, `SettlementCalculator.kt` all gain `applySubAmounts()`. Vectors: `docs/test-vectors/subshares.json` (generated by `gen-vectors.js`).

---

## 6. Profile, one admin, transfer

- `updateProfile { displayName?, avatar?, color?, prefs? }` – display name (account level; the per-group name from v7 stays), **avatar** = an emoji + a colour (no photo upload: sheets are a poor place for images and photos are extra personal data), `prefs` = `{ theme: "system|light|dark", accent: "indigo|teal|rose|amber|green|slate", dynamicColor: bool }`.
- Username can't be changed (it is the login). Documented in the UI ("Why can't I change it?").
- `setRole { groupId, targetUserId, role: "Manager"|"Member"|"Sub" }` – Admin only. Refuses `Admin`. Changing a member with expenses to `Sub` is allowed but warns: their old splits stay as recorded (history is never rewritten); future splits can't include them.
- `transferAdmin { groupId, toUserId, pin, newPin? }` (the admin can set a new PIN for the new admin) – target must be an active `Manager`/`Member` with an account. Old admin → `Manager`. `Groups.Admin_User_ID` updated. Admin can leave only after transferring.

---

## 7. Personal finance (backend side)

- `createGroup { kind: "PERSONAL", name: "My money" }` on the user's own sheet. No invite, no PIN requirement, one `Admin` member, `Split_Among = [me]`, `Paid_By = me`.
- `addExpense` gets `category` and `entryType` (`Expense|Income`). Group expenses may use `category` too (optional, shown as a chip).
- **Categories** (fixed list, same in both apps, localisable): Food · Groceries · Milk & newspaper · Rent · Electricity · Water · Internet & phone · Transport · Fuel · Health · Shopping · Entertainment · Travel · Education · EMI & loans · Insurance · Other · Salary · Other income.
- **Budgets:** `listBudgets`, `saveBudget { category, monthlyPaise }`; reports (month total, by category, 6-month trend, budget used %) are computed **client-side** from `getTransactions`, so there is no new report API.
- A person needs a **Personal sheet** deployment (their own Google Sheet + Apps Script copy of `Code.gs`). Setup wizard, step by step in the apps, reuses the existing script tools (copy/download script, paste URL). Personal data never touches the shared group sheet.

### Bills
| Action | Purpose |
|---|---|
| `listBills` | all active + paused bills for the account, plus last 12 `Bill_Payments` |
| `saveBill {…}` | create/update (name, category, typical amount or "varies", repeat rule, first due date, reminder time, remind-before, default space, notes, active) |
| `deleteBill {billId}` | soft delete (`Active=N`), payments history kept |
| `markBillPaid {billId, dueDate, amountPaise, space: {kind, groupId?}, txnId?}` | records `PAID`, moves `Due_Date` to the next date. For `kind=PERSONAL` on the same sheet it also creates the expense atomically; for a group (maybe another sheet) the **app** creates the group expense first (idempotent `requestId`) and passes `txnId` |
| `skipBill {billId, dueDate}` | records `SKIPPED`, moves on |

**Repeat rules:** `NONE`, `DAILY`, `WEEKLY` (weekday kept), `MONTHLY` (anchor day kept: a bill due on the 31st falls on Feb 28/29, then returns to Mar 31), `YEARLY`, plus `Interval` (every N). `docs/test-vectors/bills.json` covers next-due cases (month ends, leap years, intervals).
**Time zone:** `Due_Date` is a calendar date, `Remind_Time` is `HH:mm`, both interpreted in the **device's** time zone.

---

## 8. Other API additions (summary)

| Action | Who | Notes |
|---|---|---|
| `createInvite`, `listInvites`, `revokeInvite` | Admin (Manager²) | §3 |
| `checkInvite` (changed), `joinGroup {invite}` | any | §3 – takes the code, not the URL; legacy params still work when `Legacy_Invite_On` |
| `listPeople`, `addPeople`, `cancelInvitation`, `respondInvitation` | see §4 | |
| `setRole`, `transferAdmin`, `setGroupSettings {managersInvite, legacyInviteOn}` | Admin | |
| `setSubAmount {targetUserId, amountPaise}` | Admin | §5 |
| `updateProfile` | self | §6 |
| `listBudgets`, `saveBudget`, `listBills`, `saveBill`, `deleteBill`, `markBillPaid`, `skipBill` | self (personal sheet) | §7 |
| `home` (extended) | self | adds `invitations[]`, `kind` per group, `billsDue` (count) on a personal sheet |
| `snapshot` (extended) | member | adds `settlement`, role-aware `members` (subs filtered per D4), `categories` |
| `createResetCode {targetUserId}` | Admin | 15-minute single-use code (`{code, expiresAt, name}`) the member enters as the recovery code in `recoverPassword`. Refused with `RESET_NOT_ALLOWED` when the target is in a group the caller doesn't administer or has a personal space (then only the sheet owner can reset via the sheet menu) |
| `exportMyData` (optional) | self | JSON of my account, memberships, expenses I paid – supports the "download my data" right in the policy |

² only when `Managers_Invite`.

New error codes: `INVITE_INVALID`, `INVITE_EXPIRED`, `INVITE_USED`, `INVITE_REVOKED`, `ALREADY_MEMBER`, `NOT_INVITED`, `SUB_AMOUNT_TOO_HIGH`, `SUB_NOT_ALLOWED_IN_SPLIT`, `ADMIN_TRANSFER_REQUIRED`, `ROLE_INVALID`, `RESET_NOT_ALLOWED`. Keep the v7 envelope, auth and idempotency rules (`requestId` on every write).

`ping` returns `version: 8`; apps warn when the script is older and **hide** the features that need v8 (invites, roles, sub-members, personal, bills) instead of failing.

---

## 9. Consent and privacy (shared requirements)

Both apps ask for consent **before any account or data is created**, on a dedicated step, and again at each sensitive feature.

**Consent record** (stored on the device, and sent to the sheet inside `Accounts.Prefs_Json.consent` so the user can see it everywhere): `{ policyVersion: "2026-11", acceptedAt, terms: true, optional: { notificationCapture, smsInbox, billReminders, camera, invitationNotices } }`. Bump `policyVersion` → ask again.

**Required (can't use the app without):** *Terms + Privacy policy*, and understanding that **data is stored in a Google Sheet** the user/admin controls, readable by group members and the sheet owner.
**Optional, each OFF by default, each explained, each changeable later in More → Privacy center:**
| Choice | Plain-language text (short) | Android permission it gates |
|---|---|---|
| Read payment notifications | "Spliter can notice 'Rs 450 debited…' notifications **on this phone** so you can add them as expenses. Message text is not stored or uploaded." | Notification access |
| Read bank SMS (direct flavor only) | same, for SMS | `READ_SMS` |
| Bill reminders | "Spliter will notify you on the day and time you choose." | `POST_NOTIFICATIONS`, exact alarms (optional) |
| Scan screenshots | "Pictures you choose are read on the phone. They are not uploaded." | photo picker / camera |
| Invitation notices | "Check for group invitations when the app opens." | none |

Google Play "prominent disclosure" rules are met by: in-app text (not only the policy), shown during normal use, naming the data, the purpose and who can see it, **before** the system permission dialog, with an explicit **Agree / Not now** (declining never blocks the rest of the app). Details and the policy rewrite are in the Android plan §P1 and in `PLAY_STORE.md`.

Policy document: restructure `docs/privacy-policy.md` into **"In 60 seconds" → "What goes where" table → "Your controls" → full text → change log**. It must now also cover: one-time invites, roles and sub-members, pending invitations (what the invited person sees about the inviter), personal sheet, bills, categories, theme/profile sync, `exportMyData`, consent records.

---

## 9b. Contract notes from the Android build (the PWA must follow these)
- **Permission table** = `docs/test-vectors/roles.json` (136 cases). The script's table is `PERMS` + `can_()`.
- **`snapshot`** returns `settlement {totalPaise, subTotalPaise, poolPaise}`, `subAmounts {userId: paise}` (needed to recompute balances locally), `categories[]`, and members/balances with `role`; balances have `fixedPaise` for sub-members. Clients recompute with `subshares.json` rules and must hide `role: "Sub"` rows from lists (D4).
- **`home`** returns `groups[]` (with `kind`, `role`, `topPayer`, and `activeMembers` excluding sub-members), `invitations[]`, and `billsDue`. Personal spaces appear in `groups[]` with `kind: "PERSONAL"` and must be kept out of group lists.
- **Invites:** `checkInvite {invite}` → `{groupName, role, expiresAt, invitedBy, memberCount, forName, legacy}`; `joinGroup {inviteCode: <the 8-char code>}`; opening a used link again after joining returns `alreadyMember: true`. `placeholders` are only returned for legacy 6-letter codes. Share links: `https://<host>/join#SPL1-…`, `spliter://join?t=SPL1-…`; sign-in links `https://<host>/signin#SPL1S-…`. Codec + vectors: `backend/test/invitetoken.js`, `docs/test-vectors/invitetoken.json`.
- **Param names:** `setRole`/`setSubAmount`/`cancelInvitation`/`renameMember` use `targetUserId`; `transferAdmin` uses `toUserId` and optional `newPin`.
- **Bills:** `saveBill` takes `remindMinutes` (0–1439) and `remindBeforeDays[]`; `listBills` returns `remindTime "HH:mm"`, `remindBeforeDays[]` and `anchor` (needed to compute later due dates on the client, see `bills.json`). `markBillPaid` with `spaceKind: "PERSONAL"` + `groupId` creates the expense in the same call.
- **Personal entries** (`addExpense`/`updateExpense` in a `PERSONAL` space): send `paidBy: "self"`, `splitAmong: ["self"]`, `category`, `entryType: "Expense"|"Income"`; the server substitutes the real user.
- **Profile:** `updateProfile {displayName?, avatar?, color?, prefs?}`; `prefs` keys are `theme`, `accent`, `dynamicColor`, `consent`. `login`/`register` return `account.avatar/color/prefs`.
- **`exportMyData`** returns one JSON document (account, memberships, expenses I paid or created, bills).
- **Backup `SPLITER3`:** same encryption as SPLITER2 (header text is the AAD); each membership gains `role` (string, default `""`) and optional `personal` flag, and the file may carry `theme`. Readers must accept 1, 2 and 3. Consent, passwords and sessions are never included (`docs/pwa/backup.ts`, `backup.json`).
- **Errors:** `INVITE_INVALID | INVITE_EXPIRED | INVITE_USED | INVITE_REVOKED | NOT_INVITED | SUB_AMOUNT_TOO_HIGH | SUB_NOT_ALLOWED_IN_SPLIT | ADMIN_TRANSFER_REQUIRED | ROLE_INVALID | RATE_LIMITED | RESET_NOT_ALLOWED`.

## 9c. Payments: money in as well as money out (v8.1, no API change)
Clients that can read messages (Android) or accept pasted text/screenshots (web) list **money out and money in**. Understanding a message is client-side; **the script is unchanged** (still v8). The shared test file is `docs/test-vectors/messages.json`: each case has `address`, `body`, `direction` (`OUT`, `IN` or `null` = ignore), `amountPaise` and optionally `counterparty` and `ref`.

What a person can do with **money in** (they choose; reasons are free text, nothing is preset):
| Choice | Calls |
|---|---|
| Settlement: a member paid me | `recordPayment {from: them, to: me, amountPaise, date, note, paymentRef}`; the other way round for "I paid a member" (*Settle up*, money out) |
| Refund of a group expense | `updateExpense` on the same transaction with a smaller `amountPaise`; keep payer, people and payment info. Equal split: nothing else changes. Percent / shares: send the same values. Exact: rescale each person's value to the new total (largest remainder, each ≥ 1) or refuse. Refund ≥ the expense is refused. Only expenses of the current cycle the person may edit (`editAny` or own, group not locked) |
| Personal income | `savePersonalEntry` (`entryType: "Income"`, category e.g. `Other income`) in the personal space |
Duplicates: a UPI reference already on a recorded payment is refused client-side (the script also rejects duplicate refs). Suggest the other person from a suggested settlement of the same amount, or a name that appears once in the message.

---

## 10. Test plan for the contract

New backend scenarios in `backend/test/` (target ≥ 40 total): invite lifecycle (create/use/expire/revoke/guess limit/legacy), people list privacy, pending invitations, role matrix from `roles.json`, one-admin invariant + transfer, sub-member split rejection, `subshares` vectors + Σ=0 property test with random data, profile, personal create, bills next-due vectors, markBillPaid idempotency, v7→v8 sheet upgrade.
New vectors (generated by `gen-vectors.js` from the script, never hand-edited unless noted): `roles.json`, `subshares.json`, `invitetoken.json` (hand-written, both codecs must match), `bills.json`, `categories.json`.
