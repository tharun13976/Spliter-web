# Spliter – Complete Feature & Implementation Reference

Version **8.0** (versionCode 9) · Backend script **v8** · API version **1** · Android 11 (API 30) → latest (target/compile SDK 37)
Package `com.example.spliter` (**TODO: change before Play release**) · Kotlin 2.2.10 · Jetpack Compose (BOM 2026.02.01) · Material 3 · AGP 9.3.3

Spliter is an expense-splitting Android app for N users and many groups. It has **no server of its own**: a Google Sheet is the database, reached through a Google Apps Script Web App (`backend/Code.gs`) that each group's admin deploys.

> This file is the single reference for what exists, how it works, where the code is and what is still open. Related files: `README.md` (setup & dev), `docs/API.md` + `docs/api/spliter-api.d.ts` (the API contract), `docs/PWA_GUIDE.md` (building the web app / iPhone), `docs/test-vectors/` (shared test data), `docs/privacy-policy.md` (policy, also bundled in the app), `docs/PLAY_STORE.md` (publishing checklist).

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
   │  HTTPS POST  { action, userId, token, ...params }  (text/plain JSON)
   ▼
Google Apps Script Web App  (backend/Code.gs, runs as the sheet owner, "Anyone" can call)
   ▼
Google Sheet  (Groups, Users, Active_Transactions, Archive_*, Deleted_Log)
```

- **One Web App URL per sheet**. A sheet can hold many groups (every row carries `Group_ID`). A phone can belong to many groups, even across different sheets.
- **Identity = a username + password account on that sheet** (v7). Sign-up/sign-in return a random **session token**; every call sends `session` (+ `groupId`). The password never leaves the device: the app derives a proof with PBKDF2 and the script stores only a keyed hash. No Google login. Members who joined before accounts (`userId` + `token`) keep working until `LEGACY_AUTH_CUTOFF` and are moved onto an account with `linkMemberships`. Details: [API.md](API.md).
- **Concurrency**: every request takes the script lock (`LockService`, 20 s) so two writes can't interleave.
- **Money** is integer paise in the app (`Long`); the sheet stores rupees as numbers. Conversion is `Math.round(rupees * 100)`.
- **App layers**: `data/` (models, API client, calculators, parsers, stores) · `ui/` (Compose screens, `AppViewModel`) · `capture/` (notification listener) · `reminder/` (WorkManager).
- **State**: one `AppViewModel` holds memberships, active group, members, transactions, home summaries, filters, drafts. Operations go through `launchOp`, which toggles `loading`, catches errors into `message`, and refreshes the Home summary for the current group.
- **Offline**: not supported for writing. Home keeps the last good numbers when a refresh fails. Demo mode runs fully offline.
- **Script versioning**: `scriptVersion` is returned by `getGroup`; the app compares with `EXPECTED_SCRIPT_VERSION = 6` and shows an "outdated script" banner. Features gated by version: edit/delete (≥4), lock & payer rule (≥5), uneven splits / recorded payments / leave (≥6), **accounts, sessions, one-call `home` / `snapshot`, error codes, idempotency keys (≥7)**.

---

## 2. Database schema (Google Sheet)

Sheets are created automatically on first call, and **missing columns are appended automatically** when a newer script runs (`sheet_()` migration), so old sheets keep working. Header row is frozen.

### Groups
| Column | Meaning |
|---|---|
| Group_ID | `G` + 10 hex chars |
| Group_Name | text (formula-injection-guarded) |
| Invite_Code | 6 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no I, O, 0, 1), unique |
| Admin_User_ID | creator |
| Admin_PIN_Hash | `salt:SHA-256(salt+pin)`; PIN is 4–8 digits |
| Cycle_Type | `MONTHLY` or `TRIP` |
| Settlement_Day | 1–28 for MONTHLY, blank for TRIP |
| Cycle_Start_Date | `yyyy-MM-dd` |
| Cycle_No | starts at 1 |
| Created_At | timestamp |
| Locked / Locked_At | `Y` + timestamp while the admin has locked the group (v5) |

### Users
`User_ID` (`U`+hex, the membership in one group) · `Group_ID` · `Name` · `Status` (`Active`/`Inactive`) · `Role` (`Admin`/`Member`) · `Token` (legacy only; cleared when linked to an account or on leave) · `Joined_At` · `Account_ID` (v7: the account that owns this membership) · `Placeholder` (`Y` for a name-only member the admin added, which a person joining can claim)

### Accounts (v7)
`Account_ID` (`A`+hex) · `Username` (lower-case, unique, 3-24 of `a-z 0-9 . _ -`) · `Display_Name` · `Salt` (random 16 bytes hex, per account) · `Verifier` (HMAC-SHA256(pepper, proof)) · `Recovery_Verifier` · `Status` (`Active`/`Deleted`) · `Created_At` · `Last_Login_At` · `Password_Changed_At`. The *pepper* lives in Script Properties, not in the sheet.

### Sessions (v7)
`Session_ID` · `Account_ID` · `Token_Verifier` (hash of the session token) · `Device_Label` · `Platform` (`ANDROID`/`WEB`/`OTHER`) · `Created_At` · `Last_Used_At` · `Expires_At` (30 days sliding, 180 max) · `Revoked_At`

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

Request: `POST <WebApp /exec URL>` with body `{"action": "...", "userId": "...", "token": "...", ...}`. Response: `{ok: true, data}` or `{ok: false, error}`. `GET` returns `{ok:true, data:{message:'Spliter backend running', version}}` (handy to test the URL in a browser).

| Action | Who | What it does |
|---|---|---|
| `checkUsername` / `checkInvite` / `prelogin` | anyone (throttled) | live username check; "You're joining X" + claimable placeholders; the account's password salt |
| `register` / `login` / `recoverPassword` | anyone | create account (returns session + one-time recovery code) / sign in / reset password with the recovery code (or a one-time code from the sheet menu) |
| `logout` / `logoutAll` / `listSessions` / `revokeSession` | account | end this session / all / list devices / end one |
| `changePassword` / `newRecoveryCode` / `deleteAccount` / `linkMemberships` | account | change password (ends other sessions) / new recovery code / delete the account / move old-style groups onto the account |
| `home` / `snapshot` | account / member | all groups with my balance in one call / one group's group+members+expenses+balances+suggestions in one call |
| `createGroup` | account (legacy: anyone) | name, 4–8 digit pin, cycleType, settlementDay → creates group + admin membership, returns ids and invite code |
| `joinGroup` | account (legacy: anyone with a code) | inviteCode + name (or `claimUserId` to take over a name-only member) → membership; returns the existing one if already a member |
| `getGroup` | member | group info incl. `isAdmin`, `scriptVersion`, `locked` |
| `updateSettlement` | admin | change MONTHLY/TRIP and the day |
| `setLock` | admin | lock/unlock (`Locked`, `Locked_At`) |
| `rotateToken` | legacy member | new legacy token (old-style backup import) |
| `listUsers` | member | members with status and role |
| `addUser` | admin | add a name-only member (`Placeholder`); whoever joins with the invite can claim it |
| `removeUser` | admin | mark Inactive (admin can't be removed). History stays correct |
| `addExpense` | member (blocked when locked, except admin) | validates and appends; returns `transactionId` |
| `updateExpense` | admin or payer (blocked when locked unless admin) | re-validates, rewrites row, stamps `Updated_*`; refuses payments |
| `deleteExpense` | admin or payer; for payments also the receiver | logs to `Deleted_Log`, deletes the row (frees the UPI ref) |
| `recordPayment` | the payer or admin; **allowed while locked** | stores a `PAYMENT` row |
| `leaveGroup` | member (admin only if alone) | Status → Inactive, Token cleared |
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

Bottom navigation (v8): **Home · Group · ➕ · Money · More**; the Group tab has Balances / Expenses / Payments / Members. Top bar shows the app on Home, or the group name (tap to switch) elsewhere.

### 5.1 Welcome, sign-up and sign-in (accounts, v7)
**Welcome:** *Create a group* · *Join a group* · *I already have an account: Sign in* · *Restore from backup* · *Try the demo*. If you are already signed in somewhere, the card shows "Signed in as …" and offers only Create / Join / Sign in to another sheet.

**New users create a username and password inside the Create and Join flows** (one reusable "Your account" step):
- **Create a group (3 steps):** 1) get the script and paste the Web App URL (checked: must be a `script.google.com/macros/s/…/exec` address, script version ≥ 7) → 2) **Your account** → recovery code → 3) group name, admin PIN, settlement type.
- **Join a group (3 steps):** 1) paste invite / open the link (code + URL), the invite is checked and shows "You're joining **Goa trip**" before asking for anything → 2) **Your account** → recovery code → 3) your name in the group, or **claim** the name-only member the admin added.
- **Your account** has two tabs. **Create account:** username with live ✓ available / ✗ taken (+ suggestions), display name, password + confirm with show/hide and a strength meter (≥ 8 chars, ≠ username, not a common password), privacy-policy consent line. **Sign in:** username + password, *Forgot password?*.
- **Recovery code:** `XXXX-XXXX-XXXX-XXXX`, shown once, Copy / Share, must tick "I saved my recovery code" before Continue.
- **Forgot password:** username + recovery code + new password → signed in, new recovery code shown, old sessions ended.
- **Existing installs (migration):** a banner "Create an account to keep your groups" opens the same form; after sign-up/sign-in the old-style groups on that sheet are linked to the account automatically.
- **Session ended** (signed out elsewhere, password changed, unused for 30 days): the app shows "Welcome back" sign-in with the username prefilled; groups and expenses are unaffected.
- **Per sheet:** an account exists on one backend; a person in groups on two sheets signs in to both (the sign-in screens remember the last URL/username and list the sheets you are already signed in to).
- Deep links: `https://<WEB_APP_HOST>/join?u=<url>&c=<code>` (Android App Links, needs a verified domain) and `spliter://join?u=<url>&c=<code>`; shared invite text opens the Join flow pre-filled.

**More → Account:** name, username, sheet; **Your devices** (this device, others with last-used time, *Sign out* per device); **Change password** (ends other sessions); **New recovery code**; **Sign out of all devices**; **Sign out on this phone** (optional "also clear saved bank-payment items"); **Delete my account** (password re-entry; leaves all groups; refused for an admin whose group still has members).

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
| Group & members | Invite card, **🔒 Lock entries** (admin), members (add/remove), settlement type/day, create/join another group, **Leave or remove this group** |
| Reminders | per-group settings, time, test reminder ([section 7](#7-reminders)) |
| Backup & transfer | [section 8](#8-backup--transfer) |
| Privacy & data | summary, Delete my data, full policy |
| Backend script | version status, Copy / Download / Share the script, redeploy steps |
| Help & guide | everyday steps, setup steps, FAQ |

**Invite card**: shows the code and the Web App URL; buttons **Copy URL + code** (two plain lines, primary), Copy code, Copy URL, Copy full invite (message with steps and the `spliter://` link), Share. Note: anyone with URL + code can join.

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

With accounts a new phone can simply sign in; the backup file is still there for people who prefer it, and for groups joined the old way.
- **Export** all groups or chosen ones in one tap → `.spliter` file. Format `SPLITER3:` (reads 1, 2 and 3) + Base64(salt16 ‖ iv12 ‖ AES-256-GCM ciphertext+tag), the header text is the authenticated data; key = PBKDF2-HMAC-SHA256, 210 000 iterations, passphrase ≥ 8 characters. Test vectors for both formats: `docs/test-vectors/backup.json` (the PWA can decrypt them: `docs/pwa/backup.ts`).
- v3 adds each membership's **role** and a **personal-space flag**, and the chosen **theme** (restored on import). Consent choices, passwords and sessions are never included. Contains each group (URL, ids, names, invite code), the **accounts to sign in to again (sheet URL + username, never passwords or sessions)** and the Added/Skipped bank-message marks. Groups joined the old way (before accounts) still carry their access key, so the file is sensitive. **Never** the admin PIN. Demo groups are excluded.
- **Import** (also from the welcome screen): choose file, passphrase, review found groups; for old-style groups *Disable access on the old phone* (rotates tokens, default on). For account groups the app then asks you to sign in (username prefilled) and loads the groups from the sheet. SPLITER1 files from older versions still open.
- Shows last backup date and warns when older than 30 days or never.

---

## 9. Privacy, security & data deletion

### Where privacy is declared in the app
Welcome/Create/Join (note + link) · Add expense (sent-to-sheet note) and Quick add (on-device note) · Payments Sources and the notification-access disclosure dialog · Reminders · Invite card · Backup & transfer · **More → Privacy & data** (summary, Delete, full policy) · Help FAQs · `PrivacyNote` shows the full policy in a sheet. The policy text is `docs/privacy-policy.md`, bundled into assets at build time (so the app and the published copy are identical); placeholders come from `AppInfo.kt`.

### Data flow
- To the group's sheet (HTTPS): username, names, ids, a keyed hash of the password-derived proof and of the recovery code, sessions (token hash, device name, platform, times), expenses, split details, optional payment details, settings, PIN hash, delete log.
- Phone only: accounts (sheet URL, username) and session tokens (encrypted with an Android Keystore key), the groups list, parsed debit fields (no message text), Added/Skipped marks, filters, reminder settings, last backup date.
- Read on device, never stored/uploaded: SMS inbox (direct build), notifications, clipboard, screenshots (ML Kit on-device).
- No analytics, ads, crash reporting or Spliter server.

### Security measures
- **Passwords:** stretched on the device (PBKDF2-SHA256, 210 000 rounds, random per-account salt) into a 32-byte proof; the script stores only `HMAC-SHA256(pepper, proof)` (the pepper is in Script Properties, not in the sheet). The password itself is never sent, so a malicious or compromised backend cannot learn it, and a proof cannot be replayed on another backend (different salt). The server can't enforce password strength, so clients do (≥ 8, not the username, not a common password).
- **Sessions:** 256-bit random tokens stored hashed; 30-day sliding expiry, 180-day cap; revocable per device; ended by password change / recovery / account deletion. **Lock-out:** 5 wrong attempts per username in 15 minutes → locked 15 minutes (uniform error text, fake salt for unknown names, so usernames can't be probed). Registration and invite checks are throttled.
- Random ids; PIN stored as salted SHA-256; admin-only actions checked server-side; every write validated server-side; formula-injection guard; script lock for writes, lock-free reads; idempotency keys on writes.
- **Honest limits:** whoever can edit the sheet/script can read or change that sheet's data and sessions; a look-alike backend can still collect a username and a (stretched) password it is given, so the apps only accept `script.google.com` URLs and show which backend you are signing in to.
- `allowBackup=false` and data-extraction rules exclude everything (sessions never go to cloud/device-transfer backups); the Play build requests only `INTERNET` and `POST_NOTIFICATIONS` (the `direct` build adds `READ_SMS`).
- Notification listener ignores Spliter's own notifications; lock-screen-safe notification text.
- Invite = Web App URL + code: whoever has both can join (documented; no code rotation yet).

### Deleting data
- **Leave group** (`leaveGroup`): Inactive in the sheet and removed from the phone (*Only remove from this phone* exists only for old-style groups, because for account groups the sheet decides what you see).
- **Delete my account** (`deleteAccount`, More → Account): leaves every group, ends all sessions, blanks display name, salt, password and recovery data, renames the username to `deleted-<id>` (so it can be reused). Expenses keep the member name. Refused while you are admin of a group with other members. The PWA needs a public `/delete-account` page too (Play requirement).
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
| `./gradlew :app:testDirectDebugUnitTest` | 109 unit tests |
| `./gradlew :app:connectedDirectDebugAndroidTest` | emulator UI tests (needs `node backend/test/serve.js` + `adb reverse tcp:8787 tcp:8787`) |
| `-PwebAppHost=app.example.com` (any build) | domain for https invite links and App Links |
| `./gradlew :app:lintDirectDebug :app:lintPlayRelease` | lint (0 errors) |

- Gradle copies `backend/Code.gs` and `docs/privacy-policy.md` into `app/src/main/assets/` on every build.
- **Signing**: copy `keystore.properties.example` → `keystore.properties` (git-ignored) with storeFile, passwords, alias.
- **R8**: enabled for release; `proguard-rules.pro` keeps the notification service, WorkManager worker and its Room database constructor (without this the release app crashed at start — found and fixed on the emulator).
- **16 KB page size**: native libs (ML Kit, graphics-path) are 0x4000-aligned; release APK verified with `zipalign -P 16`.
- Manifest: single activity (launcher; image/text share; `spliter://join` deep link), `AddToSpliter` alias (PROCESS_TEXT), notification-listener service, skip receiver, `POST_NOTIFICATIONS`; the `direct` flavor adds `READ_SMS` + optional telephony feature.
- Icon: indigo→teal adaptive icon with a split coin (monochrome supported); notification icon `ic_stat_spliter`.
- Release versioning: `versionCode 8`, `versionName 7.0` (in `app/build.gradle.kts`).

---

## 12. Code map

### Backend
`backend/Code.gs` (~920 lines): `ACTIONS` table, `validateExpense_`, `splitValues_`, `shares_`, `balances_`, `payment_`, `findTxn_`, `canModify_`, `checkUnlocked_`, sheet helpers (`sheet_` with migration, `rows_`, `setCells_`, `appendByHeader_`), `auth_`, `checkPin_`, `newInvite_`, `safeText_`.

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
| `Invite.kt` | build/parse invites, `spliter://` and https links, Web App URL check |
| `Kdf.kt`, `AccountRules.kt` | password → proof (PBKDF2), username/password rules + strength |
| `Account.kt` | `Account`, Keystore-encrypted `AccountStore`, `apiFor()` |
| `BackupCodec.kt` | encrypted backup |
| `ReminderPlanner.kt`, `ReminderText.kt` | reminder logic and share text |
| `PolicyParser.kt` | renders the bundled Markdown policy |
| `DemoBackend.kt` | offline backend |

### App – UI (`ui/`)
`AppViewModel` · `AuthDraft` / `AuthWidgets` / `Onboarding` (welcome, sign-up, sign-in, recovery, session ended) · `Account` (More → Account) · `Home` · `Dashboard` (Balances) · `AddExpense` · `Expenses` · `ExpenseDetail` · `Payments` (Mark as paid) · `Debits` (the Payments list) · `MoneyIn` (settlement and refund dialogs) · `CaptureWays` · `GroupSettings` · `Reminders` · `BackupScreen`/`BackupSheets` · `Privacy` · `More` · `Help` · `Onboarding` · `ScriptTools` · `Components` (cards, avatar, banners) · `theme/`.

### v8 UI (`ui/`)
`Members.kt` (invite sheet + QR, add people, role menu, transfer admin, reset password) · `Dashboard.kt` (leaderboard, sub-members) · `Personal.kt`, `Bills.kt` · `Consent.kt` (consent flow, `DisclosureDialog`) · `Privacy.kt` · `Appearance.kt` (theme, profile) · `HelpPopups.kt` · `QrCode.kt` · `MoneyIn.kt` (settlement / refund dialogs) · `Components.kt` (`ContentWidth`, `SkeletonCard`, `TipBanner`, `UpdatedCaption`). Data: `Permissions.kt`, `InviteToken.kt`, `Bills.kt` (`BillPlanner`), `Categories.kt`, `Consent.kt`, `ThemePrefs.kt`, `DemoBackend.kt`, `MoneyIn.kt` (payer suggestion, refund candidates, refund maths), `SmsParser.kt` (`parseAny`).

### Other
`MainActivity.kt` (five-tab navigation, disclosure dialog, share/deep-link/notification routing, capture-target dialogs, demo banner) · `capture/` (listener, actions, notifications; consent-gated) · `reminder/` (`ReminderWorker`, `DailyCheckWorker`, `BillReminders`, store, notifications) · `AppInfo.kt` (release placeholders).

---

## 13. Local storage on the phone

| SharedPreferences | Contents |
|---|---|
| `spliter_accounts` | **signed-in accounts and session tokens, encrypted** (Android Keystore AES-GCM); unreadable if the key is lost, then you simply sign in again |
| `spliter` | memberships (JSON; `token` only for old-style groups), active user, last URL |
| `spliter_sms` | Added/Skipped/ignored shops, filters, extra words, clipboard switch |
| `spliter_captured` | parsed debits from notifications/share (≤300, ≤90 days, no text) |
| `spliter_reminders` | reminder settings and last-sent days |
| `spliter_meta` | last backup time, last sheet URL and username (to prefill sign-in) |

All are cleared by *Delete all my data* and excluded from Android backups.

---

## 14. Testing & verification

| Layer | What | Run |
|---|---|---|
| Backend (Node, mock Sheets/Cache/Properties) | accounts, sessions, lock-out, recovery, sheet-menu reset, devices, claim placeholders, legacy auth + cutoff + linking, v6→v7 sheet upgrade, idempotency, `home`/`snapshot`, split types, payments, lock, leave, archive (**47 scenarios** across `run.js` 21, `expenses.js` 6, `v8.js` 20) | `node backend/test/run.js && node backend/test/expenses.js` |
| Shared vectors | splits, balances + suggestions, usernames, key derivation, password rules, invites, backups; generated from the backend (`node backend/test/gen-vectors.js`) | read by Kotlin, TypeScript and the script |
| Android unit tests (JVM) | **143 tests**: calculators, SplitMath, ExpenseQuery, parsers, DebitMerge, BackupCodec (SPLITER1/2/3 vectors), QR round-trip, WCAG contrast of every accent, policy tables, personal demo, invites (+ https link), reminders, policy, demo backend, account rules, KDF + vector parity | `./gradlew :app:testDirectDebugUnitTest` |
| Android UI tests (emulator) | **13 tests**: real sign-up / recovery-code / create group / sign out / sign in / wrong password / taken username / ended session screens against the mock backend; PBKDF2 vectors on the Android runtime; consent flow; one-time invite join; personal money + bill paid; a demo tour of all five tabs; money in as a settlement and as a refund in the demo group (also run at font scale 1.6) | `node backend/test/serve.js`, `adb reverse tcp:8787 tcp:8787`, `./gradlew :app:connectedDirectDebugAndroidTest` (skipped when the mock backend isn't reachable) |
| PWA reference code | key derivation, money maths, rules, invites, backups, and a live register → group → home → logout flow | `node --experimental-strip-types docs/pwa/verify.ts [http://localhost:8787/exec]` |
| Browser spike | `docs/pwa/spike.html` ran green in headless Chrome against the mock backend (CORS, WebCrypto) | open it on a real iPhone next |

Earlier phases: emulator checks of group creation, Home, demo mode, Mark as paid, Expenses, split form, Privacy page, reminders (notification posted, WorkManager scheduled/cancelled), release APK (R8) start-up, 16 KB alignment. Lint: 0 errors on `directDebug` and `playRelease`.

**Not yet tested on a real phone / real sheet / real iPhone**: live notification capture from real banks, reminders over several days, a real Apps Script deployment (the backend ran in a Node mock; Google's runtime, quotas and latency are untested), large sheets, Android 11/12 devices, Safari on iOS.

---

## v8 status (what is built, what is not)
Design and contract: [`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md); plans: [`V8_ANDROID_PLAN.md`](V8_ANDROID_PLAN.md), [`V8_WEB_PLAN.md`](V8_WEB_PLAN.md).

**Built and tested (Android + script v8)**
- **Backend**: roles + one permission table (`can_`, exported as `roles.json`), one-time invites (hashed codes, expiry, revoke, guess limit, claim a placeholder), pending invitations (`listPeople`, `addPeople`, `respondInvitation`), `setRole`, `transferAdmin`, `setGroupSettings`, `renameMember`, `setSubAmount` + `calc_` (sub-member maths), `updateProfile`, personal spaces, categories, income, budgets, bills (`saveBill`, `markBillPaid`, `skipBill`, `deleteBill`), `exportMyData`, and **`createResetCode`** (admin gives a member a 15-minute single-use code; see below).
- **Navigation**: bottom bar **Home · Group · ➕ · Money · More**. Group has inner tabs Balances / Expenses / Payments / Members; Money has Overview / Entries / Bills. Content is capped at 640 dp on tablets. Tab labels stay on one line at large font sizes (tested at 1.6x).
- **Home / dashboard**: leaderboard with payer drill-down, sub-member card and fixed amounts, invitations, bills due, personal month card.
- **Invites**: opaque link + code, **QR code** (invite sheet and "Sign in on another device"; scanning is done by the phone's own camera app by design: an invite is one-time, so an in-app scanner isn't worth the extra size and permission), pending invitations, optional background notices.
- **Admin reset**: Members menu → *Reset password…* creates a one-time code (only for people whose every group you administer and who have no personal space; otherwise `RESET_NOT_ALLOWED`). The member enters it in *Forgot password* instead of the recovery code.
- **Consent gates real behaviour**: screenshot scan (camera/gallery), SMS inbox, notification capture, bill reminders and invitation notices each need their consent choice; a disclosure dialog asks on first use. Existing users' running features are pre-ticked.
- **Background**: `DailyCheckWorker` (WorkManager, no new permission) re-schedules bill alarms and announces new invitations once. Bill notifications have **Mark paid / Snooze 1 h / Tomorrow**.
- **Money in (v8.1)**: the Payments list (was Debits) now also shows credits, refunds and "X paid you" messages and screenshots as **money in**; each can become a **settlement** (`recordPayment`), a **refund** taken off an expense (`updateExpense`, shares drop in proportion) or **personal income**, with the person's own wording and no preset reasons. Money out gets **Settle up**. Details: section 6.3a. Privacy policy 2026-11b. Shared vectors: `docs/test-vectors/messages.json`.
- **Capture target**: shared screenshots and bank messages can go to a group or to *My personal money* (prefilled entry).
- **Backup**: SPLITER3 (roles, personal flag, theme).
- **Demo mode** covers roles (manager, sub-member with a fixed amount), the leaderboard and a personal space with entries, budgets and bills.
- **Polish**: skeleton loading, first-visit tip banners (+ "Show the tips again" in Help), refresh buttons and "Updated …" captions, auto-refresh after 60 s in the background, WCAG-checked colours.
- **Policy**: `privacy-policy.md` restructured (60-second summary, what-goes-where table, controls, change log; 16+).
- **Release build**: R8 keep rules for ML Kit/Firebase component registrars and WorkManager workers (without them OCR would fail in release).
- Tests: 143 JVM unit tests, 13 emulator tests, 47 backend scenarios, PWA `verify.ts` (7 checks); lint clean (`directDebug`, `playRelease`); `bundlePlayRelease` and `assembleDirectRelease` build; release APK starts without errors.

**Remaining gaps** (honest list)
- Personal entries made from a bank message don't carry UPI reference / payment app.
- Reminders use inexact alarms (can be a few minutes late).
- Group Members section is reachable from both the Group tab and More.
- Not verified on a real device, on Android 11/12, with a real Apps Script deployment, or on iPhone/Safari.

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
| **v8 (8.0)** | **Roles** (admin / manager / member / sub-member, one admin, transfer), **one-time invites** with the web address hidden inside the link, **pending invitations** from people you know, **sub-member fixed amounts** and the new settlement maths, **leaderboard dashboard** (tap a name → their expenses), **personal money** (income/spend, categories, budgets, 6-month view), **bills** with reminders and mark-as-paid into personal money or a group, profile (emoji, colour), appearance (mode, accent, wallpaper colours), help pop-ups, refresh buttons, consent screens and Privacy center (choices, download my data); admin reset codes, QR invites, consent-gated capture, background invitation notices, daily check worker, capture to personal money, SPLITER3 backup, new bottom bar, demo mode for v8; script v8, 47 backend scenarios, 143 unit tests, 13 emulator tests; **8.1:** Payments list with money in (settlement, refund, personal income), Settle up for money out. See "v8 status" above |

---

## 16. Known limits & open items

### Must do before publishing on Google Play
- [ ] **applicationId** – replace `com.example.spliter` (Play rejects `com.example.*`); can't change after publishing. *(Deferred by you.)*
- [ ] Fill `AppInfo.kt`: developer name, contact email, `PRIVACY_POLICY_URL`; host `docs/privacy-policy.md` (e.g. GitHub Pages) and replace the `{{…}}` placeholders in the published copy.
- [ ] Create the upload keystore and `keystore.properties`.
- [ ] Play Console: Data safety form, notification-listener declaration (with a short screen recording of the disclosure), content rating, financial-features declaration, app-access text (use Demo), screenshots, 512×512 icon, 1024×500 feature graphic – all drafted in `docs/PLAY_STORE.md`.
- [ ] Redeploy `backend/Code.gs` (v8) as a **New version** and test with a fresh sheet (create account, create group, join with a second phone, sign out, forgot password). Set `LEGACY_AUTH_CUTOFF` later, once everyone has an account.
- [ ] Choose the web domain: `-PwebAppHost=…` + `/.well-known/assetlinks.json`, and host the PWA, `/delete-account` and the policy there.
- [ ] Build the PWA (see `docs/PWA_GUIDE.md`); run `docs/pwa/spike.html` on a real iPhone first.
- [ ] Test on real devices (Android 11/12, a recent phone) via an Internal testing track; new personal developer accounts may need a closed test period first.

### Product limits
- **Accounts are per Google Sheet.** A person in groups on two sheets has two accounts (the apps help reuse the same username/password). Usernames are unique only within a sheet.
- The server can't enforce password strength (it never sees the password); clients do. Someone who can edit the sheet or script can read/alter that sheet's data and sessions.
- Group admins can issue a one-time reset code (v8) only for members who belong to no other group (and have no personal space), so they can't take over someone's other groups; otherwise recovery is by the member's recovery code or by someone with edit access to the sheet (menu **Spliter → Reset a password**).
- A username can't be changed after sign-up; the display name per group can.
- No server push (only on-device reminders and the daily invitation check), no email, no two-factor sign-in, no Google/Apple sign-in.
- Apps Script is not a production database: ~1-3 s per call, daily quotas, ~10 million cells per sheet, one script lock for all writes.
- Writes need internet; no offline queue. Google Apps Script can take a few seconds per call and has daily quotas.
- Invites are one-time and expire (v8) and members never see the Web App URL; the legacy 6-letter code can still be switched on per group.
- Admin can be transferred (v8); the admin can't leave while others remain.
- Recorded payments can't be edited (remove and record again).
- Single currency (₹); no multi-currency. Personal money has categories and budgets; groups have no per-category reports.
- Notification capture only sees payments that arrive **after** it is switched on; SMS parsing is best-effort and was tested on sample messages, not real bank data.
- A friend can't be pushed a notification by the app; *Remind* sends a message through the user's own share sheet.
- Archived cycles are stored in the sheet but there is no in-app history screen yet.

### Ideas for later (not built)
Two-factor sign-in · ask-to-join approval by the admin · in-app cycle history & CSV export · charts · multiple currencies · translations (Hindi, Tamil) · push-less "settled" confirmation by the receiver.
