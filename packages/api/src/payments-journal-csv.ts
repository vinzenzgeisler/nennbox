import type { JournalRow } from '@nennbox/contracts';
import { csvSafeCell } from '@nennbox/core';

const KIND = {
  payment: 'Zahlung',
  refund: 'Erstattung',
  correction: 'Korrektur',
};
const METHOD = {
  manual: 'Überweisung',
  transfer: 'Überweisung',
  online: 'Online',
  cash: 'Bar',
  card: 'Karte',
};
const day = (iso: string) =>
  new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
const money = (cents: number) =>
  `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, '0')}`;

/**
 * Buchungen als CSV für die Vereinsbuchhaltung: Semikolon, Dezimalkomma, deutsche Datumsform,
 * mit Byte-Order-Mark für Excel. Texte sind gegen Formeln gesichert, Beträge bleiben Zahlen.
 */
export function renderJournalCsv(rows: readonly JournalRow[]): string {
  const header = [
    'Datum',
    'Art',
    'Zahlungsart',
    'Betrag',
    'Währung',
    'Verwendungszweck',
    'Zahler',
    'Erfasst von',
    'Grund',
  ]
    .map(csvSafeCell)
    .join(';');
  const lines = rows.map((row) =>
    [
      csvSafeCell(day(row.occurredAt)),
      csvSafeCell(KIND[row.kind]),
      csvSafeCell(METHOD[row.method]),
      money(row.amountCents),
      csvSafeCell(row.currency),
      csvSafeCell(row.paymentReference),
      csvSafeCell(row.payerName),
      csvSafeCell(row.actor),
      csvSafeCell(row.reason),
    ].join(';'),
  );
  return `${String.fromCharCode(0xfeff)}${[header, ...lines].join('\r\n')}\r\n`;
}
