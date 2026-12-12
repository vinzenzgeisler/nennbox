import { MobileRow } from '@nennbox/ui';
import type { CashSession } from './cashApi.js';
import { formatDay, formatMoney } from '../../format.js';

export function MobileCashSessions({
  sessions,
  currency,
  listLabel,
  openLabel,
  busy = false,
  onOpen,
}: {
  sessions: CashSession[];
  currency: string;
  /** Name of the list and spoken name of a row: the same as the desktop buttons have. */
  listLabel: string;
  openLabel: (session: CashSession) => string;
  busy?: boolean;
  onOpen: (session: CashSession) => void;
}) {
  return (
    <ul className="nb-mrows nb-mgroup nb-pay-group" aria-label={listLabel}>
      {sessions.map((session) => (
        <MobileRow
          key={session.id}
          title={session.label}
          openLabel={openLabel(session)}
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
