import { readFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import type { CashSession } from '@nennbox/core';

/** Frozen session snapshot: opening float is not revenue, but is part of the cash target. */
export async function createCashReportPdf(input: {
  session: CashSession;
  eventId: string;
  currency: string;
}): Promise<Uint8Array> {
  const { session, eventId, currency } = input;
  if (!session.closedAt) throw new Error('Cash session is not closed');
  const money = (cents: number) =>
    new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(
      cents / 100,
    );
  const rows = [
    `Kasse: ${session.label}`,
    `Veranstaltung: ${eventId}`,
    `Sitzung: ${session.id}`,
    `Akteur: ${session.actor}`,
    `Geöffnet: ${session.openedAt}`,
    `Abgeschlossen: ${session.closedAt}`,
    `Anfangsbestand: ${money(session.openingCashCents)}`,
    `Bar-Einnahmen (netto): ${money(session.cashCents - session.openingCashCents)}`,
    `Bar-Soll: ${money(session.cashCents)}`,
    `Karte (netto): ${money(session.cardCents)}`,
    `Einnahmen gesamt (netto): ${money(session.cashCents - session.openingCashCents + session.cardCents)}`,
    `Bar gezählt (Ist): ${money(session.countedCashCents ?? 0)}`,
    `Differenz (Ist − Soll): ${money(session.differenceCents ?? 0)}`,
  ];
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font = await document.embedFont(
    await readFile(new URL('../fonts/DejaVuSans.ttf', import.meta.url)),
    { subset: true },
  );
  const date = new Date(session.closedAt);
  document.setTitle(`Kassenabschluss ${session.id}`);
  document.setSubject(rows.slice(6).join('; '));
  document.setCreator('NENNBOX');
  document.setProducer('NENNBOX');
  document.setCreationDate(date);
  document.setModificationDate(date);
  let page = document.addPage([595.28, 841.89]);
  let y = 790;
  const draw = (value: string, size = 10) => {
    // Wrap identifiers/labels instead of allowing long user input to run off the page.
    const clean = value.replace(/[\r\n\t]/g, ' ');
    let line = '';
    for (const char of clean) {
      if (font.widthOfTextAtSize(line + char, size) > 495) {
        if (y < 55) {
          page = document.addPage([595.28, 841.89]);
          y = 790;
        }
        page.drawText(line, { x: 48, y, size, font });
        y -= 18;
        line = '';
      }
      line += char;
    }
    if (y < 55) {
      page = document.addPage([595.28, 841.89]);
      y = 790;
    }
    page.drawText(line, { x: 48, y, size, font });
    y -= 22;
  };
  draw('Kassenabschluss', 22);
  rows.forEach((row) => draw(row));
  draw(
    'Einnahmebericht: nur Zahlungen dieser Station, netto bis zum Abschluss.',
  );
  draw('Spätere Erstattungen und Korrekturen sind hier nicht abgezogen.');
  for (const payment of session.payments)
    draw(
      `${payment.reference} · ${payment.method === 'cash' ? 'Bar' : 'Karte'} · ${money(payment.amountCents)}${payment.reversedCents ? ` · Korrektur: ${money(payment.reversedCents)}` : ''}`,
    );
  return document.save({ useObjectStreams: false, addDefaultPage: false });
}
