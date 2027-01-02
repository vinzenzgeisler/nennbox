import { useCallback } from 'react';
import { MobileRow } from '@nennbox/ui';
import { paymentsApi } from '../payments/paymentsApi.js';
import { loadTickets } from '../tickets/ticketsApi.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { RemoteError } from '../remote/RemoteNotice.js';
import { formatMoney } from '../../format.js';

export type FollowupsState = ReturnType<typeof useOverviewFollowups>;

/** Loaded next to the workbasket, so both appear together instead of one pushing the other. */
export function useOverviewFollowups(eventId: string, enabled: boolean) {
  const payments = useSessionPermission('payment:read');
  const tickets = useSessionPermission('ticket:read');
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!enabled) return { money: null, inbox: [] };
      const [money, inbox] = await Promise.all([
        payments ? paymentsApi.overview(eventId, signal) : null,
        tickets ? loadTickets(false, { eventId, status: 'open' }, signal) : [],
      ]);
      return { money, inbox };
    },
    [eventId, payments, tickets, enabled],
  );
  return useRemoteResource(load);
}

export function OverviewFollowups({
  followups: { state, reload },
  onOpenPayments,
  onOpenTickets,
}: {
  followups: FollowupsState;
  onOpenPayments?: (() => void) | undefined;
  onOpenTickets?: (() => void) | undefined;
}) {
  if (state.status === 'loading') return null;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Die Aufgaben"
        kind={state.kind}
        onRetry={reload}
      />
    );
  const { money, inbox } = state.data;
  const overdue = money?.totals.overdueCount ?? 0;
  if (!overdue && !inbox.length) return null;
  return (
    <ul className="nb-mgroup" aria-label="Weitere Aufgaben">
      {overdue > 0 && onOpenPayments && (
        <MobileRow
          title={`${overdue} ${overdue === 1 ? 'Zahlung' : 'Zahlungen'} überfällig`}
          detail={`${formatMoney(money!.totals.overdueCents, money!.currency)} offen`}
          onOpen={onOpenPayments}
        />
      )}
      {inbox.length > 0 && onOpenTickets && (
        <MobileRow
          title={`${inbox.length} ${inbox.length === 1 ? 'Ticket offen' : 'Tickets offen'}`}
          detail={
            inbox.some((ticket) => ticket.unreadCount)
              ? `${inbox.filter((ticket) => ticket.unreadCount).length} mit neuer Nachricht`
              : undefined
          }
          onOpen={onOpenTickets}
        />
      )}
    </ul>
  );
}
