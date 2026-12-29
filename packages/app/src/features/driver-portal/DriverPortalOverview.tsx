import {
  ParticipantCard,
  ParticipantHeading,
  ParticipantLinks,
  RegistrationButton,
  Stack,
} from '@nennbox/ui';
import type { View } from './driverPortalTypes.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import { formatMoney } from '../../format.js';
import { isHealthField } from './portalChangeFields.js';

/** Every task comes from this driver's scoped projection; dates and approval are never guessed. */
export function DriverPortalOverview({
  view,
  missing,
}: {
  view: View;
  missing: number;
}) {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const t = portalTranslations[locale];
  const first = view.entries[0];
  const firstName =
    typeof first?.values?.firstName === 'string'
      ? first.values.firstName
      : first?.driverName.split(' ')[0];
  const active = view.eventStatus !== 'archived';
  const outstanding = view.entries.flatMap((entry) =>
    ['withdrawn', 'rejected'].includes(entry.statusCategory) || !active
      ? []
      : entry.documents
          .filter(
            (doc) =>
              doc.required && ['missing', 'rejected'].includes(doc.status),
          )
          .map((doc) => ({ entry, doc })),
  );
  const balance = view.payment
    ? Math.max(0, view.payment.totalCents - view.payment.paidCents)
    : 0;
  const requests = (view.changes ?? []).filter(
    (change) => !isHealthField(change.fieldKey) || view.healthConsent === true,
  );
  const pending = requests.filter(
    (change) => change.status === 'pending',
  ).length;
  const next = outstanding[0];
  const entryLinks = [
    {
      label: de ? 'Angaben ändern' : 'Change details',
      description: de
        ? 'Persönliche Daten und Fahrzeug'
        : 'Personal details and vehicle',
      href: '#portal-entry',
      icon: '✎',
    },
    {
      label: de ? 'Meine Änderungsanträge' : 'My change requests',
      description: pending
        ? pending + ' ' + t.pending
        : de
          ? 'Status und Entscheidungen ansehen'
          : 'View status and decisions',
      href: '#portal-requests',
      icon: '↻',
    },
  ];
  const preparation = [
    {
      label: t.documents,
      description: missing
        ? missing + ' ' + (de ? 'Unterlagen fehlen' : 'documents missing')
        : t.documentsCurrent,
      href: '#portal-documents',
      icon: '↑',
    },
    ...(view.payment
      ? [
          {
            label: de ? 'Zahlungen & Belege' : 'Payments & receipts',
            description: balance
              ? formatMoney(balance, view.payment.currency) + ' ' + t.due
              : view.payment.totalCents > 0 && view.payment.status === 'paid'
                ? de
                  ? 'Bezahlt'
                  : 'Paid'
                : de
                  ? 'Keine Zahlung fällig'
                  : 'No payment due',
            href: '#portal-payment',
            icon: '€',
          },
        ]
      : []),
    {
      label: de ? 'Nennbüro kontaktieren' : 'Contact the entry office',
      description: de
        ? 'Eine Frage zu deiner Teilnahme?'
        : 'A question about your participation?',
      href: '#portal-messages',
      icon: '✉',
    },
  ];
  return (
    <Stack gap={6}>
      <ParticipantHeading
        eyebrow={
          view.eventName +
          ' · ' +
          new Intl.DateTimeFormat(locale, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          }).format(new Date(view.startsOn + 'T00:00:00Z'))
        }
        title={(de ? 'Hallo' : 'Hello') + (firstName ? ' ' + firstName : '')}
        description={
          de
            ? 'Schön, dass du dabei bist. Hier ist alles für deinen Start.'
            : 'Good to have you with us. Everything for your start is here.'
        }
        aside={
          first?.startNumber ? (
            <>
              <strong>{first.startNumber}</strong>
              <small>{t.number}</small>
            </>
          ) : undefined
        }
      />
      <ParticipantCard
        emphasis
        eyebrow={de ? 'Dein nächster Schritt' : 'Your next step'}
        title={next ? next.doc.name : active && balance > 0 ? t.due : t.allSet}
        action={
          <RegistrationButton
            onClick={() => {
              location.hash = next
                ? 'portal-documents'
                : active && balance > 0
                  ? 'portal-payment'
                  : 'portal-entry';
            }}
          >
            {next
              ? t.uploadLink
              : active && balance > 0
                ? t.payment
                : de
                  ? 'Meine Nennung ansehen'
                  : 'View my entry'}
          </RegistrationButton>
        }
      >
        <p>
          {next
            ? t.missingHint
            : active && balance > 0
              ? formatMoney(balance, view.payment!.currency)
              : t.waiting}
        </p>
      </ParticipantCard>
      <div className="driver-portal-overview-grid">
        <ParticipantCard title={de ? 'Meine Nennung' : 'My entry'}>
          {view.entries.map((entry) => (
            <div key={entry.id}>
              <h3>
                {entry.driverName}
                {entry.startNumber
                  ? ' · ' + t.number + ' ' + entry.startNumber
                  : ''}
              </h3>
              <p>
                {entry.vehicle} · {entry.className}
              </p>
              <p>
                {locale === 'de' && entry.statusLabelDe
                  ? entry.statusLabelDe
                  : (t.status[entry.statusCategory as keyof typeof t.status] ??
                    t.status.pending)}
              </p>
            </div>
          ))}
          <ParticipantLinks items={entryLinks} />
        </ParticipantCard>
        <ParticipantCard
          title={de ? 'Alles für deinen Start' : 'Everything for your start'}
        >
          <ParticipantLinks items={preparation} />
        </ParticipantCard>
      </div>
      <ParticipantLinks
        mobileOnly
        label={de ? 'Deine Bereiche' : 'Your sections'}
        items={[
          ...entryLinks,
          ...preparation,
          {
            label: de ? 'Einstellungen' : 'Settings',
            description: de ? 'E-Mail und Zugang' : 'Email and access',
            href: '#portal-settings',
            icon: '⚙',
          },
        ]}
      />
      {requests.length > 0 && (
        <ParticipantCard
          title={de ? 'Deine Änderungsanträge' : 'Your change requests'}
        >
          <p>
            {pending
              ? pending + ' ' + t.pending
              : de
                ? 'Die Entscheidungen des Nennbüros findest du bei deinen Anträgen.'
                : 'View the entry office decisions in your requests.'}
          </p>
          <ParticipantLinks
            items={[{ label: t.requestsLink, href: '#portal-requests' }]}
          />
        </ParticipantCard>
      )}
    </Stack>
  );
}
