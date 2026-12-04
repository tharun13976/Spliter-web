/**
 * Public `/delete-account` (AGENT_BUILD_SPEC.md §13.2/§16.3): explains account deletion and works
 * without authentication, for anyone who needs the information before (or without) signing in.
 */
import { Link } from 'react-router-dom';
import { APP_INFO } from '@/config/appInfo';

export default function DeleteAccountPage() {
  return (
    <main>
      <h1>Delete your account</h1>
      <p>To delete your Spliter account, sign in to the app and go to <strong>More → Account → Delete my account</strong>. You'll confirm with your password.</p>
      <p>Deleting your account ends every session, leaves every group, and removes your email address, display name and password data from that backend's Google Sheet. Expenses you took part in keep your name as a member name so everyone's balances stay correct.</p>
      <p>If you are the Admin of a group that still has other active members, transfer admin to someone else first — the app will tell you this with "Transfer admin in any group you manage before deleting your account."</p>
      <p>Because each group (and your personal Ledger) lives in a Google Sheet owned by you or your group's admin, deleting your account removes your account records from that sheet, but the sheet itself remains under its owner's control. If you can no longer sign in, contact the sheet's owner, or {APP_INFO.contactEmail} and we'll help you reach them.</p>
      <p><Link to="/sign-in">Sign in</Link> · <Link to="/privacy">Privacy policy</Link> · <Link to="/terms">Terms</Link></p>
    </main>
  );
}
