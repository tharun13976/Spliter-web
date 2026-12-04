import { Link } from 'react-router-dom';
import { FEATURE_FLAGS } from '@/config/featureFlags';

export default function MorePage() {
  return (
    <main>
      <h1>More</h1>
      <nav>
        <ul>
          <li><Link to="/account">Account</Link></li>
          {FEATURE_FLAGS.personalLedger && <li><Link to="/bills">Bills</Link></li>}
          <li><Link to="/backup">Backup</Link></li>
          <li><Link to="/restore">Restore from backup</Link></li>
          <li><Link to="/privacy-center">Privacy center</Link></li>
          <li><Link to="/help">Help</Link></li>
          <li><Link to="/privacy">Privacy policy</Link></li>
          <li><Link to="/terms">Terms</Link></li>
        </ul>
      </nav>
    </main>
  );
}
