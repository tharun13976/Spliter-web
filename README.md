# Spliter Web / PWA

The repository root contains the Spliter Web/PWA implementation and its verification tools.

## Mission

Build a production-ready, mobile-first Spliter web/PWA client that has feature parity with the Android v9 app wherever the browser permits it. It must use the existing Google Apps Script backend unchanged and follow the existing v9 API, security, identity, invitation, money, role, bill, and privacy contracts exactly.

The first implementation target is a React + TypeScript PWA for iPhone Safari, installed iPhone Home-Screen mode, Android Chrome, and desktop Chromium/Safari.

## Start here

Read these files in this order:

1. [`AGENT_BUILD_SPEC.md`](./AGENT_BUILD_SPEC.md) — authoritative implementation contract for the new web app.
2. [`ACCEPTANCE_CHECKLIST.md`](./ACCEPTANCE_CHECKLIST.md) — phased build order and definition of done.
3. [`needed/docs/V9_SHARED_SPEC.md`](./needed/docs/V9_SHARED_SPEC.md) — v9 identity, invitations, and sheet-mode decisions.
4. [`needed/docs/API.md`](./needed/docs/API.md) — transport, flows, actions, limits, and errors.
5. [`needed/docs/api/spliter-api.d.ts`](./needed/docs/api/spliter-api.d.ts) — exact TypeScript request and response types.
6. [`needed/docs/V8_SHARED_SPEC.md`](./needed/docs/V8_SHARED_SPEC.md) — roles, sub-members, Ledger, bills, and payments rules still valid in v9. Ignore superseded username, recovery-code, old group-code, SPLITER1-3, and old invitation sections.
7. [`needed/docs/FEATURES.md`](./needed/docs/FEATURES.md) — Android screen and behavior reference.
8. [`needed/docs/V9_WEB_PLAN.md`](./needed/docs/V9_WEB_PLAN.md) and [`needed/docs/PWA_GUIDE.md`](./needed/docs/PWA_GUIDE.md) — browser-specific expectations.
9. [`needed/docs/test-vectors/`](./needed/docs/test-vectors/) and [`needed/docs/pwa/`](./needed/docs/pwa/) — shared expected values and tested TypeScript reference logic.

When documents disagree, use this precedence:

1. `needed/backend/Code.gs` and `needed/docs/api/spliter-api.d.ts` for current wire/API behavior.
2. `needed/docs/V9_SHARED_SPEC.md` and `needed/docs/API.md` for v9 identity/invite/sheet rules and public errors.
3. `needed/docs/V8_SHARED_SPEC.md` only for still-valid roles, sub-members, Ledger, bills, consent, and money-in/out behavior.
4. This directory's build specification for web UX and architecture.
5. Android is a behavioral reference, not a requirement to reproduce Android-only platform APIs.

## Non-negotiable outcome

The app must include:

- verified-email accounts and password recovery;
- email-bound, single-use invitations and `/join` handling;
- multiple backends/sheets and multiple groups;
- Home, Groups, Add, Ledger, More navigation;
- group Balances, Expenses, Payments, Members, and Settings tabs;
- all four split types and exact paise-safe calculations;
- recorded settlements, money-in/out review, refunds, and payment-reference deduplication;
- roles, group locking, admin transfer, sub-members, and cycle closing;
- personal Ledger, categories, budgets, bills, and bill history;
- `.ics` calendar reminders, PWA/offline-read shell, backup/restore, consent, privacy, devices, and account deletion;
- unit, integration, browser, accessibility, and PWA validation.

Do not implement any legacy username, recovery code, admin reset code, userId+token login, six-letter group code, or SPLITER1-3 backup compatibility.

## Browser replacements for Android-only features

- Notification/SMS capture → explicit paste and optional screenshot OCR.
- Background settlement/bill notifications → in-app due banners and downloadable `.ics` calendar events.
- Android Keystore → browser IndexedDB only as protected-by-browser storage; treat all persisted data as cache plus session state, never cryptographically equivalent to a native keystore.
- Android app links to an installed PWA → support `/join#SPL1-…` in Safari plus invitation paste inside the installed app; no Universal Links assumption.
- ML Kit OCR → lazily loaded Tesseract.js or browser/OS text-selection guidance.
- WorkManager → no background work dependency.

## Verification commands

Run these commands from the repository root:

```bash
node scripts/backend-mock.cjs
node scripts/backend-mock.cjs serve 8787
node --experimental-strip-types needed/docs/pwa/verify.ts http://localhost:8787/exec
```

The first command runs all four backend mock suites. Start the server in a separate terminal before running the live verifier. The mock exposes development-only email endpoints:

```text
GET http://localhost:8787/debug/code?email=<email>
GET http://localhost:8787/debug/mails?to=<email>
```

Never ship or reference these development endpoints in production code.

## Working rule

Keep pure domain logic React-free. Use the proven logic under `needed/docs/pwa/` rather than reimplementing cryptography or invite codecs. Add a shared-vector test for every discovered calculation or parsing defect before fixing it.

