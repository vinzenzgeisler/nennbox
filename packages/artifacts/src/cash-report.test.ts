import { expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { createCashReportPdf } from './cash-report.js';
it('renders the frozen opening float and cash target in a deterministic closing PDF', async () => {
  const input = {
    eventId: 'event',
    currency: 'EUR',
    session: {
      id: 's1',
      label: 'Kasse Nord',
      actor: 'Kassierer',
      openedAt: '2026-12-11T09:00:00Z',
      closedAt: '2026-12-11T12:00:00Z',
      openingCashCents: 2000,
      cashCents: 11000,
      cardCents: 4000,
      countedCashCents: 10900,
      differenceCents: -100,
      payments: [],
    },
  };
  const first = await createCashReportPdf(input);
  expect(Buffer.from(first)).toEqual(
    Buffer.from(await createCashReportPdf(input)),
  );
  const pdf = await PDFDocument.load(first);
  expect(pdf.getTitle()).toBe('Kassenabschluss s1');
  expect(pdf.getSubject()).toContain('Anfangsbestand: 20,00');
  expect(pdf.getSubject()).toContain('Bar-Soll: 110,00');
  expect(pdf.getPageCount()).toBe(1);
});
