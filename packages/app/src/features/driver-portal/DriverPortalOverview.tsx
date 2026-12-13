import { LegalLinks } from '../legal/PublicLegalText.js';
import type { ChangeRightKey } from '@nennbox/contracts';
import { displayChangeValue, isHealthField } from './portalChangeFields.js';
import type { View } from './driverPortalTypes.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import { formatMoney } from '../../format.js';

/** Tasks are derived from the scoped projection, never from guessed deadlines. */
export function DriverPortalOverview({
  view,
  missing,
}: {
  view: View;
  missing: number;
}) {
  const { locale, t: detail } = usePortalLocale();
  const t = portalTranslations[locale];
  const balance = view.payment
    ? Math.max(0, view.payment.totalCents - view.payment.paidCents)
    : 0;
  const outstanding = view.entries.flatMap((entry) =>
    ['withdrawn', 'rejected'].includes(entry.statusCategory) ||
    view.eventStatus === 'archived'
      ? []
      : entry.documents
          .filter(
            (doc) =>
              doc.required && ['missing', 'rejected'].includes(doc.status),
          )
          .map((doc) => ({ entry, doc })),
  );
  return (
    <section id="portal-overview" aria-labelledby="portal-overview-title">
      <nav className="driver-portal-nav" aria-label={t.overview}>
        <a href="#portal-overview">{t.overview}</a>
        <a href="#portal-tasks">{t.tasks}</a>
        <a href="#portal-starts">{t.starts}</a>
        <a href="#portal-data">{t.data}</a>
        {view.payment && <a href="#portal-payment">{t.payment}</a>}
        <a href="#portal-messages">{t.messages}</a>
      </nav>
      <section
        className="driver-portal-panel driver-portal-task-summary"
        id="portal-tasks"
      >
        <p className="driver-portal-eyebrow">{t.overview}</p>
        <h2 id="portal-overview-title">
          {missing || balance > 0 ? t.attention : t.allSet}
        </h2>
        <p>{t.waiting}</p>
        <ul className="driver-portal-task-list">
          {outstanding.map(({ entry, doc }) => (
            <li key={`${entry.id}-${doc.key}`}>
              <div>
                <strong>{doc.name}</strong>
                <p>
                  {entry.vehicle} · {entry.className}
                </p>
                {doc.rejectionReason && <p>{doc.rejectionReason}</p>}
              </div>
              <a href={`#entry-${entry.id}`}>{t.uploadLink}</a>
            </li>
          ))}
          {balance > 0 && view.payment && (
            <li>
              <div>
                <strong>{t.due}</strong>
                <p>{formatMoney(balance, view.payment.currency)}</p>
              </div>
              <a href="#portal-payment">{t.payment} →</a>
            </li>
          )}
        </ul>
      </section>
      <section className="driver-portal-panel" id="portal-starts">
        <h2>{t.starts}</h2>
        <ul className="driver-portal-task-list">
          {view.entries.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>
                  {entry.startNumber
                    ? `${t.number} ${entry.startNumber} · `
                    : ''}
                  {entry.vehicle}
                </strong>
                <p>
                  {entry.className} ·{' '}
                  {entry.statusLabelDe && locale === 'de'
                    ? entry.statusLabelDe
                    : (t.status[
                        entry.statusCategory as keyof typeof t.status
                      ] ?? entry.statusCategory)}
                </p>
              </div>
              <a href={`#entry-${entry.id}`}>{entry.driverName} →</a>
            </li>
          ))}
        </ul>
      </section>
      <section className="driver-portal-panel" id="portal-data">
        <h2>{t.data}</h2>
        <h3>{t.privacy}</h3>
        <p>{t.privacyHint}</p>
        <LegalLinks locale={locale} />
        <ul>
          {view.entries.map((entry) => (
            <li key={entry.id}>
              <a href={`#entry-${entry.id}`}>
                {entry.driverName} · {entry.vehicle}
              </a>
              <details>
                <summary>{t.data}</summary>
                <dl>
                  {Object.entries(entry.values ?? {})
                    .filter(
                      ([key]) =>
                        !isHealthField(key as ChangeRightKey) ||
                        view.healthConsent === true,
                    )
                    .map(([key, value]) => (
                      <div key={key}>
                        <dt>{detail.fieldLabels[key as ChangeRightKey]}</dt>
                        <dd>{displayChangeValue(value)}</dd>
                      </div>
                    ))}
                </dl>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <section className="driver-portal-panel">
        <h2>{t.waiver}</h2>
        <p>{t.waiverHint}</p>
      </section>
    </section>
  );
}
