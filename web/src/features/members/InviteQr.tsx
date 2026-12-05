import { useState } from 'react';
import QRCode from 'qrcode';

/** Shows a QR for an invite link/token/code, for the admin's own convenience (the invite still works for one email only). */
export function InviteQr({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null);
  async function toggle() {
    if (src) { setSrc(null); return; }
    setSrc(await QRCode.toDataURL(value, { margin: 1, width: 220 }));
  }
  return (
    <span>
      <button type="button" className="button button--quiet button--small" onClick={toggle}>{src ? 'Hide QR' : 'Show QR'}</button>
      {src && <img src={src} width={220} height={220} alt="QR code for this invitation" />}
    </span>
  );
}
