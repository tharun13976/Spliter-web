export interface HelpTopic { title: string; body: string; more: string }

export const HELP: Record<string, HelpTopic> = {
  subMember: {
    title: 'Sub-member',
    body: 'Someone who shares a member’s share, for example a child or partner without their own account.',
    more: 'A sub-member has no login. The admin can give them a fixed amount; the rest of the bill is split among the other members. Past expenses are never rewritten when someone becomes a sub-member.',
  },
  roles: {
    title: 'Roles',
    body: 'Admins manage the group; members add and edit their own expenses.',
    more: 'Admin: one per group, controls roles, settings and the PIN. Manager: can invite and edit expenses. Member: adds and edits their own expenses. Sub-member: has no account and shares another member’s share.',
  },
  billReminders: {
    title: 'Bill reminders',
    body: 'The web app can’t send reminders itself. Add a bill to your calendar and your phone will remind you.',
    more: 'Use “Add to Calendar” on a bill, or “Add all bills”. The file is made in this browser and nothing is uploaded. Repeating bills become repeating events. Push notifications are not available yet.',
  },
  personalSpace: {
    title: 'Personal space',
    body: 'Your own income, spending, budgets and bills, kept apart from any group.',
    more: 'It lives in a Google Sheet you choose. Only you and that sheet’s owner can see it. Set it up in the Android app first, then sign in here with the same username and password.',
  },
  inviteLink: {
    title: 'Invite link',
    body: 'A one-time link. Once someone joins with it, it stops working.',
    more: 'Invite links expire and can be revoked by an admin. Send each person their own link. Too many wrong guesses on a code will temporarily block it.',
  },
};
