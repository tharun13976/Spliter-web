import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BackendField } from './BackendField';
import { SpliterClient, SpliterError } from '@/api/client';
import { isValidEmail, normalizeEmail } from '@/core/rules';
import { completeAuth } from './completeAuth';

const REMEMBER_EMAIL_KEY = 'spliter.lastEmail';

type Step = { name: 'backend' } | { name: 'credentials'; url: string };

/** Sign-in per AGENT_BUILD_SPEC.md §6.3. */
export default function SignInPage() {
  const [step, setStep] = useState<Step>({ name: 'backend' });
  const [params] = useSearchParams();
  const location = useLocation();
  const inviteState = location.state as { invite?: string } | null;
  const invite = params.get('invite') ?? inviteState?.invite;

  if (step.name === 'backend') {
    return (
      <main className="auth-page">
        <h1>Sign in</h1>
        <BackendField onReady={(url) => setStep({ name: 'credentials', url })} />
        <p><Link to="/sign-up">New here? Create an account</Link></p>
      </main>
    );
  }

  return <Credentials url={step.url} invite={invite} />;
}

function Credentials({ url, invite }: { url: string; invite?: string }) {
  const [email, setEmail] = useState(() => (typeof localStorage === 'undefined' ? '' : localStorage.getItem(REMEMBER_EMAIL_KEY) ?? ''));
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  async function submit() {
    setError(null);
    if (!isValidEmail(email)) { setError('Enter a valid email address'); return; }
    if (password.length === 0) { setError('Enter your password'); return; }
    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const result = await client.login(normalizeEmail(email), password, undefined, invite);
      localStorage.setItem(REMEMBER_EMAIL_KEY, normalizeEmail(email));
      await completeAuth(url, normalizeEmail(email), result.salt, result);
      navigate('/');
    } catch (e) {
      if (e instanceof SpliterError) {
        // Same visible message whether the email exists or not (AGENT_BUILD_SPEC.md §6.3).
        if (e.code === 'BAD_CREDENTIALS') setError('Wrong email or password');
        else if (e.code === 'ACCOUNT_LOCKED') setError('Too many attempts. Wait 15 minutes or reset your password.');
        else setError(e.message);
      } else {
        setError('Something went wrong');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <h1>Sign in</h1>
      <label htmlFor="signin-email">Email</label>
      <input id="signin-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="signin-password">Password</label>
      <input id="signin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={submit}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <p><Link to="/forgot-password">Forgot password?</Link></p>
    </main>
  );
}
