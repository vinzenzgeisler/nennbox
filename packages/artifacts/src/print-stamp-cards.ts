import {
  black,
  entryQr,
  fittedText,
  mm,
  printDocument,
  text,
} from './print-layout.js';
import type {
  PrintDocumentsInput,
  PrintDocumentEntry,
} from './print-documents.js';

function cardFields(input: PrintDocumentsInput, entry: PrintDocumentEntry) {
  const available: Record<string, string> = {
    driverName: entry.driverName,
    driver: entry.driverName,
    vehicle: entry.vehicle,
    className: entry.className,
    class: entry.className,
    startNumber: entry.startNumber ?? '–',
    orgaCode: entry.orgaCode,
    codriverName: entry.codriverName ?? '–',
    codriver: entry.codriverName ?? '–',
  };
  return input.fields
    .filter(
      (field) =>
        !['driver', 'driverName', 'class', 'className', 'startNumber'].includes(
          field,
        ),
    )
    .map((field) => available[field])
    .filter((value): value is string => value !== undefined);
}

export async function stampPages(
  input: PrintDocumentsInput,
  kit: Awaited<ReturnType<typeof printDocument>>,
  created: string,
) {
  const { document, regular, bold } = kit;
  if (input.stations.length < 1 || input.stations.length > 4)
    throw new Error('Stamp cards require one to four stations');
  const abbreviations: Record<string, string> = {
    paperwork: 'PA',
    technical: 'TA',
    transponder: 'TR',
  };
  const stations = input.stations.map(
    (station) => abbreviations[station] ?? station,
  );
  if (
    stations.some(
      (station) => !station.trim() || Array.from(station).length > 3,
    )
  )
    throw new Error(
      'Stamp station abbreviations must contain one to three characters',
    );
  // Ten 85 × 55 mm cards per A4 sheet, one card per entry, with cutting rules.
  for (let index = 0; index < input.entries.length; index += 10) {
    const page = document.addPage([mm(210), mm(297)]);
    for (const [offset, entry] of input.entries
      .slice(index, index + 10)
      .entries()) {
      const x = mm(20 + (offset % 2) * 85);
      const y = mm(286 - (Math.floor(offset / 2) + 1) * 55);
      page.drawRectangle({
        x,
        y,
        width: mm(85),
        height: mm(55),
        borderWidth: 0.5,
        borderColor: black,
      });
      fittedText(
        page,
        regular,
        input.organizationName,
        x + mm(3),
        y + mm(50),
        mm(79),
        7.5,
        6,
      );
      fittedText(
        page,
        bold,
        input.fields.some((field) => ['driver', 'driverName'].includes(field))
          ? entry.driverName.toUpperCase()
          : '',
        x + mm(3),
        y + mm(43),
        mm(59),
        10,
        8,
      );
      fittedText(
        page,
        bold,
        input.fields.includes('startNumber')
          ? '#' + (entry.startNumber ?? '–')
          : '',
        x + mm(64),
        y + mm(43),
        mm(18),
        16,
        10,
      );
      fittedText(
        page,
        regular,
        input.fields.some((field) => ['class', 'className'].includes(field))
          ? entry.className
          : '',
        x + mm(3),
        y + mm(37),
        mm(57),
        8,
        7,
      );
      fittedText(
        page,
        regular,
        input.eventName + ' · ' + input.eventStartsOn,
        x + mm(3),
        y + mm(32),
        mm(57),
        6.5,
        6,
      );
      const extra = cardFields(input, entry).join(' · ');
      fittedText(page, regular, extra, x + mm(3), y + mm(27), mm(57), 7, 6);
      const qr = await entryQr(document, entry.adminUrl);
      page.drawImage(qr, {
        x: x + mm(61),
        y: y + mm(21),
        width: mm(22),
        height: mm(22),
      });
      stations.forEach((station, stationIndex) => {
        const boxX = x + mm(3 + stationIndex * 20);
        page.drawRectangle({
          x: boxX,
          y: y + mm(7),
          width: mm(17),
          height: mm(11),
          borderWidth: 0.75,
          borderColor: black,
        });
        text(page, regular, station, boxX + mm(1), y + mm(15), 6);
      });
      fittedText(
        page,
        regular,
        'Erstellt ' + created + ' · NENNBOX',
        x + mm(3),
        y + mm(3),
        mm(79),
        5.5,
        5,
      );
    }
  }
}
