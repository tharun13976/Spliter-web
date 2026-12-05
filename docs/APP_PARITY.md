# Android app ↔ Web parity analysis

Compared: Android v9 (`app/`, reference `app/docs/FEATURES.md`) against the Spliter Web repository root (React + TypeScript PWA).
Method: read FEATURES.md end to end, then inspected the web source screen by screen. Items marked **(verify)** were judged from code structure and must be confirmed in a browser before being treated as a confirmed gap.

Legend: ✅ equivalent · 🟡 present but weaker than the app · ❌ missing · 🌐 intentionally different on the web (browser cannot do it).

## 0. Requirement: boolean feature switches

Implemented in `src/config/featureFlags.ts`:

```ts
export const FEATURE_FLAGS = { personalLedger: true, createGroup: true };
```

| Flag | `false` removes |
|---|---|
| `createGroup` | "Create a group" on Welcome and Groups; Home link becomes "Join a group"; `/create-group` redirects to `/welcome`. Joining by invitation is unaffected. |
| `personalLedger` | Ledger nav item, `/ledger*`, `/ledger-setup`, `/bills` routes (redirect to `/`), "My Ledger" in Add, Bills link in More, due-bill banner, Ledger buttons in Payments, Ledger help topic and Welcome wording. |

Tests: `src/test/featureFlags.test.tsx`. Full call-site table: `docs/FEATURE_FLAGS.md`.
Remaining (low): when `personalLedger` is `false`, a restored backup still lists a "(Ledger)" membership (documented as intentional "data honesty"); a Ledger membership that already exists in the session still appears nowhere in the UI.

## 1. Screen-by-screen comparison

### 1.1 Welcome, account, invitations
| Android | Web | Status |
|---|---|---|
| Welcome: Create / I was invited / Sign in / Restore / Demo | `WelcomePage` has all five | ✅ |
| Account form (email → password / code → profile), strength meter, resend 30 s, change email | `SignInPage`, `SignUpPage`, `ForgotPasswordPage` | ✅ (strength meter / change-email **verify**) |
| Session ended → "Welcome back" with email prefilled | Handled by `onSessionEnded` + SignIn prefill | ✅ |
| Join: paste invite / link, clipboard detection, email locked to invited address | `JoinPage` (`/join#SPL1-…`, paste); clipboard auto-detect not possible without a user gesture | 🌐 |
| Home → Invitations (accept / decline) | `HomePage` | ✅ |
| Create group 3 steps (script URL → account → name/PIN/cycle/invites) | `CreateGroupPage` | 🟡 no "Copy / Download backend script" helper (Android `ScriptTools`) |
| More → Backend script (version status, copy/download/share, redeploy steps) | none | ❌ |
| Per-sheet accounts list on sign-in | multi-backend store | ✅ (verify UI) |

### 1.2 Home
| Android | Web | Status |
|---|---|---|
| Hero You get / You owe / Net across groups | `HomePage` | ✅ |
| Group card (role, lock, spent, counts, my balance) | `HomePage` cards | ✅ |
| Per-group error + Try again, keep last numbers | `useHomeData` | ✅ (verify per-group retry button) |
| Pull to refresh, 30 s freshness | refresh button + 60 s staleTime; **no pull-to-refresh or visibility refetch** (spec calls for shared hooks) | 🟡 |

### 1.3 Group → Balances
| Android | Web | Status |
|---|---|---|
| Hero (spent, count, cycle no. + start, my balance, style) | cycle summary + my balance; **no "spent this cycle" total, no cycle number** | 🟡 |
| Lock banner, "settlement day has arrived", "everyone settled" | only "Everyone is settled up"; lock only as text in header | 🟡 |
| People cards expandable: *Paid for* / *Shares in* lists, tap row → detail | flat list with Paid/Share/Balance only | ❌ |
| Leaderboard + sub-member display (v8) | none | ❌ |
| Suggested payments, Mark as paid with editable amount | ✅ amount; **no date / note / UPI-ID fields** in the dialog | 🟡 |
| Remind <name> / Remind everyone who owes me (share sheet) | single Remind via `navigator.share` / clipboard; **no "remind everyone"** | 🟡 |
| Close cycle with PIN | Balances and Settings | ✅ |

### 1.4 Add expense
| Android | Web | Status |
|---|---|---|
| Date, item, amount, paid by, paid via + UPI ID, split checklist, All/None | `ExpenseForm` | ✅ |
| 4 split types, live "= ₹x", adds-up / left-to-assign, Reset evenly | `ExpenseForm` + `core/splits.ts` | ✅ |
| Add-to chooser (groups + My ledger) | `AddPage` | ✅ |
| Warnings: similar expense, duplicate UPI ref blocks, invalid ID | no similar-expense warning; duplicate ref relies on server error **(verify)** | 🟡 |
| Quick add: Screenshot (OCR) and Bank SMS shortcuts | lives in Payments tab only; Add page has no shortcut. `/add?amount=…&merchant=…` prefill exists for iOS Shortcuts | 🟡 |
| Locked group → lock notice instead of form | **(verify)** | ❓ |
| Edit mode banner / Cancel | inline in Expenses tab | ✅ |

### 1.5 Expenses
| Android | Web | Status |
|---|---|---|
| Scope chips (Everyone / member), type chips, sort | selects for payer, type, sort | ✅ (selects not chips) |
| Filters sheet: **date range, amount range, payment mode/app**, removable chips, Clear | **missing**; only payer/type/sort | ❌ |
| "n of m entries · Spent ₹x / Paid ₹x" | "n entries · ₹x spent" | 🟡 |
| Row detail sheet (each person's exact amount, added by / edited, why edit is disallowed) | none: split shown as "split equal among N" | ❌ |
| Payments rows: "A paid B", Remove | rows shown; delete button | 🟡 |
| Stable tie-break by date then id | tie-break not applied (`|| 0`) | 🟡 |

### 1.6 Payments (money out / money in)
| Android | Web | Status |
|---|---|---|
| Live notification listener, SMS inbox, Share/Select-text targets | 🌐 replaced by paste + screenshot OCR (Tesseract) | 🌐 |
| Paste, screenshot OCR, parser, merge/dedupe | `PaymentsTab`, `core/messages.ts`, `messageCache` | ✅ |
| Status chips (To review/Added/Skipped/All with counts), direction chips, search | radios + search, no counts | 🟡 |
| Money out: Add as expense, Settle up, Personal, Skip/Undo | present (Personal gated by flag) | ✅ |
| Money in: Settlement, Refund, Personal income | present | ✅ |
| Always skip shop, bulk multi-select skip | none | ❌ |
| Filters: 7/30/90 days, this cycle, min amount, extra debit words | none | ❌ |
| Clipboard offer on open | 🌐 needs gesture; "Paste a message" button exists | 🌐 |
| Sources / disclosure screen | n/a on web | 🌐 |

### 1.7 Members & Settings
| Android | Web | Status |
|---|---|---|
| Invite by email (multi, role, note), pending list, Resend/Cancel | `MembersTab` (no per-invite **note** field **(verify)**) | 🟡 |
| People you know, name-only members, role menu, rename, remove | present | ✅ |
| Transfer admin, sub-member amounts | `SettingsTab` / `MembersTab` | ✅ |
| QR for invite (generate only) | `qrcode` is a dependency but **not used anywhere** | ❌ |
| Lock, settlement day, managers-can-invite, leave group | `SettingsTab` | ✅ |
| Reminders per group (time, follow-ups, custom date, test) | 🌐 no background work; due banner + `.ics` only for bills. **No settlement-day banner or `.ics`** | 🟡 |

### 1.8 Ledger (flag `personalLedger`)
| Android | Web | Status |
|---|---|---|
| Own-sheet setup flow with mode checks | `LedgerSetupPage` | ✅ |
| Overview: month, by-category, budgets use, 6-month trend, upcoming bills | `LedgerOverviewPage` | ✅ |
| Entries (income/spend, category, note, search, sort, edit, delete) | `LedgerEntriesPage` | ✅ |
| Budgets | `LedgerBudgetsPage` | ✅ |
| Bills: repeat, reminder, mark paid to ledger or group, skip, pause, delete | `BillsPage` + outbox | ✅ ; reminders via `.ics` 🌐 |

### 1.9 More, account, privacy, backup, help
| Android | Web | Status |
|---|---|---|
| Account: devices, change password, sign out / all, delete | `AccountPage` | ✅ |
| **Profile**: name, emoji, colour | none (`updateProfile` only used for consent) | ❌ |
| **Appearance**: mode, accent, wallpaper | stores/CSS exist (`preferences.ts`, six accents) but **no UI to change them** | ❌ |
| Privacy center: consent, download data, delete | `PrivacyCenterPage` | ✅ |
| Backup (SPLITER4) export / import with review | `BackupPage`, `RestorePage` (review → sign-in prefill **verify end to end**) | ✅/🟡 |
| Last-backup date + 30-day warning | none | ❌ |
| Help: everyday steps, setup guide, FAQ, pop-up tips | 10 short topics + `HelpTip` | 🟡 |
| Archived cycle history | not in Android either (open item) | n/a |

### 1.10 Platform / PWA
| Item | Status |
|---|---|
| Responsive shell, bottom nav + rail, safe areas | ✅ |
| Service worker + precache | ✅ (generated by `vite-plugin-pwa`) |
| Icons | ✅ added this pass from `Spliter logo.png` |
| Offline-read of last data | 🟡 (react-query + IndexedDB store; verify on device) |
| `_headers` / `_redirects` / `/.well-known/assetlinks.json` hosting files | ❌ were in the old v7 web, not carried over |
| `/privacy`, `/terms`, `/delete-account` | pages exist; policy copy deliberately deferred |
| Visual quality | 🟡 Home, Balances and shell are styled; Groups, Members, Settings, Payments, More, Account and most forms are largely unstyled lists |

## 2. Prioritised work list

**P0 – needed for "exact usability"** (all ✅ done)
1. ✅ Expense detail sheet (exact per-person amounts, audit info, reason when not editable).
2. ✅ Expenses filters: date range, amount range, payment mode/app, removable chips, "n of m".
3. ✅ Balances: expandable *Paid for / Shares in*, spent-this-cycle total, cycle number, lock banner, settlement-day banner, leaderboard/sub-members.
4. ✅ Mark-as-paid dialog: date, note, UPI ID; "Remind everyone who owes me".
5. ✅ Profile editor and Appearance (theme, accent) screens in More.
6. ✅ Styling pass for unstyled screens (Groups, Members, Settings, Payments, More, Account, Bills, Ledger forms).

**P1**
7. ✅ Payments: status counts, bulk skip, always-skip, from-date and min-amount filters (debit words left as-is: they are pinned by the shared test vectors).
8. ✅ Add page: similar-expense warning, lock notice, scan/paste shortcut to Payments.
9. ✅ Visibility refetch (group snapshot, >30 s old) and a Refresh button (touch pull-to-refresh not built).
10. ✅ QR for invites and backend-script helper (`/backend-script`: copy/download `Code.gs`); invite note field is not in the API.
11. ✅ Last-backup 30-day warning (already present); Help gained Settling up, Editing/deleting and Backup topics.
12. 🟡 `public/_headers` and `_redirects` ✅; `.well-known/assetlinks.json` open (needs the Android signing SHA-256).

**P2**
13. ✅ Settlement-day `.ics` download plus in-app banner.
14. Stable sort tie-breaks; chip-style scope filters.

## 3. Suggested order
Do P0 items 1–3 first (they sit on the group screens people use daily), then 4–6, re-run `npm test`, `npm run build` and the Playwright suite after each item, and add a component test per new behaviour.
