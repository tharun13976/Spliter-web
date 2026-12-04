# Spliter Web — Authoritative Agent Build Specification

**Contract version:** v9 web parity  
**Backend contract:** Apps Script v9, API version 1  
**Primary browser target:** iPhone Safari; also installed Home-Screen PWA, Android Chrome, and desktop  
**Implementation rule:** build the web application in this directory. Do not edit `backend/Code.gs` to make the web UI easier.

---

## 1. Product definition

Spliter is an expense-sharing and personal-finance PWA. It has no Spliter-owned server. A Google Sheet is the database and an owner-deployed Apps Script Web App is the API.

There are two sheet modes:

- **SHARED:** many accounts, many groups, group expenses, roles, invitations, sub-members, and settle-ups.
- **PERSONAL:** exactly one account, one Ledger group, personal entries, categories, budgets, bills, and bill history.

A web user may be signed in to several backend URLs. The client stores a separate account/session per backend. An account is not global and the same email on another sheet is a different account.

### 1.1 Scope

Implement every browser-possible Android v9 feature. Do not postpone core parity into “future ideas.”

Browser-possible includes:

- accounts, sessions, devices, profile, themes;
- groups, members, roles, invitations, locks, settlement cycles;
- expenses, split types, balances, payments, money parsing, refunds;
- Ledger, budgets, bills, categories, calendar exports;
- encrypted backup/restore;
- offline reading of previously cached data;
- demo mode implemented against an in-memory adapter.

Explicitly impossible or non-goals:

- read the SMS inbox;
- listen to notifications from other apps;
- add a browser Share Target on iPhone;
- Web Push without a new server;
- reliable background settlement or bill notification delivery;
- universal-link a PWA into its separately stored installed instance;
- protect session storage with the same guarantees as Android Keystore.

For these, provide the documented browser substitutes, not fake permission prompts or nonfunctional settings.

---

## 2. Mandatory stack and project shape

### 2.1 Stack

- Vite
- React 18+ with function components/hooks
- TypeScript in `strict` mode
- React Router
- TanStack Query for remote/cache state
- Zustand for local application/session/preferences state, or a small equivalent if Zustand is unavailable
- Vitest and React Testing Library
- Playwright for iPhone and Pixel browser profiles
- `vite-plugin-pwa` / Workbox
- `lucide-react`
- `date-fns`
- `qrcode` for generation only
- CSS Modules or Tailwind; choose one and do not mix systems
- Tesseract.js only as a lazy dynamic import if screenshot OCR is enabled
- hand-written SVG for charts; do not add a chart framework

Do not add analytics, ads, hosted fonts, third-party scripts, trackers, cookie banners, or a custom server dependency.

### 2.2 Required source layout

```text
web/
  index.html
  package.json
  vite.config.ts
  tsconfig.json
  README.md
  AGENT_BUILD_SPEC.md
  ACCEPTANCE_CHECKLIST.md
  public/
    manifest.webmanifest
    sw.js or PWA-generated equivalent
    icons/
    _headers
    _redirects
  scripts/
  src/
    main.tsx
    App.tsx
    router.tsx
    styles.css
    api/
      spliter-api.d.ts        # copy ../docs/api/spliter-api.d.ts
      client.ts               # copy/adapt ../docs/pwa/spliterClient.ts
    core/
      backup.ts
      bills.ts
      categories.ts
      errors.ts
      ics.ts
      invite.ts
      messages.ts
      money.ts
      moneyIn.ts
      permissions.ts
      rules.ts
      splits.ts
      subshares.ts
    features/
      auth/
      home/
      groups/
      expenses/
      payments/
      members/
      settings/
      ledger/
      bills/
      account/
      privacy/
      backup/
      help/
      demo/
    store/
      session.ts
      spaces.ts
      preferences.ts
      messageCache.ts
      database.ts
    ui/
    test/
```

Keep cryptography, calculations, parsers, date recurrence, permission checks, and query filtering outside React components.

### 2.3 Reference logic to reuse

Copy/adapt these files from `../docs/pwa/` and preserve their tested semantics:

- `spliterClient.ts`
- `money.ts`
- `rules.ts`
- `invite.ts`
- `backup.ts`
- `verify.ts` patterns/tests

Do not copy vector JSON into the web. Tests should import `../docs/test-vectors/*.json` from repository tests.

---

## 3. Architecture and state

### 3.1 Backend identity and “space” model

Represent a backend account session as:

```ts
type BackendSession = {
  backendId: string;       // stable safe hash/key for the /exec URL
  scriptUrl: string;       // visible only in admin/setup flows
  email: string;
  salt: string;
  sessionToken: string;
  account: Account;
  memberships: MembershipRef[];
};
```

Represent a destination as:

```ts
type Space = {
  backendId: string;
  groupId: string;
  userId: string;
  kind: 'GROUP' | 'PERSONAL';
  groupName: string;
  role: Role;
};
```

Never infer the Ledger or Add destination from only the currently open group. Build every write request from the explicit destination `Space`; this prevents a personal entry being sent to a group.

### 3.2 Browser persistence

Use IndexedDB for structured persistence:

- backend sessions (email, salt, token, account, memberships);
- last-good `home` and `snapshot` responses;
- selected space and last Add destination;
- parsed payment-message fields and marks;
- local theme and consent cache;
- small bill/outbox metadata needed to finish `markBillPaid` after a successful expense write.

Use `localStorage` only for tiny pre-paint preferences such as theme/accent if necessary. Do not put secrets in URLs, query params, service-worker caches, logs, analytics, or exported files.

Treat IndexedDB as browser-readable, not encrypted storage. Do not claim keystore-equivalent encryption. A user signing out removes that backend's session token. “Clear this browser” removes all Spliter local state.

### 3.3 Remote state

- Query Home once per backend session; combine results client-side.
- Query group data using one `snapshot` call per group.
- Prefer `home` and `snapshot` over multiple `getGroup`/users/transactions/balances calls.
- Query keys must contain `backendId` and `groupId` where relevant.
- Cache and render last good data while refreshing.
- Never cache POST API replies in a service worker.
- Invalidate relevant queries after every successful write.
- Refetch when tab visibility resumes if data is older than 60 seconds.
- Parallelize Home refresh across backends. A failed backend must not hide successful groups.
- Pull-to-refresh is required for mobile Home, group tabs, Invitations, Ledger, Bills, and Devices.
- “Updated X ago” is required on refreshed data.

### 3.4 Offline behavior

Read-only offline mode is required:

- app shell and cached Home/group/Ledger/Bill views load;
- clear banner: “Offline — showing saved data”;
- writes are disabled or fail clearly and are not silently queued, except the tiny two-step bill-payment outbox defined below;
- do not promise eventual write synchronization.

On a failed network operation, preserve forms and local input so retry does not erase the user's work.

---

## 4. Backend transport and validation

### 4.1 POST request envelope

Every API call must send:

```http
POST <script /exec URL>
Content-Type: text/plain;charset=utf-8

{"action":"...", ...}
```

Do not use `application/json`, `Authorization`, cookies, or preflight-triggering custom headers. Follow redirects.

`GET <scriptUrl>` must be called before owner setup and before using an unknown backend URL. Accept only Apps Script Web App URLs supported by the existing `isScriptUrl` helper. The result must have:

- `accounts === true`
- `identity === 'email'`
- `apiVersion === 1` or a compatible version
- `version >= 9`
- mode in `'' | 'SHARED' | 'PERSONAL'`

Show an outdated-script action when version is lower than 9 or a newer action returns `UNKNOWN_ACTION`.

### 4.2 Response/error handling

Branch on `code`, never on human `error` text. Ignore unknown response fields for forward compatibility.

Handle all codes in `docs/api/spliter-api.d.ts`, including:

- `AUTH_REQUIRED`, `SESSION_EXPIRED`: preserve route/space and show sign-in with remembered email.
- `BAD_CREDENTIALS`: same generic wording for unknown email and wrong password.
- `ACCOUNT_LOCKED`: say wait 15 minutes or reset password.
- `BAD_CODE`, `CODE_EXPIRED`, `TICKET_INVALID`: do not automatically issue or verify another code.
- `EMAIL_TAKEN`: route to sign-in.
- `EMAIL_FAILED`, `EMAIL_LIMIT`: explain owner authorization/quota; invitation creation may still return handoff data.
- `RATE_LIMITED`: show backoff; do not tight-retry.
- `INVITE_*`: show specific invitation states and masked invited email where present.
- `WRONG_SHEET_MODE`, `PERSONAL_SHEET_TAKEN`: stop and direct the user to a separate sheet.
- `FORBIDDEN`, `GROUP_LOCKED`: refresh role/group state, then explain.
- `DUPLICATE`: point to the repeated reference and preserve form data.
- `BAD_PIN`, `ROLE_INVALID`, `SUB_AMOUNT_TOO_HIGH`, `SUB_NOT_ALLOWED_IN_SPLIT`, `ADMIN_TRANSFER_REQUIRED`: contextual form error.
- `VALIDATION`: display the server's safe human sentence.
- `UNKNOWN_ACTION`: update-script instructions.
- `ERROR`: generic retryable error with no raw stack/body.

Never display a raw script URL to a group member. It is allowed on admin/setup/script-tools screens only, and encrypted backups may contain it.

### 4.3 Idempotency

Generate one 8–64 character `[A-Za-z0-9_-]` request ID per user action for:

- `createGroup`
- `joinGroup`
- `addExpense`
- `updateExpense`
- `deleteExpense`
- `recordPayment`

Reuse the same ID when retrying that exact action. Do not blindly retry `sendEmailCode`, `verifyEmailCode`, or `register`.

### 4.4 Password cryptography

Password KDF is mandatory and exact:

```text
proof = hex(PBKDF2-HMAC-SHA256(
  utf8(NFKC(password)),
  hexDecode(salt),
  iterations from identify (normally 210000),
  32 output bytes
))
```

Do not trim a password. Run PBKDF2 in a Web Worker if it materially blocks UI.

Register salt: 16 random bytes from `crypto.getRandomValues`, rendered as 32 hex characters.

Never store or log the password. Never send it in a request. Cache only salt, proof is transient.

Client password rules are exact: 8–128 characters; not equal case-insensitively to the full email or local part; not in the shared common-password list; confirm must match.

### 4.5 Email identity

Use `emailKey` exactly and verify it with `emails.json`:

- trim and lower-case;
- Gmail/Googlemail: remove dots and `+tag`, normalize domain to `gmail.com`;
- other domains: only trim/lower-case.

Other than display/address normalization, do not silently change a user's intended email.

---

## 5. Navigation and route contract

Use history routing with SPA fallback. `/#/` is acceptable only if hosting cannot provide fallback. Invitation URLs must be `https://<domain>/join#SPL1-…`.

### 5.1 Main authenticated shell

Mobile <= 767px: bottom navigation with safe-area padding:

1. **Home**
2. **Groups**
3. circular **Add**
4. **Ledger**
5. **More**

Desktop/tablet: left rail with the same labels and a content column max width 720px (wider pages may use bounded multi-column cards, but reading/forms remain 720px max).

Routes may differ internally, but all destination states need deep-link-safe URLs.

### 5.2 Public/auth routes

- `/welcome`
- `/signup`
- `/signin`
- `/forgot`
- `/create-group`
- `/join`
- `/restore`
- `/privacy`
- `/terms`
- `/delete-account`
- `/help/:topic`

### 5.3 Authenticated routes

Suggested stable structure:

- `/home`
- `/groups`
- `/groups/:backendId/:groupId/balances`
- `/groups/:backendId/:groupId/expenses`
- `/groups/:backendId/:groupId/payments`
- `/groups/:backendId/:groupId/members`
- `/groups/:backendId/:groupId/settings`
- `/add`
- `/add?space=...`
- `/ledger/:backendId/:groupId`
- `/ledger/:backendId/:groupId/entries`
- `/ledger/:backendId/:groupId/budgets`
- `/bills`
- `/more`
- `/account`
- `/account/devices`
- `/privacy-center`
- `/appearance`
- `/backup`

---

## 6. Onboarding and account behavior

### 6.1 Welcome and consent

Welcome actions:

- Create a group
- Join with an invitation
- Sign in
- Restore from backup
- Try the demo

Consent must happen before account/group/personal data creation. Required consent covers Terms, Privacy, age 16+, and understanding that data lives in a Google Sheet controlled by its owner and visible to permitted group members.

Optional web consent values default OFF:

- bill reminder/calendar guidance;
- screenshot scan;
- invitation notices while the app is opened.

Do not show SMS or Android notification-capture choices on web. Store the consent record as `{policyVersion, acceptedAt, optional}` locally and in account `prefs.consent` after an account exists. Re-consent when the policy version changes. Current repository policy version references `2026-11c`; use the exact policy copy shipped with the release.

### 6.2 Sign-up

Step machine:

1. Backend context is known or selected.
2. Validate and normalize email.
3. `identify`.
4. If not existing: `sendEmailCode({purpose:'signup'})`.
5. Six-digit code screen. Use numeric input, `autocomplete="one-time-code"`, paste distributes digits, and allow the full code as a single accessible input if six separate fields harm screen-reader use.
6. Verify once and retain the single-use ticket only in memory.
7. Profile/password screen: display name, password, confirmation, strength meter, errors, consent line.
8. Generate salt/proof.
9. `register`, passing invite code when the join flow has one.
10. Persist session and navigate to joined group/Home.

Code details:

- valid 10 minutes;
- 5 wrong tries;
- resend at least 30 seconds later;
- 6 sends per hour;
- show spam-folder/help copy;
- `BAD_CODE` lets the person retry the current code and shows tries left;
- `CODE_EXPIRED` asks for a new code;
- never auto-retry this flow.

### 6.3 Sign-in

- Input email + password.
- Cache salt after success, but on `BAD_CREDENTIALS` call `identify` once only if a refreshed salt may differ; do not repeatedly retry.
- `BAD_CREDENTIALS` must not reveal account existence.
- `ACCOUNT_LOCKED` allows wait or forgot-password.
- Pre-fill remembered email only; never a password.
- Pass `platform: 'WEB'` and a non-sensitive device label such as “Chrome on Mac” or “Mobile Safari.”

### 6.4 Forgot password

- `sendEmailCode({purpose:'reset'})` has the same visible response for known and unknown emails.
- Verify code and show new-password form.
- `recoverPassword` signs in and revokes other sessions.
- A reset ticket cannot be used for signup.

### 6.5 Account settings

Implement:

- read-only email;
- display name, emoji avatar, and color;
- per-account theme/accent preferences;
- list sessions and mark current session;
- revoke one session;
- sign out, sign out everywhere with keep-current behavior where supported;
- change password: current proof + new salt/proof; update cached salt and preserve current session per backend semantics;
- delete account: password re-entry/proof; explain that a group admin must transfer admin first if others remain;
- data export download (`exportMyData`).

### 6.6 Session-ended behavior

On `AUTH_REQUIRED` or `SESSION_EXPIRED`:

- invalidate only the ended session;
- retain the backend and route state;
- prefill email;
- sign-in should resume a safe route after authentication;
- never erase unrelated backend sessions.

---

## 7. Group creation and invitations

### 7.1 Create group

Three stages:

1. Owner pastes Apps Script `/exec` URL. GET-check it. The mode must be `''` or `SHARED` for a group.
2. Account sign-up/sign-in.
3. Group name, required 4–8 digit PIN, cycle type (`MONTHLY` or `TRIP`), settlement day 1–28 for monthly, optional initial email invitations.

Call `createGroup` with a request ID. The first group creates the sheet's mode. Never allow group creation in `PERSONAL` mode.

### 7.2 `/join`

On load:

1. Read `location.hash`.
2. Immediately call `history.replaceState` to remove the token from the address bar.
3. Accept a whole email body, `SPL1-…` token, link, or bare 8-character invite code through `parseInvite`.
4. Decode valid token to script path and code.
5. `checkInvite` and show group, inviter, role, expiry, masked target email, and member count.
6. Lock the email field to the invitation address for that flow.
7. Use `hasAccount` to suggest sign-up or sign-in; still let the user switch if needed.
8. Pass the invite through `register`/`login`, or call `joinGroup` when already signed in.
9. If `joined` exists, navigate to the group.
10. If sign-in succeeds but `inviteError` exists, remain signed in and show the invite failure.

The invite fragment must never go to a query parameter, log, Referer, analytics event, or clipboard without an explicit user action. Use `Referrer-Policy: no-referrer` and no-referrer on the join document.

### 7.3 Invitation administration

Members tab shows invitation controls only when `canInvite` from group data says so.

`inviteByEmail` supports at most 10 unique emails in one call. Role rules:

- Admin: Member, Manager, Sub.
- Manager: only Member, and only when `managersInvite` is true.
- Member/Sub: none.

Provide per-email results:

- SENT
- EMAIL_FAILED with code/token/link for manual handoff only to the inviter
- ALREADY_MEMBER
- INVALID
- LIMIT

A same-email reinvite replaces an earlier open invite. Claimable placeholder is allowed only with one email.

Pending/history views:

- PENDING, USED, EXPIRED, REVOKED, DECLINED;
- email, role, expiry, send count, target/placeholder;
- resend up to 5 sends; cancellation/revoke;
- QR generation only when a nonempty link is present.

Existing accounts also see `home.invitations`. Accept email invites by `inviteId`; accept known-person invites by `groupId`; decline with the same action.

### 7.4 Invite-specific Safari behavior

A Home-Screen installed PWA and Safari have separate storage. The installed PWA therefore needs:

- “Paste your invitation” on `/join` and Welcome;
- bare code support;
- invitation acceptance from Home after sign-in;
- clear “Open in Safari/Chrome” help for in-app browser links.

---

## 8. Home and groups

### 8.1 Home

For all real SHARED groups across all backend sessions show:

- cross-group “Across your groups” total: you get, you owe, or net/settled;
- one group card: name, role, locked state, spent this cycle, expense count, member count, your balance;
- invitation cards;
- due bill count for the personal backend, routed to Bills;
- create/join buttons.

Exclude PERSONAL Ledger groups from group cards/totals. Skip a failed backend/group only from refreshed totals, keep last good per-group numbers, and display a per-backend retry banner. Do not make all groups disappear when one backend fails.

### 8.2 Group Balances tab

Use `snapshot` for:

- cycle, start date, monthly/trip metadata, locked state;
- total spent this cycle excluding payments;
- current user's balance;
- number of expenses and current settlement date state;
- balance rows, including inactive members with current-cycle history;
- suggested transfers.

Balance sign and color:

- positive = group owes this person, green, plus sign;
- negative = person owes group, red, minus sign;
- zero = settled/neutral.

Always supplement color with sign/icon/text for accessibility.

Member leaderboard:

- names, paid, share, balance;
- sorting by Paid, Balance, Name;
- tap a member to open Expenses with a removable payer filter;
- do not show Sub role names to Member/Sub users, except the aggregate “Includes ₹… for N sub-member(s)” line;
- Admin/Manager can see the Sub section in Members according to permission/server responses.

Suggested payments:

- editable amount for part-payment;
- Mark as paid for payer or admin;
- Remind using `navigator.share` with a generated text and clipboard fallback only after a tap.

Provide admin Close cycle with PIN confirmation. A successful close invalidates the snapshot and returns cycle/archive counts.

### 8.3 Group Expenses tab

Default newest first. Filtering and sorting are client-side from snapshot transactions:

- payer scope: Everyone or one member;
- type: All, Expenses, Payments;
- sort: date newest/oldest, amount high/low with stable tie order;
- date range;
- amount min/max;
- payment mode: All, Online, Manual, specific app.

Show active filters as removable chips, result count, and spending/paid total appropriate to visible type. Payment rows do not count as group spending.

Each row shows item/note, date, payer, split summary, payment source tag, amount, and allowed actions. Clicking opens detail.

Expense detail includes exact per-person shares, source, payer, added/edited metadata, and clear permission/lock reason when Edit/Delete is hidden or blocked.

Edit/delete rules come from server permission and `permissions.ts`. Payments may be deleted but never edited. Payer, receiver, or admin may delete a payment as returned by the backend rule.

---

## 9. Add and expense behavior

### 9.1 Add destination

`/add` always asks “Add to” first unless a single explicit deep-link destination is provided:

- every group space;
- My Ledger if configured;
- setup card if no Ledger exists.

Remember the last destination, but show it visibly and let the user change it. A Ledger destination must always use the PERSONAL group's backend, `groupId`, and `userId`, independent of the currently open group route.

### 9.2 Group expense form

Required fields/behavior:

- date, default today;
- item text;
- amount > 0, at most 2 decimals;
- Paid by: active non-hidden membership, default current user;
- Paid via: ONLINE/MANUAL and payment app choices;
- optional custom payment app name, payee, UPI/payment reference;
- Split between active eligible members, all eligible selected by default;
- All/None convenience;
- split type chips: Equal, Exact, Percent, Shares;
- live per-person paise preview;
- reset evenly;
- disabled Save until valid.

Do not permit a Sub member in Split Among.

Payment app values and optional custom name follow API types:

- GPAY, PHONEPE, PAYTM, BHIM, AMAZONPAY, CRED, WHATSAPP, BANK_APP, OTHER_UPI, CASH, CARD, OTHER.

UPI/reference string rules belong to the existing client/server validation. Check duplicate references when snapshot data contains one and handle server `DUPLICATE` again.

Show warnings for:

- same amount/date/payer potential duplicate;
- invalid reference;
- split not exactly assigned;
- edits to locked group;
- saved data going to the group's sheet.

Edit mode visibly says “Editing expense,” pre-populates all fields and split type, and calls `updateExpense` with request ID.

### 9.3 Split math

All internal values are integer paise. Never use floating-point balance or share state.

- **EQUAL:** divide paise by count; distribute remainder one paise to first selected members in deterministic input order.
- **EXACT:** each value is paise and sum must exactly equal total; values must be at least 1.
- **PERCENT:** values are hundredths of a percent and must total exactly 10000; allocate by largest remainder, ties in list order.
- **SHARES:** values are positive whole weights; allocate by largest remainder, ties in list order.
- Final sums must exactly equal the transaction total.

All results must pass `splits.json` and `balances.json`.

---

## 10. Payments and money messages

### 10.1 Payments tab

Group Payments contains:

- recorded settle-up list;
- Paste a message action;
- optional Upload screenshot action;
- review statuses and direction filters.

A manually confirmed event is never uploaded to the sheet until the final action succeeds.

### 10.2 Browser sources

Allowed:

- explicit Paste button, because clipboard read requires a user gesture;
- a text area where the user pastes normally;
- file/image screenshot picker with lazy OCR;
- iOS Live Text guidance;
- optional `/add?amount&merchant&ref&date` client prefill for the iPhone Shortcuts plan. Validate and sanitize all query values and never accept executable/text markup.

Do not request SMS or notification access. Do not retain original bank-message text or screenshot bytes after parsing; retain parsed fields only. Cap message cache to 300 items / 90 days.

### 10.3 Message parser

Port `SmsParser.parseAny` behavior and pass every `messages.json` case.

It must return direction `OUT`, `IN`, or ignore, plus amount paise and optional counterparty/reference. Ignore OTPs, promised future credits/refunds, collect requests, failed payments, statements, dues, and promotions. If both debit and credit language occurs, the verb closest to the first rupee amount wins; tie goes to debit.

Extract supported rupee formats, date if within 3 days, bank/account clues, payee/counterparty, and UPI/UTR/reference where present. Dedupe with same reference or by same amount/direction within 10 minutes from different sources.

### 10.4 Review list

Filters:

- status: To review, Added, Skipped, All;
- direction: All, Money out, Money in;
- search by merchant/sender/bank/amount;
- date range, 7/30/90/current-cycle, minimum amount.

Show amount direction using red minus/green plus plus text/icons. Skip supports Undo. Always-skip rules are allowed but must be visible in a settings sheet and reversible.

An Added mark stores group/space plus returned transaction ID only. Deleting or changing the source transaction can return an item to review where practical.

### 10.5 Money out actions

- **Add as expense:** route to `/add` with destination, amount, item/payee, date, payment reference, and `entrySource` (`SMS` for pasted/parsed messages or `SCREENSHOT_SCAN` for OCR), then require review/confirm.
- **Settle up:** record payment from current member to selected member; allow amount edit and part payment, date, note, reference.
- **Ledger:** prefill PERSONAL Expense entry.
- Skip/undo.

### 10.6 Money in actions

- **Settlement:** call `recordPayment` from selected group member to the current user.
- **Refund:** choose an editable current-cycle expense. Refund must be less than remaining expense amount. Recalculate split values proportionally according to split type and largest-remainder rules; exact shares must remain >= 1 or refuse. Never modify closed-cycle data. Keep original payer, split members, and payment metadata.
- **Ledger income:** prefill category `Other income` and entry type Income.
- Skip/undo.

There are no fixed “reason” enums; allow a free note but make contextual suggestions. Suggest a person only when the parsed name has a unique member match or a settlement of the same amount makes it clear.

### 10.7 OCR privacy

OCR runs entirely in browser. Do not upload screenshots to a server or retain them. Require the optional screenshot consent before first OCR. If OCR fails, offer the paste field and explain iOS Live Text. OCR library is lazy-loaded so initial JS remains small.

---

## 11. Ledger, budgets, and bills

### 11.1 Ledger setup

A Ledger is a separate Apps Script deployment on a separate PERSONAL sheet.

Setup steps:

1. Explain data ownership and privacy.
2. Provide script copy/download and deployment instructions.
3. User pastes `/exec` URL.
4. GET-check requires mode `''` or `PERSONAL`; stop on `SHARED`.
5. Sign in/register on that sheet. For a PERSONAL sheet with an existing different owner, show `PERSONAL_SHEET_TAKEN`.
6. `createGroup({kind:'PERSONAL'})`, no PIN, exactly one member.

Never use the group sheet for Ledger. Never include the PERSONAL group in Home group totals.

### 11.2 Ledger pages

Overview:

- month picker;
- income, expense, net;
- category bars and budget-use rings;
- six-month trend;
- upcoming bills and badge;
- entries summary.

Entries:

- Income/Expense toggle;
- category chips from exact shared list/order;
- search, sort, date/category filters;
- no split-member UI;
- sends `paidBy:'self'`, `splitAmong:['self']`, category, and entry type.

Budgets:

- list/save monthly paise by category;
- calculate usage from cached transactions client-side;
- zero or missing budget is “not set,” not 0%.

Categories and income categories must be generated from `categories.json`; order is meaningful. Use one constant:

```ts
export const LEDGER = 'Ledger';
```

No other module may hard-code the feature name.

### 11.3 Bills

Views:

- Due soon
- Later
- Paused
- History

Quick-add chips: Electricity, Milk, Newspaper, Wi-Fi, Rent, Water, Mobile, Gas, OTT (map each to a valid category when saved).

Bill form fields:

- name;
- category;
- fixed amount or “varies”;
- first due date;
- repeat: NONE, DAILY, WEEKLY, MONTHLY, YEARLY;
- interval;
- reminder time;
- remind-before day offsets;
- default destination space;
- notes;
- active/paused.

Implement next-due calculation from `bills.json` exactly:

- monthly uses original anchor day and clamps only that occurrence;
- Feb 28 then returns to Mar 31 for a 31st anchor;
- yearly leap-day clamps and restores;
- interval applies in units;
- NONE has no next due.

Actions:

- Mark paid
- Skip
- Edit
- Pause/resume
- Delete (soft)
- export one/all to `.ics`

Mark paid is a two-step transaction when saving to a group or explicit Ledger:

1. Generate one request ID and create the expense.
2. Store a small pending bill record in IndexedDB with the returned txn ID.
3. Call `markBillPaid` with that txn ID.
4. On page/open, retry only step 2 if the pending transaction exists, reusing backend/group/bill identity.

If `markBillPaid` supports same-sheet PERSONAL atomic behavior, use its API result without duplicating an entry. Never create the expense twice.

### 11.4 Calendar reminders

Generate RFC 5545 files with:

- CRLF line endings;
- escaped text;
- `VEVENT` and `VALARM`;
- recurrence only when supported by exact repeat semantics;
- 75-octet line folding;
- user/device local date-time and timezone guidance.

Offer “Add to Calendar” and “Export all bills.” Explain honestly that browser push/background reminders are not available and calendar import is the reliable iPhone route.

---

## 12. Roles, members, group settings

### 12.1 Role source of truth

Implement `can()` from `roles.json`; do not improvise from role names. Exactly one Admin exists.

Summary:

- Admin: everything allowed including while locked, settings, roles, members, PIN, close/transfer.
- Manager: edit/delete any expense, add/edit while locked, record for others; invite/add only if `managersInvite`; cannot role/lock/close/transfer.
- Member: view/add, edit/delete own, record own payment; no admin controls; blocked by group lock.
- Sub: same ordinary group access but is excluded from split pickers and normal member lists; own fixed share comes from sub-amount rules.

Server enforcement wins. UI hiding is for usability only and must display `FORBIDDEN` safely if stale state allows an action.

### 12.2 Members tab sections

- Admin
- Managers
- Members
- Sub-members (only Admin/Manager according to visibility)
- Invited/pending (authorized invite viewers only)
- Declined/history where returned

Admin controls:

- invite by email;
- list/add people known on this sheet;
- add placeholder name;
- rename self/another member;
- change role, with warning that history does not change;
- remove a non-admin member (inactive, history retained);
- set sub amount for cycle;
- transfer Admin with PIN and optional new PIN;
- cancel pending in-app invitation.

Admin transfer target must be an active account-backed Manager/Member. Old Admin becomes Manager.

### 12.3 Sub-members

The server returns enough data to recompute. Use `subshares.ts` and `subshares.json`:

- each Sub has a fixed per-cycle paise amount;
- total fixed cannot exceed cycle expense total;
- remaining pool is reallocated to regular members proportional to normal shares;
- largest-remainder keeps all paise exact;
- balance invariant sums to zero.

Admin settings must show each Sub amount and a live preview. Regular members see aggregate fixed amount only and no Sub names in dashboards/pickers. A Sub may never be selected in `splitAmong` and server `SUB_NOT_ALLOWED_IN_SPLIT` must be handled.

### 12.4 Settings tab

Admin:

- rename group;
- monthly settlement day or trip mode;
- lock/unlock;
- Managers can invite;
- sub-member amount preview/editor;
- close cycle with PIN;
- transfer admin;
- script tools limited to admin, including URL/version status and update guidance.

Everyone:

- own profile/name as supported;
- leave group.

Admin with other active members gets `ADMIN_TRANSFER_REQUIRED`, not an accidental leave. Locked groups still allow settle-up payments.

---

## 13. Backup, export, and browser data control

### 13.1 Encrypted backup

Support **SPLITER4 only**. Reject SPLITER1-3 with “Unsupported older backup.”

Use the proven `backup.ts` format:

```text
SPLITER4:<Base64(salt16 || iv12 || AES-256-GCM ciphertext+tag)>
```

- KDF: PBKDF2-HMAC-SHA256, 210000;
- minimum passphrase 8;
- header is AES-GCM authenticated data;
- contents: memberships/role/personal flag, account backend URL + email, message marks, theme;
- excluded: passwords, proofs, session tokens, PIN, consent choices.

Restore:

1. choose file;
2. decrypt with passphrase;
3. review backends/accounts/spaces;
4. prefill sign-in for each account;
5. load memberships from backend after sign-in.

Show never/older-than-30-days backup warning. Export to `.spliter`.

### 13.2 Privacy center

Implement:

- what's stored in the sheet vs browser;
- optional consent switches;
- consent history/current policy;
- data export;
- Clear this browser;
- account deletion;
- privacy/terms links;
- no analytics statement.

Clear this browser signs out all local sessions where possible, deletes IndexedDB/Cache Storage used by app data, clears preferences, and states that it does not delete server sheet rows. Account deletion is the backend API operation and is separately explained.

Public `/delete-account` must explain the in-app path, backend ownership implications, admin transfer, and contact to the sheet owner/developer for help. It must work without authentication.

---

## 14. Demo mode

Implement an in-memory API adapter selected with a non-network backend identity. It must use the real screens and forms.

Demo contents should include:

- group “Goa trip (demo)”;
- 4 ordinary people and mixed expenses;
- equal, exact, percent, shares;
- online payment with reference;
- recorded settlement;
- a Sub or role example if useful for UI discovery;
- no real invitations/mail or PWA account writes.

All demo mutations work during the session but reset on exit/reload. Exclude demo from totals with real groups, backups, reminders, and invitation sharing. Prominent “Demo mode” banner and Exit action are required.

---

## 15. Design system and responsive UX

### 15.1 Visual tokens

Create semantic variables, not component-specific colors:

- accent/container/on-accent;
- surface/surface-2;
- outline;
- text/text-muted;
- positive, negative, warning, info;
- overlays, skeleton, focus.

Rules:

- 4px spacing base;
- radii 12/16/24/pill;
- display 32, title 22, section 16/600, body 14–16, caption 12;
- tabular numerals for money;
- 44px minimum touch target;
- 16px minimum form font-size on iOS;
- 200ms transitions, disabled by `prefers-reduced-motion`;
- `100dvh`, not `100vh`;
- safe-area insets;
- no horizontal page overflow at 320px.

### 15.2 Required reusable components

- `Card`, `HeroCard`, `StatTile`
- `MoneyText`, `AmountInput`, `PersonRow`, `Avatar`
- `Chip`, `Banner`, `Toast`
- `BottomSheet`, `Dialog`, `Popover`
- `Skeleton`, `SkeletonCard`, `EmptyState`
- `RefreshButton`, `UpdatedCaption`
- `CodeInput`, `PasswordField`
- `QrCode`
- `HelpTip`, `HelpPage`
- `ConfirmDestructiveDialog`

### 15.3 Theme

System/light/dark plus Indigo, Teal, Rose, Amber, Green, Slate accents. Apply mode/accent before first paint to avoid flashing. Update the `theme-color` meta. Store locally and sync to `prefs` through `updateProfile` when signed in.

### 15.4 Accessibility

Target Lighthouse Accessibility >= 95 and axe with zero serious/critical issues.

Requirements:

- semantic landmarks/headings;
- visible keyboard focus;
- full keyboard flows and Esc-close dialogs;
- labels and error descriptions bound to fields;
- status/alert announcements;
- sufficient WCAG contrast;
- money signs/icons in addition to color;
- no color-only selection;
- accessible bottom sheets/dialog focus trap and restore focus;
- respect reduced motion and large text;
- VoiceOver pass for auth code, invite join, Add, payment, and destructive flows.

### 15.5 Help

All topics use one `helpTopics.ts` source:

- Email code
- Invitations
- Roles
- Sub-member
- Split types
- Settlement day
- Lock group
- Ledger
- Bill reminders
- Why a sheet?

`HelpTip` opens keyboard-accessible help and deep-links to `/help/:topic`. Resettable one-line tips are allowed, but they must not block core content.

---

## 16. PWA, offline shell, and hosting

### 16.1 Manifest and service worker

Manifest:

- standalone display;
- icons 192 and 512 plus maskable;
- background/theme colors;
- shortcuts for Add and Bills;
- Apple touch icon and mobile-web-app tags.

Service worker:

- precache immutable build shell/assets;
- stale/revalidate static UI only;
- do not cache POST requests or API bodies;
- update notification “New version available” with reload;
- clean old caches.

Cache only public shell. Never put session/account JSON, snapshots, payment messages, or invitation tokens into Cache Storage.

### 16.2 Install UX

- Android/desktop: use `beforeinstallprompt` only after a user-visible app install action/context, never prompt abruptly at first load.
- iPhone: show a one-time manual Share → Add to Home Screen coach mark.
- Installed and browser storage separation must be explained in Help and during invite flow.

### 16.3 Hosting

The same domain must provide:

- SPA fallback;
- `/join`;
- `/privacy`;
- `/terms`;
- `/delete-account`;
- manifest/icons;
- optional `/.well-known/assetlinks.json` for Android App Links.

`_headers` must include a safe CSP. Baseline:

```text
default-src 'self';
connect-src 'self' https://script.google.com https://script.googleusercontent.com;
img-src 'self' data: blob:;
style-src 'self';
script-src 'self';
frame-ancestors 'none';
base-uri 'none';
```

Allow narrowly hashed pre-paint theme code; do not use broad `unsafe-inline`. Add OCR-specific worker/WASM sources only if actually required and as narrowly as possible. `Referrer-Policy: no-referrer` is mandatory.

---

## 17. Privacy and security requirements

- HTTPS only.
- No third-party fonts/scripts/analytics/CDNs.
- No passwords, proofs, salts, sessions, codes, tickets, invitation tokens, or raw script URLs in logs or URLs.
- Raw data imported from the sheet/user is always rendered as React text, never `dangerouslySetInnerHTML` unless sanitized Markdown policy text has no script capability.
- Validate script URLs and accepted invitation token codecs.
- `.ics` text is escaped and line-folded.
- No clipboard read without a user gesture.
- No screenshot/message content upload.
- No original bank message retained, only parse fields and marks.
- Session token remains outside network query strings and service-worker static cache.
- Export/backup explicitly states included/excluded fields.
- CSP, dependency audit, and source-map exposure are release checks.
- Sheet owner has plaintext access to sheet data; privacy copy must say this plainly.
- Avoid presenting browser local storage as encrypted or equivalent to a native secure enclave.

---

## 18. Tests and verification

### 18.1 Core unit/vector tests

Every listed test vector must be imported by its corresponding module:

- `emails.json` → email normalization/validation;
- `accounts.json` → password validity/strength/common list;
- `kdf.json` → proof;
- `invitetoken.json` → encode/decode/checksum/case handling;
- `backup.json` → SPLITER4 round-trip;
- `splits.json` → share allocation;
- `balances.json` → paid/share/balance/suggestions;
- `subshares.json` + property test 1000 cases and sum 0;
- `roles.json` → every permission case;
- `bills.json` → due recurrence;
- `categories.json` → category order/income categories;
- `messages.json` → money parser;
- refund/money-in tests → equal/exact/percent/shares, invalid full refund, vanishing exact share.

Add deterministic fixtures for expense sorting/filtering and ICS escaping/folding.

### 18.2 Integration against mock

Required live scenarios using `backend/test/serve.js`:

1. signup with debug mailbox code;
2. create group;
3. invite another email and join by token;
4. wrong-account invite rejection;
5. snapshot, mixed splits, mark-as-paid;
6. role/sub amount/cycle close;
7. forgot password and second-session revocation;
8. personal Ledger on a second server/port;
9. bill and mark paid;
10. sheet-mode failures (`WRONG_SHEET_MODE`, `PERSONAL_SHEET_TAKEN`);
11. offline display of cached Home after server is unavailable;
12. bill outbox completes without duplicate expense.

### 18.3 Component tests

At minimum:

- code input paste/resend/expired/wrong code;
- signup/signin/forgot;
- invite fragment is removed from URL immediately;
- invite wrong account;
- Add destination cannot accidentally switch a Ledger write to a group;
- exact/percent/share validation;
- lock/role action hiding;
- sub preview;
- bill form and next-due result;
- consent gate before account creation;
- account deletion constraints;
- error mappings.

### 18.4 Playwright

Run at iPhone 14/Safari-like and Pixel 7 Chrome-like profiles, plus desktop keyboard:

- signup with email code;
- sign-in and forgot password;
- `/join#token` immediate fragment removal and join;
- all group tabs;
- Add to group and Add to Ledger;
- mixed split creation;
- payment paste → settlement;
- theme/appearance;
- PWA install coach mark (mocked APIs);
- offline banner/cached read;
- 320px and large text layout;
- axe scan for public, auth, Home, group, form, and settings pages.

### 18.5 Manual browser verification

Mandatory before release:

- real iPhone Safari and Home-Screen installed app;
- same invitation in Safari and pasted in installed PWA;
- `.ics` import in iOS Calendar;
- PBKDF2 responsiveness on a modest phone;
- storage after app termination;
- Android Chrome; desktop Chrome and Safari;
- real Apps Script email delivery and spam/quota behavior;
- real Google Sheet owner/admin/member sequence.

### 18.6 Performance and product gates

- Lighthouse PWA >= 90
- Lighthouse Accessibility >= 95
- initial JavaScript < 250 kB gzip; OCR remains lazy
- no serious/critical axe findings
- no production console logs containing secrets
- no cookies or trackers
- public privacy/terms/delete pages available
- backend v9 mock suite remains unchanged and green
- all shared vectors green

---

## 19. Phased implementation order

1. Tooling, design tokens, shell, routing, PWA, and error boundary.
2. Backend client, IndexedDB, API types, theme prepaint, and shared core modules.
3. Consent, welcome, auth, sessions, account management, and owner backend check.
4. Create group, Home, group snapshot, balances, expenses, split form, lock, and cycle close.
5. Invitations, known people, roles, Members, sub amounts, admin transfer, Settings.
6. Ledger setup, Add destination, Ledger overview/entries/budgets.
7. Payments paste/review, recorded settlements, refund math, OCR if enabled.
8. Bills, recurrence, pay/skip, calendar files, browser outbox.
9. Privacy center, backup/restore, demo, help, devices, data deletion pages.
10. Unit/integration/e2e/a11y/PWA/iPhone release verification.

Do not build screens with fake local-only behavior where an existing backend action is defined. Local persistence is for UI state and cache, not a replacement database.

---

## 20. Definition of done

The implementation is complete only when:

- every non-Android-only feature in this specification is implemented against the actual v9 actions;
- Android-only features are absent, not represented by dead controls;
- all calculations/parser decisions match shared vectors;
- all critical flows work on a mock and real deployment;
- personal entries cannot be misrouted to a group;
- invitation fragments are removed immediately;
- account per-sheet and PERSONAL/SHARED separation are enforced;
- no legacy v7/v8 identity or backup mode exists;
- iPhone Safari and installed PWA behavior is explicitly tested;
- policy/delete pages and the PWA shell are deployable;
- the acceptance checklist is complete with evidence/commands.

