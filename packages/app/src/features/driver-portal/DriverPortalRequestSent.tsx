import { useEffect, useState } from 'react';
import { ParticipantCard, Button } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';

const RESEND_SECONDS = 60;

export function DriverPortalRequestSent({
  locale,
  email,
  working,
  resend,
  otherAddress,
}: {
  locale: 'de' | 'en';
  email: string;
  working: boolean;
  resend: () => void;
  otherAddress: () => void;
}) {
  const t = portalTranslations[locale];
  const [remaining, setRemaining] = useState(RESEND_SECONDS);
  const counting = remaining > 0;
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(
      () => setRemaining((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [counting]);
  const time = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  return (
    <ParticipantCard title={t.sent}>
      <div className="driver-portal-sent">
        <p role="status">{t.sentTo.replace('{email}', () => email)}</p>
        <p>
          {t.sentSpam}{' '}
          <Button variant="text" onClick={otherAddress}>
            {t.otherAddress}
          </Button>
        </p>
        <Button
          variant="secondary"
          disabled={working || remaining > 0}
          onClick={() => {
            resend();
            setRemaining(RESEND_SECONDS);
          }}
        >
          {remaining > 0 ? t.resendIn.replace('{time}', time) : t.resend}
        </Button>
      </div>
    </ParticipantCard>
  );
}
