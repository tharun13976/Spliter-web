/**
 * Feature flags for the Spliter web app.
 *
 * These are simple, code-level boolean switches. They intentionally do NOT
 * depend on any remote config/service — flip the value, rebuild, deploy.
 *
 * Usage:
 *   import { FEATURE_FLAGS } from '@/config/featureFlags';
 *   if (FEATURE_FLAGS.personalLedger) { ... }
 *
 * Guidance on where each flag must be honored is documented in
 * `web/docs/FEATURE_FLAGS.md`.
 */

export type FeatureFlags = {
  /**
   * Controls the entire personal Ledger feature:
   * - bottom/rail "Ledger" navigation entry
   * - "My ledger" destination inside the Add flow
   * - /ledger/* routes (overview, entries, budgets)
   * - Ledger setup wizard (own PERSONAL-mode sheet)
   * - Bills' "My ledger" destination option
   * - Home's due-bill badge tied to the Ledger backend
   *
   * When false, the app behaves as if Ledger does not exist: no nav item,
   * no routes (redirect/404 them), Add only offers group destinations, and
   * Bills either hides or disables the ledger-destination option.
   */
  personalLedger: boolean;

  /**
   * Controls the ability to create a brand-new group from the web app:
   * - Welcome screen "Create a group" action
   * - /create-group route and its 3-step wizard
   * - Home "Create or join another group" create action
   * - Any in-app "Create another group" entry points
   *
   * When false, group creation entry points are hidden/disabled; existing
   * group membership, joining via invitation, Ledger, and all other
   * features continue to work normally. The /create-group route should
   * redirect to /welcome (or show a disabled-feature message) when this
   * flag is off.
   *
   * Joining an existing group via invitation is a separate capability and
   * is NOT gated by this flag.
   */
  createGroup: boolean;
};

export const FEATURE_FLAGS: FeatureFlags = {
  personalLedger: true,
  createGroup: true,
};

/**
 * Optional helper for environment-based overrides (e.g. a build that wants
 * to ship a "groups-only, no ledger" variant, or a "ledger-only" variant
 * without touching source). Vite exposes build-time env vars via
 * `import.meta.env`. Uncomment and wire up if/when needed:
 *
 * const envOverride = (key: string, fallback: boolean): boolean => {
 *   const raw = import.meta.env[key];
 *   if (raw === undefined) return fallback;
 *   return raw === 'true' || raw === '1';
 * };
 *
 * export const FEATURE_FLAGS: FeatureFlags = {
 *   personalLedger: envOverride('VITE_FEATURE_PERSONAL_LEDGER', true),
 *   createGroup: envOverride('VITE_FEATURE_CREATE_GROUP', true),
 * };
 */
