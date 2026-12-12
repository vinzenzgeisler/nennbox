import {
  AppView,
  AppStatusPill,
  Metric,
  MetricGrid,
  MobileRow,
  MobileGlyph,
} from '@nennbox/ui';
import type { PaymentOverview } from '@nennbox/contracts';
import { useAnalysisNavigation } from '../overview/useAnalysisNavigation.js';
import { MobilePaymentsAnalysis } from './MobilePaymentsAnalysis.js';
import { formatMoney } from '../../format.js';

export type OverviewTarget = 'receivables' | 'refunds' | 'bank' | 'journal';

/** The compact overview is a set of figures and destinations, not dashboard prose. */
export function MobilePaymentsOverview({
  data,
  canBook,
  onOpen,
}: {
  data: PaymentOverview;
  canBook: boolean;
  onOpen: (section: OverviewTarget, filter?: 'overdue') => void;
}) {
  const analysis = useAnalysisNavigation(
    'paymentAnalysis',
    new URLSearchParams(window.location.search).get('eventId') ?? '',
  );
  if (analysis.open)
    return (
      <AppView className="nb-pay-mobile-overview">
        <MobilePaymentsAnalysis
          data={data}
          onBack={analysis.back}
          hasShellHeader={analysis.hasShellHeader}
        />
      </AppView>
    );
  const { totals, attention } = data;
  const money = (cents: number) => formatMoney(cents, data.currency);
  return (
    <AppView className="nb-pay-mobile-overview">
      <section className="nb-pay-hero" aria-label="Überfällig">
        <div>
          <span>Überfällig</span>
          <AppStatusPill status={totals.overdueCount ? 'neg' : 'zu'}>
            {totals.overdueCount} Rechnungen
          </AppStatusPill>
        </div>
        <strong>{money(totals.overdueCents)}</strong>
      </section>
      <MetricGrid label="Kennzahlen der Zahlungen">
        <Metric label="Soll · fakturiert" value={money(totals.invoicedCents)} />
        <Metric label="Ist · eingegangen" value={money(totals.receivedCents)} />
      </MetricGrid>
      <h2 className="nb-pay-group-title">Im Blick</h2>
      <ul
        className="nb-mrows nb-mgroup nb-pay-group"
        aria-label="Zahlungsbereiche"
      >
        {totals.overdueCount > 0 && (
          <MobileRow
            title="Überfällige Posten"
            detail={`${totals.overdueCount} Rechnungen`}
            value={money(totals.overdueCents)}
            onOpen={() => onOpen('receivables', 'overdue')}
          />
        )}
        <MobileRow
          title="Offene Posten"
          detail={`${totals.openCount} Rechnungen`}
          value={money(totals.openCents)}
          onOpen={() => onOpen('receivables')}
        />
        <MobileRow
          title="Erstattungen"
          detail={`${totals.refundsOpenCount} offene Aufträge`}
          value={money(totals.refundsOpenCents)}
          onOpen={() => onOpen('refunds')}
        />
        <MobileRow
          title="Buchungen"
          detail="Zahlungseingänge und Korrekturen"
          onOpen={() => onOpen('journal')}
        />
        {canBook && attention.unassignedBankLines > 0 && (
          <MobileRow
            title="Kontoauszug"
            detail={`${attention.unassignedBankLines} Eingänge zuordnen`}
            onOpen={() => onOpen('bank')}
          />
        )}
        <MobileRow
          title="Auswertung"
          detail="Nach Zahlungsart und Eingang pro Tag"
          value={<MobileGlyph name="chevron" className="nb-mrow-chevron" />}
          onOpen={analysis.show}
        />
      </ul>
      {(attention.failedRefunds > 0 ||
        attention.expiredCheckouts > 0 ||
        attention.pendingCheckouts > 0) && (
        <>
          <h2 className="nb-pay-group-title">Zu prüfen</h2>
          <ul
            className="nb-mrows nb-mgroup nb-pay-group"
            aria-label="Zahlungen prüfen"
          >
            {attention.failedRefunds > 0 && (
              <MobileRow
                title="Erstattungen fehlgeschlagen"
                detail={`${attention.failedRefunds} Aufträge`}
                onOpen={() => onOpen('refunds')}
              />
            )}
            {attention.expiredCheckouts > 0 && (
              <MobileRow
                title="Online-Zahlungen abgelaufen"
                detail={`${attention.expiredCheckouts} Rechnungen`}
                onOpen={() => onOpen('receivables')}
              />
            )}
            {attention.pendingCheckouts > 0 && (
              <MobileRow
                title="Online-Zahlungen laufen"
                detail={`${attention.pendingCheckouts} Rechnungen`}
                onOpen={() => onOpen('receivables')}
              />
            )}
          </ul>
        </>
      )}
    </AppView>
  );
}
