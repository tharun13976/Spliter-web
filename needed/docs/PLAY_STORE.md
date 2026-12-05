# Publishing Spliter on Google Play

Everything here is a draft for you to review. Fill the items marked **TODO**. This is not legal advice.

## 0. Before you start (TODO list)
- [ ] **applicationId**: Play rejects `com.example.*`. Change it in `app/build.gradle.kts` (`applicationId`) and keep it forever after publishing. (`namespace` may stay as it is.)
- [ ] **Developer name, contact email, policy URL** in `app/src/main/java/com/example/spliter/AppInfo.kt`, and in `docs/privacy-policy.md` the placeholders `{{DEVELOPER_NAME}}`, `{{CONTACT_EMAIL}}` are filled from `AppInfo` inside the app; for the published copy replace them by hand.
- [ ] **Host the policy** at a public https address (for example GitHub Pages from `docs/`). Put that URL in `AppInfo.PRIVACY_POLICY_URL` and in the Play Console.
- [ ] **Signing**: create a keystore, copy `keystore.properties.example` to `keystore.properties`, fill it (never commit it). Enrol in Play App Signing.
- [ ] Build the bundle: `./gradlew :app:bundlePlayRelease` → `app/build/outputs/bundle/playRelease/app-play-release.aab`.
- [ ] Redeploy the backend script (`backend/Code.gs`, version 7) and test with a fresh sheet. Optionally set `LEGACY_AUTH_CUTOFF` (Script Properties, `yyyy-MM-dd`) once everyone has made an account.
- [ ] **Web domain** for the web app and invite links: build with `-PwebAppHost=app.yourdomain.com` and publish `https://app.yourdomain.com/.well-known/assetlinks.json` (package name + your release signing certificate SHA-256) so Android opens invite links in the app.
- [ ] **Account deletion web page** (Play requires it when users can create accounts): host `/delete-account` (steps: sign in → Account → Delete my account; how to ask the sheet owner/developer) and enter its URL in Play Console → App content → Data safety → *Account deletion*.

## 1. Store listing (draft)
**App name:** Spliter – Split Expenses
**Short description (80):** Split bills with friends. Your data stays in your own Google Sheet.
**Full description:**
Spliter makes sharing costs with friends, flatmates and trips simple and fair.
• Create a group or join with an invite, as many groups as you like (admin in one, member in another)
• Add expenses in seconds: equal, exact amounts, percentages or shares
• See who owes whom, with suggested payments and one-tap "Mark as paid"
• Add expenses from payment screenshots (GPay, PhonePe, Paytm, BHIM) and bank debit alerts, read on your phone only
• Edit or delete entries (payer or admin), lock a group while you settle up
• Sort and filter by date, amount, person or payment type
• Settlement-day reminders, and easy "Remind" messages for friends
• Sign in with your email and a password on any phone; encrypted backup if you prefer a file
• No account, no ads, no tracking. Your data lives in a Google Sheet you control.
Spliter needs a free Google Sheet with the included Apps Script; the in-app guide walks you through it in about five minutes, or try the Demo first.

**Category:** Finance (or Productivity). **Tags:** expense tracker, bill splitting.
**Graphics to prepare:** 512×512 icon, 1024×500 feature graphic, ≥ 4 phone screenshots (Home, Balances, Add with split types, Expenses with filters, Debits, Reminders).

## 2. App content declarations
- **Privacy policy:** the hosted URL.
- **Ads:** No.
- **App access:** "All or some functionality is restricted". Instructions for reviewers: *Open the app and tap **Try the demo** on the welcome screen. It loads a sample group with fake data and needs no Google Sheet or login.* (If you prefer, also provide a test Web App URL and invite code.)
- **Target audience:** 18+ (or 13+). Not designed for children.
- **Content rating:** answer the questionnaire honestly (no violence, no user-generated public content, financial info is the user's own).
- **Financial features:** declare "Personal finance management / expense tracking". The app does not move money, lend, or offer payments.
- **News app, COVID, government, health:** No.

## 3. Data safety form (recommended answers, verify them)
Spliter has no server. When a user connects a group, data is sent over HTTPS to the Google Apps Script Web App that the group admin deployed in their own Google account. Declare it as *collected* conservatively.

| Data type | Collected | Shared | Purpose | Optional | Notes |
|---|---|---|---|---|---|
| Name (display name) | Yes | No | App functionality, account management | No | Shown to group members |
| Email address | Yes | No | App functionality, account management, communications (sign-up codes and invitations only) | No | Identifies the account; verified with an emailed code. Emails are sent by the script from the **sheet owner's Google account** (Apps Script MailApp), no marketing. Group members never see each other's email; admins see the email an invitation was sent to |
| User IDs (random account/member IDs, session token) | Yes | No | App functionality, account management | No | Session tokens are stored hashed in the sheet |
| Password | Only a derived key proof is sent, never the password | No | Account management | No | If the console asks about passwords, answering "collected" is the safer choice |
| Financial info → Purchase history / Other financial info (expense items, amounts, UPI ref, payee) | Yes | No | App functionality | No | Only what the user confirms |
| Personal info → Other (profile picture emoji and colour, theme, consent record) | Yes | No | App functionality, account management | Yes | Saved on the account in the user's own sheet |
| Financial info → Ledger entries and bills (optional feature) | Yes | No | App functionality | **Yes** | Saved to the user's own separate sheet (one account only); visible to that sheet's owner |
| App activity → in-app invitations (who invited whom, role) | Yes | No | App functionality | No | Visible to the group's admin and the invited person |
| SMS / notifications / clipboard / photos | **No** (processed on device, not transmitted) | No | - | - | Not sent anywhere. Messages about money received are read the same way as debits (on the phone only); only what the user confirms (amount, date, own note, UPI reference) is saved to the sheet |

- **Data encrypted in transit:** Yes (HTTPS).
- **Users can request deletion:** Yes. In-app **More → Account → Delete my account** (leaves all groups, removes email, name and password data), *Leave group*, and *Delete all my data* on the phone; the sheet owner can delete rows. Provide the web deletion page URL and your contact email.
- **Data collection is required:** the group features need it; you may mark it required.
- Because the developer cannot access the data, some developers answer "not collected". Google's rule is that data transmitted off the device to the developer *or a third party* counts, and the user's own Google service is a gray area. The conservative answers above avoid review problems.

## 4. Permissions and sensitive declarations
**The Play build (`play` flavor) does not request SMS permissions.** Do not add READ_SMS/RECEIVE_SMS to a Play build: Google only allows them for default SMS/dialer apps.
| Item | Why | What to declare |
|---|---|---|
| `INTERNET` | Talk to the user's Web App | none |
| `POST_NOTIFICATIONS` | Payment prompts and reminders | none |
| Notification listener (`BIND_NOTIFICATION_LISTENER_SERVICE`) | Core feature: spot payments in SMS/UPI app notifications, money sent **and money received** (v8.1), and ask what to do with them (add an expense, record a settlement, take off a refund, or personal income) | Use the prominent disclosure already in the app (Payments → Sources → Turn on live alerts). Explain in the console that it is on-device only, optional, opt-in and the app works without it. Be ready to supply a short screen recording showing the disclosure and the feature. |
| Background work (WorkManager) | Daily reminder check | none |
| `RECEIVE_BOOT_COMPLETED` (v8) | Put bill reminders back after a restart, app update, or clock/time-zone change | none. Reminders use inexact alarms: **no `SCHEDULE_EXACT_ALARM` or `USE_EXACT_ALARM`**, so no exact-alarm declaration is needed |
| `POST_NOTIFICATIONS` runtime prompt (v8) | Asked only after the user turns on bill reminders and agrees to the in-app disclosure | none |

**Consent screens (v8).** The first run (and every policy-version change) shows a three-step consent flow: what Spliter is, where data goes (own Google Sheet, no developer server), then a required agreement (including "I'm 16 or older") and optional switches that start **off**. "Not now" opens the offline demo or closes the app. Play's prominent-disclosure rule is met in-app, before any runtime permission, with an explicit Agree / Not now. Re-check the wording against the final policy before submitting. Policy version constant: `AppInfo.POLICY_VERSION` (currently 2026-11, matching `docs/privacy-policy.md`).

**Consent gates real behaviour (v8).** Screenshot scan, SMS inbox, notification capture, bill reminders and invitation notices each check their consent choice and show a prominent disclosure (Agree / Not now) on first use; without consent the feature does nothing. The daily `DailyCheckWorker` (WorkManager) needs no extra permission. QR codes are drawn offline with ZXing core (no network, no camera permission); scanning uses the phone's camera app. R8 keep rules for ML Kit/Firebase registrars are in `app/proguard-rules.pro`; re-test OCR on a release build before upload.

## 5. Release checklist
1. `./gradlew :app:testDirectDebugUnitTest :app:lintPlayRelease`
2. `./gradlew :app:bundlePlayRelease`
3. Install the bundle from an internal testing track on a real Android 11 and a recent device.
4. Test: create/join, add (each split type), Mark as paid, lock, filters, reminders (use *Send a test reminder*), notification capture, backup/restore, Demo, Delete my data.
5. Upload to **Internal testing**, then **Closed testing** (new personal developer accounts must run a closed test with testers for 14 days before production, check the current Play rules), then Production.
6. Keep `docs/privacy-policy.md`, the in-app copy and the Data safety form consistent whenever you change what the app does.

## 6. Direct (sideload) build
`./gradlew :app:assembleDirectRelease` includes the optional SMS inbox reader (READ_SMS). Never upload it to Google Play. On Android 13+ users may need *App info → ⋮ → Allow restricted settings*.
