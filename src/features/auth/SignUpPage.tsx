import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { BackendField } from './BackendField';
import { ConsentFields } from './ConsentFields';
import { SpliterClient, SpliterError } from '@/api/client';
import { emailProblem, isValidEmail, normalizeEmail, passwordProblem, strength } from '@/core/rules';
import { useConsentStore } from '@/store/consent';
import type { ConsentOptional } from '@/core/consent';
import { completeAuth } from './completeAuth';

type Step =
  | { name: 'backend' }
  | { name: 'email'; url: string }
  | { name: 'code'; url: string; email: string }
  | { name: 'profile'; url: string; email: string; code: string };

/** Sign-up step machine per AGENT_BUILD_SPEC.md §6.2. */
export default function SignUpPage() {
  const [step, setStep] = useState<Step>({ name: 'backend' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const inviteState = location.state as { invite?: string } | null;
  const invite = params.get('invite') ?? inviteState?.invite;

  if (step.name === 'backend') {
    return (
      <main className="auth-page">
        <h1>Create an account</h1>
        <BackendField onReady={(url) => setStep({ name: 'email', url })} />
        <p><Link to="/sign-in">Already have an account? Sign in</Link></p>
      </main>
    );
  }

  if (step.name === 'email') {
    return <EmailStep url={step.url} onBusy={setBusy} onError={setError} busy={busy} error={error}
      onNeedCode={(email) => setStep({ name: 'code', url: step.url, email })}
      onExists={() => navigate('/sign-in', { state: { invite, backendUrl: step.url } })} />;
  }

  if (step.name === 'code') {
    return <CodeStep url={step.url} email={step.email} onBusy={setBusy} onError={setError} busy={busy} error={error}
      onVerified={(code) => setStep({ name: 'profile', url: step.url, email: step.email, code })} />;
  }

  return <ProfileStep url={step.url} email={step.email} code={step.code} invite={invite}
    onBusy={setBusy} onError={setError} busy={busy} error={error}
    onDone={() => navigate('/')} />;
}

function EmailStep(props: {
  url: string; busy: boolean; error: string | null;
  onBusy: (b: boolean) => void; onError: (e: string | null) => void;
  onNeedCode: (email: string) => void; onExists: () => void;
}) {
  const [email, setEmail] = useState('');

  async function submit() {
    props.onError(null);
    const problem = emailProblem(email);
    if (problem) { props.onError(problem); return; }
    props.onBusy(true);
    try {
      const client = new SpliterClient(props.url);
      const sent = await client.startSignUp(normalizeEmail(email));
      if (!sent.sent) { props.onExists(); return; }
      props.onNeedCode(normalizeEmail(email));
    } catch (e) {
      props.onError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      props.onBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <h1>Create an account</h1>
      <label htmlFor="signup-email">Email</label>
      <input id="signup-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {props.error && <p role="alert">{props.error}</p>}
      <button type="button" disabled={props.busy || !isValidEmail(email)} onClick={submit}>
        {props.busy ? 'Sending…' : 'Send me a code'}
      </button>
    </main>
  );
}

function CodeStep(props: {
  url: string; email: string; busy: boolean; error: string | null;
  onBusy: (b: boolean) => void; onError: (e: string | null) => void;
  onVerified: (code: string) => void;
}) {
  const [code, setCode] = useState('');

  function submit() {
    props.onError(null);
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) { props.onError('Enter the 6-digit code'); return; }
    // Verification happens together with register in the profile step, so the ticket is only
    // claimed once (AGENT_BUILD_SPEC.md §6.2 step 6: "Verify once and retain the single-use ticket").
    props.onVerified(digits);
  }

  return (
    <main className="auth-page">
      <h1>Check your email</h1>
      <p>We sent a 6-digit code to {props.email}. It's valid for 10 minutes.</p>
      <label htmlFor="signup-code">Code</label>
      <input
        id="signup-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
      />
      {props.error && <p role="alert">{props.error}</p>}
      <button type="button" disabled={props.busy} onClick={submit}>Continue</button>
    </main>
  );
}

function ProfileStep(props: {
  url: string; email: string; code: string; invite?: string;
  busy: boolean; error: string | null;
  onBusy: (b: boolean) => void; onError: (e: string | null) => void;
  onDone: () => void;
}) {
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [consentOk, setConsentOk] = useState(false);
  const [optional, setOptional] = useState<ConsentOptional | null>(null);
  const acceptConsent = useConsentStore((s) => s.accept);

  async function submit() {
    props.onError(null);
    const pwdProblem = passwordProblem(password, props.email);
    if (pwdProblem) { props.onError(pwdProblem); return; }
    if (password !== confirm) { props.onError("Passwords don't match"); return; }
    if (!consentOk) { props.onError('Please accept the required terms to continue'); return; }
    props.onBusy(true);
    try {
      const client = new SpliterClient(props.url);
      const result = await client.finishSignUp(props.email, props.code, password, displayName || undefined, props.invite);
      await acceptConsent(optional ?? undefined);
      await completeAuth(props.url, props.email, result.salt, result);
      props.onDone();
    } catch (e) {
      props.onError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      props.onBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <h1>Set up your account</h1>
      <label htmlFor="signup-name">Display name</label>
      <input id="signup-name" autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      <label htmlFor="signup-password">Password</label>
      <input id="signup-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <p>Strength: {strength(password, props.email)}</p>
      <label htmlFor="signup-confirm">Confirm password</label>
      <input id="signup-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <ConsentFields onChange={(required, opt) => { setConsentOk(required); setOptional(opt); }} />
      {props.error && <p role="alert">{props.error}</p>}
      <button type="button" disabled={props.busy || !consentOk} onClick={submit}>
        {props.busy ? 'Creating…' : 'Create account'}
      </button>
    </main>
  );
}
