import type { PaymentOverview } from '@nennbox/contracts';
import { AppButton, AppSection, AppValueRow } from '@nennbox/ui';
import { formatDay, formatMoney } from '../../format.js';
import { groupMethodLabel } from './paymentsModel.js';

/** Read-only payment statistics use grouped facts, not a wide table. */
export function MobilePaymentsAnalysis({
  data,
  onBack,
  hasShellHeader = false,
}: {
  data: PaymentOverview;
  onBack: () => void;
  hasShellHeader?: boolean;
}) {
  const money = (cents: number) => formatMoney(cents, data.currency);
  return (
    <div className="nb-app-stack">
      {!hasShellHeader && (
        <>
          <AppButton tone="ghost" onClick={onBack}>
            Zurück zum Zahlungsüberblick
          </AppButton>
          <h2>Auswertung</h2>
        </>
      )}
      <div className="nb-mgroup">
        <AppSection title="Nach Zahlungsart">
          {data.byMethod.length === 0 ? (
            <p>Noch keine Zahlungen eingegangen.</p>
          ) : (
            data.byMethod.map((row) => (
              <AppValueRow
                key={row.method}
                label={groupMethodLabel[row.method]}
              >
                {row.count} {row.count === 1 ? 'Zahlung' : 'Zahlungen'} ·{' '}
                {money(row.cents)}
              </AppValueRow>
            ))
          )}
        </AppSection>
      </div>
      <div className="nb-mgroup">
        <AppSection title="Zahlungseingang pro Tag">
          {data.inflow.length === 0 ? (
            <p>Noch keine Zahlungen eingegangen.</p>
          ) : (
            data.inflow.map((day) => (
              <AppValueRow key={day.date} label={formatDay(day.date)}>
                {money(day.cents)}
              </AppValueRow>
            ))
          )}
        </AppSection>
      </div>
    </div>
  );
}
