import type { FormEvent } from 'react';
import { PreviewBadge } from '../signin/PreviewMail.js';
import { Button, Field, ParticipantCard } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';

export function DriverPortalAccessForm({
  locale,
  email,
  setEmail,
  working,
  request,
}: {
  locale: 'de' | 'en';
  email: string;
  setEmail: (email: string) => void;
  working: boolean;
  request: (event: FormEvent) => Promise<void>;
}) {
  const t = portalTranslations[locale];
  return (
    <ParticipantCard>
      <section className="driver-portal-access">
        <PreviewBadge />
        <h2>{t.requestTitle}</h2>
        <p>{t.requestHint}</p>
        <form onSubmit={(event) => void request(event)}>
          <Field
            label={t.email}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Button type="submit" disabled={working}>
            {t.send}
          </Button>
        </form>
      </section>
    </ParticipantCard>
  );
}
