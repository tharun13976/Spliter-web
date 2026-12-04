# Spliter Web Acceptance Checklist

Use this checklist as the execution plan. A phase is not complete merely because a screen renders; its listed network, state, accessibility, and test behavior must also pass.

## Phase 0 — Repository and contract

- [ ] Fresh Vite + React + strict TypeScript app exists entirely under `web/`.
- [ ] Existing backend files, Android files, and docs are not modified as an implementation shortcut.
- [ ] `docs/api/spliter-api.d.ts` is copied/adapted without changing current request/response field names.
- [ ] `docs/pwa/spliterClient.ts`, `money.ts`, `rules.ts`, `invite.ts`, and `backup.ts` are copied/adapted rather than independently reinvented.
- [ ] All shared test vectors are imported from `./docs/test-vectors`.
- [ ] One environment variable controls the dev backend default; production never references `/debug/code` or `/debug/mails`.
- [ ] Unit, component, integration, Playwright, lint, typecheck, and build commands are documented in `package.json` scripts.

## Phase 1 — App foundation

- [ ] Router covers every public and authenticated route in the build spec.
- [ ] Responsive shell: mobile bottom nav and tablet/desktop left nav.
- [ ] Safe-area handling, `100dvh`, 16px iOS inputs, and 44px touch targets pass at 320px width.
- [ ] Semantic design tokens, light/dark/system modes, six accents, and pre-paint theme script work.
- [ ] Money uses tabular numerals and sign/icon/text in addition to color.
- [ ] Common loading, empty, offline, stale-data, retry, toast, dialog, bottom-sheet, and destructive-confirm states exist.
- [ ] Pull-to-refresh and visibility refetch are shared hooks, not copy/pasted per page.
- [ ] Global error mapping branches on backend `code`.
- [ ] No raw backend URL is exposed on member routes.

## Phase 2 — API, state, and PWA shell

- [ ] POST transport is `text/plain;charset=utf-8`, JSON body, redirect-follow, no cookies and no auth headers.
- [ ] GET backend check enforces Apps Script URL, accounts identity, email identity, version >= 9, and sheet mode.
- [ ] A session store supports multiple backends and one session/account per backend.
- [ ] IndexedDB stores sessions, last-good Home/snapshots, preferences, parsed message state, and selected Add destination.
- [ ] Query cache keys include backend and group identity.
- [ ] POST responses are never service-worker cached.
- [ ] Writes use a stable request ID and preserve the ID on retry for supported actions.
- [ ] Expired/revoked sessions preserve the user's route and prefill email on sign-in.
- [ ] Offline cached read works; a write attempt shows a clear network error.
- [ ] Manifest, icons, Apple icon, SPA fallback, and update-available flow pass.
- [ ] CSP and Referrer Policy do not break API, theme, OCR worker, or PWA assets.

## Phase 3 — Identity, consent, and account

- [ ] Welcome presents Create, Join, Sign in, Restore, and Demo.
- [ ] Required consent occurs before account/group creation and age/terms/privacy are explicit.
- [ ] Optional web consent starts OFF; no Android SMS/notification permission controls appear.
- [ ] `emailKey`, email validity, password rules, strength, and KDF pass all vectors.
- [ ] Sign-up performs identify → send code → verify ticket → register exactly once.
- [ ] Code input supports paste, one-time-code hints, wrong-code retry, expiry, spam help, and 30-second resend.
- [ ] Password and proof never enter logs, URLs, browser cache, or persistent storage.
- [ ] Sign-in has generic `BAD_CREDENTIALS`, 15-minute lock messaging, and one salt refresh retry where applicable.
- [ ] Forgot password does not reveal whether an unknown email exists and revokes other sessions.
- [ ] Devices list, current-session marker, revoke, logout, and logout-all work.
- [ ] Change password updates cached salt; delete account rechecks proof and explains admin transfer refusal.
- [ ] `exportMyData` downloads readable JSON with a non-sensitive filename.

## Phase 4 — Create, join, and invitations

- [ ] Group setup GET-checks backend and refuses PERSONAL mode.
- [ ] Create-group requires 4–8 digit PIN, settlement config, and sends optional initial invitations.
- [ ] PERSONAL Ledger setup refuses SHARED mode.
- [ ] `/join#SPL1-…` removes the fragment immediately before asynchronous work.
- [ ] Join accepts token, whole email, bare link, and bare 8-character invite code.
- [ ] `checkInvite` details show group, inviter, role, expiry, member count, and masked target email.
- [ ] Join locks the expected email for that flow.
- [ ] `register`/`login` carry the invite, while a successful auth + invite error leaves the account signed in.
- [ ] `INVITE_WRONG_ACCOUNT` offers sign out/use invited email and continue without join.
- [ ] Installed PWA provides Paste invitation and Home → Invitations alternatives to Safari links.
- [ ] Invite email input accepts at most 10 addresses and returns per-row outcomes.
- [ ] Admin/Manager role restrictions and placeholder claiming match API rules.
- [ ] Resend/revoke/list/history, 5-send limit, quota/permission errors, and used/declined states work.
- [ ] QR is generated only from a nonempty HTTPS invite link; no scanner is implemented.
- [ ] Known people can be invited via `listPeople`/`addPeople` and accepted/declined from Home.

## Phase 5 — Home, group dashboard, and expenses

- [ ] Home combines multiple backend accounts without allowing one failure to erase all groups.
- [ ] PERSONAL groups are excluded from Home group totals.
- [ ] Home shows invitations, due-bill count, balance, spent, expense count, role, lock, and retry state per card.
- [ ] Group `snapshot` is the primary data call.
- [ ] Balances display paid/share/final balance with correct positive/negative meaning.
- [ ] Paid/Balance/Name sorting and payer-filter jump to Expenses work.
- [ ] Sub-member names are hidden from ordinary member/dashboard/picker views while aggregate amount is shown.
- [ ] Suggested payments allow editable part amount and call `recordPayment` with payer/admin permission.
- [ ] Web Share/clipboard remind requires an explicit tap and has a fallback.
- [ ] Close cycle requires Admin PIN and refreshes cycle state after success.
- [ ] Expenses filtering/sorting/type totals are correct and active chips are removable.
- [ ] Expense detail shows exact shares, payment tags, and audit metadata.
- [ ] Edit/delete and payment remove UI match role/ownership/lock state.
- [ ] Group lock is visible on Home, Balances, Add, and Expenses; payment remains allowed.

## Phase 6 — Add and calculations

- [ ] Add always shows a visible destination selector unless an explicit one is deep-linked.
- [ ] Last destination is remembered, but destination can be changed.
- [ ] Ledger request uses its own backend/group/user even when a group route is open.
- [ ] Group expense fields include payer, split members, date, item, amount, payment app/ref/payee/source.
- [ ] Sub members cannot be included in a split picker.
- [ ] Equal, exact, percent, and shares split forms all show paise-exact live previews and validation.
- [ ] Save is disabled while form calculations are invalid or a locked-role action is forbidden.
- [ ] Edit mode retains `transactionId`, split type, values, and metadata and calls `updateExpense`.
- [ ] Duplicate-reference and similar-expense warnings preserve entered data.
- [ ] `splits.json`, `balances.json`, and `subshares.json` pass exactly.
- [ ] 1000 deterministic subshare property cases sum to zero.
- [ ] Payments are included in balance calculations and excluded from spending totals.

## Phase 7 — Roles, members, and settings

- [ ] Every `roles.json` permission case passes in `permissions.ts`.
- [ ] Exactly one Admin invariant is maintained by UI/API behavior.
- [ ] Manager controls respect `managersInvite` and never allow role/lock/close/admin transfer.
- [ ] Members sections include Admin, Managers, Members, Sub, and authorized pending/history.
- [ ] Rename, role change, remove, placeholder add, known-people invite, cancel, and transfer admin are implemented.
- [ ] Member becomes Inactive on removal; historical expenses continue to resolve names/balances.
- [ ] Sub amount editor shows live pool/reallocated share preview and handles `SUB_AMOUNT_TOO_HIGH`.
- [ ] Group name, settlement, lock, managersInvite, leave, cycle close, and admin-only script tools work in Settings.
- [ ] Admin cannot leave a populated group without transfer; `ADMIN_TRANSFER_REQUIRED` is explained.

## Phase 8 — Ledger, budgets, and bills

- [ ] Ledger setup uses a separate script and requires mode `''` or `PERSONAL`.
- [ ] `PERSONAL_SHEET_TAKEN` and `WRONG_SHEET_MODE` stop the flow with separate-sheet instructions.
- [ ] Ledger naming comes from one `LEDGER` constant.
- [ ] Ledger overview shows month, income, expense, net, categories, budget usage, trend, and upcoming bills.
- [ ] Ledger entries use `paidBy:'self'`, `splitAmong:['self']`, `category`, and `entryType`.
- [ ] Category names/order and income categories match `categories.json`.
- [ ] Budgets calculate client-side and distinguish “not set” from a zero/100% state.
- [ ] Bill views/form/actions match due soon, later, paused, history, mark paid, snooze/skip behavior, edit, pause, delete.
- [ ] Recurrence passes every `bills.json` month-end, leap-year, interval, and NONE case.
- [ ] Mark paid writes the expense first with a request ID, persists an outbox, then completes bill history without duplicates.
- [ ] The pending-bill outbox is retried after app restart and removed only after success.
- [ ] `.ics` files use CRLF, escaping, VALARM, recurrence where valid, and 75-octet folding.
- [ ] iPhone Calendar import instructions do not claim push/background notification support.

## Phase 9 — Money messages and actions

- [ ] Paste/upload entry points are real user-triggered controls; no clipboard read at route load.
- [ ] Screenshot OCR consent is separate and OFF by default.
- [ ] OCR is lazy-loaded and runs locally; screenshots and raw message text are not uploaded or retained.
- [ ] Parser passes all `messages.json` cases, including ambiguous debit/credit nearest-verb behavior and ignored future/promo messages.
- [ ] Review cache stores parsed fields only and enforces 300 items / 90 days.
- [ ] Reference and amount/time deduplication behave consistently across pasted and OCR sources.
- [ ] Status and direction filters/search counts work.
- [ ] Money out can become group expense, settlement, Ledger expense, or skip.
- [ ] Money in can become settlement, refund, Ledger income, or skip.
- [ ] Refund supports equal/exact/percent/shares, refuses full/excessive refund, and cannot reduce an exact share below 1.
- [ ] UPI duplicate is checked before and at the server call; payment state remains recoverable after failure.
- [ ] Live original text and screenshots are absent from persistent storage and network payloads after parsing.

## Phase 10 — Privacy, backup, help, and demo

- [ ] Privacy page mirrors `docs/privacy-policy.md` and accurately adds browser storage wording.
- [ ] Privacy Center explains sheet/browser locations, consent, data export, clear browser, and account deletion separately.
- [ ] `/privacy`, `/terms`, and `/delete-account` work publicly and without API credentials.
- [ ] Backup exports SPLITER4 only and excludes password, proof, token, PIN, and consent.
- [ ] Restore passes `backup.json`, rejects SPLITER1-3, reviews accounts, and prefills later sign-in.
- [ ] Backup warning appears when absent or older than 30 days.
- [ ] Help topics are centralized and accessible; no dead help popovers.
- [ ] Demo uses real components over an in-memory API adapter and resets on exit/reload.
- [ ] Demo is excluded from real totals, backups, invites, reminders, and policy-sensitive writes.
- [ ] Clear browser removes only local Spliter state and does not falsely claim sheet deletion.

## Phase 11 — Automated verification

- [ ] `npm run typecheck` passes strict TypeScript.
- [ ] `npm run lint` passes.
- [ ] `npm test` passes all shared vectors and pure-domain tests.
- [ ] Component tests cover auth, code, join, Add routing, split validation, roles/locks, bills, consent, and error states.
- [ ] Mock integration test covers signup → group → invite/join → split → payment → cycle close.
- [ ] Mock integration test covers Ledger → bill → mark paid and both sheet-mode failures.
- [ ] Mock integration test covers password reset/session revocation.
- [ ] Playwright passes on iPhone and Pixel profiles plus desktop keyboard routes.
- [ ] Playwright confirms invitation fragment removal immediately after navigation.
- [ ] Playwright confirms offline cached Home and failed-write retry state.
- [ ] Axe reports no serious/critical violations on public, auth, Home, group, Add, and settings flows.
- [ ] Lighthouse PWA >= 90 and accessibility >= 95.
- [ ] Initial JS is below 250 kB gzip and OCR is not in the initial chunk.

## Phase 12 — Real-device/release evidence

- [ ] Backend mock suite remains green: `run.js`, `invites.js`, `expenses.js`, `v8.js`.
- [ ] `docs/pwa/verify.ts` passes against mock and, where safe, real deployment compatibility checks.
- [ ] Real Apps Script v9 deployment is tested with owner email authorization.
- [ ] Real signup code, reset code, and email invitation are tested for spam placement and quota behavior.
- [ ] Real owner + second-account wrong-email and correct-email invitation flow passes.
- [ ] iPhone Safari and installed Home-Screen app invitation/sign-in behavior passes despite separate storage.
- [ ] iOS Calendar successfully imports one and all-bill ICS files.
- [ ] PBKDF2 spinner/progress remains responsive on a modest phone.
- [ ] Storage/session recovery after termination and browser eviction behaves as documented.
- [ ] Android Chrome and desktop Chrome/Safari smoke tests pass.
- [ ] Dependency audit has no unresolved critical/high issue accepted without documented rationale.
- [ ] Production contains no console secrets, debug mailbox code, analytics, trackers, or third-party hosted scripts/fonts.

## Final sign-off

- [ ] All checklist exceptions are written in a release notes file with owner, reason, security/privacy effect, and test evidence.
- [ ] README commands are accurate from a clean install.
- [ ] A different implementation agent can follow `AGENT_BUILD_SPEC.md` without asking for missing product decisions.