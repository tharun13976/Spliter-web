/**
 * Single source for every Help topic (AGENT_BUILD_SPEC.md §15.5). `HelpTip` deep-links to
 * `/help/:topic` using these slugs; keep slugs stable since they may be linked from elsewhere.
 */
import { FEATURE_FLAGS } from '@/config/featureFlags';

export interface HelpTopic {
  slug: string;
  title: string;
  body: string;
}

export const HELP_TOPICS: readonly HelpTopic[] = [
  { slug: 'email-code', title: 'Email code', body: 'We email a 6-digit code to confirm it is really your address. It expires after 10 minutes and you get 5 tries before you need a new one.' },
  { slug: 'invitations', title: 'Invitations', body: "An email invitation works once, only for the email address it was sent to, and expires after 7 days. An invitation from someone you already share a group with just needs an accept/decline." },
  { slug: 'roles', title: 'Roles', body: 'Admin can do everything, including while the group is locked. Manager can add/edit/delete any expense and invite people when the admin allows it. Member can add and edit their own entries. Sub is a fixed-amount member excluded from split pickers and member lists.' },
  { slug: 'sub-member', title: 'Sub-member', body: "A sub-member isn't shown in ordinary member lists or split pickers. The admin sets their fixed settlement amount directly." },
  { slug: 'split-types', title: 'Split types', body: 'Equal divides the bill evenly. Exact lets you type each amount. Percent divides by percentage. Shares divides by weight (e.g. 2:1:1). All four always add up exactly to the total.' },
  { slug: 'settlement-day', title: 'Settlement day', body: 'A monthly group settles on a day of the month you choose; a trip group settles whenever you close the cycle. Closing a cycle archives it and starts a fresh one.' },
  { slug: 'lock-group', title: 'Lock group', body: 'A locked group stops Members from adding, editing or deleting expenses. Admins and Managers can still work, and settle-up payments always stay available.' },
  { slug: 'ledger', title: 'Ledger', body: 'Your personal Ledger is a separate sheet only you can see — never shared with a group. It tracks your own income and spending, with categories and monthly budgets.' },
  { slug: 'bill-reminders', title: 'Bill reminders', body: 'Bills can remind you before they are due. On the web this only works through your calendar: export a bill (or all bills) to a .ics file and add it to your calendar app, since browsers cannot reliably show background reminders.' },
  { slug: 'settle-up', title: 'Settling up', body: 'Balances shows who should pay whom with the fewest transfers. Tap Mark as paid to record a payment with its date, an optional note and a UPI reference. It cancels the debt without counting as spending.' },
  { slug: 'edit-delete', title: 'Editing and deleting', body: 'Admins and Managers can change any entry. Members can change their own. A locked group stops Members, and the entry sheet tells you why an entry cannot be changed.' },
  { slug: 'backup', title: 'Backup and restore', body: 'A backup is an encrypted .spliter file with your signed-in accounts and memberships, protected by a passphrase you choose. It never contains passwords or session tokens. Back up at least once a month.' },
  { slug: 'why-a-sheet', title: 'Why a sheet?', body: 'Spliter has no server of its own: each group (and each personal Ledger) lives in a Google Sheet that you or your admin own and control. That keeps your data in your own Google account instead of ours.' },
];

/** Topics shown in this build; the Ledger topic disappears with `FEATURE_FLAGS.personalLedger`. */
export const visibleHelpTopics = (): readonly HelpTopic[] =>
  FEATURE_FLAGS.personalLedger ? HELP_TOPICS : HELP_TOPICS.filter((t) => t.slug !== 'ledger');

export const findHelpTopic = (slug: string | undefined): HelpTopic | undefined =>
  visibleHelpTopics().find((t) => t.slug === slug);
