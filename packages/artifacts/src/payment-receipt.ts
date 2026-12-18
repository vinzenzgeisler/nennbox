import { readFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb } from 'pdf-lib';

export interface PaymentReceiptInput {
  readonly language?: import('@nennbox/contracts').ParticipantLocale;
  readonly kind: 'payment' | 'refund';
  /** Stable number derived from the ledger row; the same payment always gets the same number. */
  readonly receiptNumber: string;
  readonly receivedAt: Date;
  readonly amountCents: number;
  readonly currency: string;
  readonly methodLabel: string;
  readonly payerName: string;
  readonly eventName: string;
  readonly paymentReference: string;
  readonly organizationName: string;
  readonly organizationAddress: string | null;
  readonly primaryColor: string;
}

const formatAmount = (cents: number, currency: string) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(
    cents / 100,
  );
const formatDate = (value: Date) =>
  new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'long',
    timeZone: 'Europe/Berlin',
  }).format(value);

/**
 * One-page receipt (Beleg) for a booked payment or refund. It confirms the money movement and
 * is not an invoice. Fixed creation date and no random ids, so the same input gives the same file.
 */
export async function createPaymentReceiptPdf(
  input: PaymentReceiptInput,
): Promise<Uint8Array> {
  if (!/^#[0-9a-fA-F]{6}$/.test(input.primaryColor))
    throw new Error('Invalid organization brand color');
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await Promise.all([
    readFile(new URL('../fonts/DejaVuSans.ttf', import.meta.url)),
    readFile(new URL('../fonts/DejaVuSans-Bold.ttf', import.meta.url)),
  ]);
  const regular = await document.embedFont(regularBytes, { subset: true });
  const bold = await document.embedFont(boldBytes, { subset: true });
  const title = input.kind === 'payment' ? 'Zahlungsbeleg' : 'Erstattungsbeleg';
  document.setTitle(`${title} ${input.receiptNumber}`);
  document.setAuthor(input.organizationName);
  document.setCreator('NENNBOX');
  document.setProducer('NENNBOX');
  document.setCreationDate(input.receivedAt);
  document.setModificationDate(input.receivedAt);
  const page = document.addPage([595.28, 841.89]);
  const hex = input.primaryColor;
  const color = rgb(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  );
  const ink = rgb(0.12, 0.15, 0.2);
  const draw = (
    value: string,
    x: number,
    y: number,
    size = 11,
    font = regular,
  ) => page.drawText(value, { x, y, size, font, color: ink, maxWidth: 480 });
  page.drawRectangle({ x: 0, y: 775, width: 595.28, height: 66.89, color });
  page.drawText(input.organizationName, {
    x: 48,
    y: 800,
    size: 19,
    font: bold,
    color: rgb(1, 1, 1),
    maxWidth: 480,
  });
  draw(title, 48, 735, 24, bold);
  draw(`Beleg-Nr. ${input.receiptNumber}`, 48, 712, 11);
  const rows: [string, string][] = [
    [
      input.kind === 'payment' ? 'Eingang am' : 'Erstattet am',
      formatDate(input.receivedAt),
    ],
    ['Zahler', input.payerName],
    ['Veranstaltung', input.eventName],
    ['Verwendungszweck', input.paymentReference],
    ['Zahlungsart', input.methodLabel],
  ];
  let y = 660;
  for (const [label, value] of rows) {
    draw(label, 48, y, 9, bold);
    draw(value, 190, y, 11);
    y -= 28;
  }
  page.drawLine({
    start: { x: 48, y: y + 8 },
    end: { x: 547, y: y + 8 },
    thickness: 0.6,
    color,
  });
  draw(
    input.kind === 'payment' ? 'Betrag' : 'Erstatteter Betrag',
    48,
    y - 22,
    12,
    bold,
  );
  draw(
    formatAmount(Math.abs(input.amountCents), input.currency),
    190,
    y - 22,
    16,
    bold,
  );
  draw(
    input.kind === 'payment'
      ? 'Dieser Beleg bestätigt den Zahlungseingang. Er ist keine Rechnung.'
      : 'Dieser Beleg bestätigt die Rückzahlung. Er ist keine Rechnung.',
    48,
    y - 70,
    9,
  );
  if (input.organizationAddress)
    draw(input.organizationAddress.replace(/\s*\n\s*/g, ', '), 48, 45, 8);
  return document.save({ useObjectStreams: false, addDefaultPage: false });
}
