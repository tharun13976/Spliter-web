# Spliter PWA guide (React + TypeScript, for iPhone and everything else)

This is the hand-over for building the web app. The backend, the Android app and this folder already agree on one API and on the money maths; the PWA only has to follow them.

| Read | For |
|---|---|
| [`API.md`](API.md) | every request/response, errors, sessions, idempotency, CORS rules (script v9, email identity) |
| [`api/spliter-api.d.ts`](api/spliter-api.d.ts) | TypeScript types for all of it |
| [`pwa/spliterClient.ts`](pwa/spliterClient.ts), [`money.ts`](pwa/money.ts), [`rules.ts`](pwa/rules.ts), [`invite.ts`](pwa/invite.ts), [`backup.ts`](pwa/backup.ts) | a tested starting point: fetch wrapper + key derivation + email sign-up/in/reset helpers, split/balance maths, email/password rules, invite tokens, backup file |
| [`test-vectors/`](test-vectors/) | shared expected results (splits, balances, KDF proofs, email and password rules, invite tokens, messages, backup, roles, bills…) |
| [`pwa/spike.html`](pwa/spike.html) | one-page proof that your backend works from a browser (email code → register); **run it on a real iPhone first** |
| [`FEATURES.md`](FEATURES.md) | what the Android app does, screen by screen |
| [`V9_WEB_PLAN.md`](V9_WEB_PLAN.md) | **what to build for v9** (email accounts, email invites, Ledger, Add-to chooser, group tabs, design) with [`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md) for roles and sub-member maths |

## 1. Do this first (30 minutes)
1. Deploy `backend/Code.gs` (**v9**) as a Web App: Execute as **Me**, Who has access **Anyone**. ("Anyone with Google account" breaks browsers.) In the sheet use menu *Spliter → Send me a test email* once: it grants the permission the script needs to send the verification and invitation emails.
2. Serve `docs/pwa/spike.html` over **https** (GitHub Pages, Netlify…) or `http://localhost`. Open it in **Safari on an iPhone** and in Chrome. Paste your `/exec` URL, tap **Run all steps**, type the 6-digit code that arrives by email. All steps must be green. If not, fix the deployment before writing UI.
3. In the repo root run `node --experimental-strip-types docs/pwa/verify.ts` (add `http://localhost:8787/exec` after starting `node backend/test/serve.js` for a live run). It checks the TypeScript reference code against the shared test vectors and runs sign-up, invite and forgot-password against the mock backend.

## 2. Suggested stack and layout
- Vite + React + TypeScript, `vite-plugin-pwa` (Workbox), React Router (hash or history with SPA fallback), TanStack Query for caching, Zustand (or context) for the session, Vitest for tests.
- Put the app in `web/` next to `app/` (Android) and `backend/`. Copy `docs/api/spliter-api.d.ts` and `docs/pwa/*.ts` into `web/src/api/` (fix the type import path).
- Keep `money.ts`/`rules.ts`/`spliterClient.ts` free of React so they can be unit-tested with the vectors (`web/` can import the JSON files from `../docs/test-vectors`).

## 3. Accounts: what the PWA must do (same as Android)
An account is a **verified email address + a password**, per sheet (the same email on another sheet is another account). There are no usernames, recovery codes, admin reset codes or user-id/token pairs: the only credential on the wire is a PBKDF2 proof, and the only session handle is `session.token`. Full flows: [`API.md`](API.md) §3-4.

**Welcome screen:** Create a group · Join with an invitation · Sign in · Try the demo (optional).

| Screen | Steps (client helper in `spliterClient.ts`) |
|---|---|
| **Backend check** (Create only) | script + Web App URL → `GET` must show `accounts`, `identity: "email"`, `version >= 9` (`isEmailBackend`); reject URLs that are not `https://script.google.com/macros/s/<id>/exec` (`isScriptUrl`). Read `mode` (`""`/`SHARED`/`PERSONAL`) too (see `V9_WEB_PLAN.md` §3) |
| **Email** | one field, validated with `emailProblem` / `emailKey` (`emails.json`). `identify` → `exists:false` → sign-up, `true` → sign-in |
| **Sign-up** | `startSignUp` (`sendEmailCode` purpose `signup`) → **code step**: 6 boxes (`inputmode="numeric"`, `autocomplete="one-time-code"`, paste friendly, `cleanCode`), "Resend" after 30 s, "Wrong email?" → back. Then display name + password + confirm (show/hide, strength meter, `passwordProblem`, consent line) → `finishSignUp` (`verifyEmailCode` → `register`) → session stored → Home. Wrong code → `BAD_CODE` (message says tries left); `CODE_EXPIRED` → "Send a new code" |
| **Sign-in** | email + password → `login` (cached salt, otherwise `identify` first). Same message for unknown email and wrong password (`BAD_CREDENTIALS`); `ACCOUNT_LOCKED` → "try again in 15 minutes or reset your password" |
| **Forgot password** | email → `startReset` (always "code sent") → code step → new password → `finishReset` (`verifyEmailCode` → `recoverPassword`) → signed in, other devices signed out. Say "if this email has an account, a code is on its way" |
| **Invitation** | see §7: `checkInvite` shows "Asha invited you to **Goa trip**", pre-fills the invited email and sign-up/sign-in per `hasAccount`; `register`/`login` take `invite` and answer `joined` or `inviteError` |

**Create flow:** backend check → account (above) → group name, admin PIN (4-8 digits), settlement type → `createGroup` → Home. **Join flow:** invitation → account → Home (the invite is redeemed by `register`/`login`/`joinGroup`; no group-name or code typing).
**Sessions:** on `SESSION_EXPIRED`/`AUTH_REQUIRED` keep the user's place and show sign-in prefilled with the email (`SpliterClient` calls `onSessionEnded`). Account page: devices (`listSessions`, `revokeSession`), change password, sign out, **sign out everywhere**, **delete account** (password re-entry).
**Never** store the password. Store: backend URL, email, salt (cache), session token, groups list. Do the key derivation in a Web Worker if it blocks the UI on old phones.

## 4. Screens and parity
| Area | Android | PWA |
|---|---|---|
| Home (all groups, my balance, totals) | ✔ `home` | ✔ one call per backend |
| Balances, suggested payments, Mark as paid, Remind | ✔ | ✔ (`snapshot`; reminders via Web Share API `navigator.share`) |
| Add / edit / delete expense, 4 split types, payment app + UPI ID | ✔ | ✔ (use `money.shares` for the preview and "left to assign") |
| Expenses tab: sort + filters (date, amount, payer, kind, mode) | ✔ | ✔ (port `ExpenseQuery` from FEATURES.md §5.5; client-side) |
| Lock, members, settlement, close cycle (PIN), leave group | ✔ | ✔ |
| Invite people by email (list, resend, revoke), accept/decline invitations | ✔ | ✔ (`inviteByEmail`, `listInvites`, `resendInvite`, `revokeInvite`, `respondInvitation`; see §7) |
| Backup / restore file | ✔ SPLITER4 | optional (see §8) |
| Reminders | ✔ WorkManager | ⚠ see §6 |
| Bank-debit capture (notification listener, SMS inbox, share-to, text menu) | ✔ | ✘ **not possible on iPhone**, see §6 |
| Screenshot scan (ML Kit) | ✔ | optional: Tesseract.js (WASM, ~10 MB) or iOS **Live Text** copy-paste |
| Demo mode | ✔ | optional: reuse `DemoBackend` data (see `DemoBackend.kt`) |

## 5. iPhone / iOS PWA facts that bite
- **Install** is manual: Share → *Add to Home Screen*. Show a one-time coach mark (no `beforeinstallprompt` on iOS). Needs `manifest.webmanifest` (name, `display: standalone`, icons 192/512 + maskable), `<link rel="apple-touch-icon" href="/icons/180.png">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
- **Storage is separate** between Safari and the installed app, and iOS may evict it if the app is unused for a long time. Treat local data as a **cache**; never keep anything only on the device. After installing, the user signs in again with email + password (the emailed code covers a forgotten password). Call `navigator.storage.persist()` but don't rely on it.
- **Layout:** respect `env(safe-area-inset-*)`, avoid `100vh` (use `100dvh`), inputs ≥ **16px** (smaller makes Safari zoom), `type="email" autocomplete="email"` (or `"username"`), `"new-password"` / `"current-password"` so iCloud Keychain offers to save the login, and `autocomplete="one-time-code"` + `inputmode="numeric"` on the 6-digit field.
- **WebCrypto** needs a secure context (https). PBKDF2 at 210 000 iterations takes ~0.2-1 s on phones: show a spinner.
- **Network:** Apps Script answers in 1-3 s. Show optimistic UI + skeletons, cache the last `snapshot`, and let people read offline (service worker + IndexedDB). Writes need network: queue them with a `requestId` if you want offline entry (safe to retry).
- **No** Web Share *Target*, **no** Background Sync, Web Push only for Home-Screen-installed apps and it needs a push server (Spliter has none).
- **Clipboard** read needs a user gesture: use a "Paste" button.
- The browser tab and the installed app are different "apps": a link in an email or WhatsApp opens in **Safari**, not in the installed Home-Screen app, and the two do not share storage or sessions. So the invitation must also work inside the installed app: offer "Paste your invitation" (the emailed text or `SPL1-…` token) and the 6-digit code step there, and let the person simply sign in with the invited email (the invitation then appears on Home).

## 6. What to do instead of the Android-only features
- **Reminders:** show a "Settlement day is today / you owe ₹X" banner when the app opens (compute from `home`/`snapshot` and the group's `settlementDay`, same rules as `ReminderPlanner` in FEATURES.md §7). *Optional later:* a read-only **calendar feed** from the script so iOS Calendar can notify on settlement days. True push needs a server and changes the privacy policy: skip for v1.
- **Adding bank payments (money out and money in):** a "Paste a message" box (port `SmsParser.parseAny` from FEATURES.md §6.2 and make it pass `test-vectors/messages.json`; money received can become a settlement, a refund or personal income, see `V9_WEB_PLAN.md` §8), a screenshot picker with Live Text hint ("touch and hold the text in the screenshot → Copy → paste here"), and a prefill deep link `#/add?amount=450&merchant=Zomato&ref=425012345678&date=2026-01-05` so an **iOS Shortcuts** automation ("When I get a message containing *debited*") can open a pre-filled form. (The Android app does not read this link yet; it is a planned addition, so treat it as a PWA-only feature for now.)
- **Notifications of any kind:** none. Say so in Help.

## 7. Invitations
Invites are **sent by the script by email** (`inviteByEmail`, from the sheet owner's Google account), bound to one email address, single-use, valid 7 days. The email holds the 8-character code (`K7M2-QX9P`) and an `SPL1-…` token that carries the backend address. If the sheet owner set the Script Property `APP_LINK_BASE`, the email also has `https://<your-domain>/join#SPL1-…`. The PWA's `/join` route reads the **fragment** (`parseInvite` / `decodeToken` in `invite.ts`), removes it with `history.replaceState`, calls `checkInvite` and continues with sign-up or sign-in for the invited email. Members never see the Web App URL. Details: `V9_WEB_PLAN.md` §4.

## 8. Backup / transfer
Accounts replace most of what backup was for: a new phone just signs in. The Android app still offers an encrypted file (**SPLITER4**: memberships with roles, the sheet addresses + emails to sign in to again, theme and on-phone marks; **no passwords, no sessions**; older SPLITER1-3 files are not supported). Reading it in the browser needs WebCrypto AES-GCM with PBKDF2-SHA256, 210 000 iterations, 16-byte salt, 12-byte IV, header `SPLITER4` as additional authenticated data (`pwa/backup.ts`, `test-vectors/backup.json`).

## 9. Security checklist
- HTTPS only; `Content-Security-Policy` that allows `connect-src https://script.google.com https://script.googleusercontent.com`; no inline scripts; pin dependencies; `Referrer-Policy: no-referrer`.
- The session token in `localStorage`/IndexedDB is readable by any script on the page: keep third-party scripts out (no analytics, no CDNs). Log out clears it.
- Validate the Web App URL (`isScriptUrl`) and show where you are signing in (host + id tail) on the sign-in screen: a look-alike backend could try to collect passwords. Use a per-account salt (done by the API) and tell people not to reuse passwords.
- Escape everything you render (names, items, payees are user text).
- Do not log passwords, proofs, session tokens, email codes, tickets or invite codes/tokens. Never put a code or token in a query string.
- The email code and the ticket are single-use: never auto-retry `sendEmailCode`, `verifyEmailCode` or `register`.

## 10. Privacy, deletion, store pages
- Link the same privacy policy (`docs/privacy-policy.md`) from the sign-up form and settings; add one line for the web app: *"The web app stores your session and a cache of your groups in this browser (localStorage/IndexedDB). No cookies, no analytics."*
- **Delete account** must be possible in the app (Account page → `deleteAccount`) **and** from a public page. Host `/delete-account` explaining the steps (sign in → Account → Delete my account) and how to ask the sheet owner / developer to remove data. Google Play requires this URL when an app lets people create accounts; put it in the Play Console "Data deletion" field.
- No cookie banner is needed while you set no cookies and use no trackers.

## 11. Testing
- Unit: run `money.ts`, `rules.ts`, `invite.ts`, `backup.ts`, `pbkdf2Proof` against `docs/test-vectors/*.json` (see `docs/pwa/verify.ts` for how; `emails.json`, `accounts.json`, `invitetoken.json`, `backup.json`, `kdf.json`…). Add a case to the vectors whenever you find a bug, then make all platforms pass it.
- Integration: `node backend/test/serve.js [port]` (default 8787) gives you a local fake backend (CORS enabled) with the real script code; point the dev build at `http://localhost:8787/exec` (allow that origin in dev only). It "sends" emails into memory: `GET /debug/code?email=` returns the latest 6-digit code and `GET /debug/mails?to=` the invitation mails. A real deployment has no such endpoints.
- Manual: iPhone Safari, installed to the Home Screen, airplane-mode reading, sign in on two devices and sign one out remotely, a real email code and invitation email.

## 12. Release checklist
- [ ] Spike passes on iPhone Safari, Android Chrome, desktop.
- [ ] Manifest + icons + apple-touch-icon, standalone launch looks right, safe areas respected.
- [ ] Offline read works; write errors show a clear retry.
- [ ] Sign-up with emailed code (Create + Join flows), sign-in, forgot password, sign-out, devices, delete account; invitation opened in Safari and pasted into the installed app.
- [ ] Privacy policy + delete-account pages live; `WEB_APP_HOST` set in the Android app and App Links verified.
- [ ] Lighthouse PWA/accessibility pass; dark mode; font scaling; VoiceOver on forms.
