import type { BankBucket, BankLine } from './bankApi.js';

export const bucketLabel: Record<BankBucket, string> = {
  certain: 'Sicher',
  check: 'Prüfen',
  none: 'Nicht zuordenbar',
  booked: 'Gebucht',
  reversed: 'Storniert',
  ignored: 'Ignoriert',
};

export const bucketHelp: Record<BankBucket, string> = {
  certain:
    'Zahlungsreferenz und Betrag stimmen. Gebucht wird erst, wenn du bestätigst.',
  check:
    'Teilzahlung oder Treffer über den Namen. Bitte prüfe den Vorschlag, bevor du bestätigst.',
  none: 'Diese Eingänge passen zu keiner offenen Rechnung. Ordne sie von Hand zu oder ignoriere sie.',
  booked: 'Als Zahlung ins Kassenbuch gebucht.',
  reversed:
    'Die Zahlung zu diesen Eingängen wurde im Zahlungsbereich storniert. Öffne den Eingang wieder, um ihn neu zuzuordnen.',
  ignored: 'Bewusst nicht gebucht, zum Beispiel Spenden oder fremde Zahlungen.',
};

export const reasonLabel: Record<
  NonNullable<BankLine['proposal']>['reason'],
  string
> = {
  reference_amount: 'Zahlungsreferenz im Verwendungszweck, Betrag stimmt.',
  reference_partial:
    'Zahlungsreferenz stimmt, der Betrag ist niedriger als offen (Teilzahlung).',
  reference_overpayment:
    'Zahlungsreferenz stimmt, der Betrag übersteigt den offenen Betrag. So nicht buchbar.',
  name_amount: 'Name des Zahlers und offener Betrag stimmen überein.',
  already_paid: 'Die Rechnung ist bereits bezahlt (mögliche Doppelzahlung).',
  cancelled: 'Die Rechnung ist storniert.',
  currency: 'Die Währung weicht von der Rechnung ab.',
  ambiguous: 'Mehrere Rechnungen passen. Bitte von Hand zuordnen.',
  no_match: 'Keine passende offene Rechnung gefunden.',
};

/** Why a line cannot be booked as proposed, or null when the proposal can be confirmed. */
export const unbookableNote = (line: BankLine): string | null =>
  line.proposal && line.proposal.invoiceId && !line.proposal.bookable
    ? reasonLabel[line.proposal.reason]
    : null;

export const payerText = (line: BankLine): string =>
  line.payerName || line.payerIban || 'Unbekannter Zahler';
