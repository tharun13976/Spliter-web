# Spliter PWA guide (React + TypeScript, for iPhone and everything else)

This is the hand-over for building the web app. The backend, the Android app and this folder already agree on one API and on the money maths; the PWA only has to follow them.

| Read | For |
|---|---|
| [`API.md`](API.md) | every request/response, errors, auth, idempotency, CORS rules |
| [`api/spliter-api.d.ts`](api/spliter-api.d.ts) | TypeScript types for all of it |
| [`pwa/spliterClient.ts`](pwa/spliterClient.ts), [`money.ts`](pwa/money.ts), [`rules.ts`](pwa/rules.ts) | a tested starting point: fetch wrapper + key derivation, split/balance maths, username/password rules |
| [`test-vectors/`](test-vectors/) | shared expected results (splits, balances, KDF proofs, username/password rules) |
| [`pwa/spike.html`](pwa/spike.html) | one-page proof that your backend works from a browser; **run it on a real iPhone first** |
| [`FEATURES.md`](FEATURES.md) | what the Android app does, screen by screen |
| [`V8_WEB_PLAN.md`](V8_WEB_PLAN.md) | **next version** (roles, one-time invites, sub-members, personal finance, bills, new UI) with [`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md) |

## 1. Do this first (30 minutes)
1. Deploy `backend/Code.gs` (v7) as a Web App: Execute as **Me**, Who has access **Anyone**. ("Anyone with Google account" breaks browsers.)
2. Serve `docs/pwa/spike.html` over **https** (GitHub Pages, Netlify…) or `http://localhost`. Open it in **Safari on an iPhone** and in Chrome. Paste your `/exec` URL, tap **Run all steps**. All five steps must be green. If not, fix the deployment before writing UI.
3. In the repo root run `node --experimental-strip-types docs/pwa/verify.ts` (add `http://localhost:8787/exec` after starting `node backend/test/serve.js` for a live run). It checks the TypeScript reference code against the shared test vectors.

## 2. Suggested stack and layout
- Vite + React + TypeScript, `vite-plugin-pwa` (Workbox), React Router (hash or history with SPA fallback), TanStack Query for caching, Zustand (or context) for the session, Vitest for tests.
- Put the app in `web/` next to `app/` (Android) and `backend/`. Copy `docs/api/spliter-api.d.ts` and `docs/pwa/*.ts` into `web/src/api/` (fix the type import path).
- Keep `money.ts`/`rules.ts`/`spliterClient.ts` free of React so they can be unit-tested with the vectors (`web/` can import the JSON files from `../docs/test-vectors`).

## 3. Accounts: what the PWA must do (same as Android)
**Welcome screen:** Create a group · Join a group · Sign in · Try the demo (optional).

**Sign-up (username + password) is part of Create and Join, not a separate chore:**
1. *Backend step* (Create only): script + Web App URL → `GET` ping must show `version >= 7` and `accounts: true`; reject URLs that are not `https://script.google.com/macros/s/<id>/exec` (use `isScriptUrl`).
2. *Join only:* invite code + URL → `checkInvite` → show "You're joining **Goa trip**" before asking for anything.
3. *Your account:* tabs **Create account** (default) / **Sign in**.
   - Username with live availability (`checkUsername`, debounce ~450 ms) ✓/✗ + suggestions. Rules in `rules.ts`.
   - Display name (becomes "Your name in this group"), password + confirm, show/hide, strength meter, privacy-policy consent line.
   - `register` (do the key derivation in a Web Worker if it blocks the UI on old phones) → session stored → **recovery code screen**: show once, copy/share, require "I saved it" before continuing.
4. *Create:* group name, admin PIN (4-8 digits), settlement type → `createGroup`. *Join:* name in group, or **claim** a placeholder the admin added (`checkInvite.placeholders` → `joinGroup.claimUserId`) → `joinGroup`.
5. Land on **Home** (`home` call).

**Sign-in:** URL (remember the last one) + username + password → `prelogin` (skip it when you cached the salt) → `login`. Show the same message for unknown user and wrong password. `ACCOUNT_LOCKED` → "try again in 15 minutes".
**Forgot password:** username + recovery code + new password → `recoverPassword` → show the **new** recovery code.
**Sessions:** on `SESSION_EXPIRED`/`AUTH_REQUIRED` keep the user's place and show sign-in prefilled (`SpliterClient` calls `onSessionEnded`). Account page: devices (`listSessions`, `revokeSession`), change password, new recovery code, sign out, **sign out everywhere**, **delete account** (password re-entry).
**Never** store the password. Store: backend URL, username, salt (cache), session token, groups list.

## 4. Screens and parity
| Area | Android | PWA |
|---|---|---|
| Home (all groups, my balance, totals) | ✔ `home` | ✔ one call per backend |
| Balances, suggested payments, Mark as paid, Remind | ✔ | ✔ (`snapshot`; reminders via Web Share API `navigator.share`) |
| Add / edit / delete expense, 4 split types, payment app + UPI ID | ✔ | ✔ (use `money.shares` for the preview and "left to assign") |
| Expenses tab: sort + filters (date, amount, payer, kind, mode) | ✔ | ✔ (port `ExpenseQuery` from FEATURES.md §5.5; client-side) |
| Lock, members, settlement, close cycle (PIN), leave group | ✔ | ✔ |
| Invite: copy URL + code, share | ✔ | ✔ (`navigator.share`, clipboard write needs a tap) |
| Backup / restore file | ✔ | optional (see §8) |
| Reminders | ✔ WorkManager | ⚠ see §6 |
| Bank-debit capture (notification listener, SMS inbox, share-to, text menu) | ✔ | ✘ **not possible on iPhone**, see §6 |
| Screenshot scan (ML Kit) | ✔ | optional: Tesseract.js (WASM, ~10 MB) or iOS **Live Text** copy-paste |
| Demo mode | ✔ | optional: reuse `DemoBackend` data (see `DemoBackend.kt`) |

## 5. iPhone / iOS PWA facts that bite
- **Install** is manual: Share → *Add to Home Screen*. Show a one-time coach mark (no `beforeinstallprompt` on iOS). Needs `manifest.webmanifest` (name, `display: standalone`, icons 192/512 + maskable), `<link rel="apple-touch-icon" href="/icons/180.png">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
- **Storage is separate** between Safari and the installed app, and iOS may evict it if the app is unused for a long time. Treat local data as a **cache**; never keep anything only on the device. After installing, the user signs in again (this is why real accounts exist). Call `navigator.storage.persist()` but don't rely on it.
- **Layout:** respect `env(safe-area-inset-*)`, avoid `100vh` (use `100dvh`), inputs ≥ **16px** (smaller makes Safari zoom), `autocomplete="username"` / `"new-password"` / `"current-password"` so iCloud Keychain offers to save the login.
- **WebCrypto** needs a secure context (https). PBKDF2 at 210 000 iterations takes ~0.2-1 s on phones: show a spinner.
- **Network:** Apps Script answers in 1-3 s. Show optimistic UI + skeletons, cache the last `snapshot`, and let people read offline (service worker + IndexedDB). Writes need network: queue them with a `requestId` if you want offline entry (safe to retry).
- **No** Web Share *Target*, **no** Background Sync, Web Push only for Home-Screen-installed apps and it needs a push server (Spliter has none).
- **Clipboard** read needs a user gesture: use a "Paste" button.
- The browser tab and the installed app are different "apps": the in-app browser (e.g. opening the invite from WhatsApp) may open in Safari, not the installed PWA. Invite links should therefore also work as a normal web page with an "Open in the app" hint.

## 6. What to do instead of the Android-only features
- **Reminders:** show a "Settlement day is today / you owe ₹X" banner when the app opens (compute from `home`/`snapshot` and the group's `settlementDay`, same rules as `ReminderPlanner` in FEATURES.md §7). *Optional later:* a read-only **calendar feed** from the script so iOS Calendar can notify on settlement days. True push needs a server and changes the privacy policy: skip for v1.
- **Adding bank payments (money out and money in):** a "Paste a message" box (port `SmsParser.parseAny` from FEATURES.md §6.2 and make it pass `test-vectors/messages.json`; money received can become a settlement, a refund or personal income, see `V8_WEB_PLAN.md` §8b), a screenshot picker with Live Text hint ("touch and hold the text in the screenshot → Copy → paste here"), and a prefill deep link `#/add?amount=450&merchant=Zomato&ref=425012345678&date=2026-01-05` so an **iOS Shortcuts** automation ("When I get a message containing *debited*") can open a pre-filled form. (The Android app does not read this link yet; it is a planned addition, so treat it as a PWA-only feature for now.)
- **Notifications of any kind:** none. Say so in Help.

## 7. Invite links
Use one format everywhere: `https://<your-domain>/join?u=<url-encoded Web App URL>&c=<CODE>`. The PWA reads `u` and `c`, calls `checkInvite`, and starts the Join flow. The Android app opens the same https link if the domain is verified as an App Link (set `WEB_APP_HOST`, see `FEATURES.md`). Old `spliter://join?u=…&c=…` links keep working on Android. Always put the URL + code on the share text too, so it works in any messenger.

## 8. Backup / transfer
Accounts replace most of what backup was for: a new phone just signs in. The Android app still offers an encrypted file (SPLITER2: sheet URLs + usernames + local marks, **no tokens or passwords**, same AES-256-GCM/PBKDF2 format as before). Decrypting it in the browser needs WebCrypto AES-GCM with PBKDF2-SHA256, 210 000 iterations, 16-byte salt, 12-byte IV, header `SPLITER2` as additional authenticated data (`test-vectors/backup.json`).

## 9. Security checklist
- HTTPS only; `Content-Security-Policy` that allows `connect-src https://script.google.com https://script.googleusercontent.com`; no inline scripts; pin dependencies; `Referrer-Policy: no-referrer`.
- The session token in `localStorage`/IndexedDB is readable by any script on the page: keep third-party scripts out (no analytics, no CDNs). Log out clears it.
- Validate the Web App URL (`isScriptUrl`) and show where you are signing in (host + id tail) on the sign-in screen: a look-alike backend could try to collect passwords. Use a per-account salt (done by the API) and tell people not to reuse passwords.
- Escape everything you render (names, items, payees are user text).
- Do not log passwords, proofs, session tokens or recovery codes.

## 10. Privacy, deletion, store pages
- Link the same privacy policy (`docs/privacy-policy.md`) from the sign-up form and settings; add one line for the web app: *"The web app stores your session and a cache of your groups in this browser (localStorage/IndexedDB). No cookies, no analytics."*
- **Delete account** must be possible in the app (Account page → `deleteAccount`) **and** from a public page. Host `/delete-account` explaining the steps (sign in → Account → Delete my account) and how to ask the sheet owner / developer to remove data. Google Play requires this URL when an app lets people create accounts; put it in the Play Console "Data deletion" field.
- No cookie banner is needed while you set no cookies and use no trackers.

## 11. Testing
- Unit: run `money.ts`, `rules.ts`, `pbkdf2Proof` against `docs/test-vectors/*.json` (see `docs/pwa/verify.ts` for how). Add a case to the vectors whenever you find a bug, then make all three platforms pass it.
- Integration: `node backend/test/serve.js` gives you a local fake backend (CORS enabled) with real script code; point the dev build at `http://localhost:8787/exec` (allow that origin in dev only).
- Manual: iPhone Safari, installed to the Home Screen, airplane-mode reading, sign in on two devices and sign one out remotely.

## 12. Release checklist
- [ ] Spike passes on iPhone Safari, Android Chrome, desktop.
- [ ] Manifest + icons + apple-touch-icon, standalone launch looks right, safe areas respected.
- [ ] Offline read works; write errors show a clear retry.
- [ ] Sign-up (Create + Join flows), sign-in, forgot password, sign-out, devices, delete account.
- [ ] Privacy policy + delete-account pages live; `WEB_APP_HOST` set in the Android app and App Links verified.
- [ ] Lighthouse PWA/accessibility pass; dark mode; font scaling; VoiceOver on forms.

---
v8 additions (roles, invites, dashboard, personal space, bills, payments): see [`V8_WEB_PLAN.md`](V8_WEB_PLAN.md).

## 11. Release checks (Playwright, axe, Lighthouse)
Run from `web/`:
- **One-time setup:** `npm run e2e:install` (downloads browsers and Linux libraries; needs network and sudo).
- **Browser + axe tests:** `npm run e2e`. It builds the app, serves it with `vite preview` and runs `e2e/a11y.spec.ts` on iPhone 13 and Pixel 7 profiles. Set `E2E_BASE_URL` to test a deployed site instead.
  - Covers `/`, `/privacy` and `/delete-account` (WCAG 2 A/AA axe rules), the skip link and the manifest.
  - Signed-in screens are not covered yet; they need a mock backend.
  - The iPhone profile uses Chromium. Switch it to WebKit after `playwright install webkit`.
- **Lighthouse:** `LH_URL=https://<your-deployed-site> npm run lighthouse` writes `lighthouse-report.html`. Targets: PWA ≥ 90, accessibility ≥ 95. Run it against the deployed HTTPS build, not `localhost`.
