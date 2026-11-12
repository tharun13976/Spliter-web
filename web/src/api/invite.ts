/** Invite parsing and building (same as InviteText.kt). Verified against docs/test-vectors/invites.json. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const URL_RE = /https:\/\/script\.google\.com\/[^\s"'<>)\]]*?\/exec/;
const URL_FULL = /^https:\/\/script\.google\.com\/[^\s"'<>)\]]*?\/exec$/;
/** spliter://join?u=…&c=…  or  https://<web app host>/join?u=…&c=… */
const LINK_RE = /(?:spliter:\/\/join|https:\/\/[^\s/"'<>]+\/join)\?[^\s"'<>]+/i;
const LABELLED = new RegExp(`\\bcode\\b[^A-Za-z0-9]{0,6}([${ALPHABET}]{6})\\b`, 'i');
const BARE = new RegExp(`\\b([${ALPHABET}]{6})\\b`);
const BARE_FULL = new RegExp(`^([${ALPHABET}]{6})$`);

export interface Invite { url: string | null; code: string | null }

export function parseInvite(text: string): Invite | null {
  const t = text.trim();
  if (!t) return null;
  let url: string | null = null, code: string | null = null;
  const link = LINK_RE.exec(t)?.[0];
  if (link) {
    for (const kv of link.slice(link.indexOf('?') + 1).split('&')) {
      const i = kv.indexOf('=');
      const k = i < 0 ? kv : kv.slice(0, i);
      let v = '';
      try { v = decodeURIComponent(i < 0 ? '' : kv.slice(i + 1)); } catch { v = ''; }
      if (k === 'u' && URL_FULL.test(v)) url = v;
      if (k === 'c' && v.toUpperCase().length === 6) code = v.toUpperCase();
    }
  }
  if (url === null) url = URL_RE.exec(t.replace(LINK_RE, ''))?.[0] ?? null;
  if (code === null) {
    code = LABELLED.exec(t)?.[1]?.toUpperCase()
      ?? (url === null ? BARE_FULL.exec(t.toUpperCase())?.[1] ?? null
        : t.split(/\r?\n/).map(l => l.trim().toUpperCase()).find(l => BARE_FULL.test(l)) ?? null);
  }
  return url === null && code === null ? null : { url, code };
}

export const webInviteLink = (host: string, url: string, code: string) =>
  `https://${host}/join?u=${encodeURIComponent(url)}&c=${code}`;

/** Two plain lines: the Web App URL, then the code. */
export const plainInvite = (url: string, code: string) => `${url}\n${code}`;
