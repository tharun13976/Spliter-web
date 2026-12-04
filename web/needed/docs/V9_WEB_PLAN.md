# Spliter v9 – Web / PWA implementation plan (React + TypeScript)

For you to implement separately. Replaces the v8 plan. Shares the contract with Android: **[`V9_SHARED_SPEC.md`](V9_SHARED_SPEC.md)** (identity, invitations, sheet modes; read first) and **[`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md)** (roles, sub-member maths, consent; where it mentions usernames, recovery codes, admin reset codes, shared invite codes or the "Personal space", **[`API.md`](API.md) (v9) wins**). Basics (CORS rules, KDF, iOS facts, security) are in [`PWA_GUIDE.md`](PWA_GUIDE.md); this file says **what to build**.

> The PWA must work on **iPhone Safari / installed Home-Screen app**, Android Chrome and desktop. That limits some features (§10).

## 0. Order of work
| Step | What | Done when |
|---|---|---|
| W0 | Backend v9 deployed, `verify.ts` passes with all vectors, spike green on iPhone | email code arrives and registers |
| W1 | Design system, theme colour, help popovers, refresh | looks right in light/dark, 3 accents, 320–1280 px |
| W2 | Consent onboarding + Privacy center | consent record stored, policy reader works |
| W3 | Email accounts: sign-up / sign-in / forgot password with the code step, devices, delete | two browsers, same sheet, different emails |
| W4 | Email invites, `/join`, roles, add-people, profile, admin transfer; group tabs (Balances/Expenses/Payments/Members/Settings), dashboard, sub-members | invite → join works; role gating tests pass |
| W5 | **Ledger** (own sheet), Add tab with "Add to" chooser, categories, budgets | works against your own sheet |
| W6 | Bills + calendar (.ics) | next-due vectors pass; `.ics` opens in iOS Calendar |
| W6b | Payments: paste/upload a message, money in and out (§8) | `messages.json` and refund vectors pass |
| W7 | Home, polish, PWA install, a11y, deploy | Lighthouse PWA ≥ 90, a11y ≥ 95 |

## 1. Stack
- **Vite + React 18 + TypeScript (strict), React Router, TanStack Query, Zustand, Vitest + Testing Library, Playwright** (iPhone + Pixel profiles), `vite-plugin-pwa`.
- Styling: CSS variables + Tailwind or CSS modules (pick one). Icons `lucide-react`. Charts: hand-rolled SVG (bars/rings/trend).
- **QR: generate only** (`qrcode`). No in-browser scanner: the phone's own camera scans a QR and opens its link.
- Dates: `date-fns`; **next-due logic comes from `bills.ts` and its vectors.**
- Pure logic React-free under `web/src/core/` (copy from `docs/pwa/`): `money.ts`, `rules.ts`, `invite.ts`, `backup.ts`, `spliterClient.ts`; add `splits`, `subshares`, `permissions`, `bills`, `ics`, `categories`, `messages`, `moneyIn`. Each has Vitest tests reading `docs/test-vectors/*.json`.
- **One constant for the personal space name:** `export const LEDGER = 'Ledger'` (title, tab, help, empty states). "My ledger" = `` `My ${LEDGER.toLowerCase()}` ``. Never hard-code the word elsewhere.

## 2. Design system
- **Tokens:** CSS variables from an accent seed (`--accent`, `--accent-container`, `--on-accent`, `--surface`, `--surface-2`, `--outline`, `--text`, `--text-muted`), 4-pt spacing, radius 12/16/24/999, type scale (Display 32, Title 22, Section 16/600, Body 14–16, Caption 12), `font-variant-numeric: tabular-nums` on money.
- **Money colours fixed:** +green / −red, always with a sign or icon, contrast ≥ 4.5:1 (`axe`).
- **Layout:** mobile-first, bottom tab bar ≤ 768 px: **Home · Groups · ➕ Add · Ledger · More**; left rail ≥ 768 px; content max 720 px. Safe-area insets, `100dvh`, inputs ≥ 16 px, 44 px touch targets.
- **Components:** `Card`, `HeroCard`, `StatTile`, `PersonRow`, `MoneyText`, `Chip`, `Avatar`, `Banner`, `Skeleton`, `EmptyState`, `BottomSheet`, `Stepper`, `QrCode`, `CodeInput` (6 boxes), `HelpTip`, `RefreshButton`, `Toast`. Motion 200 ms, honour `prefers-reduced-motion`.
- **Dark mode:** `prefers-color-scheme` + manual override; update `<meta name="theme-color">`.
- **Theme colour:** Settings → Appearance: mode (system/light/dark) and accent (Indigo default, Teal, Rose, Amber, Green, Slate). Stored in `localStorage` and `Accounts.Prefs_Json` (`theme`, `accent`) via `updateProfile`. Set `data-theme`/`data-accent` on `<html>` **before first paint** (inline script in `index.html`; allow it via a CSP hash).
- **Help popups:** `HelpTip topic="…"` = ⓘ → popover/bottom sheet (title, 2–3 lines, example, **Learn more** → `/help/:topic`). One `helpTopics.ts` with the Android topics: *Email code, Invitations, Roles, Sub-member, Split types, Settlement day, Lock group, Ledger, Bill reminders, Why a sheet?*. Keyboard-accessible (`aria-describedby`, Esc). Dismissible one-line tips per screen (reset in Help).
- **Refresh:** `RefreshButton` in Home, group tabs, Invites, Ledger, Bills, Devices + **pull-to-refresh** (custom hook; standalone Safari has none). "Updated 2 min ago", error banner with retry, refetch on `visibilitychange` when older than 60 s, query keys per backend+group, invalidate after every write.

## 3. Identity: verified email + password
No usernames, recovery codes, admin reset codes or user-id/token auth. An account lives **inside one sheet** (same email on another sheet = another account). Flows and errors: [`API.md`](API.md) §3-4; helpers: `SpliterClient.startSignUp/finishSignUp/login/startReset/finishReset`.

| Screen / route | Behaviour |
|---|---|
| `/welcome` | Create a group · Join with an invitation · Sign in · (Demo) |
| `/signup` | email → `identify` → `sendEmailCode(signup)` → **code step** → name + password (+confirm, `passwordProblem`, strength) → `register` |
| **Code step** (shared by sign-up and reset) | 6-digit `CodeInput` (`autocomplete="one-time-code"`, paste splits digits, `cleanCode`); "Code sent to a***@…, valid 10 minutes"; **Resend** after 30 s (`RATE_LIMITED` → wait); "Wrong email?" goes back. `BAD_CODE` shows tries left; `CODE_EXPIRED` → send a new code; `TICKET_INVALID` → verify again. Never auto-retry these calls |
| `/signin` | email + password (+ hidden remembered address) → `login`; **Forgot password?** link. `BAD_CREDENTIALS` = same message for unknown email; `ACCOUNT_LOCKED` → 15 minutes or reset |
| `/forgot` | email → `sendEmailCode(reset)` ("If this email has an account, a code is on its way") → code step → new password → `recoverPassword` → signed in; other devices end |
| Account | devices (`listSessions`/`revokeSession`), change password, sign out, sign out everywhere, delete account (password; `FORBIDDEN` while admin of a group with others) |

- Per sheet means the sign-in screen needs the **sheet address**. Keep the script path in IndexedDB after the first invitation/sign-in and show only "Signing in to *Goa trip group*" (never the URL) to members. A new browser gets the address from the invitation token, or the owner pastes it (owners/admins only).
- Check `GET` first: need `accounts && identity === 'email' && version >= 9` (`isEmailBackend`). Read `mode` (§5).
- Store: backend path, email, cached salt, session token. **Never the password.** On `SESSION_EXPIRED`/`AUTH_REQUIRED` keep the user's place and show sign-in with the email prefilled.

## 4. Invitations (email-bound, single-use, 7 days)
Sent **by the script** with `MailApp` from the **sheet owner's Google account** (quota applies: `EMAIL_FAILED`, `EMAIL_LIMIT`; the owner runs *Spliter → Send me a test email* once). Only the account whose verified email matches can use it.

| Call | UI |
|---|---|
| `inviteByEmail {groupId, emails[≤10], role?, claimUserId?}` | **Members → Invite**: chips input for emails, role (Member; Manager/Sub only for the admin), optional "this is *Ravi* (existing name)" claim. Per-row result: **SENT** ✓ / `EMAIL_FAILED` (show `code` + `token` to hand over) / `ALREADY_MEMBER` / `INVALID` / `LIMIT` |
| `listInvites`, `resendInvite`, `revokeInvite` | Pending list: email, role, expires, sent count; Resend (max 5, `RATE_LIMITED`), Revoke; USED/EXPIRED/REVOKED/DECLINED history. Hidden unless `canInvite` |
| `checkInvite {invite}` | Join card: "**Asha** invited you to **Goa trip** as **Member**, valid until …", invited email prefilled and locked, sign-up vs sign-in from `hasAccount` |
| `joinGroup {invite, name?}`, `register`/`login` with `invite` | reply has `joined` (`joined.groupId`) or `inviteError {code,message}`: stay signed in, show the error |
| `respondInvitation {inviteId, accept}` | Home → **Invitations** card for `kind:"email"` (and `kind:"person"` with `{groupId, accept}`) |

- **Email content:** code `K7M2-QX9P`, an `SPL1-…` token (carries the backend address, `invite.ts`), and an `https://<domain>/join#SPL1-…` link only when the owner set the optional Script Property **`APP_LINK_BASE`** (sheet menu *Spliter → Set the app web address*). Set it to your deployed join page, `https://<domain>/join`; the script appends `#<token>`.
- **`/join`:** read `location.hash` (`SPL1-…`) → **`history.replaceState` removes it immediately** (never in query strings, logs or Referer; `<meta name="referrer" content="no-referrer">`) → `decodeToken` → `checkInvite` → account step → done. The page also has a **"Paste your invitation"** box (`parseInvite` accepts the whole email text, a token or a bare code) and "Enter code".
- **`INVITE_WRONG_ACCOUNT`:** "This invitation is for **b***@e***.org**. You're signed in as a@x.com." Buttons: *Sign out and use the invited email* / *Continue without joining*. Other codes: `INVITE_EXPIRED` → "ask the sender to resend", `INVITE_USED`, `INVITE_REVOKED`, `INVITE_INVALID`, `RATE_LIMITED`.
- **Members never see the Web App URL** (`seeScript` is admin-only); nothing in the UI prints it except the owner's setup screens.
- Admins can also **Add people I know** (`listPeople`/`addPeople`) without email; in-app pending invitations use the Home card above.
- **QR:** optional, generated from the `/join#SPL1-…` link (only if `link` is non-empty); the phone camera scans it.

## 5. Ledger (personal space on its own sheet)
Renamed from "Personal space"; use the `LEDGER` constant. It lives on the user's **own separate Google Sheet** in `PERSONAL` mode: exactly one account, one member, no PIN, no invites, budgets and Income entries.
- **Setup flow** (Ledger tab when none exists; also More → My ledger): 1) explain "your own private sheet", 2) create sheet + paste script (copy/download buttons) + deploy steps, 3) paste the `/exec` address → `GET`: `mode` must be `""` or `PERSONAL` (**`SHARED` → stop**: "This sheet runs groups. Use a new sheet"), 4) email code + password (a ledger sheet is a separate account; offer "use the same email"; passwords are never shared) → `createGroup {kind:"PERSONAL"}`.
- Errors: **`WRONG_SHEET_MODE`** (shared sheet used for a ledger, or others already have accounts) and **`PERSONAL_SHEET_TAKEN`** (`register` on a ledger that already has its owner) → "Use a separate sheet" plus the steps. Check the `doGet` mode first so the user never gets that far.
- **Pages:** Overview (month picker, income/expense/net, category bars, budget rings, 6-month trend, upcoming bills), Entries (list with sort/filters, Expense/Income toggle, category chips, no split UI), Budgets (`saveBudget`).
- Multi-backend: the client keeps `{ scriptPath, session }[]`; a "space" is `{ backend, groupId, kind }`. One set of pages for groups and ledger.

### Add tab: "Add to"
| Destination | Result |
|---|---|
| each group the user is in | the usual group expense form (payer, split, payment app) |
| **My ledger** | inline ledger entry form (amount, category, Expense/Income, date, note). **No ledger yet → a setup card** ("Set up your ledger") |
- Remember the last destination. **Personal entries use the ledger membership's `userId`/`groupId` even while a group is open** (switching the open group never changes where a ledger entry goes; build the request from the destination, not from the current route).
- Bills: **Mark paid** → *My ledger / a group / don't add*, creating the entry first (`requestId`) and then `markBillPaid` (small IndexedDB outbox for the second call).

## 6. Groups: inner tabs
Group settings live **inside the group**; More no longer has "Group & members".
| Tab | Content |
|---|---|
| **Balances** | hero (total spent, my balance, days to settlement, Top payer), leaderboard (Paid / Balance / Name; tap a person → Expenses filtered by payer, removable chip), suggested payments, Mark as paid, Remind (`navigator.share`). Sub-member line "Includes ₹3 000 for 1 sub-member", no names |
| **Expenses** | list with sort + filters (date, amount, payer, kind, mode), ✎/🗑 for Admin, Manager and the payer, locked banner by role |
| **Payments** | recorded settle-ups + pasted/uploaded bank messages (§8) |
| **Members** | Admin · Managers · Members · Sub-members (admin/manager only) · Invited (§4); row menu (admin): role, rename, remove, transfer admin (PIN); add people |
| **Settings** | group name/settlement day, lock, `managersInvite`, sub-member amounts (live preview from `subshares.ts`, `setSubAmount`), close cycle (PIN), leave group, delete-my-data hints |
- `permissions.ts` = port of `PERMS`; Vitest uses `roles.json`. **UI hides, server enforces**; still handle `FORBIDDEN` and `GROUP_LOCKED`.
- `subshares.ts` (`applySubAmounts`) must pass `subshares.json` plus a property test (Σ balances = 0, 1000 cases).
- Profile page: emoji avatar + colour, display name, per-group name, **read-only email**; `updateProfile`.

## 7. Bills and reminders
- **Bills:** Due soon · Later · Paused · History; quick-add chips (Electricity, Milk, Newspaper, Wi-Fi, Rent, Water, Mobile, Gas, OTT); form (name, category, amount or "varies", first due date, repeat + every N, reminder, default space, notes, active); actions Mark paid / Snooze (in-app) / Skip / Edit / Pause / Delete. `bills.ts` passes `bills.json`.
- **Reminders on the web, honestly:** the only reliable one on iPhone is **Add to Calendar**: an `.ics` (`VEVENT` + `VALARM` + `RRULE`, escape text, fold at 75 octets, CRLF) per bill or all bills. Plus **Due today/overdue** banners and a Bills badge when the app opens. No Web Push (needs a server): say "not available yet" in Help.

## 8. Payments: money in and out
Group → *Payments*. **Paste a message** (a real button; clipboard needs a tap), **upload a screenshot** (Tesseract.js, lazy-loaded; iOS Live Text → copy → paste also works), optional prefill link `#/add?amount=…&merchant=…&ref=…&date=…` for iOS Shortcuts. Items live in IndexedDB as a cache (parsed fields only, ≤ 300 / 90 days, never the message text).
- **`core/messages.ts`** = port of `SmsParser.parseAny`; **must pass `docs/test-vectors/messages.json`**. Debit words `debited|withdrawn|spent|charged|deducted|purchase…`, credit words `credited|received|deposited|refunded|added to|refund of|"X paid you"|"X sent you"`; ignore OTP, "will be credited", requests, failures, statements, offers; when both appear the verb closest to the first rupee amount wins (tie → debit).
- List: status chips (To review / Added / Skipped / All) + direction chips; +₹ green in, −₹ red out; search; skip with undo; UPI ref checked against existing payments (`DUPLICATE`).
- **Money in:** **Settlement** → `recordPayment` (from = chosen member, to = me), **Refund** → `updateExpense` on an editable current-cycle expense (`core/moneyIn.ts`: `afterRefund` for equal / percent / shares / exact; refuse ≥ the expense), **Ledger income** → ledger entry (`Income`). **Money out:** Add as expense, Settle up (`recordPayment`, from = me), Ledger. Free "Why?" note, ✨ suggested member chip, part-payments allowed.
- **Privacy copy:** pasted messages and screenshots are read in the browser only, nothing is uploaded; only what you confirm is saved to the sheet. Match `privacy-policy.md` (current version 2026-11c); re-ask consent when `policyVersion` changes.

## 9. Consent, privacy, backup
- **Onboarding:** Welcome → "How your data works" → **Consent**: required (Terms + Privacy + "I'm 16 or older"), optional switches default OFF (*billReminders*, *scanScreenshots*, *invitationNotices*; SMS/notification capture hidden on web) → Agree / Not now (Demo or exit). Store `{ policyVersion, acceptedAt, optional }` in `localStorage` and `Prefs_Json.consent`; one `consentCopy.ts` (text in `V8_SHARED_SPEC.md` §9).
- **Privacy center** (More): switches, what's stored where, consent history, download my data (`exportMyData`), clear this browser, delete account, policy links. Public pages `/privacy`, `/terms`, **`/delete-account`**. No cookies, analytics, third-party scripts or fonts.
- **Backup is SPLITER4 only** (`pwa/backup.ts`, [`test-vectors/backup.json`](test-vectors/backup.json)): memberships (role, `personal`), accounts to sign in to again (sheet address + email), theme; no passwords/sessions. SPLITER1-3 are not supported: show "unsupported older backup". Optional feature: import to prefill sign-in.

## 10. iPhone / browser limits
| Topic | Handling |
|---|---|
| **Safari vs installed app** | separate storage and sessions. An email link opens in **Safari**, not the Home-Screen app. In the installed app offer **Paste your invitation** (email text or `SPL1-…`) and the **6-digit code step**, or just sign in with the invited email and accept from Home → Invitations. In-app browsers (WhatsApp/Instagram/Gmail): "Open in Safari/Chrome" + Copy link |
| No background reminders | `.ics`, in-app banners (§7) |
| No SMS / notification capture, no Share Target | manual entry, paste, upload (§8) |
| Storage eviction | local data is a cache; sign-in works again from the email + sheet address |
| Clipboard & share need a tap | real buttons, no auto-copy |
| PBKDF2 (210 000) | Web Worker, "Signing in…" progress |
| Universal Links | none for a PWA; the https link opens the browser |
| Email deliverability | invitation/code mail comes from the owner's Gmail and may land in spam: say so on the code step |

## 11. PWA shell, hosting, security
- `manifest.webmanifest` (`display: standalone`, theme/background follow the accent, icons 192/512 + maskable, shortcuts Add expense, Bills), `apple-touch-icon`, precache the shell; **network-first for API, never cache POST**; "New version available" toast; install coach mark on iOS, `beforeinstallprompt` elsewhere.
- One https domain with SPA fallback, `/join`, `/privacy`, `/terms`, `/delete-account`, `/.well-known/assetlinks.json` (Android App Links, if used).
- **CSP:** `default-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'`, `Referrer-Policy: no-referrer` (`_headers` file). Sessions in IndexedDB; escape everything rendered; sanitise `.ics` text. Don't log passwords, proofs, tokens, codes or tickets.

## 12. Testing
- **Vectors that must pass** (`docs/test-vectors/`, run by `docs/pwa/verify.ts`): `emails.json` (email normalisation + key), `accounts.json` (password rules, strength, common list), `kdf.json` (PBKDF2 proofs), `invitetoken.json` (`SPL1-`/`SPL1S-` encode/decode, lowercase, invalid), `backup.json` (SPLITER4), `messages.json`, `splits.json`, `balances.json`, `subshares.json`, `roles.json`, `bills.json`, `categories.json`. Add a case for every bug; all platforms pass it.
- **Dev mock server:** `node backend/test/serve.js [port]` (default 8787): the real script code, in-memory data, CORS on. It keeps "sent" emails in memory: **`GET /debug/code?email=`** returns the latest 6-digit code, **`GET /debug/mails?to=`** the invitation mails (code, token, link). Dev only; production has no such endpoints. Point the dev build at `http://localhost:8787/exec`.
- **Component tests:** code step (resend, wrong code, expiry), sign-up/in/forgot, invite create/join incl. `INVITE_WRONG_ACCOUNT`, Add-to chooser (group vs ledger, no-ledger card), sub-member preview, bill form, consent gating.
- **Live flow** against the mock: register → create group → `inviteByEmail` → second client joins via token → sub-amounts → close cycle; forgot password; ledger sheet (`WRONG_SHEET_MODE`, `PERSONAL_SHEET_TAKEN`) → bill → mark paid.
- **Playwright** (iPhone 14 + Pixel 7): sign-up with code, join via `/join#…` (fragment removed after load), group tabs, Add to ledger, theme switch, offline banner, install prompt, `axe`.
- **Manual on a real iPhone:** a real email code and invitation (Safari vs installed app), `.ics` import, PBKDF2 time, storage after killing the app.

## 13. Definition of done
Vectors green · Playwright green · Lighthouse PWA ≥ 90, a11y ≥ 95 · initial JS < 250 kB gz · policy/terms/delete pages live · consent shown before any data is created · no username/recovery-code/token-auth code left · `docs/PWA_GUIDE.md` links to this file.
