/**
 * Personal Ledger setup (AGENT_BUILD_SPEC.md §11.1): a Ledger is a *separate* Apps Script deployment
 * on a separate PERSONAL sheet — never the group sheet. Steps: explain data ownership, paste/GET-check
 * the `/exec` URL (stop if the sheet is already `SHARED`), sign in/register on that backend, then
 * `createGroup({kind:'PERSONAL'})` with no PIN and exactly one member.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackLink } from '@/ui/BackLink';
import { BackendField } from '@/features/auth/BackendField';
import { ConsentFields } from '@/features/auth/ConsentFields';
import { completeAuth } from '@/features/auth/completeAuth';
import { modeAllowsPersonal } from '@/core/backend';
import { LEDGER } from '@/core/categories';
import { SpliterClient, SpliterError } from '@/api/client';
import { emailProblem, isValidEmail, normalizeEmail, passwordProblem, strength, cleanCode } from '@/core/rules';
import { useConsentStore } from '@/store/consent';
import { useSpacesStore } from '@/store/spaces';
import type { ConsentOptional } from '@/core/consent';
import type { Ping } from '@/api/spliter-api';

type Step =
  | { name: 'intro' }
  | { name: 'backend' }
  | { name: 'auth'; url: string; ping: Ping }
  | { name: 'create'; backendId: string; url: string; session: string };

export default function LedgerSetupPage() {
  const [step, setStep] = useState<Step>({ name: 'intro' });

  if (step.name === 'intro') {
    return (
      <main className="flow-page">
        <h1>Set up {LEDGER}</h1>
        <p>{LEDGER} keeps your personal income and expenses on their own Google Sheet, completely separate from any shared group — nobody else can see it.</p>
        <p>You'll need your own Apps Script Web App deployment (a free Google Sheet + script, under 5 minutes to set up). If you haven't deployed one yet, use the same script you'd use for a group; just don't share this one's URL with anyone else.</p>
        <button type="button" onClick={() => setStep({ name: 'backend' })}>Continue</button>
        <p><BackLink fallback="/ledger" /></p>
      </main>
    );
  }

  if (step.name === 'backend') {
    return (
      <main className="flow-page">
        <h1>Your {LEDGER} address</h1>
        <BackendField onReady={(url, ping) => {
          if (!modeAllowsPersonal(ping)) {
            alert('This sheet is already set up as a shared group and cannot also be used as a personal Ledger. Deploy a fresh script for your Ledger.');
            return;
          }
          setStep({ name: 'auth', url, ping });
        }} />
        <p><BackLink fallback="/ledger" /></p>
      </main>
    );
  }

  if (step.name === 'auth') {
    return (
      <AuthStep
        url={step.url}
        onDone={(backendId, session) => setStep({ name: 'create', backendId, url: step.url, session })}
      />
    );
  }

  return <CreateStep backendId={step.backendId} url={step.url} session={step.session} />;
}

function AuthStep({ url, onDone }: { url: string; onDone: (backendId: string, session: string) => void }) {
  const [stage, setStage] = useState<'email' | 'password' | 'code' | 'profile'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirm, setConfirm] = useState('');
  const [consentOk, setConsentOk] = useState(false);
  const [optional, setOptional] = useState<ConsentOptional | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const acceptConsent = useConsentStore((s) => s.accept);

  async function submitEmail() {
    setError(null);
    const problem = emailProblem(email);
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const normalized = normalizeEmail(email);
      const id = await client.identify(normalized);
      if (id.exists) { setStage('password'); return; }
      const sent = await client.startSignUp(normalized);
      if (!sent.sent) { setStage('password'); return; }
      setStage('code');
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  async function submitPassword() {
    setError(null);
    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const normalized = normalizeEmail(email);
      const result = await client.login(normalized, password);
      const backendId = await completeAuth(url, normalized, result.salt, result);
      onDone(backendId, result.session.token);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  function submitCode() {
    setError(null);
    const digits = cleanCode(code);
    if (digits.length !== 6) { setError('Enter the 6-digit code'); return; }
    setStage('profile');
  }

  async function submitProfile() {
    setError(null);
    const normalized = normalizeEmail(email);
    const pwdProblem = passwordProblem(password, normalized);
    if (pwdProblem) { setError(pwdProblem); return; }
    if (password !== confirm) { setError("Passwords don't match"); return; }
    if (!consentOk) { setError('Please accept the required terms to continue'); return; }
    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const result = await client.finishSignUp(normalized, code, password, displayName || undefined);
      await acceptConsent(optional ?? undefined);
      const backendId = await completeAuth(url, normalized, result.salt, result);
      onDone(backendId, result.session.token);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  if (stage === 'email') {
    return (
      <main className="flow-page">
        <h1>Sign in to this Ledger backend</h1>
        <label htmlFor="ls-email">Email</label>
        <input id="ls-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={busy || !isValidEmail(email)} onClick={submitEmail}>{busy ? 'Checking…' : 'Continue'}</button>
      </main>
    );
  }

  if (stage === 'password') {
    return (
      <main className="flow-page">
        <h1>Sign in</h1>
        <p>{email}</p>
        <label htmlFor="ls-password">Password</label>
        <input id="ls-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={busy || password === ''} onClick={submitPassword}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </main>
    );
  }

  if (stage === 'code') {
    return (
      <main className="flow-page">
        <h1>Check your email</h1>
        <p>We sent a 6-digit code to {email}. It's valid for 10 minutes.</p>
        <label htmlFor="ls-code">Code</label>
        <input id="ls-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={busy} onClick={submitCode}>Continue</button>
      </main>
    );
  }

  return (
    <main className="flow-page">
      <h1>Set up your account</h1>
      <label htmlFor="ls-name">Display name</label>
      <input id="ls-name" autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      <label htmlFor="ls-new-password">Password</label>
      <input id="ls-new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <p>Strength: {strength(password, email)}</p>
      <label htmlFor="ls-confirm">Confirm password</label>
      <input id="ls-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <ConsentFields onChange={(required, opt) => { setConsentOk(required); setOptional(opt); }} />
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy || !consentOk} onClick={submitProfile}>{busy ? 'Creating…' : 'Create account'}</button>
    </main>
  );
}

function CreateStep({ backendId, url, session }: { backendId: string; url: string; session: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setSelected = useSpacesStore((s) => s.setSelected);
  const setLastAdd = useSpacesStore((s) => s.setLastAdd);
  const navigate = useNavigate();

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const client = new SpliterClient(url, session);
      const ref = await client.call('createGroup', { groupName: LEDGER, kind: 'PERSONAL' });
      const space = { backendId, groupId: ref.groupId, userId: ref.userId, kind: 'PERSONAL' as const, groupName: LEDGER, role: 'Admin' as const };
      await setSelected(space);
      await setLastAdd(space);
      navigate(`/ledger/${backendId}/${ref.groupId}`);
    } catch (e) {
      if (e instanceof SpliterError && e.code === 'PERSONAL_SHEET_TAKEN') {
        setError('This sheet already belongs to a different Ledger owner. Deploy a fresh script for your own Ledger.');
      } else {
        setError(e instanceof SpliterError ? e.message : "Couldn't set up your Ledger");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flow-page">
      <h1>You're signed in</h1>
      <p>Next, we'll create your private {LEDGER} on this sheet. No PIN is needed — it's just for you.</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={submit}>{busy ? 'Setting up…' : `Create my ${LEDGER}`}</button>
    </main>
  );
}
