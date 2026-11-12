import { useState } from 'react';
import { OPTIONAL_CONSENTS, POLICY_VERSION, loadConsent, saveConsent, type ConsentRecord } from '../consent.ts';
import { Link } from '../router.tsx';

/** Welcome, how data works, then consent. Shown before any account or data is created. */
export function ConsentScreen({ onDone }: { onDone: (r: ConsentRecord) => void }) {
  const updated = !!loadConsent();
  const [step, setStep] = useState(updated ? 3 : 1);
  const [terms, setTerms] = useState(false);
  const [age, setAge] = useState(false);
  const [opt, setOpt] = useState<Record<string, boolean>>(() => ({ ...(loadConsent()?.optional ?? {}) }));
  const [declined, setDeclined] = useState(false);

  if (step === 1) return (
    <section className="card">
      <h1>Welcome to Spliter</h1>
      <p>Split expenses with friends, family and flatmates. No ads, no cookies, no analytics.</p>
      <button type="button" onClick={() => setStep(2)}>Next</button>
    </section>
  );

  if (step === 2) return (
    <section className="card">
      <h1>How your data works</h1>
      <p><strong>You</strong> → <strong>this app</strong> → <strong>your group's Google Sheet</strong></p>
      <p>Spliter has no servers of its own. Your data lives in a Google Sheet that your group's admin controls. Group members and the sheet owner can read it. This browser keeps only a cache.</p>
      <button type="button" onClick={() => setStep(3)}>Next</button>
    </section>
  );

  return (
    <section className="card">
      <h1>{updated ? 'We updated our policy' : 'Before you start'}</h1>
      {updated && <p className="muted small">Policy version {POLICY_VERSION}. Please read it and agree again to keep using Spliter.</p>}
      <label className="row">
        <input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} />
        <span>I agree to the Terms and the <Link to="/privacy">Privacy policy</Link>, and I understand my data is stored in a Google Sheet.</span>
      </label>
      <label className="row">
        <input type="checkbox" checked={age} onChange={e => setAge(e.target.checked)} />
        <span>I am 16 or older.</span>
      </label>
      <h2>Optional</h2>
      {OPTIONAL_CONSENTS.map(o => (
        <label key={o.key} className="row">
          <input type="checkbox" checked={!!opt[o.key]} onChange={e => setOpt({ ...opt, [o.key]: e.target.checked })} />
          <span><strong>{o.title}.</strong> {o.text}</span>
        </label>
      ))}
      <button type="button" disabled={!terms || !age} onClick={() => onDone(saveConsent(opt))}>Agree &amp; continue</button>
      <button type="button" className="secondary" onClick={() => setDeclined(true)}>Not now</button>
      {declined && <p className="notice info">Spliter can't create or open an account without your agreement. You can still read the <Link to="/privacy">Privacy policy</Link>, and close this page.</p>}
    </section>
  );
}
