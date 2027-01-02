// Audit helper: renders one German sample per PDF generator (real generators, demo data).
import { createEntryConfirmationPdf } from '../../packages/artifacts/src/pdf.js';
import { createPaymentReceiptPdf } from '../../packages/artifacts/src/payment-receipt.js';
import { createCashReportPdf } from '../../packages/artifacts/src/cash-report.js';
import {
  createPrintDocumentsPdf,
  type PrintDocumentEntry,
} from '../../packages/artifacts/src/print-documents.js';
import { demo } from './mails.js';

export interface PdfSample {
  key: string;
  generator: string;
  bytes: Uint8Array;
}
const entry = (
  n: number,
  driver: string,
  cls: string,
  nr: string,
): PrintDocumentEntry => ({
  entryId: 'e' + n,
  adminUrl: 'https://nennung.msc-bergland.example/admin/entries/e' + n,
  driverName: driver,
  codriverName: n === 1 ? 'Lena Hagedorn' : null,
  driverBirthDate: '1978-03-14',
  vehicle: 'BMW 2002 tii',
  className: cls,
  startNumber: nr,
  orgaCode: 'ORGA-' + (4000 + n),
});
const entries = [
  entry(1, demo.driver, demo.className, demo.startNumber),
  entry(2, 'Karin Steiner', 'T2 bis 1600', '171'),
  entry(3, 'Jonas Wieland', 'M5 über 250', '204'),
];
const printBase = {
  organizationName: demo.club,
  eventName: demo.event,
  eventStartsOn: '2027-06-12',
  fields: ['driver', 'class', 'startNumber', 'vehicle', 'orgaCode'],
  entries,
};

export async function renderAllPdfs(): Promise<PdfSample[]> {
  const generators = 'packages/artifacts/src/';
  const receipt = {
    receiptNumber: 'ZB-2027-0169',
    receivedAt: new Date('2027-05-02T10:30:00Z'),
    amountCents: 9500,
    currency: 'EUR',
    methodLabel: 'Überweisung',
    payerName: demo.driver,
    eventName: demo.event,
    paymentReference: 'RF74169271500',
    organizationName: demo.club,
    organizationAddress: 'Bergstraße 12, 09123 Musterstadt',
    primaryColor: '#1F5E46',
  };
  return [
    {
      key: 'nennbestaetigung',
      generator: generators + 'pdf.ts',
      bytes: await createEntryConfirmationPdf({
        eventName: demo.event,
        eventStartsOn: '2027-06-12',
        driverName: demo.driver,
        vehicle: 'BMW 2002 tii',
        classes: [demo.className],
        priceSnapshot: {
          version: '1',
          currency: 'EUR',
          calculatedAt: '2027-04-20T08:00:00Z',
          totalCents: 9500,
          lines: [
            {
              classId: demo.className,
              quantity: 1,
              baseCents: 9500,
              additionalEntryAdjustmentCents: 0,
              earlyBirdDiscountCents: 0,
              totalCents: 9500,
            },
          ],
        },
        outstandingCents: 9500,
        paymentRecipient: {
          accountName: demo.club,
          iban: 'DE89370400440532013000',
          bic: 'COBADEFFXXX',
        },
        paymentReference: 'RF74169271500',
        orgaCodes: ['ORGA-4001'],
        bankTransferCapability: true,
        branding: {
          organizationName: demo.club,
          primaryColor: '#1F5E46',
          contactEmail: 'nennung@msc-bergland.example',
          version: 'audit',
        },
      }),
    },
    {
      key: 'zahlungsbeleg',
      generator: generators + 'payment-receipt.ts',
      bytes: await createPaymentReceiptPdf({ ...receipt, kind: 'payment' }),
    },
    {
      key: 'rueckzahlungsbeleg',
      generator: generators + 'payment-receipt.ts',
      bytes: await createPaymentReceiptPdf({
        ...receipt,
        kind: 'refund',
        receiptNumber: 'RB-2027-0007',
      }),
    },
    {
      key: 'kassenabschluss',
      generator: generators + 'cash-report.ts',
      bytes: await createCashReportPdf({
        eventId: demo.event,
        currency: 'EUR',
        session: {
          id: 'k1',
          label: 'Kasse Nord',
          actor: 'Petra Vogel',
          openedAt: '2027-06-12T06:30:00Z',
          closedAt: '2027-06-12T12:00:00Z',
          openingCashCents: 20000,
          cashCents: 114500,
          cardCents: 38000,
          countedCashCents: 134400,
          differenceCents: -100,
          payments: [
            {
              id: 'p1',
              invoiceId: 'i1',
              reference: 'BP27-0169',
              method: 'cash',
              amountCents: 9500,
              occurredAt: '2027-06-12T07:10:00Z',
            },
            {
              id: 'p2',
              invoiceId: 'i2',
              reference: 'BP27-0171',
              method: 'card',
              amountCents: 9500,
              occurredAt: '2027-06-12T07:25:00Z',
            },
          ],
        },
      }),
    },
    {
      key: 'haftverzicht',
      generator: generators + 'print-documents.ts',
      bytes: await createPrintDocumentsPdf({
        ...printBase,
        kind: 'waiver_pdf',
        stations: [],
        waiverText:
          'Der Teilnehmer erklärt den Verzicht auf Ansprüche gegen {verein} und den Veranstalter von {veranstaltung} für Schäden, soweit gesetzlich zulässig. Er bestätigt, dass Fahrzeug und Fahrer den Vorschriften entsprechen.',
      }),
    },
    {
      key: 'stempelkarten',
      generator: generators + 'print-stamp-cards.ts',
      bytes: await createPrintDocumentsPdf({
        ...printBase,
        kind: 'stamp_card_pdf',
        waiverText: '',
        stations: ['paperwork', 'technical', 'transponder'],
      }),
    },
  ];
}
