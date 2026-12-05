/**
 * Consent record shape and rules (AGENT_BUILD_SPEC.md §6.1).
 *
 * Required consent (Terms, Privacy, age 16+, understanding that data lives in a Google Sheet
 * controlled by its owner and visible to permitted group members) must happen before any
 * account/group/personal data is created. Optional web consent values default OFF and web never
 * shows the SMS/Android notification-capture choices.
 *
 * The record is stored as `{policyVersion, acceptedAt, optional}` locally (IndexedDB) and mirrored
 * into account `prefs.consent` once an account exists. Re-consent is required when the policy
 * version changes.
 */

/** Update together with the shipped policy copy. */
export const POLICY_VERSION = '2026-11c';

export type ConsentOptional = {
  /** Bill reminder / calendar guidance. */
  billReminders: boolean;
  /** In-browser screenshot scan (OCR) for payment messages. */
  screenshotScan: boolean;
  /** Invitation notices while the app is opened. */
  invitationNotices: boolean;
};

export const DEFAULT_OPTIONAL_CONSENT: ConsentOptional = {
  billReminders: false,
  screenshotScan: false,
  invitationNotices: false,
};

export interface ConsentRecord {
  policyVersion: string;
  acceptedAt: string; // ISO
  optional: ConsentOptional;
}

/** True when there is no record yet, or the shipped policy has moved on. */
export const needsConsent = (record: ConsentRecord | null | undefined): boolean =>
  !record || record.policyVersion !== POLICY_VERSION;

export function buildConsentRecord(optional: Partial<ConsentOptional> = {}): ConsentRecord {
  return {
    policyVersion: POLICY_VERSION,
    acceptedAt: new Date().toISOString(),
    optional: { ...DEFAULT_OPTIONAL_CONSENT, ...optional },
  };
}
