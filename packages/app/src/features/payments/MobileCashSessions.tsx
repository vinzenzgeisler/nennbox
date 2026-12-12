import { MobileRow } from '@nennbox/ui';
import type { CashSession } from './cashApi.js';
import { formatDay, formatMoney } from '../../format.js';

export function MobileCashSessions({
  sessions,
  currency,
  busy = false,
  onOpen,
}: {
  sessions: CashSession[];
  currency: string;
  busy?: boolean;
  onOpen: (session: CashSession) => void;
}) {
  return (
    <ul
      className="nb-mrows nb-mgroup nb-pay-group"
      aria-label="Kassensitzungen"
    >
      {sessions.map((session) => (
        <MobileRow
          key={session.id}
          title={session.label}
          detail={`${session.closedAt ? 'Abgeschlossen' : 'Offen'} · ${formatDay(session.closedAt ?? session.openedAt)}`}
          value={formatMoney(
            session.cashCents + session.cardCents - session.openingCashCents,
            currency,
          )}
          onOpen={() => {
            if (!busy) onOpen(session);
          }}
        />
      ))}
    </ul>
  );
}
