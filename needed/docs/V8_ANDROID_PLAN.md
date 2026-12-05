# Spliter v8 – Android implementation plan

> **v9 update (implemented):** a clean-slate follow-up replaced the account and invite parts of this plan. Email identity with emailed codes, email-bound invitations, sheet modes, the **Ledger** on its own sheet (was "Money" / personal space), the Add destination chooser and group settings inside the Group tab are described in [`V9_SHARED_SPEC.md`](V9_SHARED_SPEC.md) and [`FEATURES.md`](FEATURES.md#v9-status-what-is-built-what-is-not). Where this plan says username, recovery code, reset code, 6-letter code, "Money" tab or SPLITER3, v9 supersedes it.

> **Status: implemented (P0–P7).** Deviations from this plan: the bottom bar is Home · Group · ➕ · **Money** · More ("Personal" wrapped at large fonts); Members is an inner tab of Group; invite QR is generated with ZXing core and scanned by the phone's own camera app (a decision, not a gap: invites are one-time); exact-time alarms were not used (inexact alarms, no extra permission); tablet width capped at 640 dp; backup is SPLITER3. Extras added: admin reset codes, consent-gated capture, daily check worker, capture to personal money. Current status: [`FEATURES.md`](FEATURES.md#v9-status-what-is-built-what-is-not). Not verified on real devices or a real Apps Script deployment.

Version **8.0** (versionCode 9) · Backend script **v8** · builds on v7 (accounts). Contract, roles, maths and decisions D1–D10: **[`V8_SHARED_SPEC.md`](V8_SHARED_SPEC.md)** (read it first; this plan only says *how to build it in this repo*).

Order matters: each phase ends in a working, testable app. Don't start a phase before the previous one passes its checks.

| Phase | Theme | Size |
|---|---|---|
| P0 | Backend v8 + tests + vectors | L |
| P1 | Design system, theme colours, help popups, refresh | M |
| P2 | Consent onboarding + Privacy center + policy | M |
| P3 | Roles, one-time invites, add-people, profile, admin transfer | L |
| P4 | Group dashboard (leaderboard) + sub-member settlement | M |
| P5 | Personal space, categories, budgets | L |
| P6 | Bills and reminders | L |
| P7 | Home revamp, polish, Play checklist, release verification | M |

---

## P0 · Backend (`backend/Code.gs` → SCRIPT_VERSION 8)

1. **Schema**: extend `SCHEMA` with the new columns/sheets in spec §2; `sheet_()` already adds missing columns, add the three new sheets and defaults (`Kind=GROUP`, `Legacy_Invite_On=Y` only when upgrading existing rows).
2. **Auth**: `auth_(r, need)` accepts a **permission** instead of `adminOnly`: `auth_(r, 'manageExpenses' | 'invite' | 'admin' | 'member')`. One function `can_(role, action, group)` implements spec §1; export its table to `roles.json`. Replace the hard-coded `Role === 'Admin'` checks (lines ~363, 391, 426, 656, 660 of the v7 file) with `can_`.
3. **Invites**: `createInvite`, `listInvites`, `revokeInvite`; code generator (8 chars, collision-checked against unexpired invites), `Code_Hash = hmacHex_(code, pepper_())`; `checkInvite` and `joinGroup` look up by hash under `LockService`; consume atomically; failure counter in `CacheService` (spec §3.6). Keep legacy path behind `Legacy_Invite_On`. `placeholders` list is **removed** from `checkInvite` (placeholder is bound to the invite).
4. **Invitations**: `listPeople`, `addPeople`, `respondInvitation`, `cancelInvitation`; `createGroup` accepts `invitePeople`/`inviteRole`; `home` adds `invitations[]`; ignore `Status=Invited` rows everywhere users are counted (`users_()` callers: balances, splits, `publicUser_`). Add a helper `activeUsers_(gid)` and use it consistently, **this is the most likely place for bugs**.
5. **Roles**: `setRole`, `transferAdmin` (PIN), `setGroupSettings`; reject `Split_Among` containing a `Sub` (`SUB_NOT_ALLOWED_IN_SPLIT`); enforce one admin (`ADMIN_TRANSFER_REQUIRED` when admin tries to leave).
6. **Sub-members**: `Sub_Amounts` CRUD (`setSubAmount`), `applySubAmounts_()` inside `balancesFrom_()`, `settlement{}` in `snapshot`/`getBalances`, archive columns in `closeCycle`.
7. **Profile**: `updateProfile`; `Prefs_Json` size/shape validation (whitelist keys, ≤ 2 KB).
8. **Personal + bills + budgets**: spec §7. `createGroup {kind:'PERSONAL'}` skips PIN/invite; reject `kind=PERSONAL` operations that don't make sense (invites, addPeople, setRole).
9. **Categories/Entry_Type** on `addExpense`/`updateExpense`/`parseTxn`.
10. `exportMyData` (optional, last).
11. `ping.version = 8`; `API.md` and `spliter-api.d.ts` updated in the same PR.

**Tests** (extend `backend/test/run.js`, `expenses.js`, add `invites.js`, `roles.js`, `subshares.js`, `bills.js`): see spec §10. Use the existing mock harness; add a controllable clock to the harness (`harness.setNow()`) for expiry/next-due tests. **Gate:** all scenarios pass and `gen-vectors.js` produces the new vectors; commit vectors.

---

## P1 · Design system, theme colour, help popups, refresh (`ui/theme`, `ui/Components.kt`)

### Visual language ("modern and elegant")
- **Tokens** in `ui/theme/Tokens.kt`: spacing 4/8/12/16/24/32, radius 12/16/24/pill, elevation 0/1/3, and a type scale (Display 32, Title 22, Section 16 semi-bold, Body 14, Caption 12) using the system font (Inter-like look via `FontFamily.Default`, tabular figures for money).
- **Colour** from a single accent seed → full light/dark scheme (generate tonal palettes in code; don't hand-pick 40 colours). Accents: Indigo (default), Teal, Rose, Amber, Green, Slate. **Money colours are fixed** (positive green, negative red, plus an icon/sign so colour isn't the only signal). Contrast ≥ 4.5:1 checked in a unit test.
- **Components** (all in `Components.kt`, previewed): `AppCard`, `HeroCard` (gradient from accent), `StatTile`, `PersonRow` (avatar, name, amount, subtitle, trailing bar), `MoneyText` (sign, colour, tabular), `SectionHeader(action)`, `Chip`, `EmptyState(illustration emoji + CTA)`, `SkeletonCard` (loading shimmer instead of a bare progress bar), `Banner(kind)`, `ConfirmSheet`, `BottomSheetPicker`, `Stepper` (onboarding steps), `Avatar(emoji, colour)`.
- **Motion:** 200 ms standard transitions, list item `animateItem`, respect "reduce motion".
- **Edge to edge**, safe insets, 48 dp touch targets, TalkBack labels, font scale up to 200 % without clipping (test the dashboard at 1.5×).

### Theme colour changing
- `ThemePrefs` (DataStore or the existing prefs file): `mode` (system/light/dark), `accent`, `dynamicColor` (Android 12+ Material You; default off so the brand colour shows).
- **More → Appearance**: live preview card, swatch row, mode segmented control, "Use phone wallpaper colours" switch (Android 12+ only; hidden on Android 11, since minSdk is 30).
- Synced to `Accounts.Prefs_Json.theme` via `updateProfile` when signed in; local copy wins on conflict (last write).

### Help popups ("i" on every screen)
- `HelpTopics.kt`: `enum class Help(val title: String, val body: String, val learnMore: String? )` – one entry per concept: *Invite link*, *Roles*, *Sub-member*, *Split types*, *Settlement day*, *Lock group*, *Personal space*, *Bill reminders*, *Recovery code*, *Why a sheet?* …
- `HelpIcon(topic)` = small ⓘ button → `ModalBottomSheet` (title, 2–3 short lines, optional example, **Learn more** opens the matching Help-tab article, **Got it**). Place it next to: every screen title that has non-obvious concepts, role pickers, split-type selector, sub-member amounts, invite options, bill repeat, consent items.
- First-visit hints: a one-line dismissible `Banner` per screen ("Tip: tap a name to see their expenses"), remembered per tip id; **More → Help → Reset tips**.
- Help tab FAQ extended for every new feature (roles, invitations, sub-members, personal, bills, theme, privacy center).

### Refresh button where needed
- Pull-to-refresh (`PullToRefreshBox`) **and** an explicit refresh `IconButton` in the top bar of: Home, Dashboard, Expenses, Members, Invites, Invitations, Personal, Bills, Debits, Devices, Settlement. Shows spinner while loading, "Updated 2 min ago" caption, and a retry banner with the error code message on failure.
- Auto-refresh on app resume if data older than 60 s (`Lifecycle.Event.ON_RESUME`).
- `AppViewModel.refreshing: StateFlow<Boolean>` per screen scope; debounce taps (ignore while in flight).

**Checks:** screenshots of every existing screen in light/dark and 3 accents, font scale 1.5, reviewed on emulator; unit test for contrast; no regression in the 109 unit tests.

---

## P2 · Consent onboarding, Privacy center, policy (Google Play standards)

### Flow (replaces the first-run Welcome; skipped for already-consented versions)
1. **Welcome** (value in one line + 3 benefit chips).
2. **How your data works** – a simple diagram: *You → Spliter → your Google Sheet*; bullets: no Spliter server, who can see what, bank messages stay on the phone, you can delete everything.
3. **Consent screen**
   - **Required** card: Terms + Privacy policy (links open the in-app policy reader), checkbox *"I've read this and agree. I'm 16 or older."* (age text must match the policy's Children section).
   - **Optional** cards (each with ⓘ, own switch, default OFF): payment notifications, bank SMS (`direct` flavor only), bill reminders, scan screenshots, invitation notices. Each shows *what is read · why · where it goes · how to turn off*.
   - Buttons: **Agree & continue** (enabled after the required box) and **Not now** (closes app or opens Demo; no data collected).
4. Welcome choices (Create / Join / Sign in / Demo) as today.
- **Prominent disclosure again** at the moment of use, right before the OS prompt, for: Notification access, READ_SMS (direct), POST_NOTIFICATIONS and exact alarms (Bills), camera/photos. Same wording as the consent card; **Agree / Not now**; declining keeps the rest working. Don't request permissions at launch.
- `ConsentStore` (prefs): `policyVersion`, `acceptedAt`, optional flags. `ConsentGate` in `MainActivity`: if `policyVersion` < `AppInfo.POLICY_VERSION` show a **"We updated our policy"** sheet (what changed + Agree) before continuing.
- Sign-up step keeps its consent line, now linking to the same policy reader.

### More → Privacy center (replaces "Privacy & data")
- Current consents with switches (turning one off immediately stops the feature and revokes what we can: stop listener, cancel alarms).
- **What's stored where** table (mirrors policy), **Consent history** (date/version), **Download my data** (`exportMyData`, if built), **Delete my data on this phone**, **Delete my account**, links: policy, terms, delete-account page, contact.

### Policy and Play docs
- Rewrite `docs/privacy-policy.md` with the structure from spec §9 (60-second summary, "what goes where" table, controls, full text, change log). Keep placeholders `{{DEVELOPER_NAME}}`, `{{CONTACT_EMAIL}}`, `{{POLICY_DATE}}`. `PolicyParser.kt` renders it in-app (extend it for tables if missing; test it). Bump `AppInfo.POLICY_VERSION = "2026-11"`.
- `docs/PLAY_STORE.md`: Data-safety answers updated (account info, user-generated content, financial info, personal identifiers = username/name; **optional** flags; data encrypted in transit; deletion available), notification-listener and SMS declarations, exact-alarm justification (see P6), financial-features declaration, content rating, screenshots list for the new UI.

**Checks:** emulator walk-through of consent with each switch; process-death resume; declining; policy version bump shows the sheet; policy renders (tables) and links work; instrumented test for Agree/Not now.

---

## P3 · Roles, one-time invites, add-people, profile, admin transfer

Data layer: `Models.kt` (`Role` enum `ADMIN, MANAGER, MEMBER, SUB`; `Invite`, `Invitation`, `Person`, `Settlement`), `Api.kt` (new methods), `Invite.kt` (token codec per spec §3.2 + vectors), `Permissions.kt` (`can(role, action, locked, ownsEntry)` — **must match `roles.json`**; unit test reads the vector).

UI (files): `GroupSettings.kt` split into `GroupSettings`, `Members.kt`, `Invites.kt`.
- **Members screen** (Admin/Manager): sections *Admin · Managers · Members · Sub-members · Invited (pending)*. Row menu (Admin): *Make manager / Make member / Make sub-member / Rename / Remove / Make admin (transfer)*. Role badges (`RoleBadge`) for all four roles. Members see a **read-only** list without sub-members (aggregate line) and with **no invite area at all**.
- **Invite someone** sheet: role, expiry, optional placeholder, note → shows code + link + **QR** (ZXing core, bitmap rendering only) + buttons **Copy invite link**, **Share**, **Copy code only**. After creation the "show once" warning. **Pending invites** list with revoke.
- **Add people I know**: searchable multi-select of `listPeople` with *"also in: Flat"* subtitles, role picker, send. Also shown as an optional step in **Create group** ("Add people now / Skip").
- **Invitations inbox** on Home (card + count badge), accept/decline.
- **Join flow** rewritten for the opaque link: paste/scan/deep-link → `checkInvite` card ("You've been invited to…") → account step → join. **No URL field** (admin "Advanced" can still paste a raw URL for legacy groups). Handle `spliter://join?t=` and `https://<host>/join#SPL1-…` (fragment arrives in the intent data; parse it).
- **Scan QR:** **decided: no in-app scanner.** Invites are one-time, so the phone's own camera app (which opens the https link) is enough and saves a camera permission and an ML Kit barcode artefact. Spliter only *draws* QR codes (ZXing core, offline).
- **Hide secrets for non-admins:** remove invite code/URL/script tools from member screens, the share-group text, and the backup summary lines. Add a unit/UI check that `Group Settings` for `Role != Admin` shows none of: `inviteCode`, `baseUrl`.
- **Account → "Sign in on another device"** shows sign-in link/QR (spec §3.5); **Sign-in screen** field accepts a sign-in link, an invite link (it only needs the address), or a raw URL (admin).
- **Permissions in UI:** every edit/delete/lock/add control uses `Permissions.can(...)`; `Expenses` shows ✎/🗑 for Admin, Manager and the owner; locked banner differs by role.
- **Profile screen** (More → Profile): avatar (emoji picker + colour), display name, per-group name, read-only username with ⓘ; saves via `updateProfile`. **Admin transfer** under Group → "Transfer admin" (PIN dialog, explains "you become a Manager").
- Legacy: **Switch to one-time invites** card (Admin, only when `Legacy_Invite_On`).
- Backup `SPLITER3`: adds role and no new secrets; still reads 1 and 2. Update `BackupCodec` + vectors.

**Checks:** unit (token codec vectors, permissions vectors, ViewModel role gating); instrumented flow against the mock: admin creates invite → second "phone" joins (second app data via `AppViewModel` instance) → code reuse fails → expired invite fails; add-people → accept; manager edits another's expense; member can't; transfer admin. Screenshots for each new screen.

---

## P4 · Group dashboard (leaderboard) + sub-member calculation (`ui/Dashboard.kt`, `data/SettlementCalculator.kt`)

- **Hero:** cycle name + days to settlement, total spent, my balance, **Top payer** crown (🥇 name · ₹).
- **Leaderboard:** regular members sorted by **Total paid, high → low** (toggle: Paid · Balance · Name). Each row: rank, avatar, name, *Paid ₹ · Share ₹ · Balance ±₹* and a bar scaled to the top payer. **Tap a row → Expenses tab pre-filtered to that payer** (`ExpenseFilter(payer = id)`, shown as a removable chip; back returns to the dashboard). Row long-press → quick actions (Remind, Mark as paid).
- A **"Sub-members: Includes ₹3 000"** line (D4) and, for Admin/Manager, a link to the sub-member list.
- **Settle-up suggestions** below (existing), unchanged except sub-member names allowed (D4).
- **Settlement screen (Admin)**: sub-member fixed-amount fields with live preview via the shared calculator, "pool" line, Save (`setSubAmount`), then the existing Close cycle (PIN). Warn if any sub-member has no amount yet.
- `SettlementCalculator.applySubAmounts()` mirrors the script; the dashboard recomputes locally from `snapshot` so offline Demo works. `DemoBackend` gets a sub-member and a manager so the demo shows everything.
- Expenses screen: payer chip filter from the dashboard link; existing sort/filters unchanged; **refresh** per P1.

**Checks:** unit tests from `subshares.json` (+ property test Σ balances = 0 with random data, 1000 cases); instrumented: tap on top payer opens filtered list; screenshots light/dark; font scale 1.5.

---

## P5 · Personal space (`ui/Personal*.kt`, `data/PersonalStore.kt`)

- **Setup wizard** (More → Personal money, or Home card "Track your own money"): explains *"Your personal data goes to **your own** Google Sheet, not to any group."* → step list reusing `ScriptTools` (create sheet, paste script, deploy, paste URL) → account step with **"Use the same username and password"** (re-derives proofs with the new sheet's salt) → `createGroup {kind: PERSONAL}`. Disable if the user picks the same URL as a shared group (warn).
- **Personal tab** (bottom bar) with sub-tabs **Overview · Entries · Bills**:
  - *Overview:* month picker, income/expense/net, **category bars**, budget rings, 6-month trend (Canvas, no chart library), upcoming bills strip.
  - *Entries:* the existing Expenses list reused (sort by date/amount, filters, edit/delete) with `Entry_Type` toggle (Expense/Income) and category chips in `AddExpense` when the space is personal; no "split" or "paid by" UI.
  - Budgets: set per category; amber at 80 %, red at 100 %.
- `AppViewModel`: a `Space` abstraction (`GroupSpace` / `PersonalSpace`) so screens ask "which space am I in?"; keep the code path shared, don't fork screens.
- Capture (notifications/SMS/screenshot) gains a **target chooser** "Add to: Personal · <group>" remembered per capture type.
- Backup/delete-data/privacy docs updated (a personal sheet is a second backend).
- Demo: personal sample data.

**Checks:** unit (category/budget/report maths, month boundaries); instrumented against the mock (second mock instance for the personal sheet); screenshots.

---

## P6 · Bills and reminders (`ui/Bills.kt`, `data/BillPlanner.kt`, `reminder/Bill*.kt`)

- **Bills tab**: *Due soon · Later · Paused · History*. Cards: icon (by category), name, amount ("~₹850" if varies), **due date/time**, status chip (Overdue/Today/In 3 days), buttons **Mark paid**, **Snooze**, ⋮ (Edit, Pause, Skip this month, Delete). Quick-add chips: *Electricity · Milk · Newspaper · Wi-Fi · Rent · Water · Mobile · Gas · OTT*.
- **Add/Edit bill**: name, category, amount (or "varies"), **first due date**, **repeat** (None/Daily/Weekly/Monthly/Yearly + every N), **reminder time** (time picker), **remind before** (same day, 1, 3, 7 days; multiple), default paid-to space, notes, active. ⓘ help for repeat and anchor-day rule.
- **Mark paid sheet:** amount (prefilled), date, **Add to: Personal / <Group A> / <Group B> / Don't add**; for a group: payer + split (equal, default among all active members) → creates the expense (`requestId`), then `markBillPaid`; shows the next due date. Failure in step 2 retries from a small persisted outbox.
- **Planner** `BillPlanner`: pure Kotlin `nextDue(rule, from)`, `occurrences(bill, window)`, `reminderTimes(bill)`; tested with `bills.json`.
- **Scheduling:** `BillScheduler` computes the next ≤ 20 reminders and registers them with **AlarmManager** (`setExactAndAllowWhileIdle` when `canScheduleExactAlarms()`, otherwise `setAndAllowWhileIdle`) + a daily WorkManager top-up. Re-schedule on: app start, bill change, `BOOT_COMPLETED`, `TIMEZONE_CHANGED`, `TIME_SET`, `MY_PACKAGE_REPLACED`, notification-permission grant. Cancel on delete/pause/sign-out.
  - **Permissions:** `POST_NOTIFICATIONS` (13+, requested after disclosure), `RECEIVE_BOOT_COMPLETED`, and **`SCHEDULE_EXACT_ALARM`** only if we offer "exact time" (otherwise skip it entirely: reminders may be a few minutes late; simpler Play review). Do **not** use `USE_EXACT_ALARM` (Play restricts it to alarm/calendar apps). Decide at P6 start; document in `PLAY_STORE.md`.
  - Separate notification channel **Bill reminders** (default importance, user-adjustable). Notification actions: **Mark paid** (opens the sheet), **Snooze 1 h**, **Tomorrow**. Overdue bills re-notify once a day at the reminder time (max 3 days) so nothing spams.
- Bills need sign-in: if the session ended, the notification opens the sign-in screen.
- Home shows "Bills due" card; offline: last synced bills are cached and still remind.

**Checks:** unit (planner vectors, scheduler with fake clock, boot reschedule logic); emulator: create bill 2 minutes ahead → notification fires → Mark paid → expense appears; reboot test (`adb reboot`) keeps reminder; permission denied path; doze (`adb shell dumpsys deviceidle force-idle`) check for the inexact path.

---

## P7 · Home revamp, polish, Play, release verification

- **Navigation:** bottom bar **Home · Group · ➕ · Personal · More** (centre FAB = Add expense in the current space). Group switcher chip in the top bar; More keeps Help, Appearance, Account, Privacy center, Backup, Group admin tools.
- **Home (common dashboard):** greeting + net position across all groups ("You're owed ₹4 200 overall"), **Invitations**, **Bills due** strip, **Personal month** mini card, groups list (name, my balance, top payer, role badge, locked icon), **Groups needing settlement** (cycle ends in N days), refresh.
- Empty states and first-run tips on every screen; skeleton loading; error banners with plain language per error code (table in `Errors.kt`).
- **Accessibility pass**, **localisation prep** (all strings to `strings.xml`; Hindi/Tamil later), **tablet width** cap at 600 dp.
- Update `docs/FEATURES.md` (full feature reference), `README.md`, `PLAY_STORE.md`, `privacy-policy.md`, `API.md`, `spliter-api.d.ts`, `PWA_GUIDE.md` (link to the web plan), in-app Help/FAQ.
- **Release checklist:** versionCode 9 / "8.0"; R8 release APK smoke test (consent → sign-up → create → invite → join → bills); lint clean (`directDebug`, `playRelease`); `bundlePlayRelease`; 16 KB alignment; `adb` tests on Android 11, 13 (notification permission), 14 (exact alarms), latest; data-safety form matches behaviour; no new permissions in the `play` flavor except `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED` (and `SCHEDULE_EXACT_ALARM` only if kept).

---

## P8 · v8.1 Payments: money in as well as money out
The Debits tab became **Payments** (Group → Payments). Spec and contract notes: `V8_SHARED_SPEC.md` §9c.
- **Parser:** `SmsParser.parseAny` (+ `parseCredit`; `parse` stays debit-only). `DebitSms.credit`, `kindLabel`; captured items store `cr`. Notification service and the Payments list use `parseAny`; the paste/share/select path uses `parseLenient`. Cases live in `docs/test-vectors/messages.json` (read by `SmsParserTest`).
- **List:** direction chips (All / Money out / Money in), green `+₹`, buttons per direction, `DebitMerge` never merges a credit with a debit.
- **Actions** (`data/MoneyIn.kt`, `ui/MoneyIn.kt`, `AppViewModel.settleFromMessage / applyRefund / addDebitToPersonal`):
  - *Settlement* / *Settle up* → `recordPayment`; payer suggestion from a suggested settlement of the same amount or a unique name match.
  - *Refund* → `updateExpense` with the new total; equal = lower total, percent/shares = same values, exact = values rescaled (largest remainder). Refused when it can't be spread.
  - *Personal income* → `PersonalPrefill(income = true)`.
  - Free-text reasons only; Added rows show the person's own words (`AddedTo.item`).
- **Elsewhere:** notification text for credits ("₹X received", action *Review*), a pending credit opens the group chooser then the Payments tab, a screenshot of received money is kept as money in (`paymentsRequest` opens the tab), Help FAQ "Use money you received", consent texts, privacy policy `2026-11b` (re-asks consent), Play listener declaration wording.
- **Tests:** `SmsParserTest` (vectors + credit cases), `DebitMergeTest`, `MoneyInTest`, emulator `MoneyInFlowTest` (settlement and refund in the demo group).

---

## Risks and how to avoid them

| Risk | Mitigation |
|---|---|
| `Status=Invited` rows leaking into splits/balances | single `activeUsers_()` helper, property test "invited users never appear in any computation" |
| Role checks scattered | one `can_()` / `Permissions.can()` pair, driven by `roles.json` in all three languages |
| Sub-member maths drift between script, Kotlin, TS | shared `subshares.json` + random-data Σ=0 test in each |
| Invite token mismatch Kotlin vs TS | `invitetoken.json`, both must round-trip and reject bad checksums |
| Exact-alarm Play review | avoid `USE_EXACT_ALARM`; make exact timing optional |
| Personal sheet adds a lot of setup friction | wizard with "use same login", copy/download script buttons, Demo data, and make Personal fully optional |
| Half-finished "mark paid" (expense saved, bill not) | idempotent `requestId` + persisted outbox + retry banner |
| Apps Script quotas with more calls | keep `home`/`snapshot` single calls; cache; no polling |
| Scope | ship P0–P4 as **8.0**, P5–P6 as **8.1** if time is short (the plan is ordered for this) |

## Definition of done (per phase)
Unit tests green · backend scenarios green · vectors regenerated and unchanged afterwards · lint clean · emulator screenshots reviewed (light/dark) · docs for that phase updated · no new permission without a disclosure + Play doc line.
