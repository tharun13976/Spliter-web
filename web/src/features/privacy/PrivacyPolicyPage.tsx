/**
 * Public `/privacy` (AGENT_BUILD_SPEC.md §5.2/§16.3): works without authentication. Condensed from
 * `needed/docs/privacy-policy.md`; see that file for the full text kept in the repo for reference.
 */
import { Link } from 'react-router-dom';
import { APP_INFO } from '@/config/appInfo';
import { POLICY_VERSION } from '@/core/consent';

export default function PrivacyPolicyPage() {
  return (
    <main>
      <h1>Privacy policy</h1>
      <p>Policy version {POLICY_VERSION} · Last updated {APP_INFO.policyDate}</p>

      <h2>In short</h2>
      <ul>
        <li>Spliter has no server of its own, no ads and no analytics. {APP_INFO.developerName} cannot see your data.</li>
        <li>Everything you add is saved to a Google Sheet that you or your group's admin own. Everyone in the group, and the sheet's owner, can see it.</li>
        <li>Bank messages, the clipboard and screenshots are read on your device only and are never uploaded.</li>
        <li>You sign in with your email address and a password; your password never leaves your device — only a scrambled proof is sent.</li>
        <li>Optional features (screenshot scanning, bill reminders, invitation notices) are off until you turn them on, in More → Privacy center.</li>
        <li>You can sign out, leave a group, download your data and delete your account at any time.</li>
      </ul>

      <h2>What goes to the Google Sheet</h2>
      <p>Your email address, display name, group/member names, expenses, settle-ups, and optional payment details you confirm (payment app, reference, payee, whether an entry came from a screenshot, a message, or was typed). A personal Ledger lives on its own separate sheet that only you use.</p>

      <h2>What stays on your device</h2>
      <p>Your signed-in accounts and session tokens, cached groups/Ledger data, filters, local theme, and this device's consent record. Parsed payment-message fields (never the original message text or screenshot) are kept only until you add or skip them, capped to 300 items / 90 days.</p>

      <h2>Your controls</h2>
      <p>More → Privacy center: change optional choices, download your data, clear this browser. More → Account: devices, change password, sign out, delete your account.</p>

      <h2>Contact</h2>
      <p>{APP_INFO.developerName} · {APP_INFO.contactEmail}</p>

      <p><Link to="/terms">Terms</Link> · <Link to="/delete-account">Delete account</Link></p>
    </main>
  );
}
