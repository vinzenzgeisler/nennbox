import type {
  JournalKind,
  LedgerMethod,
  Receivable,
  RefundQueueStatus,
} from '@nennbox/contracts';
import { formatDay } from '../../format.js';

export const methodLabel: Record<LedgerMethod, string> = {
  manual: 'Überweisung',
  transfer: 'Überweisung',
  online: 'Online',
  cash: 'Bar vor Ort',
  card: 'Karte vor Ort',
};
export const groupMethodLabel: Record<string, string> = {
  transfer: 'Überweisung',
  online: 'Online',
  cash: 'Bar vor Ort',
  card: 'Karte vor Ort',
};
export const kindLabel: Record<JournalKind, string> = {
  payment: 'Zahlung',
  refund: 'Erstattung',
  correction: 'Korrektur',
};
export const refundStatusLabel: Record<RefundQueueStatus, string> = {
  planned: 'Geplant',
  executing: 'In Ausführung',
  failed: 'Fehlgeschlagen',
  done: 'Erledigt',
};
export const triggerLabel = {
  withdrawn: 'Rücktritt oder Absage',
  rejected: 'Ablehnung',
  late_payment: 'Späte Zahlung',
} as const;
export const statusLabel: Record<Receivable['status'], string> = {
  open: 'Offen',
  partially_paid: 'Teilweise bezahlt',
  paid: 'Bezahlt',
  cancelled: 'Storniert',
};

/** "12,50" or "12.5" as cents; anything else is not an amount. */
export function parseAmount(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return cents > 0 && Number.isSafeInteger(cents) ? cents : null;
}

export function dueText(receivable: Receivable): string {
  if (receivable.status === 'paid' || receivable.status === 'cancelled')
    return '–';
  if (!receivable.dueAt) return 'Noch offen: Zulassung';
  const day = formatDay(receivable.dueAt);
  return receivable.overdueDays && receivable.overdueDays > 0
    ? `${day} (seit ${receivable.overdueDays} Tg. überfällig)`
    : day;
}
export const payerLabel = (receivable: Receivable): string =>
  receivable.payer.name || receivable.payer.email || '–';
export const entryLabel = (receivable: Receivable): string =>
  receivable.entries
    .map((entry) =>
      [entry.startNumber, entry.driverName].filter(Boolean).join(' '),
    )
    .join(', ') || '–';
export const todayIso = () => new Date().toISOString().slice(0, 10);

/** Short second line for phone rows: "3 Tg. überfällig", "fällig 12.12.2026", "bezahlt". */
export function dueShort(receivable: Receivable): string {
  if (receivable.status === 'paid') return 'bezahlt';
  if (receivable.status === 'cancelled') return 'storniert';
  if (!receivable.dueAt) return 'Zulassung offen';
  return receivable.overdueDays && receivable.overdueDays > 0
    ? `${receivable.overdueDays} Tage überfällig`
    : `fällig ${formatDay(receivable.dueAt)}`;
}
export function receivableTone(
  receivable: Receivable,
): 'offen' | 'vor' | 'zu' | 'neg' | 'ab' {
  if (receivable.status === 'paid') return 'zu';
  if (receivable.status === 'cancelled') return 'ab';
  if (receivable.overdueDays && receivable.overdueDays > 0) return 'neg';
  return receivable.status === 'partially_paid' ? 'vor' : 'offen';
}
