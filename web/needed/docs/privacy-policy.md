# Spliter Privacy Policy

Last updated: {{POLICY_DATE}}

Policy version: 2026-11c

## In 60 seconds
- Spliter has **no server of its own, no ads and no analytics**. {{DEVELOPER_NAME}} cannot see your data.
- Everything you add is saved to a **Google Sheet that you or your group's admin own**. Everyone in the group, and the sheet's owner, can see it.
- Bank messages, payment notifications, the clipboard and screenshots are read **on your phone only** and are never uploaded.
- You sign in with your **email address and a password**. Your email is checked with a 6-digit code. Your password never leaves your phone: only a scrambled form of it goes to your sheet.
- Optional features (reading payment notifications or bank SMS, scanning screenshots, bill reminders, invitation notices) are **off until you turn them on**. You can change them any time in **More → Privacy center**.
- You can sign out, leave a group, **download your data** and **delete your account**.

## What goes where
| What | Where it goes | Who can see it | Optional |
|---|---|---|---|
| Email address, display name, picture (emoji and colour), theme | Your Google Sheet | Group members (name, picture, colour) and the sheet owner | Picture and theme only |
| Password | Never sent. Only a scrambled key, stored as a keyed hash | Nobody | No |
| Groups, members, roles, invitations | Your Google Sheet | Group members, admin, sheet owner | No |
| Expenses, settle-ups, UPI reference, payee | Your Google Sheet | Group members and the sheet owner | Only what you confirm |
| Ledger (your personal income, spending, budgets) and bills | A separate sheet that only you use | You and that sheet's owner | Yes |
| Bills and reminder times | The same personal sheet, plus a copy on your phone | You and that sheet's owner | Yes |
| Bank messages, notifications, screenshots | Read on your phone only. Not stored or uploaded | Nobody | Yes |
| Your agreement and optional choices | Your phone and your account | You | No |
| Backup files you export | A file you keep. Encrypted with your passphrase | You | Yes |

## Your controls
- **More → Privacy center:** change your optional choices, see when you agreed, download your data, delete data on this phone.
- **More → Account:** devices, change password, sign out, sign out of all devices, **delete my account**.
- **Group & members:** leave a group. Admins can remove people and cancel invitations.
- **Phone settings:** switch off notification access, notifications or any permission at any time.

## Full policy
Everything above is explained in detail below. The details apply to every version of Spliter.

## Who is responsible
{{DEVELOPER_NAME}} publishes the Spliter app ("we"). Contact: {{CONTACT_EMAIL}}.
For the group data stored in a Google Sheet, the person who owns that sheet (usually the group admin) controls it.

## Data that is saved to your group's Google Sheet
When you create or join a group and add entries, Spliter sends this to the Web App link you entered, over HTTPS:
- Your **email address**, display name, the group name and the names of members.
- Random account, user and group IDs.
- A **scrambled form of your password** (the app derives it on your device with PBKDF2 and the sheet stores only a keyed hash of that, so your real password is never sent or stored).
- Your **sign-ins ("sessions")**: a keyed hash of each session token, the device name you gave (for example "Pixel 8" or "Web app"), the platform (Android or Web) and the times it was created, last used and ends. You can see and end them in More → Account.
- Expenses: item, amount, date, who paid, how it was split, and who added or edited it.
- Recorded settle-up payments between members.
- Optional payment details you confirm: payment app, UPI transaction ID, payee name, and whether an entry came from a screenshot, a bank message or was typed.
- Group settings: settlement day, lock on/off, and archived past cycles.
- A hash of the admin PIN (never the PIN itself).
- A log of deleted entries (who deleted what and when).

Everyone in the group, and the sheet's owner, can see this data. Google processes the sheet under its own terms and privacy policy. An invitation is tied to one email address and works once, so a forwarded invitation cannot be used by anyone else.

## Data that stays on your phone
- Your signed-in accounts (sheet address, email address) and **session tokens**, encrypted with a key kept in the phone's secure hardware (Android Keystore). Your password is not stored on the phone.
- The list of groups you belong to.
- Payment details found in bank messages or payment-app notifications, for money you spent **and money you received** (including refunds and people paying you back): amount, shop, payee or sender, UPI reference, bank name and the last digits of an account. **The message text itself is not kept.** They stay on your phone unless you choose to record one as an expense, a settlement, a refund or a personal entry; then only what you confirm (amount, date, your own note, the UPI reference) goes to your sheet.
- Which found payments you added or skipped, your filters and reminder settings, and the date of your last backup.
- Backup files you export. They are encrypted with your passphrase and list your groups and the sheet addresses and email addresses you use (never passwords), so keep the file private.
- **Web app:** if you use the Spliter web app (PWA), it keeps your session and a copy of your groups in that browser's storage (localStorage/IndexedDB). It sets no cookies and uses no analytics.

## New in version 8 (November 2026)
- **Email invitations.** An admin enters the email address of the person to invite. The sheet's script sends a short email **from the Google account that owns the sheet** (Gmail's Apps Script mail service) with a one-time invitation. It works once, for that email address only, and expires after 7 days. Only a keyed hash of its code is stored in the sheet; the address of the sheet is inside the link so the person never has to see or type it. The same service sends the 6-digit codes used to verify your email at sign-up and to reset a password. Sent emails appear in the sheet owner's Gmail *Sent* folder. We do not send marketing email.
- **Invitations from people you know.** When you create a group or add people, the app can list people who share a group with you on the same sheet (display name, picture and the names of the groups you share, never email addresses or other data). They get a pending invitation and join only if they accept. Invitations expire after 14 days and a declined one is not sent again for 7 days.
- **Roles.** Each member is an admin, manager, member or sub-member. A sub-member is not shown in member lists; the admin sets a fixed amount for them at settlement. Admins and managers see them. Everyone sees the totals they affect and, in settle-up suggestions, their name.
- **Profile and look.** Your display name, an emoji and a colour, and your theme (light/dark, accent) are saved on your account so your devices match. Other members see your name, emoji and colour.
- **Consent record.** The date and policy version you agreed to and your optional choices (notification reading, SMS reading, bill reminders, screenshot scanning, invitation notices) are saved on the phone and on your account.
- **Ledger and bills.** If you set it up, your own income and expenses (with categories and budgets) and your bills (name, amount, due date, repeat, reminder time, notes) are saved to a Google Sheet **of your own**, which can hold only your account and is never shared with a group. Nobody else in a group can see them. They are visible to the owner of that sheet (you, in most cases). Deleting your account deletes them.
- **Bill reminders.** If you allow them, the phone schedules notifications for the next due dates. A copy of your bills (names, amounts, dates) is kept on the phone so reminders still work offline and after a restart. Reminders can arrive a few minutes late when the phone is idle. No exact-alarm permission is used.
- **Download my data.** More → Privacy center can ask the sheet for your account, memberships, expenses you paid or created, and bills as one JSON document.

## Permissions and how they are used
- **Internet:** to talk to your group's Web App.
- **Notification access (optional):** lets Spliter look at notifications from messaging and UPI apps to spot payments that left or reached your account and ask what to do with them. Anything that is not a payment (one-time codes, promotions, requests, failed payments) is ignored and not stored. You can switch this off at any time in phone Settings.
- **Notifications:** to show payment prompts, settle-up reminders and bill reminders.
- **Run at start-up:** to put bill reminders back after the phone restarts, the app is updated, or the clock or time zone changes.
- **Read SMS (only in the version installed directly from a file, never in the Google Play version):** to list past bank messages about money sent or received. Read on the phone only.
- **Clipboard:** when you open the Payments tab, Spliter may look at the text you copied to offer to add a bank message. It is read in memory and not kept. You can switch it off.
- **Photos / screenshots:** only the image you pick. Text is read on your phone with Google ML Kit's on-device text recognition. The image is not stored or uploaded.
- **Background reminders:** if you turn them on, once a day Spliter contacts your group's Web App to check your balance, then shows a notification on your phone.

## Sharing
We do not sell your data and do not share it with advertisers or data brokers. Spliter shares data only with the Google Sheet you connect, and with the apps you choose when you use the Share button (for example, to send an invite or a reminder).

## Security
Data is sent over HTTPS. Passwords are stretched on your device (PBKDF2-SHA256, 210,000 rounds, a random salt per account) and the sheet stores only a keyed hash, with the key kept in the script's private properties and not in the sheet. Session tokens are random, stored hashed in the sheet, expire after 30 days of non-use (180 days at most) and can be ended at any time. After five wrong sign-in attempts an account is locked for 15 minutes. The admin PIN is stored as a salted hash. Backups are encrypted (AES-256-GCM). App data is excluded from Android cloud backup so sessions are not copied there. Anyone who can edit the Google Sheet or its script can still read and change that sheet's data: accounts protect members from each other, not from the sheet's owner.

## Keeping and deleting your data
- **On your phone:** More → Privacy & data → *Delete all my data on this phone* signs you out and removes your groups, sessions, saved payment details, settings and reminders. (It does not delete your account in the sheet: use *Delete my account* for that.)
- **Leaving a group:** More → Group & members → *Leave group* marks you as inactive in the sheet and stops your phone's access. Past expenses you took part in stay in the sheet so that everyone's balances remain correct.
- **Deleting your account:** More → Account → *Delete my account* (or the delete-account page of the web app) leaves every group, ends all your sessions, removes your email address, display name and password data from the sheet. Expenses you took part in keep your name as a member name so everyone's balances stay correct. If you are the admin of a group that still has other members, remove them first.
- **Forgot your password:** choose *Forgot password* on the sign-in screen. A 6-digit code is emailed to you and you choose a new password.
- **In the sheet:** the sheet owner can edit or delete rows, or the whole sheet, at any time. To have your name or entries removed, ask the group admin or contact {{CONTACT_EMAIL}}.

## Children
Spliter is not directed at children. You must be 16 or older to use it, or the age of digital consent in your country if that is higher. You confirm this when you first agree to this policy.

## Your rights
Depending on where you live (for example under the GDPR or India's DPDP Act) you may have the right to access, correct or delete your data and to withdraw consent. Because the data is in the sheet, use the steps above (including *Download my data* and *Delete my account*) or contact {{CONTACT_EMAIL}} and we will help you reach the sheet owner. You can change your optional choices at any time in More → Privacy center.

## Changes
If this policy changes in a way that needs your agreement, Spliter shows a "We updated our policy" screen the next time you open it and asks again. The new version is published at the same address, with a new date. Version 2026-11 is the first with the consent screens.

## Contact
{{DEVELOPER_NAME}} · {{CONTACT_EMAIL}}

## Change log
- **2026-11c (version 9):** you now sign in with your **email address** (verified with an emailed code) instead of a username and recovery code; invitations are sent by email from the sheet owner's Google account and only work for the invited address; your personal ledger lives on its own separate sheet.
- **2026-11b:** the Payments list now also shows money you received (credits, refunds, people paying you back) so you can use it as a settlement, a refund or personal income. Same on-phone reading as before; no new permission.
- **2026-11 (version 8):** consent screens and Privacy center; one-time invites and invitations; roles and sub-members; profile and theme saved on your account; personal money, budgets and bills with reminders; "Download my data"; admins can make a 15-minute one-time code to help a member who forgot their password.
- **2026-10 (version 7):** accounts with username and password, sessions and devices, recovery code, delete account.
- **Earlier:** first versions without accounts.
