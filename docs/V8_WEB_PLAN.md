# Spliter v8 – Web / PWA implementation plan (React + TypeScript)

For you to implement separately. Shares the contract, roles and maths with Android: **[`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md)** (read it first, it holds decisions D1–D10). v7 basics (accounts, CORS rules, KDF, iOS facts) are in [`PWA_GUIDE.md`](PWA_GUIDE.md) and [`API.md`](API.md); this file lists **what changes for v8**.

> The PWA must work on **iPhone Safari / installed Home-Screen app**, Android Chrome and desktop. That limits some features (see §9).

## 0. Order of work
| Step | What | Done when |
|---|---|---|
| W0 | Backend v8 deployed (from the Android plan P0) + new vectors copied | `verify.ts` passes with new vectors |
| W1 | Design system, theme colour, help popovers, refresh | looks right in light/dark, 3 accents, 320–1280 px |
| W2 | Consent onboarding + Privacy center | consent record stored, policy reader works |
| W3 | Invite links, roles, add-people, profile, admin transfer | two browsers can invite/join; role gating tests pass |
| W4 | Group dashboard (leaderboard) + sub-member settlement | vectors pass; tap → filtered expenses |
| W5 | Personal space, categories, budgets | works against your own sheet |
| W6 | Bills + calendar (.ics) | next-due vectors pass; `.ics` opens in iOS Calendar |
| W6b | Payments: paste/upload a message, money in and out, settlement / refund / personal income (§8b) | `messages.json` and refund vectors pass; flows work against the mock backend |
| W7 | Home, polish, PWA install, a11y, deploy | Lighthouse PWA ≥ 90, a11y ≥ 95 |

## 1. Stack additions (on top of the guide)
- **Vite + React 18 + TypeScript (strict), React Router, TanStack Query, Zustand, Vitest + Testing Library, Playwright** (iPhone + Pixel device profiles).
- Styling: **CSS variables + Tailwind** or CSS modules (pick one). No heavy UI kit; icons: `lucide-react`. Charts: hand-rolled SVG (bars/rings/trend) – keep the bundle small.
- QR: `qrcode` (**generate only**). **No in-browser scanner:** scanning an invite QR is done by the phone's own camera app, which opens the https join link (a decision shared with Android: invites are one-time). Dates: `date-fns` (or Temporal polyfill) – **but next-due logic must come from the shared `bills.ts` and its vectors**.
- Keep pure logic React-free under `web/src/core/`: `money.ts`, `rules.ts`, `splits.ts`, `subshares.ts`, `permissions.ts`, `inviteToken.ts`, `bills.ts`, `ics.ts`, `categories.ts`. Each has Vitest tests reading `docs/test-vectors/*.json`.

## 2. Design system (modern, elegant)
- **Tokens:** CSS variables for colour (generated from an accent seed: `--accent`, `--accent-container`, `--on-accent`, `--surface`, `--surface-2`, `--outline`, `--text`, `--text-muted`), spacing 4-pt scale, radius 12/16/24/999, shadow 0/1/3, type scale (Display 32, Title 22, Section 16/600, Body 14–16, Caption 12). `font-variant-numeric: tabular-nums` on money.
- **Money colours fixed:** +green / −red, always with a sign or icon. Contrast ≥ 4.5:1 (test with `axe`).
- **Layout:** mobile-first, bottom tab bar on ≤ 768 px (**Home · Group · ➕ · Personal · More**), left rail ≥ 768 px, content max-width 720 px. Safe-area insets (`env(safe-area-inset-*)`), `100dvh`, inputs ≥ 16 px (iOS zoom), 44 px touch targets.
- **Components:** `Card`, `HeroCard`, `StatTile`, `PersonRow`, `MoneyText`, `Chip`, `Avatar(emoji,colour)`, `Banner`, `Skeleton`, `EmptyState`, `BottomSheet` (drawer on mobile, dialog on desktop), `Stepper`, `QrCode`, `HelpTip`, `RefreshButton`, `Toast`. Motion 200 ms, honour `prefers-reduced-motion`.
- **Dark mode:** `prefers-color-scheme` + manual override; update `<meta name="theme-color">` on change.

### Theme colour changing
- Settings → Appearance: mode (system/light/dark) and accent (Indigo default, Teal, Rose, Amber, Green, Slate). Stored in `localStorage` and in `Accounts.Prefs_Json.theme` via `updateProfile` (same keys as Android). Apply by setting `data-theme`/`data-accent` on `<html>` **before first paint** (inline script in `index.html`) to avoid a flash.

### Help popups
- `HelpTip topic="subMember"` = ⓘ button → popover/bottom-sheet (title, 2–3 lines, example, **Learn more** → `/help/:topic`). One `helpTopics.ts` with the same topics as Android (*Invite link, Roles, Sub-member, Split types, Settlement day, Lock group, Personal space, Bill reminders, Recovery code, Why a sheet?*). Keyboard-accessible (`aria-describedby`, Esc closes).
- Dismissible one-line tips per screen, remembered in `localStorage`; Help → Reset tips.

### Refresh
- `RefreshButton` in the header of Home, Group, Expenses, Members, Invites, Invitations, Personal, Bills, Devices, Settlement, plus **pull-to-refresh** on touch (custom hook; Safari standalone has none). "Updated 2 min ago" caption, spinner, error banner with a retry. Refetch on `visibilitychange` when older than 60 s. TanStack Query keys per backend+group; invalidate after every write.

## 3. Consent onboarding (Google Play-style, also good practice for the web)
Same flow and text as Android P2 (shared copy lives in `docs/V8_SHARED_SPEC.md` §9; keep one `consentCopy.ts`).
1. Welcome → 2. "How your data works" diagram → 3. **Consent**: required (Terms + Privacy + "I'm 16 or older") and **optional switches default OFF**: *billReminders* (calendar file / in-app reminders), *scanScreenshots* (on-device OCR), *invitationNotices*. (Notification/SMS capture are Android-only, hide them.) **Agree & continue / Not now** (Not now → Demo or exit).
4. Store `{ policyVersion, acceptedAt, optional }` in `localStorage` and `Prefs_Json.consent` after sign-up; on a newer `policyVersion` show "We updated our policy".
- **Privacy center** (More): switches, what's stored where (table), consent history, download my data (`exportMyData`), clear this browser's data, delete account, policy/terms/delete-account links.
- Policy pages: render `privacy-policy.md` at `/privacy` (static route, no login needed); also `/terms` and **`/delete-account`** (Play requires a public URL describing how to delete the account and data; page explains the in-app path and the sheet-owner path).
- No cookies, no analytics, no third-party scripts/fonts (self-host fonts; set a strict CSP). Say so in the policy.

## 4. Invites (spec §3) – the web side
- **Routes:** `/join` (reads `location.hash` → `SPL1-…`), `/join` also accepts pasted text on the page, `/signin?t=SPL1S-…`.
- **Always `replaceState` to remove the fragment** from the address bar/history after reading it, so the token is not re-shared by accident. Never put it in query strings or logs.
- `inviteToken.ts`: `decode(token) → { scriptPath, code, kind }` (Crockford base32, CRC-16 check) and `encode()` – **must pass `invitetoken.json` and match Android byte-for-byte**.
- **Join page:** decode → `checkInvite` → card ("Anita invited you to **Goa trip** as **Member**, valid until …") → account step (the existing sign-up/sign-in component) → `joinGroup { invite }` → Home. Friendly pages for each error (`INVITE_EXPIRED` → "Ask Anita for a new link").
- **Admin invite UI:** role, expiry, optional placeholder, note → code + link + **QR**; buttons **Copy invite link** (`navigator.clipboard`, needs a tap), **Share** (`navigator.share`), **Copy code**. Pending list with revoke. **Hidden for everyone but Admin** (and Manager if `Managers_Invite`).
- **Members never see the Web App URL.** The PWA stores the script path internally (IndexedDB) after the first invite/sign-in link, and the sign-in page offers *"Sign in on this device"* with: username + password + (hidden) remembered address, or *"Paste your sign-in link"* for a new browser. **Account → Sign in on another device** shows the sign-in link/QR.
- `window.history`/Referer: set `<meta name="referrer" content="no-referrer">` so the join page never leaks the token via referrer.

## 5. Roles, people, profile
- `permissions.ts` = port of `can_()`; Vitest uses `roles.json`. **UI hides, server enforces** – still handle `FORBIDDEN` gracefully.
- **Members page:** sections Admin · Managers · Members · Sub-members (Admin/Manager only) · Invited. Row menu (Admin): make manager/member/sub-member, rename, remove, transfer admin (PIN). Read-only list for members (no sub-members; one aggregate line).
- **Add people I know:** `listPeople` multi-select with search and "also in: Flat"; role picker; also an optional step in Create group. **Invitations** card on Home with Accept/Decline.
- **Profile page:** emoji avatar picker + colour, display name, per-group name, read-only username with explanation; saves via `updateProfile`.
- **Edit/delete:** show ✎/🗑 for Admin, Manager and the person who paid; locked banner differs by role; add-expense disabled for Member/Sub when locked.

## 6. Group dashboard and sub-members
- **Hero:** total spent, my balance, days to settlement, **Top payer** crown.
- **Leaderboard:** regular members, **Total paid descending**, toggle Paid / Balance / Name, bar relative to top payer. **Click a person → `/g/:groupId/expenses?payer=:userId`** (filter chip, removable). Browser back returns to the dashboard.
- Sub-member line "Includes ₹3 000 for 1 sub-member" (D4), no names on the dashboard.
- **Settlement page (Admin):** sub-member amount inputs, live preview from `subshares.ts`, pool line, Save (`setSubAmount`), then Close cycle (PIN).
- `subshares.ts` = `applySubAmounts(shares, fixed, paid)`: largest-remainder allocation; must pass `subshares.json` plus a **property test** (random inputs, Σ balances = 0, 1000 cases).

## 7. Personal space
- **Setup wizard** (More → Personal money): own Google Sheet + script (copy/download script buttons from v7 script tools, deploy steps with screenshots), paste the address, account step with **"Use the same username and password"**, create `kind: PERSONAL`.
- **Pages:** Overview (month picker, income/expense/net, category bars, budget rings, 6-month trend, upcoming bills), Entries (reuse the expenses table/list with sort + filters, Expense/Income toggle, category chips, no split UI), Budgets.
- Multi-backend: the client keeps a list of `{ scriptPath, accountSession }`; a "space" is `{ backend, groupId, kind }`. Don't fork pages between group and personal.

## 8. Bills and reminders
- **Bills page:** Due soon · Later · Paused · History; quick-add chips (Electricity, Milk, Newspaper, Wi-Fi, Rent, Water, Mobile, Gas, OTT); form (name, category, amount or "varies", first due date, repeat + every N, reminder time, remind-before, default space, notes, active); card actions **Mark paid** / Snooze (in-app only) / Skip / Edit / Pause / Delete.
- **Mark paid sheet:** Add to **Personal / group / don't add**; for a group create the expense first (`requestId`), then `markBillPaid`; keep a tiny IndexedDB **outbox** for the second call.
- **`bills.ts`** = port of the next-due logic (anchor day, month ends, leap years, intervals), tested with `bills.json`.
- **Reminders on the web (be honest in the UI):**
  - Android Chrome installed PWA: local notifications work only while the browser is alive; unreliable for exact times → don't promise.
  - **Recommended everywhere, and the only reliable thing on iPhone: "Add to Calendar"** – generate an **`.ics`** (`VEVENT` + `VALARM` + `RRULE` for repeats; `DTSTART` in the user's tz) with `ics.ts` (tested against samples; escape text, fold lines at 75 octets, CRLF). Offer per bill and "all bills".
  - Show **Due today / overdue** banners on Home and a badge on the Bills tab whenever the app is opened.
  - Web Push is **not planned** (needs a server and, on iPhone, an installed PWA + permission); mention it in Help as "not available yet".

## 8b. Payments: money in and out (v8.1, see `V8_SHARED_SPEC.md` §9c)
The web app cannot read SMS or notifications, but it can still offer the same **Payments** idea from what the person pastes or uploads:
- **Where:** Group → *Payments* (the Android tab is called that too). **Paste a message** box (a real button, clipboard needs a tap), **upload a screenshot** (Tesseract.js, lazy-loaded; iOS Live Text → copy → paste also works) and the optional prefill deep link `#/add?...`. Items live in IndexedDB (cache only, parsed fields only, ≤300 / 90 days, never the message text).
- **`core/messages.ts`** = port of `SmsParser.parseAny` (direction, amount, counterparty, UPI ref, date, key `R:<ref>`). It **must pass `docs/test-vectors/messages.json`** (Vitest). Direction rules: debit words `debited|withdrawn|spent|charged|deducted|purchase…` + the user's extra words; credit words `credited|received|deposited|refunded|added to|refund of|"X paid you"|"X sent you"`; ignore OTP, "will be credited", requests, failures, statements, offers; if both appear the verb **closest to the first rupee amount** wins (tie → debit).
- **List:** status chips (To review / Added / Skipped / All) + direction chips (All / Money out / Money in); +₹ green for money in, −₹ red for money out; search; skip with undo.
- **Money in actions** (no preset reasons; always a free "Why?" note): **Settlement** → `recordPayment` (from = chosen member, to = me), **Refund** → `updateExpense` on a current-cycle expense the user may edit (shares drop in proportion; equal: lower total, percent/shares: same values, exact: rescale with largest remainder; refuse if ≥ the expense), **Personal income** → `savePersonalEntry`. **Money out:** *Add as expense*, *Settle up* (`recordPayment`, from = me), *Personal*. Port `MoneyIn.kt` as `core/moneyIn.ts` (suggest the member from a suggested settlement of the same amount or a unique name match; refund candidates sorted name-match first then newest; `afterRefund`). Vitest for `afterRefund` (equal / percent / shares / exact sums, refusal cases).
- **Suggestion UI:** ✨ chip on the likely member, "Change it if that's wrong"; part-payments allowed (lower the amount); UPI ref checked against existing payments.
- **Privacy copy** must say: messages and screenshots you paste are read in your browser only, nothing is uploaded; only what you confirm (amount, date, your note, UPI reference) is saved to the sheet. Use the same wording as `privacy-policy.md` (version `2026-11b`) and ask for consent again when the policy version changes.
- **Not on the web:** live alerts, inbox reading, notification actions.

## 9. iPhone / browser limits to design around
| Topic | Handling |
|---|---|
| No SMS / notification capture, no Share Target | not offered on web; "Add expense" with manual entry, paste, and image **upload** (OCR via Tesseract.js, optional, lazy-loaded) |
| Local notifications / background | calendar `.ics`, in-app banners |
| Storage eviction | treat local data as cache; session re-login works because the address is remembered only locally **and** the sign-in link/QR exists |
| Clipboard & share need a user tap | all Copy/Share buttons are real buttons, no auto-copy |
| WebCrypto/PBKDF2 speed | run KDF in a Web Worker; show "Signing in…" progress |
| Fragment links in in-app browsers (WhatsApp/Instagram) | the join page tells the user "Open in Safari/Chrome" if `navigator.userAgent` looks like an in-app browser and offers **Copy link** |
| Universal Links | not available for an arbitrary PWA; the https link opens in the browser, which then installs/uses the PWA. Android App Links for the native app use `webAppHost` (see `PLAY_STORE.md`) |

## 10. PWA shell, hosting, security
- `manifest.webmanifest` (name, `display: standalone`, `theme_color`/`background_color` follow the accent, icons 192/512 + maskable, `shortcuts`: Add expense, Bills), `apple-touch-icon`, splash images optional, `vite-plugin-pwa` precache the shell, **runtime cache = network-first for API (never cache POST), stale-while-revalidate for static**; "New version available — Refresh" toast.
- **Install coach mark** on iOS ("Share → Add to Home Screen"), `beforeinstallprompt` button on Android/desktop.
- Host on one https domain (GitHub Pages / Netlify / Cloudflare Pages) with: SPA fallback, `/.well-known/assetlinks.json` (Android App Links), `/privacy`, `/terms`, `/delete-account`, `/join`.
- **Headers/CSP:** `default-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'`. Netlify/Cloudflare `_headers` file in the repo.
- Never store passwords; sessions in IndexedDB; no `eval`; escape everything rendered (React does); sanitise text going into `.ics`.

## 11. Testing
- **Vitest** for `core/*` against the shared vectors (roles, subshares, invitetoken, bills, kdf, usernames, splits, balances, backups). Backups: read SPLITER1/2/3; SPLITER3 adds `role`, `personal` and `theme` (`docs/pwa/backup.ts`).
- **Admin reset codes:** `createResetCode` (admin UI: member menu → *Reset password*, show the code with a 15-minute countdown) and accept that code in the *Forgot password* form (`recoverPassword`); handle `RESET_NOT_ALLOWED` by explaining the sheet-owner route.
- **Component tests** (Testing Library) for forms: invite create/join, sub-member preview, bill form, consent gating.
- **Live flow test** against `node backend/test/serve.js` (v8): register → create group → invite → second client joins → sub-member amounts → close cycle; personal sheet + bill → mark paid.
- **Playwright** with iPhone 14 + Pixel 7 profiles: paste a credit message → Settlement and Refund flows; consent, join via link, dashboard → filtered expenses, theme switch, offline banner, install prompt; `axe` accessibility on key pages.
- **Manual on real iPhone** (Safari and installed): join link from WhatsApp (in-app browser case), `.ics` import into Calendar, PBKDF2 sign-in time, storage after killing the app.

## 12. Definition of done
Vectors green (incl. `messages.json`) · Playwright green (iPhone + Pixel) · Lighthouse PWA ≥ 90, a11y ≥ 95 · works with JavaScript bundle < 250 kB gz initial · policy/terms/delete pages live · consent screen shown before any data is created · `docs/PWA_GUIDE.md` links to this file.
