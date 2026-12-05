# Feature Flags

Source of truth: [`src/config/featureFlags.ts`](../src/config/featureFlags.ts).

These are plain compile-time booleans — no remote config, no A/B service.
Flip the value, rebuild, redeploy.

```ts
export const FEATURE_FLAGS: FeatureFlags = {
  personalLedger: true,
  createGroup: true,
};
```

## `personalLedger`

Set to `false` to remove the personal Ledger feature from the build.

Every place that must check this flag:

| Area | File | Behavior when `false` |
|---|---|---|
| Bottom nav / left rail | `src/App.tsx` / `src/ui/NavShell.tsx` | Hide the "Ledger" nav item entirely |
| Router | `src/router.tsx` | Do not register `/ledger/*` routes; redirect to `/home` |
| Add destination chooser | `src/features/expenses/AddDestination.tsx` | Only list group spaces; never show "My ledger" or the ledger setup card |
| Bills | `src/features/bills/BillForm.tsx` | Remove "My ledger" from the default-destination picker; if a bill already targets a ledger (imported/restored data), fall back to "don't add" and surface a one-time notice |
| Home | `src/features/home/Home.tsx` | Hide the due-bills badge sourced from the ledger backend |
| Money-in/out review | `src/features/payments/Review.tsx` | Hide the "Ledger" action for money in/out items |
| Help / Welcome copy | `src/features/help/helpTopics.ts`, `src/features/auth/WelcomePage.tsx` | Ledger help topic and Ledger wording are hidden |
| Backup/restore | `src/core/backup.ts` consumer screens | Still decrypt and show ledger memberships if present in a restored file (data honesty), but do not offer to set up/open a ledger from that screen |

Nothing about group membership, invitations, balances, or payments depends
on this flag — Ledger is fully independent (separate PERSONAL-mode sheet).

## `createGroup`

Set to `false` to disable the ability to create **new** groups from the web
app, while keeping everything else (signing in, joining via invitation,
viewing/managing existing groups, Ledger) fully functional.

Every place that must check this flag:

| Area | File | Behavior when `false` |
|---|---|---|
| Welcome screen | `src/features/auth/Welcome.tsx` | Hide/disable "Create a group" action |
| Router | `src/router.tsx` | Do not register `/create-group`; redirect to `/welcome` |
| Home | `src/features/home/HomePage.tsx` | "Add a group" becomes "Join a group" (links to `/join`) |
| Group creation wizard | `src/features/groups/CreateGroupWizard.tsx` | Not mounted/imported when the flag is off (keeps it out of the bundle via dynamic import) |

Joining an existing group through `/join` or an invitation link is **not**
affected by this flag.

## Adding a new toggle

1. Add the boolean to `FeatureFlags` in `featureFlags.ts` with a doc comment
   describing every call site it must gate.
2. Gate both the **UI entry point** (nav/buttons/routes) and the
   **route-level guard** (so a direct URL visit also respects the flag).
3. Add a row to this document listing every gated call site.
4. Add a component test asserting the entry points are hidden when the flag
   is `false` (see `src/test/featureFlags.test.tsx`).

## Environment-based overrides (optional)

If a build variant is needed without editing source (e.g. CI matrix
building a "ledger-only" demo), uncomment the `import.meta.env` based
version in `featureFlags.ts` and set `VITE_FEATURE_PERSONAL_LEDGER` /
`VITE_FEATURE_CREATE_GROUP` in the relevant `.env` file. Keep the default
object as the single source of truth so tests don't need environment
plumbing.
