import { Fragment, type ReactNode } from 'react';
import policy from '../../../docs/privacy-policy.md?raw';
import { CONTACT_EMAIL, DEVELOPER_NAME, POLICY_DATE } from '../config.ts';
import { Link } from '../router.tsx';

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/).map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={i}>{p.slice(1, -1)}</em>;
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

/** Just enough Markdown for docs/privacy-policy.md: headings, bullets, paragraphs, bold/italic/code. Rendered as React nodes, never as HTML. */
function Markdown({ source }: { source: string }) {
  const out: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) { const items = bullets; out.push(<ul key={out.length}>{items.map((b, i) => <li key={i}>{inline(b)}</li>)}</ul>); bullets = []; }
  };
  for (const line of source.split('\n')) {
    if (line.startsWith('- ')) { bullets.push(line.slice(2)); continue; }
    flush();
    if (line.startsWith('## ')) out.push(<h2 key={out.length}>{inline(line.slice(3))}</h2>);
    else if (line.startsWith('# ')) out.push(<h1 key={out.length}>{inline(line.slice(2))}</h1>);
    else if (line.trim()) out.push(<p key={out.length}>{inline(line)}</p>);
  }
  flush();
  return <>{out}</>;
}

export function PrivacyPage() {
  const text = policy
    .replaceAll('{{POLICY_DATE}}', POLICY_DATE)
    .replaceAll('{{DEVELOPER_NAME}}', DEVELOPER_NAME)
    .replaceAll('{{CONTACT_EMAIL}}', CONTACT_EMAIL);
  return (
    <article className="card prose">
      <Markdown source={text} />
      <p><Link to="/">Back to Spliter</Link></p>
    </article>
  );
}

export function DeleteAccountPage() {
  return (
    <article className="card prose">
      <h1>Delete your Spliter account</h1>
      <h2>In the web app or the Android app</h2>
      <ol>
        <li>Sign in to Spliter.</li>
        <li>Open <strong>Account</strong> (web) or <strong>More → Account</strong> (Android).</li>
        <li>Choose <strong>Delete my account</strong> and enter your password.</li>
      </ol>
      <p>This leaves every group, ends all your sessions and removes your username, display name, password and recovery data from your group's Google Sheet. Your username becomes free again. Expenses you took part in keep your name as a member name so everyone's balances stay correct. If you are the admin of a group that still has other members, remove them first.</p>
      <h2>Can't sign in?</h2>
      <p>Use <strong>Forgot password</strong> with your recovery code, then delete the account. If you lost both, ask the owner of the Google Sheet to remove your entries, or write to {CONTACT_EMAIL} and we will help you reach the sheet owner.</p>
      <h2>Where your data is</h2>
      <p>Spliter has no servers of its own. Your data is only in the Google Sheet your group uses, and (as a cache) in your own browser or phone. <strong>Delete all my data on this phone</strong> (Android) or signing out (web) clears the local copy.</p>
      <p><Link to="/privacy">Privacy policy</Link> · <Link to="/">Back to Spliter</Link></p>
    </article>
  );
}
