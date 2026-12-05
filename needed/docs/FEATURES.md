# Spliter – Complete Feature & Implementation Reference

Version **9.0** (versionCode 10) · Backend script **v9** · API version **1** · Android 11 (API 30) → latest (target/compile SDK 37)
Package `com.example.spliter` (**TODO: change before Play release**) · Kotlin 2.2.10 · Jetpack Compose (BOM 2026.02.01) · Material 3 · AGP 9.3.3

Spliter is an expense-splitting Android app for N users and many groups, plus a private personal **Ledger** and bill reminders. It has **no server of its own**: a Google Sheet is the database, reached through a Google Apps Script Web App (`backend/Code.gs`) that the sheet owner deploys.

> This file is the single reference for what is **implemented**, how it works, where the code is and what is still open. Related files: `README.md` (setup and dev), `V9_SHARED_SPEC.md` (the contract every client follows), `V9_WEB_PLAN.md` (the PWA plan), `docs/API.md` + `docs/api/spliter-api.d.ts` (API), `docs/PWA_GUIDE.md`, `docs/test-vectors/` (shared test data), `docs/privacy-policy.md` (bundled in the app), `docs/PLAY_STORE.md`.
> **v9 was a clean-slate release**: nothing from before v9 (usernames, recovery codes, token auth, 6-letter group codes, SPLITER1-3 backups) is supported any more; the script and app have no migration code.

---

## Contents
1. [Architecture](#1-architecture)
2. [Database schema (Google Sheet)](#2-database-schema-google-sheet)
3. [Backend actions (API)](#3-backend-actions-api)
4. [Calculation rules](#4-calculation-rules)
5. [Features, screen by screen](#5-features-screen-by-screen)
6. [Payments: money out and money in](#6-payments-money-out-and-money-in)
7. [Reminders](#7-reminders)
8. [Backup & transfer](#8-backup--transfer)
9. [Privacy, security & data deletion](#9-privacy-security--data-deletion)
10. [Demo mode](#10-demo-mode)
11. [Build, flavors & release](#11-build-flavors--release)
12. [Code map](#12-code-map)
13. [Local storage](#13-local-storage-on-the-phone)
14. [Testing & verification](#14-testing--verification)
15. [Version history](#15-version-history)
16. [Known limits & open items](#16-known-limits--open-items)

---

## 1. Architecture

```
Android app (Compose UI + ViewModel)
   │  HTTPS POST  { action, session, groupId, ...params }  (text/plain JSON)
   ▼
Google Apps Script Web App  (backend/Code.gs, runs as the sheet owner, "Anyone" can call)
   ├─ MailApp: sign-up codes and invitations, sent from the sheet owner's Google account
   ▼
Google Sheet  (Groups, Users, Accounts, Sessions, Invites, Active_Transactions, Archive_*, Deleted_Log, personal tables)
```

- **One Web App URL per sheet**. A sheet can hold many groups (every row carries `Group_ID`). A phone can belong to many groups, even across different sheets.
- **Identity = a verified email address + password** (v9). Sign-up proves the email with a 6-digit code mailed by the script (`MailApp`, from the sheet owner's Google account); sign-in is email + password. The password never leaves the device (PBKDF2 proof; the script stores only an HMAC of it). Sign-in returns a random **session token**; every call sends `session` (+ `groupId`). Not Google Sign-In: that needs a Cloud OAuth client; it is a possible later upgrade (§16). Details: [API.md](API.md).
- **Sheet modes**: a sheet is **SHARED** (groups, many accounts) or **PERSONAL** (exactly one account, that person's Ledger), decided by the first `createGroup` and reported by `GET` as `mode`. A personal sheet is never mixed with groups.
- **Concurrency**: every request takes the script lock (`LockService`, 20 s) so two writes can't interleave.
- **Money** is integer paise in the app (`Long`); the sheet stores rupees as numbers. Conversion is `Math.round(rupees * 100)`.
- **App layers**: `data/` (models, API client, calculators, parsers, stores) · `ui/` (Compose screens, `AppViewModel`) · `capture/` (notification listener) · `reminder/` (WorkManager).
- **State**: one `AppViewModel` holds memberships, active group, members, transactions, home summaries, filters, drafts. Operations go through `launchOp`, which toggles `loading`, catches errors into `message`, and refreshes the Home summary for the current group.
- **Offline**: not supported for writing. Home keeps the last good numbers when a refresh fails. Demo mode runs fully offline.
- **Script versioning**: `getGroup`/`GET` return `scriptVersion`; the app needs `ACCOUNT_SCRIPT_VERSION = 9` and shows an "outdated script" message otherwise.

---

## 2. Database schema (Google Sheet)

Sheets are created automatically on first call, and **missing columns are appended automatically** when a newer script runs (`sheet_()` migration), so old sheets keep working. Header row is frozen.

### Groups
`Group_ID` (`G`+10 hex) · `Group_Name` · `Admin_User_ID` · `Admin_PIN_Hash` (`salt:SHA-256(salt+pin)`, PIN 4-8 digits) · `Cycle_Type` (`MONTHLY`/`TRIP`) · `Settlement_Day` (1-28, blank for TRIP) · `Cycle_Start_Date` · `Cycle_No` · `Created_At` · `Locked`/`Locked_At` · `Kind` (`GROUP` or `PERSONAL`: the Ledger row of a personal sheet) · `Managers_Invite`. There is no group code any more: people get in only by email invitation.

### Users (a membership in one group)
`User_ID` (`U`+hex) · `Group_ID` · `Name` · `Status` (`Active` / `Inactive` / `Invited`) · `Role` (`Admin` / `Manager` / `Member` / `Sub`) · `Joined_At` · `Account_ID` · `Placeholder` (`Y` = a name-only member the admin added; an invited person can claim it) · `Invited_By` / `Invited_At` (pending in-app invitation).

### Accounts
`Account_ID` (`A`+hex) · `Email` (as typed) · `Email_Key` (normalised: lower-case, Gmail dots and `+tags` ignored, googlemail = gmail; unique per sheet) · `Display_Name` · `Salt` · `Verifier` (HMAC-SHA256(pepper, proof)) · `Status` · `Created_At` · `Last_Login_At` · `Password_Changed_At` · `Avatar` · `Color` · `Prefs_Json` (theme, consent). The *pepper* is in Script Properties.

### Sessions
`Session_ID` · `Account_ID` · `Token_Verifier` (hash) · `Device_Label` · `Platform` · `Created_At` · `Last_Used_At` · `Expires_At` (30 days sliding, 180 max) · `Revoked_At`.

### Invites (one row per invited email)
`Invite_ID` · `Group_ID` · `Code_Hash` (keyed hash; the 8-character code can't be read back) · `Role` · `Target_User_ID` (placeholder to claim) · `Created_By` · `Created_At` · `Expires_At` (7 days) · `Used_By` / `Used_At` · `Revoked_At` · `Email` · `Email_Key` · `Sent_At` / `Sent_Count` · `Declined_At` · `Note`.

### Sub_Amounts, Budgets, Bills, Bill_Payments
Sub-member fixed amounts per cycle · monthly category budgets · bills of an account (name, category, amount, repeat, reminder) and their paid/skipped history. The Ledger's entries are `Active_Transactions` rows of the `PERSONAL` group with a `Category` and `Entry_Type`.

### Active_Transactions (current cycle)
| Column | Meaning |
|---|---|
| Transaction_ID | `T` + hex |
| Group_ID, Date (`yyyy-MM-dd`), Item_Name, Total_Amount | |
| Paid_By | `User_ID` of the payer (for a payment: the person who paid) |
| Split_Among | comma-separated `User_ID`s (for a payment: the single receiver) |
| Created_By, Created_At | who entered it |
| Payment_Mode | `ONLINE` (UPI app) or `MANUAL` (cash/card/other) |
| Payment_App / Payment_App_Name | one of `GPAY, PHONEPE, PAYTM, BHIM, AMAZONPAY, CRED, WHATSAPP, BANK_APP, OTHER_UPI, CASH, CARD, OTHER`, plus a free name (≤40) for BANK_APP / OTHER_UPI / OTHER |
| Payment_Ref | UPI transaction ID (`^[A-Za-z0-9_-]{6,40}$`), **written as text** so long digits don't become numbers; unique per group (active + archive) |
| Payee | who was paid (≤60) |
| Entry_Source | `MANUAL_ENTRY`, `SCREENSHOT_SCAN`, `SMS` |
| Verified_By_User | `Y` = the user confirmed a scanned/SMS entry (never means "bank verified") |
| Updated_By, Updated_At | stamped on every edit (v4) |
| Kind | `EXPENSE` (default) or `PAYMENT` (settle-up) (v6) |
| Split_Type | `EQUAL` (default), `EXACT`, `PERCENT`, `SHARES` (v6) |
| Split_Values | JSON `{userId: number}`: EXACT = paise, PERCENT = hundredths of a percent (10000 = 100%), SHARES = whole-number weights (v6) |

### Archive_Transactions
Same columns as Active plus `Cycle_No`. Rows are moved here (not copied) when a cycle closes.

### Archive_Settlements
`Archive_Date, Group_ID, Cycle_No, User_ID, Total_Paid, Total_Share, Final_Balance` – one row per person per closed cycle.

### Deleted_Log
`Deleted_At, Deleted_By, Group_ID, Transaction_ID, Date, Item_Name, Total_Amount, Paid_By, Split_Among, Payment_Ref (text), Created_By` – one row each time an expense or payment is deleted.

---

## 3. Backend actions (API)

Request: `POST <WebApp /exec URL>` with body `{"action": "...", "session": "...", "groupId": "...", ...}`. Full list and error codes: [API.md](API.md). Response: `{ok: true, data}` or `{ok: false, error}`. `GET` returns `{ok:true, data:{message, version, apiVersion, accounts, identity:'email', mode}}` (handy to test the URL in a browser).

| Action | Who | What it does |
|---|---|---|
| `identify` / `sendEmailCode` / `verifyEmailCode` | anyone (throttled) | does this email have an account; email a 6-digit code (sign-up or password reset); trade a correct code for a single-use **ticket** (15 min) |
| `register` / `login` / `recoverPassword` | ticket / password | create account / sign in / set a new password (ticket from a *reset* code). `register` and `login` may carry an `invite` and join the group in the same call (`joined` or `inviteError`) |
| `checkInvite` | anyone (throttled) | "You're invited to X by Y as Z, for a***@g***.com" before anything is created |
| `logout` / `logoutAll` / `listSessions` / `revokeSession` | account | end this session / all / list devices / end one |
| `changePassword` / `deleteAccount` | account | change password (ends other sessions) / delete the account |
| `home` / `snapshot` | account / member | all groups with my balance in one call / one group's group+members+expenses+balances+suggestions in one call |
| `createGroup` | account | name, 4–8 digit pin, cycleType, settlementDay, optional `inviteEmails`, `kind` (`PERSONAL` for the Ledger) → group + admin membership |
| `inviteByEmail` / `resendInvite` / `listInvites` / `revokeInvite` | admin (manager if allowed) | email up to 10 addresses with a role; resend (5 max); list with status; cancel. 30 emails a day per group |
| `joinGroup` | account | `invite` → membership; **only the invited email can redeem it** (`INVITE_WRONG_ACCOUNT` otherwise) |
| `listPeople` / `addPeople` / `respondInvitation` / `cancelInvitation` | member / account | pending invitations to people you share a group with, and email invitations shown on the invited account's Home; accept or decline |
| `setRole` / `transferAdmin` / `setGroupSettings` / `renameMember` / `setSubAmount` | admin | roles, one admin, settings, sub-member amounts |
| `updateProfile` / `exportMyData` | account | name, emoji, colour, theme, consent / everything stored about me |
| `listBudgets` / `saveBudget` / `listBills` / `saveBill` / `markBillPaid` / `skipBill` / `deleteBill` | account | Ledger budgets and bills |
| `getGroup` | member | group info incl. `isAdmin`, `scriptVersion`, `locked` |
| `updateSettlement` | admin | change MONTHLY/TRIP and the day |
| `setLock` | admin | lock/unlock (`Locked`, `Locked_At`) |
| `listUsers` | member | members with status and role |
| `addUser` | admin | add a name-only member (`Placeholder`); whoever joins with the invite can claim it |
| `removeUser` | admin | mark Inactive (admin can't be removed). History stays correct |
| `addExpense` | member (blocked when locked, except admin) | validates and appends; returns `transactionId` |
| `updateExpense` | admin or payer (blocked when locked unless admin) | re-validates, rewrites row, stamps `Updated_*`; refuses payments |
| `deleteExpense` | admin or payer; for payments also the receiver | logs to `Deleted_Log`, deletes the row (frees the UPI ref) |
| `recordPayment` | the payer or admin; **allowed while locked** | stores a `PAYMENT` row |
| `leaveGroup` | member (admin only if alone) | Status → Inactive |
| `getTransactions` | member | current-cycle rows with kind, split type/values, audit info |
| `getBalances` | member | per-person paid / share / balance (rupees) |
| `closeCycle` | admin + PIN | archives balances and rows, clears Active, `Cycle_No++`, new `Cycle_Start_Date` |

### Validation rules (server side)
- Amount > 0, date `yyyy-MM-dd`, at least one person in the split, no person listed twice.
- Payer and split members must be **Active** (when editing, people who were already on the expense may stay even if since removed).
- EXACT: every value ≥ 1 and the sum equals the total (paise). PERCENT: sum is exactly 10000. SHARES: positive whole numbers.
- Payment: `from ≠ to`, both Active, amount > 0, the caller is `from` or admin.
- Duplicate UPI reference in the same group (active **or** archive) is rejected.
- Text fields pass `safeText_` (a leading `= + - @` gets a `'` so a sheet can't run it as a formula).
- Closed-cycle (archived) rows can't be edited or deleted.

### Permissions summary
| Action | Admin | Payer of the expense | Others |
|---|---|---|---|
| Add expense | ✔ (even when locked) | ✔ (not when locked) | ✔ (not when locked) |
| Edit / delete expense | ✔ (even when locked) | ✔ (not when locked) | ✘ |
| Record payment | ✔ any | ✔ own (even when locked) | ✘ for others |
| Remove payment | ✔ | ✔ (payer) and the receiver | ✘ |
| Lock, members, settlement, close cycle | ✔ (close needs PIN) | ✘ | ✘ |

---

## 4. Calculation rules

Implemented twice and kept identical: `SplitMath.kt` / `SettlementCalculator.kt` (app) and `shares_()` / `balances_()` (script).

- **Total Paid** = sum of `Total_Amount` where `Paid_By` = person (payments included).
- **Total Share** = the person's part of each row:
  - EQUAL: `total / n`, remainder paise go to the first people in the list.
  - EXACT: as typed.
  - PERCENT / SHARES: `floor(total × weight / sum)`, then leftover paise go to the largest fractional remainders (ties: list order). **Always adds up to the total.**
  - PAYMENT row: the receiver "owes" the full amount, which cancels what the payer owed.
- **Final Balance** = Paid − Share. Positive (green) = the group owes them; negative (red) = they owe the group. All balances sum to 0.
- **Suggested payments**: greedy matching of biggest debtor to biggest creditor (few transfers). Each suggestion carries the user ids so *Mark as paid* can record it.
- **Spending totals** ("Spent this cycle", Home, Expenses total) **exclude payments**; balances include them.
- Inactive members who still have activity this cycle remain in the balance list.

---

## 5. Features, screen by screen

Bottom navigation (v9): **Home · Group · ➕ · Ledger · More**; the Group tab has the inner tabs **Balances · Expenses · Payments · Members · Settings**. Top bar shows the app on Home, or the group name (tap to switch) elsewhere.

### 5.1 Welcome, accounts and invitations (v9)
**Welcome:** *Create a group* · **I was invited** · *I already have an account: Sign in* · *Restore from backup* · *Try the demo*. Signed-in people see "Signed in as …" and only Create / Join / Sign in elsewhere.

**One account form** (`AccountForm`, a step machine in `AuthDraft`): EMAIL → PASSWORD (existing account) or CODE_SIGNUP → PROFILE (display name, password + confirm, strength meter, policy line) ; *Forgot password?* → CODE_RESET → NEW_PASSWORD (signs in, ends other sessions).
- The **6-digit code** (10 minutes, 5 tries, 30 s resend cooldown, 6 per hour per email) is emailed by the script. The app checks the email shape and offers *Resend* and *Change email*.
- Password rules (client side): ≥ 8, not a common password, not the email or its local part.
- Wrong password: 5 tries per 15 minutes per email, then a 15-minute lock (the same message for unknown emails).
- **Session ended** (signed out elsewhere, password changed, 30 days unused): "Welcome back" with the email prefilled; data is unaffected.

**Create a group (3 steps):** 1) get the script and paste the Web App URL (must be `script.google.com/macros/s/…/exec`, version ≥ 9, sheet mode SHARED) → 2) account form → 3) group name, admin PIN, settlement type, and **invite people by email right away** (optional list).

**I was invited (2 steps):** 1) the person taps the link in the email (`spliter://join?t=SPL1-…`, or an https link if `APP_LINK_BASE` is set), or pastes the invite text; the clipboard is detected. The token holds the sheet address, so **nobody ever sees or types the Web App URL**. The invitation is checked and shown ("You've been invited to **Goa trip** by Anita as Member, only for c***@g***.com") → 2) account form with the email **locked to the invited address** → the person is in the group (joined in the same call). Another email gets `INVITE_WRONG_ACCOUNT` with a friendly explanation. A person who already has an account also sees the invitation on **Home → Invitations** (accept / decline) without a link.

**Invitation rules:** one email = one invitation, single use, 7 days, hashed code, re-inviting the same email replaces the old one, 5 resends, 30 emails a day per group; admins see *Pending / Expired / Joined* (declined ones are reported too)* and can **Resend** or **Cancel**. Placeholders (name-only members) can be claimed by the invited person. Members never see invite controls (admin, and managers if the group allows it).

**More → Account:** name, email, sheet; **Your devices**; **Change password**; **Sign out of all devices**; **Sign out on this phone**; **Delete my account** (password re-entry; leaves all groups; refused for an admin whose group still has members).
- **Per sheet:** an account exists on one sheet; the sign-in screen remembers the last email and lists the sheets you are signed in to.
- Deep links: `spliter://join?t=<token>` and (with `-PwebAppHost`) `https://<host>/join#<token>`.

### 5.1b Ledger (your personal space) and the Add destination
- **Ledger** (bottom tab; the name is one constant in `ui/Names.kt`) holds your own income and spending, categories, budgets and **bills with reminders**. It lives on **your own separate Google Sheet** (a PERSONAL-mode sheet: one account only, never a group). Setup is its own flow (own script URL, own account step); the app refuses to use a group's sheet as a ledger and vice versa (`checkBackend`, `WRONG_SHEET_MODE`, `PERSONAL_SHEET_TAKEN`).
- **Add tab → "Add to"** chips: each of your groups and **📒 My ledger**. Choosing the ledger shows the personal entry form inline (income or spend, category, note), or a setup card when you have no ledger yet. Personal entries always go to the ledger membership, even while a group is open. Bank messages and screenshots can be sent to either destination.
- Bills: reminder date/time and repeat; *Mark paid* records it as a ledger entry or as a group expense.

### 5.2 Home (common dashboard)
- Hero card "Across all your groups": **You get / You owe / Net** (sums of your balance in every real group; failed groups are skipped).
- One card per group: name, role badge, 🔒 if locked, spent this cycle, expense and people counts, **your balance** (green/red/settled). Tap → opens that group's Balances.
- Pull to refresh; all groups load in parallel (3 requests each). A failing group shows its own error + *Try again* and keeps the last numbers. 30-second freshness cache.
- *Create or join another group* button.

### 5.3 Balances (group dashboard)
- Hero card: spent this cycle, expense count, cycle number and start date, **your** balance, settlement style.
- 🔒 banner if locked; "Settlement day has arrived" reminder card for monthly groups; "🎉 Everyone is settled up".
- **People**: card per member with Paid/Share/Balance; expand to see *Paid for* and *Shares in* lists with split description and payment tags; tap a row for details.
- **Suggested payments**: **Mark as paid** (the payer or admin) and **Remind <name>** / **Remind everyone who owes me** (share sheet message).
- Refresh, **Close cycle** (admin, PIN dialog). Back row "← All groups".

### 5.4 Add expense
- Fields: date picker, item, amount, **Paid by** (dropdown of active members, defaults to you), **Paid via** (payment app, UPI transaction ID with suggestions), **Split between** (checklist, all ticked by default, All/None).
- **Split types**: chips *Equal · Exact ₹ · Percent % · Shares*. Per-person input, live "= ₹x", "✓ Adds up" or "₹x left to assign / too much", *Reset evenly*. Save is disabled until valid.
- **Add to**: groups and My ledger (§5.1b).
- **Quick add**: 📷 Screenshot (OCR) and 💬 Bank SMS/Debits shortcut; review banners "Found automatically…".
- Warnings: similar expense (same amount, date, payer), duplicate UPI reference (blocks), invalid ID.
- **Edit mode** (from Expenses/detail): prefilled incl. split type, banner "Editing expense", *Save changes*, Cancel.
- If the group is locked and you're not admin the tab shows the lock notice instead of the form.
- Privacy notes with link: screenshots stay on the phone; saved entries go to the group's sheet.

### 5.5 Expenses (formerly Receipts)
- Scope chips: **Everyone** + each member (by payer).
- Type chips: **All · Expenses · Payments (settle-ups)**.
- **Sort** menu: Date newest/oldest first, Amount high→low / low→high (ties are stable by date then id).
- **Filters** sheet: date range picker, amount from/to (₹), payment mode (All / Online / Manual / a specific app). Active filters appear as removable chips; *Clear filters / Clear all*.
- Shows "n of m entries" and "Spent ₹x" (or "Paid ₹x" when only payments are shown).
- Each row: item, date, payer, split description, payment tag, amount, and **✏ Edit / 🗑 Delete** (payments: *Remove*) when allowed; "🔒 Locked by the admin" when locked.
- Tap a row → detail sheet.

### 5.6 Expense detail sheet
Date, item, amount, payment tags; **who paid**; split description with **each person's exact amount**; "Added by … · edited"; Edit/Delete with the reason shown when not allowed (locked / not payer / script outdated). Payments show "A paid B" and *Remove*.

### 5.7 Payments (was Debits) – see [section 6](#6-payments-money-out-and-money-in).

### 5.8 More
| Item | Content |
|---|---|
| Group & members | *moved into the Group tab in v9*: **Members** (invite by email, pending invitations, roles, sub-member amounts) and **Settings** (settlement day, 🔒 lock entries, permissions, leave or remove the group) |
| Reminders | per-group settings, time, test reminder ([section 7](#7-reminders)) |
| Backup & transfer | [section 8](#8-backup--transfer) |
| Privacy & data | summary, Delete my data, full policy |
| Backend script | version status, Copy / Download / Share the script, redeploy steps |
| Help & guide | everyday steps, setup steps, FAQ |

**Members tab (v9):** *Invite by email* sheet (one or several addresses, role, optional note) → "Invitation sent" with Resend / Cancel in the *Pending* list; QR/link sharing is only for the admin's own convenience and still works for one email only. People you share another group with are offered as one-tap invitations.

### 5.9 Group lock (v5)
Admin switch. While on, members can't add/edit/delete (server-enforced); the admin can; settle-up payments stay allowed. Banners on Balances, Add, Expenses; 🔒 on the Home card.

### 5.10 Recorded settle-ups (v6)
*Mark as paid* dialog: editable amount (part payments), date, note, optional UPI ID (duplicate-checked). Counts in balances immediately; shown with ↔ in lists; receiver/payer/admin can remove it; cannot be edited.

### 5.11 In-app Help
Everyday steps (add, uneven split, settle & record, home, balances, screenshot, debits, fix/remove, sort & filter, close cycle), 5-step setup guide, and FAQs: calculations, multiple groups, invites, settlement day, closing a cycle, removing members, new phone, capture methods, unrecognised messages, restricted settings, message-data safety, who can edit/delete, locking, uneven splits, Mark as paid, reminders, privacy, deleting data, Android versions, screenshot scan, Online/Manual tags, outdated script, troubleshooting, privacy.

---

## 6. Payments: money out and money in

Goal: turn "money left my account" **and "money reached my account"** messages into expenses, settlements, refunds or personal entries with a few taps. **Nothing is saved to a group until the user reviews and confirms.** The group tab is called **Payments** (it was "Debits" before v8.1).

### 6.1 Ways in (Payments tab → *Sources*)
| Method | Works in Play build | How |
|---|---|---|
| **Live alerts** | ✔ | `DebitNotificationService` (notification listener). Watches notifications of category MESSAGE and of UPI apps (Google Pay, PhonePe, Paytm, BHIM, Amazon, CRED); parses title+text in **both directions**; posts "Add ₹X to a group? [Add] [Skip]" for money out and "₹X received · [Review] [Skip]" for money in |
| **Share to Spliter** | ✔ | long-press SMS → Share → Spliter (`ACTION_SEND text/plain`) |
| **Select text → Add to Spliter** | ✔ | `ACTION_PROCESS_TEXT` activity-alias |
| **Copy a message** | ✔ | on opening the Payments tab, a clipboard offer appears (toggle in Sources) |
| **Paste a message** | ✔ | dialog; lenient parser |
| **Share a screenshot** | ✔ | OCR (6.4). A screenshot that shows *received* money is kept in the list as money in |
| **Read SMS inbox** | ✘ (`direct` build only) | `content://sms/inbox`, up to 3000 messages in the chosen range |

Shared/selected text that is an **invite** (URL or short code) goes to the Join form instead.

### 6.2 Parser (`SmsParser.kt`)
- `parseAny` understands both directions; `parse` is the strict **debit-only** parser (unchanged), `parseCredit` the strict **credit** parser, `parseLenient` (share/paste/select) falls back to a best-effort form when an amount exists. Shared vectors: `docs/test-vectors/messages.json` (every case must give the same direction, amount, counterparty and reference in the web port).
- **Debit rules.** Rejects: OTP/verification, will-be-debited, auto-debit/mandate, requests, refund/reversal, failed/declined, statements/dues, offers (unless a core debit word is present). *Strong debit words*: `debited | debit | withdrawn | withdrawal | spent | charged | deducted | purchase | purchased` plus the user's *Extra debit words*. *Weak words* (`sent, paid, transferred, txn of, payment of, Dr`) count only when no credit word is present.
- **Credit rules.** A *credit word* is needed: `credited | received | deposited | refunded | added to | refund of/processed | "X paid you" | "X sent you"`. Rejected: OTP, "will be credited / refunded", "within N days", requests and collect requests, failed/declined, statements/dues, offers and promotions. The amount is the one next to the credit verb ("Rs 500 credited", "credited by Rs 500", "received ₹750"); balances ("Avl Bal") are skipped. The **sender** (`merchant`) comes from "X paid you", the UPI path, "VPA x@y (Name)", "received from / credited by / trf from Name".
- **Both words in one message** ("Rs 500 debited ... Bala credited", or "Rs 800 credited ... never share your debit card PIN"): the verb **closest to the first rupee amount** decides; a tie goes to debit.
- Also extracts the UPI reference (labelled `Ref`, `UPI Ref`, `UPI 412345678901`, `UTR`, or inside `UPI/P2A/…`), account last digits, date (only when within 3 days of the message), kind (UPI/Card/ATM/Transfer/Other) and the bank name from the sender ID.
- **Key**: `R:<UPI ref>` when a reference exists (the same payment from any source dedupes), else a hash of sender|time|body.

### 6.3 The list
- Each row is **money out (−₹, red)** or **money in (+₹, green)**. Chips: status **To review / Added / Skipped / All** with counts, and direction **All / Money out / Money in**. Search (shop, sender, bank, amount); pull to refresh; filters: 7/30/90 days, this cycle, custom range; minimum amount; phone-number senders; **Extra debit words**; always-skipped names.
- **Money out:** **Add as expense** (form pre-filled), **Settle up** (you paid a member: records a payment), **Personal** (own money space), **Skip** (Undo), **Always skip**, long-press multi-select **Skip selected**, Restore.
- **Money in:** **Settlement**, **Refund**, **Personal income**, **Skip**, **Always skip** (see 6.3a). There is no "expense form" for money in.
- A UPI ref already in the group's expenses marks the item Added; "Already added to <other group>" note. **Merging** (`DebitMerge`): the same payment from several sources is one row (same ref, or same amount **and direction** within 10 minutes across *different* sources).
- Status is stored locally: Added per group (with the transaction id, so deleting or editing an expense updates the list), Skipped globally. The note on an Added row is the person's own wording ("Recorded: Settlement received from Chitra").

### 6.3a Using money you received (`MoneyIn.kt`, `ui/MoneyIn.kt`)
There are **no fixed reasons**. The person chooses *what to do* and may type their own words; the app only suggests.
| Action | What it does | Backend call |
|---|---|---|
| **Settlement** | Someone in the group paid you (or, for money out, you paid someone). Pick the member (✨ suggested from the name in the message, or from an amount you are owed), change the amount for a part-payment, the date, and a free "Why?" note. The UPI reference is kept and checked for duplicates | `recordPayment` (from = them, to = you; the other way round for *Settle up*) |
| **Refund** | The money is a refund of something the group paid for. Pick one of this cycle's expenses you may edit (name matches first, then newest) and the amount; the expense total goes down and **everyone's share drops in proportion** (equal: new total; percent/shares: same values; exact: values scaled with largest-remainder rounding). Refused when the refund is as big as the expense, when the group is locked for you, or when an exact share would vanish. Closed cycles can't be changed: use *Personal income* or Skip | `updateExpense` (same payer, people, payment details) |
| **Personal income** | Opens the personal entry sheet as **Income**, with the sender as the "From" text, category *Other income* and the date; the person edits and saves | `savePersonalEntry` |
No backend change was needed for any of this (script stays v8).

### 6.4 Screenshot scan (OCR)
ML Kit on-device text recognition → `PaymentParser` extracts amount, date, payee, app (GPay/PhonePe/Paytm/BHIM…), **UPI transaction ID** (candidates ranked; others offered as chips) and shows the raw text. Image is never stored or uploaded. Accepts shared images (`ACTION_SEND image/*`). If the screenshot says *received from / money received / credited to*, no expense form opens: it is kept in Payments as money in (sender read from "received from …") and the Payments tab opens.

### 6.5 Notification actions
Money out: Add → opens the app (group chooser if several; "My personal money" too); Skip → `DebitActionReceiver` marks it skipped without opening the app. Money in: Review → opens the group chooser ("Use ₹X received in…", or straight to personal income) and then the Payments tab. Private lock-screen version hides amounts. Captured items keep only parsed fields (≤300 entries, ≤90 days), never the message text.

### 6.6 Restricted settings (Android 13+, sideloaded builds only)
A guide (App info → ⋮ → *Allow restricted settings*) appears next to SMS permission/notification access, only on API 33+ and only in the `direct` build.

---

## 7. Reminders

- **Settings** (More → Reminders), per real group: on/off, **follow-ups** on/off, optional **custom date** (for trips); global time (8, 9, 12, 18, 20 h). *Send a test reminder*.
- **Schedule**: `ReminderWorker` (WorkManager periodic, 24 h, flex 3 h, needs network), first run at the chosen hour; cancelled when nothing is enabled and on data deletion.
- **Decision** (`ReminderPlanner.decide`): on the settlement day → SETTLEMENT_DAY; follow-ups on days +2, +4, +6, +8 after it while you still owe; CUSTOM on the chosen date; never twice on one day; nothing if the cycle was restarted on/after the due date; month-end handled (day clamped to the month length).
- **Message**: you owe → "You owe ₹X in <group>"; settlement day and owed → "You're owed ₹X. Open Spliter to remind friends"; square → "Everyone is square"; follow-ups for someone who owes nothing are suppressed. Tapping opens that group.
- **Remind friends** (`ReminderText`): the app can't notify another phone, so *Remind* opens the share sheet with a ready message (single or combined).
- Needs `POST_NOTIFICATIONS` on Android 13+ (asked when enabling). Demo groups are never scheduled.

---

## 8. Backup & transfer

A new phone can simply sign in (email + password; the email code only if it asks). The backup file is for people who prefer it.
- **Export** all groups or chosen ones → `.spliter` file. Format **`SPLITER4:`** + Base64(salt16 ‖ iv12 ‖ AES-256-GCM ciphertext+tag), the header text is the authenticated data; key = PBKDF2-HMAC-SHA256, 210 000 iterations, passphrase ≥ 8 characters. Vectors: `docs/test-vectors/backup.json` (the PWA decrypts them with `docs/pwa/backup.ts`). Older formats (SPLITER1-3) are **not** read.
- Contents: each membership (sheet URL, ids, names, **role**, **ledger flag**), the **accounts to sign in to again (sheet URL + email, never passwords or sessions)**, bank-message marks and the theme. Never the admin PIN, consent choices, passwords or sessions. Demo groups are excluded.
- **Import** (also from the welcome screen): choose file, passphrase, review, then sign in (email prefilled); groups load from the sheet.
- Shows last backup date and warns when older than 30 days or never.

---

## 9. Privacy, security & data deletion

### Where privacy is declared in the app
Welcome/Create/Join (note + link) · Add expense (sent-to-sheet note) and Quick add (on-device note) · Payments Sources and the notification-access disclosure dialog · Reminders · Invite card · Backup & transfer · **More → Privacy & data** (summary, Delete, full policy) · Help FAQs · `PrivacyNote` shows the full policy in a sheet. The policy text is `docs/privacy-policy.md`, bundled into assets at build time (so the app and the published copy are identical); placeholders come from `AppInfo.kt`.

### Data flow
- To the group's sheet (HTTPS): email address, names, ids, a keyed hash of the password-derived proof, sessions (token hash, device name, platform, times), expenses, split details, optional payment details, settings, PIN hash, delete log.
- Phone only: accounts (sheet URL, email) and session tokens (encrypted with an Android Keystore key), the groups list, parsed debit fields (no message text), Added/Skipped marks, filters, reminder settings, last backup date.
- Read on device, never stored/uploaded: SMS inbox (direct build), notifications, clipboard, screenshots (ML Kit on-device).
- No analytics, ads, crash reporting or Spliter server.

### Security measures
- **Passwords:** stretched on the device (PBKDF2-SHA256, 210 000 rounds, random per-account salt) into a 32-byte proof; the script stores only `HMAC-SHA256(pepper, proof)` (the pepper is in Script Properties, not in the sheet). The password itself is never sent, so a malicious or compromised backend cannot learn it, and a proof cannot be replayed on another backend (different salt). The server can't enforce password strength, so clients do (≥ 8, not the email, not a common password).
- **Sessions:** 256-bit random tokens stored hashed; 30-day sliding expiry, 180-day cap; revocable per device; ended by password change / recovery / account deletion. **Lock-out:** 5 wrong attempts per email in 15 minutes → locked 15 minutes (fake salt for unknown emails). **Email safety:** codes are random, hashed, 10 minutes, 5 tries, rate-limited per email and per group; a verified-email *ticket* is single use; invitations are bound to one email and masked in errors (`c***@g***.com`); `sendEmailCode` for an unknown email in *reset* mode answers the same and sends nothing. Trade-off: `identify` tells whether an email has an account (needed to choose sign-in or sign-up).
- Random ids; PIN stored as salted SHA-256; admin-only actions checked server-side; every write validated server-side; formula-injection guard; script lock for writes, lock-free reads; idempotency keys on writes.
- **Honest limits:** whoever can edit the sheet/script can read or change that sheet's data and sessions; a look-alike backend can still collect an email address and a (stretched) password it is given, so the apps only accept `script.google.com` URLs and show which backend you are signing in to.
- `allowBackup=false` and data-extraction rules exclude everything (sessions never go to cloud/device-transfer backups); the Play build requests only `INTERNET` and `POST_NOTIFICATIONS` (the `direct` build adds `READ_SMS`).
- Notification listener ignores Spliter's own notifications; lock-screen-safe notification text.
- An invitation is email-bound and single-use: a forwarded or leaked link is useless to anyone with a different email. The sheet owner's Gmail *Sent* folder shows every email the script sent.

### Deleting data
- **Leave group** (`leaveGroup`): Inactive in the sheet and removed from the phone (*Only remove from this phone* exists only for old-style groups, because for account groups the sheet decides what you see).
- **Delete my account** (`deleteAccount`, More → Account): leaves every group, ends all sessions, blanks display name, salt and password data, blanks the email (so it can be used again). Expenses keep the member name. Refused while you are admin of a group with other members. The PWA needs a public `/delete-account` page too (Play requirement).
- **Delete all my data** (More → Privacy & data): signs out (ends sessions), optionally leaves each group first, then wipes accounts, memberships, SMS/captured stores, reminders, backup date, cancels notifications and scheduled work. It does not delete the account in the sheet.
- Past expenses stay in the sheet so balances stay correct; the sheet owner can delete rows.

---

## 10. Demo mode

Welcome screen → **Try the demo**. `DemoBackend` is an in-memory implementation of the same actions (selected when the base URL is `demo://spliter`), so every screen is the real UI with no network.
- Sample group "Goa trip (demo)", 4 people, 6 expenses with **equal, exact, percent and shares** splits, a UPI-tagged petrol expense and a recorded payment.
- Everything works (add/edit/delete, lock, Mark as paid, filters, close cycle) but resets on exit/restart.
- Banner "Demo mode… Exit demo"; excluded from Home totals, backups, reminders and invite sharing.
- Purpose: Play reviewers and new users can explore without creating a Google Sheet.

---

## 11. Build, flavors & release

| Command | Result |
|---|---|
| `./gradlew :app:assembleDirectDebug` | sideload APK with SMS-inbox reader (`READ_SMS`, `INBOX_SMS=true`) |
| `./gradlew :app:assemblePlayDebug` | Play-safe APK (no SMS permission) |
| `./gradlew :app:bundlePlayRelease` | **AAB for Google Play** (R8 on, signed if `keystore.properties` exists) |
| `./gradlew :app:testDirectDebugUnitTest` | 141 unit tests |
| `./gradlew :app:connectedDirectDebugAndroidTest` | emulator UI tests (needs `node backend/test/serve.js` on 8787 and `node backend/test/serve.js 8788`, plus `adb reverse` for both) |
| `-PwebAppHost=app.example.com` (any build) | domain for https invite links and App Links |
| `./gradlew :app:lintDirectDebug :app:lintPlayRelease` | lint (0 errors) |

- Gradle copies `backend/Code.gs` and `docs/privacy-policy.md` into `app/src/main/assets/` on every build.
- **Signing**: copy `keystore.properties.example` → `keystore.properties` (git-ignored) with storeFile, passwords, alias.
- **R8**: enabled for release; `proguard-rules.pro` keeps the notification service, WorkManager worker and its Room database constructor (without this the release app crashed at start — found and fixed on the emulator).
- **16 KB page size**: native libs (ML Kit, graphics-path) are 0x4000-aligned; release APK verified with `zipalign -P 16`.
- Manifest: single activity (launcher; image/text share; `spliter://join` deep link), `AddToSpliter` alias (PROCESS_TEXT), notification-listener service, skip receiver, `POST_NOTIFICATIONS`; the `direct` flavor adds `READ_SMS` + optional telephony feature.
- Icon: indigo→teal adaptive icon with a split coin (monochrome supported); notification icon `ic_stat_spliter`.
- Release versioning: see `app/build.gradle.kts`. Release sizes (v9): direct APK about 47 MB (ML Kit's native OCR library is most of it), Play AAB about 24 MB.

---

## 12. Code map

### Backend
`backend/Code.gs` (~1650 lines, v9): `ACTIONS` table, `validateExpense_`, `splitValues_`, `shares_`, `balances_`, `payment_`, `findTxn_`, `canModify_`, `checkUnlocked_`, sheet helpers (`sheet_` with migration, `rows_`, `setCells_`, `appendByHeader_`), `auth_`, `checkPin_`, `safeText_`, email: `emailKey_`, `sendCode_`, `mail_`, `inviteToken_`, `claimMode_`.

### App – data (`app/src/main/java/com/example/spliter/data`)
| File | Purpose |
|---|---|
| `Models.kt` | Group, Member, Txn (kind, splitType, splitValues), Membership, PaymentInfo, PaymentApps, `editAccess`, script version constants |
| `Api.kt` | `Session` (memberships store) and `Api` HTTP client (all actions, outdated-script handling, demo switch) |
| `SettlementCalculator.kt`, `SplitMath.kt` | balances, suggested payments, split maths + form validation |
| `ExpenseQuery.kt` | sort + filter for the Expenses tab |
| `HomeSummary.kt` | per-group summary and cross-group totals |
| `SmsParser.kt`, `SmsReader.kt`, `SmsStateStore.kt`, `CapturedStore.kt`, `DebitMerge.kt` | debit capture |
| `PaymentParser.kt`, `OcrEngine.kt` | screenshot scan |
| `Invite.kt`, `InviteToken.kt`, `InviteEmails.kt` | `SPL1-` tokens, parse/share text, `spliter://` and https links, Web App URL check, email list parsing and typo hints |
| `Kdf.kt`, `AccountRules.kt` | password → proof (PBKDF2), email rules (`emailKey` etc.), password rules + strength |
| `Account.kt` | `Account`, Keystore-encrypted `AccountStore`, `apiFor()` |
| `BackupCodec.kt` | encrypted backup |
| `ReminderPlanner.kt`, `ReminderText.kt` | reminder logic and share text |
| `PolicyParser.kt` | renders the bundled Markdown policy |
| `DemoBackend.kt` | offline backend |

### App – UI (`ui/`)
`AppViewModel` · `AuthDraft` (step machine) / `AuthWidgets` (`AccountForm`) / `Onboarding` (welcome, create, join-by-invitation, sign-in, session ended) · `Names.kt` (Ledger naming) · `Account` (More → Account) · `Home` · `Dashboard` (Balances) · `AddExpense` · `Expenses` · `ExpenseDetail` · `Payments` (Mark as paid) · `Debits` (the Payments list) · `MoneyIn` (settlement and refund dialogs) · `CaptureWays` · `GroupSettings` · `Reminders` · `BackupScreen`/`BackupSheets` · `Privacy` · `More` · `Help` · `Onboarding` · `ScriptTools` · `Components` (cards, avatar, banners) · `theme/`.

### v8 UI (`ui/`)
`Members.kt` (email invite sheet, pending invitations, add people, role menu, transfer admin) · `GroupSettings.kt` (`GroupMembersScreen`, `GroupSettingsScreen`) · `Dashboard.kt` (leaderboard, sub-members) · `Personal.kt`, `Bills.kt` · `Consent.kt` (consent flow, `DisclosureDialog`) · `Privacy.kt` · `Appearance.kt` (theme, profile) · `HelpPopups.kt` · `QrCode.kt` · `MoneyIn.kt` (settlement / refund dialogs) · `Components.kt` (`ContentWidth`, `SkeletonCard`, `TipBanner`, `UpdatedCaption`). Data: `Permissions.kt`, `InviteToken.kt`, `Bills.kt` (`BillPlanner`), `Categories.kt`, `Consent.kt`, `ThemePrefs.kt`, `DemoBackend.kt`, `MoneyIn.kt` (payer suggestion, refund candidates, refund maths), `SmsParser.kt` (`parseAny`).

### Other
`MainActivity.kt` (five-tab navigation, disclosure dialog, share/deep-link/notification routing, capture-target dialogs, demo banner) · `capture/` (listener, actions, notifications; consent-gated) · `reminder/` (`ReminderWorker`, `DailyCheckWorker`, `BillReminders`, store, notifications) · `AppInfo.kt` (release placeholders).

---

## 13. Local storage on the phone

| SharedPreferences | Contents |
|---|---|
| `spliter_accounts` | **signed-in accounts and session tokens, encrypted** (Android Keystore AES-GCM); unreadable if the key is lost, then you simply sign in again |
| `spliter` | memberships (JSON), active user, last URL |
| `spliter_sms` | Added/Skipped/ignored shops, filters, extra words, clipboard switch |
| `spliter_captured` | parsed debits from notifications/share (≤300, ≤90 days, no text) |
| `spliter_reminders` | reminder settings and last-sent days |
| `spliter_meta` | last backup time, last sheet URL and email (to prefill sign-in) |

All are cleared by *Delete all my data* and excluded from Android backups.

---

## 14. Testing & verification

| Layer | What | Run |
|---|---|---|
| Backend (Node, mock Sheets/Cache/Properties/MailApp) | **53 scenarios**: `run.js` 22 (email codes, tickets, accounts, sessions, lock-out, devices, sheet modes), `invites.js` 12 (email-bound invites, resend/revoke, limits, quota, wrong account, join-on-register), `expenses.js` 6, `v8.js` 13 (roles, sub-members, personal, bills) | `node backend/test/run.js && node backend/test/invites.js && node backend/test/expenses.js && node backend/test/v8.js` |
| Shared vectors | splits, balances, emails, key derivation, password rules, invite tokens, SPLITER4 backups, bank messages; generated from the backend (`node backend/test/gen-vectors.js`) | read by Kotlin, TypeScript and the script |
| Android unit tests (JVM) | **141 tests**: calculators, SplitMath, ExpenseQuery, parsers, money in, BackupCodec (SPLITER4 vectors), QR, WCAG contrast, policy, invites + `InviteEmails`, reminders, demo backend, account rules, KDF + vector parity | `./gradlew :app:testDirectDebugUnitTest` |
| Android UI tests (emulator, Pixel 7 API 33) | **15 tests**: sign-up with an emailed code, create group, sign out/in, wrong password, forgot password; invitation by email from link to joined group, wrong-account rejection, resend/cancel; Ledger on its own sheet with a bill paid; consent flow; money in as settlement and refund (also at font scale 1.6); demo tour of all tabs | `node backend/test/serve.js` (8787) and `node backend/test/serve.js 8788`, `adb reverse` both ports, `./gradlew :app:connectedDirectDebugAndroidTest` (the mock "mailbox" is read through `/debug/code` and `/debug/mails`) |
| PWA reference code | key derivation, money maths, rules, invites, backups, and a live sign-up with emailed code → group → invite → home → logout flow (**19 checks**) | `node --experimental-strip-types docs/pwa/verify.ts [http://localhost:8787/exec]` |
| Browser spike | `docs/pwa/spike.html` (CORS, WebCrypto) against the mock backend | open it on a real iPhone next |

Earlier phases: emulator checks of group creation, Home, demo mode, Mark as paid, Expenses, split form, Privacy page, reminders (notification posted, WorkManager scheduled/cancelled), release APK (R8) start-up, 16 KB alignment. Lint: 0 errors on `directDebug` and `playRelease`.

**Not yet tested on a real phone / real sheet / real iPhone**: a real Apps Script deployment (the backend ran in a Node mock, so `MailApp` delivery, spam placement, its daily quota and Google's latency are untested), live notification capture from real banks, reminders over several days, large sheets, Android 11/12 devices, Safari on iOS.

---

## v9 status (what is built, what is not)
Contract: [`V9_SHARED_SPEC.md`](V9_SHARED_SPEC.md) (roles, sub-member maths, bills and payments are unchanged from [`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md)); web: [`V9_WEB_PLAN.md`](V9_WEB_PLAN.md); Android history: [`V8_ANDROID_PLAN.md`](V8_ANDROID_PLAN.md).

**Built and tested (Android + script v9)**
- **Identity**: verified email + password; emailed 6-digit codes; tickets; forgot password; devices; lock-out. No usernames, recovery codes, admin reset codes or tokens.
- **Invitations**: email-bound, single-use, 7 days, sent by the script; link with the sheet address hidden inside; resend, cancel, status; join in the same call as sign-up/sign-in; in-app invitation for existing accounts; invite emails when creating a group.
- **Sheet modes**: SHARED vs PERSONAL, enforced by the script and checked by the app.
- **Ledger** (renamed from "Money"/personal space) on its own sheet with its own setup; **Add → destination chooser** (group or My ledger).
- **Group settings inside the group**: tabs Balances · Expenses · Payments · Members · Settings.
- **Unchanged from v8**: roles (admin / manager / member / sub-member), leaderboard, sub-member maths, bills and reminders, budgets, consent gates and Privacy center, theme and help pop-ups, Payments with money in/out (settlement, refund, personal income), QR (generate only; the phone camera scans), demo mode, SPLITER encrypted backup (now SPLITER4).
- Policy **2026-11c** (email collection and email sending explained). Data safety form updated in `PLAY_STORE.md`.
- Tests: 141 JVM unit tests, 15 emulator tests, 53 backend scenarios, PWA `verify.ts` 19 checks; lint clean (`directDebug`, `playRelease`); `bundlePlayRelease` and `assembleDirectRelease` build.

**Remaining gaps** (honest list)
- **Email delivery is untested with real Google**: `MailApp` needs the owner to authorise once (sheet menu → *Spliter → Send me a test email*), sends from the owner's account, and a free account is limited to about 100 emails a day (a paid Workspace account about 1500). Codes or invitations may land in spam. The app tells people to check spam and lets them resend.
- The script reports whether an email has an account (`identify`); this is an accepted trade-off.
- The name "Ledger" is a guess; change it in `ui/Names.kt` (one constant plus the copy that uses it).
- Personal entries made from a bank message don't carry the UPI reference or payment app. Reminders use inexact alarms.
- Not verified on a real device, Android 11/12, a real Apps Script deployment or iPhone/Safari.

---

## 15. Version history
| Version | Added |
|---|---|
| v1–v2 | N-user groups, Users/Active/Archive sheets, dashboard, add expense, receipts, close cycle with PIN, multi-group, Material 3 UI, in-app docs |
| v3 | Encrypted backup/restore, script copy/download, screenshot OCR with UPI IDs and payment tags |
| v4 | Separate Backup & transfer screen, Debits tab (SMS inbox), better UPI ID capture |
| v5 | Edit/delete + Deleted_Log, invite with URL, Play-safe capture (notifications, share, select, clipboard), flavors, restricted-settings guide, Home dashboard (4.1), lock + payer rule + sort/filters + Android 11+ (5.0) |
| v6 (6.0) | Uneven splits, recorded payments, reminders & "Remind" messages, leave group, Delete my data, privacy page/notices, policy, demo mode, release build (R8, signing, icon, backup rules, 16 KB), Play docs |
| **v7 (7.0)** | **Accounts**: username + password sign-up inside Create/Join, sign in/out, recovery code, devices, change password, delete account, session-ended handling, migration of old groups; script v7 (sessions, error codes, idempotency, one-call `home`/`snapshot`, claimable placeholders, sheet reset menu); https invite links + App Links; SPLITER2 backups; API docs, TypeScript types, shared test vectors, PWA reference client + spike + guide |
| **v9 (9.0)** | **Clean-slate identity**: verified email + password with emailed codes, email-bound single-use invitations sent by the script, sheet modes, the personal **Ledger** on its own sheet, **Add → group or ledger**, group settings inside the Group tab, SPLITER4 backup, policy 2026-11c; all earlier account/invite code removed; script v9, 53 backend scenarios, 141 unit tests, 15 emulator tests |
| **v8 (8.0)** | **Roles** (admin / manager / member / sub-member, one admin, transfer), **one-time invites** with the web address hidden inside the link, **pending invitations** from people you know, **sub-member fixed amounts** and the new settlement maths, **leaderboard dashboard** (tap a name → their expenses), **personal money** (income/spend, categories, budgets, 6-month view), **bills** with reminders and mark-as-paid into personal money or a group, profile (emoji, colour), appearance (mode, accent, wallpaper colours), help pop-ups, refresh buttons, consent screens and Privacy center (choices, download my data); admin reset codes, QR invites, consent-gated capture, background invitation notices, daily check worker, capture to personal money, SPLITER3 backup, new bottom bar, demo mode for v8; script v8, 47 backend scenarios, 143 unit tests, 13 emulator tests; **8.1:** Payments list with money in (settlement, refund, personal income), Settle up for money out. See "v8 status" above |

---

## 16. Known limits & open items

### Must do before publishing on Google Play
- [ ] **applicationId** – replace `com.example.spliter` (Play rejects `com.example.*`); can't change after publishing. *(Deferred by you.)*
- [ ] Fill `AppInfo.kt`: developer name, contact email, `PRIVACY_POLICY_URL`; host `docs/privacy-policy.md` (e.g. GitHub Pages) and replace the `{{…}}` placeholders in the published copy.
- [ ] Create the upload keystore and `keystore.properties`.
- [ ] Play Console: Data safety form, notification-listener declaration (with a short screen recording of the disclosure), content rating, financial-features declaration, app-access text (use Demo), screenshots, 512×512 icon, 1024×500 feature graphic – all drafted in `docs/PLAY_STORE.md`.
- [ ] Deploy `backend/Code.gs` (v9) on a **fresh sheet**, run *Spliter → Send me a test email* (authorises MailApp), then test with real inboxes: sign-up code, invitation on a second phone, wrong-account rejection, forgot password. Check spam placement and the daily email quota.
- [ ] Choose the web domain: `-PwebAppHost=…` + `/.well-known/assetlinks.json`, and host the PWA, `/delete-account` and the policy there.
- [ ] Build the PWA (see `docs/PWA_GUIDE.md`); run `docs/pwa/spike.html` on a real iPhone first.
- [ ] Test on real devices (Android 11/12, a recent phone) via an Internal testing track; new personal developer accounts may need a closed test period first.

### Product limits
- **Accounts are per Google Sheet.** A person in groups on two sheets has two accounts (same email, verified separately). Emails are unique only within a sheet.
- The server can't enforce password strength (it never sees the password); clients do. Someone who can edit the sheet or script can read/alter that sheet's data and sessions.
- Password reset needs the emailed code, so it needs a working mailbox and the sheet owner's email quota. There is no admin reset any more.
- The email can't be changed after sign-up (delete the account and sign up again); the display name per group can.
- Invitation and code emails are sent from the **sheet owner's** Google account (visible in their *Sent* folder), about 100 a day on a free account. No push notifications, no two-factor sign-in, no Google/Apple sign-in.
- Apps Script is not a production database: ~1-3 s per call, daily quotas, ~10 million cells per sheet, one script lock for all writes.
- Writes need internet; no offline queue. Google Apps Script can take a few seconds per call and has daily quotas.
- Invitations are email-bound, one-time and expire after 7 days; members never see the Web App URL.
- Admin can be transferred (v8); the admin can't leave while others remain.
- Recorded payments can't be edited (remove and record again).
- Single currency (₹); no multi-currency. Personal money has categories and budgets; groups have no per-category reports.
- Notification capture only sees payments that arrive **after** it is switched on; SMS parsing is best-effort and was tested on sample messages, not real bank data.
- A friend can't be pushed a notification by the app; *Remind* sends a message through the user's own share sheet.
- Archived cycles are stored in the sheet but there is no in-app history screen yet.

### Ideas for later (not built)
Google Sign-In (one-tap, no codes; needs a Cloud OAuth client) · two-factor sign-in · ask-to-join approval by the admin · in-app cycle history & CSV export · charts · multiple currencies · translations (Hindi, Tamil) · push-less "settled" confirmation by the receiver.
