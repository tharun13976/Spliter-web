/** Public `/terms` (AGENT_BUILD_SPEC.md §5.2/§16.3): works without authentication. */
import { Link } from 'react-router-dom';
import { APP_INFO } from '@/config/appInfo';

export default function TermsPage() {
  return (
    <main>
      <h1>Terms</h1>
      <p>Spliter is provided by {APP_INFO.developerName} as-is, without warranty. You must be 16 or older (or the age of digital consent in your country, if higher) to use it.</p>
      <p>Spliter has no server of its own. Each group and each personal Ledger is stored in a Google Sheet owned and controlled by you or your group's admin. {APP_INFO.developerName} does not control, and cannot guarantee the availability of, that sheet or its Apps Script deployment.</p>
      <p>You are responsible for the accuracy of what you enter and for keeping your password and any backup passphrase private. Anyone who can edit a sheet or its script can read and change that sheet's data.</p>
      <p>Contact {APP_INFO.contactEmail} with questions about these terms.</p>
      <p><Link to="/privacy">Privacy policy</Link> · <Link to="/delete-account">Delete account</Link></p>
    </main>
  );
}
