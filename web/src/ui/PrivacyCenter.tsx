import { useState } from 'react';
import type { SpliterClient } from '../api/spliterClient.ts';
import { OPTIONAL_CONSENTS, POLICY_VERSION, clearBrowserData, loadConsent, loadConsentHistory, saveConsent, syncConsent } from '../consent.ts';
import { Link } from '../router.tsx';
import { Notice, errMsg } from './common.tsx';

export function PrivacyCenterPage({ client }: { client: SpliterClient }) {
  const [rec, setRec] = useState(loadConsent);
  const [history, setHistory] = useState(loadConsentHistory);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (key: string, on: boolean) => {
    const next = saveConsent({ ...(rec?.optional ?? {}), [key]: on });
    setRec(next); setHistory(loadConsentHistory());
    void syncConsent(client as unknown as { call(a: string, p: object): Promise<unknown> }, next);
  };

  const download = async () => {
    setBusy(true); setError(null);
    try {
      const data = await (client as unknown as { call(a: string, p: object): Promise<unknown> }).call('exportMyData', {});
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'spliter-my-data.json'; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <h1>Privacy center</h1>
      {error && <Notice kind="error">{error}</Notice>}

      <section className="card">
        <h2>Your choices</h2>
        <p className="muted small">Policy version {POLICY_VERSION}{rec && ` · agreed ${new Date(rec.acceptedAt).toLocaleDateString()}`}</p>
        {OPTIONAL_CONSENTS.map(o => (
          <label key={o.key} className="row">
            <input type="checkbox" checked={!!rec?.optional[o.key]} onChange={e => toggle(o.key, e.target.checked)} />
            <span><strong>{o.title}.</strong> {o.text}</span>
          </label>
        ))}
      </section>

      <section className="card">
        <h2>What is stored where</h2>
        <table>
          <thead><tr><th>Data</th><th>Where</th></tr></thead>
          <tbody>
            <tr><td>Account, groups, expenses, payments</td><td>Your group's Google Sheet</td></tr>
            <tr><td>Session, copy of your groups, theme, consent</td><td>This browser only</td></tr>
            <tr><td>Password</td><td>Never stored; only a salted hash proof is sent</td></tr>
            <tr><td>Pasted messages and screenshots</td><td>Read in this browser, never uploaded</td></tr>
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Consent history</h2>
        {history.length === 0 ? <p className="muted small">Nothing recorded yet.</p> : (
          <ul className="plain">
            {history.map((h, i) => <li key={i} className="small">{new Date(h.acceptedAt).toLocaleString()} · policy {h.policyVersion} · optional: {Object.entries(h.optional).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'}</li>)}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Your data</h2>
        <button type="button" className="secondary" disabled={busy} onClick={download}>Download my data</button>
        <button type="button" className="secondary" onClick={() => { if (confirm("Clear this browser's data and sign out?")) { clearBrowserData(); location.assign('/'); } }}>Clear this browser's data</button>
        <p className="small"><Link to="/account">Delete my account (Account page)</Link> · <Link to="/privacy">Privacy policy</Link> · <Link to="/delete-account">Delete-account help</Link></p>
      </section>
    </>
  );
}
