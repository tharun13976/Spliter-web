import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BackendField } from './BackendField';
import { SpliterClient, SpliterError } from '@/api/client';
import { isValidEmail, normalizeEmail, passwordProblem } from '@/core/rules';
import { completeAuth } from './completeAuth';

type Step =
  | { name: 'backend' }
  | { name: 'email'; url: string }
  | { name: 'code'; url: string; email: string }
  | { name: 'newPassword'; url: string; email: string; code: string };

/** Forgot password per AGENT_BUILD_SPEC.md §6.4. */
export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>({ name: 'backend' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  if (step.name === 'backend') {
    return (
      <main className="auth-page">
        <h1>Reset your password</h1>
        <BackendField onReady={(url) => setStep({ name: 'email', url })} />
        <p><Link to="/sign-in">Back to sign in</Link></p>
      </main>
    );
  }

  if (step.name === 'email') {
    return <EmailStep url={step.url} busy={busy} error={error} setBusy={setBusy} setError={setError}
      onSent={(email) => setStep({ name: 'code', url: step.url, email })} />;
  }

  if (step.name === 'code') {
    return <CodeStep email={step.email} busy={busy} error={error} setError={setError}
      onNext={(code) => setStep({ name: 'newPassword', url: step.url, email: step.email, code })} />;
  }

  return <NewPasswordStep url={step.url} email={step.email} code={step.code} busy={busy} error={error}
    setBusy={setBusy} setError={setError} onDone={() => navigate('/')} />;
}

function EmailStep(props: {
  url: string; busy: boolean; error: string | null;
  setBusy: (b: boolean) => void; setError: (e: string | null) => void; onSent: (email: string) => void;
}) {
  const [email, setEmail] = useState('');
  async function submit() {
    props.setError(null);
    if (!isValidEmail(email)) { props.setError('Enter a valid email address'); return; }
    props.setBusy(true);
    try {
      const client = new SpliterClient(props.url);
      await client.startReset(normalizeEmail(email));
      // Same visible response for known and unknown emails (AGENT_BUILD_SPEC.md §6.4).
      props.onSent(normalizeEmail(email));
    } catch (e) {
      props.setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      props.setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <h1>Reset your password</h1>
      <label htmlFor="reset-email">Email</label>
      <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {props.error && <p role="alert">{props.error}</p>}
      <button type="button" disabled={props.busy} onClick={submit}>{props.busy ? 'Sending…' : 'Send me a code'}</button>
    </main>
  );
}

function CodeStep(props: { email: string; busy: boolean; error: string | null; setError: (e: string | null) => void; onNext: (code: string) => void }) {
  const [code, setCode] = useState('');
  function submit() {
    props.setError(null);
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) { props.setError('Enter the 6-digit code'); return; }
    props.onNext(digits);
  }
  return (
    <main className="auth-page">
      <h1>Check your email</h1>
      <p>We sent a 6-digit code to {props.email} if that address has an account.</p>
      <label htmlFor="reset-code">Code</label>
      <input id="reset-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
      {props.error && <p role="alert">{props.error}</p>}
      <button type="button" onClick={submit}>Continue</button>
    </main>
  );
}

function NewPasswordStep(props: {
  url: string; email: string; code: string; busy: boolean; error: string | null;
  setBusy: (b: boolean) => void; setError: (e: string | null) => void; onDone: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  async function submit() {
    props.setError(null);
    const problem = passwordProblem(password, props.email);
    if (problem) { props.setError(problem); return; }
    if (password !== confirm) { props.setError("Passwords don't match"); return; }
    props.setBusy(true);
    try {
      const client = new SpliterClient(props.url);
      const result = await client.finishReset(props.email, props.code, password);
      await completeAuth(props.url, props.email, result.salt, result);
      props.onDone();
    } catch (e) {
      props.setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      props.setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <h1>New password</h1>
      <p>This signs you in and ends every other session.</p>
      <label htmlFor="reset-password">New password</label>
      <input id="reset-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <label htmlFor="reset-confirm">Confirm password</label>
      <input id="reset-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {props.error && <p role="alert">{props.error}</p>}
      <button type="button" disabled={props.busy} onClick={submit}>{props.busy ? 'Saving…' : 'Set new password'}</button>
    </main>
  );
}
