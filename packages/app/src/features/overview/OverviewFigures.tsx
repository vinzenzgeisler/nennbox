import type { EventOverview } from '@nennbox/contracts';
import {
  AppButton,
  AppSection,
  AppValueRow,
  Checklist,
  Metric,
  MetricGrid,
  MiniBars,
} from '@nennbox/ui';
import { formatDay, formatMoney } from '../../format.js';
import {
  readinessRows,
  setupLabels,
  share,
  totalCapacity,
  totalEntries,
  trendSummary,
  type EntryFilters,
} from './overviewModel.js';
import { OverviewUnverified } from './OverviewUnverified.js';
import './overview.css';

type Props = {
  overview: EventOverview;
  eventId: string;
  onOpenEntries: (filters: EntryFilters) => void;
  onOpenSettings?: (() => void) | undefined;
};

/** The key figures that matter in the event's current phase; nothing else is shown. */
export function OverviewFigures(props: Props) {
  switch (props.overview.phase.key) {
    case 'preparation':
      return props.overview.setup ? <SetupFigures {...props} /> : null;
    case 'registration-open':
      return <RegistrationFigures {...props} />;
    case 'registration-closed':
    case 'event':
      return <ReadinessFigures {...props} />;
    case 'completion':
    case 'archived':
      return <ClosingFigures {...props} />;
    default: {
      const exhaustive: never = props.overview.phase.key;
      return exhaustive;
    }
  }
}

function SetupFigures({ overview, onOpenSettings }: Props) {
  const items = (overview.setup ?? []).map((item) => ({
    key: item.key,
    label: setupLabels[item.key],
    done: item.done,
  }));
  const done = items.filter((item) => item.done).length;
  return (
    <AppSection
      title="Einrichtung"
      description="Das gehört zur Vorbereitung, bevor du die Nennung öffnest."
    >
      <Checklist
        label="Einrichtung der Veranstaltung"
        items={items}
        doneText="erledigt"
        openText="offen"
        progressText={`${done} von ${items.length} erledigt`}
      />
      {onOpenSettings && (
        <AppButton onClick={onOpenSettings}>
          Veranstaltung in den Einstellungen vorbereiten
        </AppButton>
      )}
    </AppSection>
  );
}

function RegistrationFigures(props: Props) {
  const { overview, onOpenEntries } = props;
  const { money, openPayments, documents } = overview;
  const total = totalEntries(overview.statuses);
  const capacity = totalCapacity(overview.classes);
  const complete = share(documents.complete, documents.total);
  return (
    <AppSection title="Wie läuft es?">
      <MetricGrid label="Kennzahlen der Nennung">
        <Metric
          label="Nennungen"
          value={
            <AppButton
              tone="ghost"
              aria-label="Alle Nennungen öffnen"
              onClick={() => onOpenEntries({})}
            >
              {total}
            </AppButton>
          }
          detail={
            capacity === null
              ? 'Plätze ohne Gesamtlimit'
              : `von ${capacity} Plätzen`
          }
        />
        <Metric
          label="Eingegangen"
          value={formatMoney(money.receivedCents, money.currency)}
          detail={`von ${formatMoney(money.invoicedCents, money.currency)} fakturiert`}
        />
        <Metric
          label="Offene Zahlungen"
          value={
            <AppButton
              tone="ghost"
              aria-label="Nennungen mit offenen Zahlungen öffnen"
              onClick={() => onOpenEntries({ paymentStatus: 'outstanding' })}
            >
              {formatMoney(money.openCents, money.currency)}
            </AppButton>
          }
          detail={`${openPayments.count} ${openPayments.count === 1 ? 'Rechnung' : 'Rechnungen'}`}
          tone={openPayments.count > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Unterlagen vollständig"
          value={
            <AppButton
              tone="ghost"
              aria-label="Nennungen mit fehlenden Unterlagen öffnen"
              onClick={() => onOpenEntries({ missingDocuments: 'true' })}
            >
              {complete === null ? '–' : `${complete} %`}
            </AppButton>
          }
          detail={`${documents.complete} von ${documents.total} Nennungen`}
          tone={complete !== null && complete < 100 ? 'attention' : 'default'}
        />
      </MetricGrid>
      <MiniBars
        label="Nennungseingang"
        summary={trendSummary(overview.registrationTrend)}
        days={overview.registrationTrend.map((day) => ({
          label: formatDay(day.date),
          value: day.count,
        }))}
      />
      <OverviewUnverified
        eventId={props.eventId}
        warnings={overview.warnings}
        onOpenEntries={onOpenEntries}
      />
    </AppSection>
  );
}

function ReadinessFigures(props: Props) {
  const { overview, onOpenEntries } = props;
  return (
    <AppSection
      title="Startbereitschaft"
      description="Wie viele der zugelassenen Nennungen sind startklar?"
    >
      <div className="nb-overview-readiness">
        {readinessRows(overview.readiness).map((row) => (
          <AppValueRow key={row.key} label={row.label}>
            <span className="nb-overview-readiness-value">
              {row.done} von {row.total}
              {row.filters && row.done < row.total && (
                <AppButton
                  tone="ghost"
                  aria-label={`${row.label}: Restliste öffnen`}
                  onClick={() => onOpenEntries(row.filters!)}
                >
                  Restliste
                </AppButton>
              )}
            </span>
          </AppValueRow>
        ))}
      </div>
      <OverviewUnverified
        eventId={props.eventId}
        warnings={overview.warnings}
        onOpenEntries={onOpenEntries}
      />
    </AppSection>
  );
}

function ClosingFigures({ overview, onOpenEntries, onOpenSettings }: Props) {
  const { openPayments, closing } = overview;
  const archived = overview.phase.key === 'archived';
  return (
    <AppSection
      title={archived ? 'Archiviert' : 'Abschluss'}
      description={
        archived
          ? 'Die Veranstaltung ist archiviert. Die Buchhaltung bleibt erhalten.'
          : 'Das sollte erledigt sein, bevor du die Veranstaltung abschließt.'
      }
    >
      <MetricGrid label="Kennzahlen zum Abschluss">
        <Metric
          label="Offene Posten"
          value={
            <AppButton
              tone="ghost"
              aria-label="Nennungen mit offenen Zahlungen öffnen"
              onClick={() => onOpenEntries({ paymentStatus: 'outstanding' })}
            >
              {openPayments.count}
            </AppButton>
          }
          detail={formatMoney(openPayments.amountCents, openPayments.currency)}
          tone={openPayments.count > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Erstattungen offen"
          value={closing.refundsOpenCount}
          detail="Aufträge, die noch Arbeit brauchen"
          tone={closing.refundsOpenCount > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Löschfrist"
          value={formatDay(closing.participantDeleteOn)}
          detail="Teilnehmerdaten werden dann gelöscht"
        />
      </MetricGrid>
      {!archived && onOpenSettings && (
        <AppButton onClick={onOpenSettings}>
          Veranstaltung abschließen oder archivieren
        </AppButton>
      )}
    </AppSection>
  );
}
