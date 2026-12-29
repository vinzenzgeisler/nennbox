import { useState } from 'react';
import { AppNotice, Button, TextInput } from '@nennbox/ui';
import type { AuthLocale } from '../../auth.js';
import type { SetupCopy } from './setup-copy.js';
import { sendTestMail, type MailTestOutcome } from './setupApi.js';

/** Sends one real test mail and says in plain words why it did not arrive. */
export function MailTest({
  copy,
  locale,
  initialAddress,
  setupToken,
  actions,
}: {
  copy: SetupCopy;
  locale: AuthLocale;
  initialAddress: string;
  /** Before the first administrator exists the setup code authorizes the test. */
  setupToken?: string;
  /** Rendered under the result; receives whether the last test succeeded. */
  actions?: (sent: boolean) => React.ReactNode;
}) {
  const [to, setTo] = useState(initialAddress);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<MailTestOutcome | null>(null);

  async function send() {
    setBusy(true);
    setOutcome(null);
    setOutcome(await sendTestMail(to.trim(), locale, setupToken));
    setBusy(false);
  }

  const failure = outcome && !outcome.ok ? outcome : null;
  const message = !failure
    ? null
    : failure.code === 'too_many'
      ? copy.mailTooMany
      : failure.code === 'server_down'
        ? copy.mailServerDown
        : copy.mailFailure[failure.code];
  const detail = failure && 'detail' in failure ? failure.detail : undefined;
  return (
    <form
      className="nb-signin-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (to.trim() && !busy) void send();
      }}
    >
      <TextInput
        label={copy.mailTo}
        type="email"
        name="test-mail-to"
        autoComplete="email"
        required
        value={to}
        onChange={(event) => setTo(event.target.value)}
      />
      {outcome?.ok && (
        <AppNotice tone="success">{copy.mailSuccess(to.trim())}</AppNotice>
      )}
      {message && (
        <AppNotice tone="error">
          <div>
            <p>{message}</p>
            {detail && (
              <p className="nb-setup-detail">
                {copy.mailDetail}: <code>{detail}</code>
              </p>
            )}
          </div>
        </AppNotice>
      )}
      <Button
        type="submit"
        variant={actions && outcome?.ok ? 'secondary' : 'primary'}
        size={48}
        disabled={busy || !to.trim()}
      >
        {busy ? copy.mailSending : outcome ? copy.mailResend : copy.mailSend}
      </Button>
      {actions?.(outcome?.ok === true)}
    </form>
  );
}
