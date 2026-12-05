import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

/** Lets a sheet owner copy or download the Apps Script backend (`Code.gs`) to deploy it. Loaded lazily. */
export default function BackendScriptPage() {
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { import('../../../needed/backend/Code.gs?raw').then((m) => setCode(m.default)); }, []);

  async function copy() {
    try { await navigator.clipboard.writeText(code ?? ''); setMessage('Copied'); } catch { setMessage("Couldn't copy. Use Download instead."); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([code ?? ''], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'Code.gs'; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="settings-page settings-page--flow">
      <p><Link to="/help">← Help</Link></p>
      <h1>Backend script</h1>
      <p>Spliter keeps your data in a Google Sheet you own. Create a Google Sheet, open Extensions → Apps Script, paste this script over the default code, then Deploy → New deployment → Web app (run as you, access: Anyone). Use the web app URL when you sign up.</p>
      <p>
        <button className="button button--primary" type="button" disabled={!code} onClick={copy}>Copy script</button>{' '}
        <button className="button button--quiet" type="button" disabled={!code} onClick={download}>Download Code.gs</button>
      </p>
      {message && <p role="status">{message}</p>}
    </main>
  );
}
