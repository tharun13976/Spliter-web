import { useState } from 'react';
import { DEFAULT_OPTIONAL_CONSENT, type ConsentOptional } from '@/core/consent';

/**
 * Required + optional consent, shown before any account/group/personal data is created
 * (AGENT_BUILD_SPEC.md §6.1). Web never shows the SMS / Android notification-capture choices; the
 * three optional switches here default OFF.
 */
export function ConsentFields({ onChange }: { onChange: (required: boolean, optional: ConsentOptional) => void }) {
  const [required, setRequired] = useState(false);
  const [optional, setOptional] = useState<ConsentOptional>(DEFAULT_OPTIONAL_CONSENT);

  function setRequiredAndEmit(value: boolean) {
    setRequired(value);
    onChange(value, optional);
  }
  function setOptionalAndEmit(next: ConsentOptional) {
    setOptional(next);
    onChange(required, next);
  }

  return (
    <fieldset>
      <legend>Before you continue</legend>
      <label>
        <input
          type="checkbox"
          checked={required}
          onChange={(e) => setRequiredAndEmit(e.target.checked)}
        />
        I'm 16 or older, and I accept the Terms and Privacy Policy. I understand my data lives in a
        Google Sheet controlled by its owner and visible to permitted group members.
      </label>
      <label>
        <input
          type="checkbox"
          checked={optional.billReminders}
          onChange={(e) => setOptionalAndEmit({ ...optional, billReminders: e.target.checked })}
        />
        Bill reminder and calendar guidance
      </label>
      <label>
        <input
          type="checkbox"
          checked={optional.screenshotScan}
          onChange={(e) => setOptionalAndEmit({ ...optional, screenshotScan: e.target.checked })}
        />
        Scan payment screenshots in my browser to fill the amount
      </label>
      <label>
        <input
          type="checkbox"
          checked={optional.invitationNotices}
          onChange={(e) => setOptionalAndEmit({ ...optional, invitationNotices: e.target.checked })}
        />
        Notify me about invitations while the app is open
      </label>
    </fieldset>
  );
}
