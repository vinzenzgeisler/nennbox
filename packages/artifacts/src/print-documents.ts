import { stampPages } from './print-stamp-cards.js';
import { type PDFFont, type PDFPage } from 'pdf-lib';
import {
  entryQr,
  fittedText,
  mm,
  printDocument,
  rule,
  text,
  wrapText,
} from './print-layout.js';

export interface PrintDocumentEntry {
  readonly entryId: string;
  readonly adminUrl: string;
  readonly driverName: string;
  readonly codriverName?: string | null;
  readonly driverBirthDate?: string | null;
  readonly codriverBirthDate?: string | null;
  readonly vehicle: string;
  readonly className: string;
  readonly startNumber: string | null;
  readonly orgaCode: string;
}

export interface PrintDocumentsInput {
  readonly kind: 'waiver_pdf' | 'stamp_card_pdf';
  readonly organizationName: string;
  readonly eventName: string;
  readonly eventStartsOn: string;
  /** Organizer-supplied paper contract, reproduced verbatim without legal rewriting. */
  readonly waiverText: string;
  readonly stations: readonly string[];
  readonly fields: readonly string[];
  readonly entries: readonly PrintDocumentEntry[];
}

function calendarDate(value: string) {
  const day = value.slice(0, 10);
  const date = new Date(day + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== day
  )
    throw new Error('Invalid print document calendar date');
  return day;
}

function isMinor(birth: string | null | undefined, event: string) {
  if (!birth) return false;
  const birthday = calendarDate(birth);
  if (birthday > event)
    throw new Error('Participant birth date is after the event');
  const age =
    Number(event.slice(0, 4)) -
    Number(birthday.slice(0, 4)) -
    (event.slice(5) < birthday.slice(5) ? 1 : 0);
  return age < 18;
}

function section(page: PDFPage, bold: PDFFont, title: string, y: number) {
  text(page, bold, title.toUpperCase(), mm(16), y, 8);
  rule(page, mm(16), y - 6, mm(178));
}

function legalBody(
  page: PDFPage,
  regular: PDFFont,
  value: string,
  bottom: number,
  top = 463,
) {
  const fullWidth = mm(178);
  if (value.length > 20000)
    throw new Error('Waiver text does not fit one page');
  // Prefer normal type; dense full-length contracts use the legacy three-column paper layout.
  for (const columns of [1, 2, 3]) {
    const width = (fullWidth - (columns - 1) * 18) / columns;
    for (const size of columns === 3
      ? [8, 7.5, 7, 6.5, 6.35, 5.9]
      : [9.5, 9, 8.5]) {
      const lines = wrapText(value, regular, size, width).filter(
        (line) => columns !== 3 || line.trim(),
      );
      const leading = columns === 3 ? size + 0.1 : size * 1.28;
      const capacity = Math.floor((top - bottom) / leading);
      if (lines.length > capacity * columns) continue;
      const balanced = Math.ceil(lines.length / columns);
      lines.forEach((line, index) => {
        const column = Math.floor(index / balanced);
        text(
          page,
          regular,
          line,
          mm(16) + column * (width + 18),
          top - (index % balanced) * leading,
          size,
        );
      });
      return;
    }
  }
  throw new Error(
    'Waiver text does not fit one page at a readable size; shorten the organizer template',
  );
}

function signature(page: PDFPage, font: PDFFont, label: string, y: number) {
  rule(page, mm(16), y, mm(54));
  rule(page, mm(80), y, mm(114));
  text(page, font, 'Ort, Datum', mm(16), y - 13, 8);
  text(page, font, label, mm(80), y - 13, 8);
}

async function waiverPages(
  input: PrintDocumentsInput,
  kit: Awaited<ReturnType<typeof printDocument>>,
  created: string,
) {
  const { document, regular, bold } = kit;
  if (!input.waiverText.trim()) throw new Error('Waiver text is required');
  for (const entry of input.entries) {
    const people = [
      { name: entry.driverName, birth: entry.driverBirthDate, role: 'Fahrer' },
    ];
    if (entry.codriverName?.trim())
      people.push({
        name: entry.codriverName,
        birth: entry.codriverBirthDate,
        role: 'Beifahrer',
      });
    const qr = await entryQr(document, entry.adminUrl);
    for (const person of people) {
      const minor = isMinor(person.birth, calendarDate(input.eventStartsOn));
      const page = document.addPage([mm(210), mm(297)]);
      const compact = input.waiverText.length > 2500;
      fittedText(
        page,
        bold,
        input.organizationName,
        mm(16),
        compact ? 801 : 779,
        compact ? mm(148) : mm(178),
        12,
      );
      fittedText(
        page,
        regular,
        input.eventName,
        mm(16),
        compact ? 786 : 758,
        compact ? mm(148) : mm(178),
        11,
      );
      text(page, regular, input.eventStartsOn, mm(16), compact ? 773 : 740, 9);
      rule(page, mm(16), compact ? 762 : 725, mm(178), 2);
      text(
        page,
        bold,
        'Haftungsverzichtserklärung',
        mm(16),
        compact ? 738 : 691,
        18,
      );
      if (input.waiverText.length <= 2500)
        text(
          page,
          regular,
          'Pro Person einmal abzugeben. Ohne Unterschrift keine Teilnahme.',
          mm(16),
          671,
          9,
        );
      if (!compact) section(page, bold, 'Person', 644);
      const rows = [
        ['Name', person.name],
        ['Geburtsdatum', person.birth ? calendarDate(person.birth) : '–'],
        ['Funktion', person.role],
        ['Startnummer', entry.startNumber ?? '–'],
        ['Nennnummer', entry.orgaCode],
        ['Fahrzeug / Klasse', entry.vehicle + ' / ' + entry.className],
      ];
      rows.forEach(([label, value], index) => {
        const y = compact ? 720 - Math.floor(index / 2) * 18 : 618 - index * 18;
        const x = compact ? mm(16 + (index % 2) * 89) : mm(16);
        text(page, regular, label!, x, y, compact ? 8 : 9);
        fittedText(
          page,
          bold,
          value!,
          compact ? x + mm(28) : mm(58),
          y,
          compact ? mm(58) : mm(108),
          9.5,
          compact ? 6 : 8,
        );
      });
      page.drawImage(qr, {
        x: mm(168),
        y: compact ? 773 : 545,
        width: mm(compact ? 20 : 26),
        height: mm(compact ? 20 : 26),
      });
      section(page, bold, 'Erklärung', compact ? 674 : 488);
      // Reserve 36 mm writing space per signature and an extra guardian line for minors.
      legalBody(
        page,
        regular,
        input.waiverText,
        compact ? 195 : minor ? 300 : 195,
        compact ? 652 : 463,
      );
      if (compact && minor) {
        rule(page, mm(16), 90, mm(79));
        rule(page, mm(105), 90, mm(89));
        text(page, regular, 'Unterschrift ' + person.role, mm(16), 77, 8);
        text(
          page,
          regular,
          'Unterschrift Erziehungsberechtigte/r',
          mm(105),
          77,
          8,
        );
        text(
          page,
          regular,
          'Ort, Datum: ___________________________',
          mm(16),
          57,
          8,
        );
      } else {
        signature(
          page,
          regular,
          'Unterschrift ' + person.role,
          minor ? 185 : 90,
        );
        if (minor)
          signature(page, regular, 'Unterschrift Erziehungsberechtigte/r', 67);
      }
      rule(page, mm(16), 47, mm(178));
      fittedText(
        page,
        regular,
        person.name + ' · ' + entry.orgaCode,
        mm(16),
        34,
        mm(178),
        8,
      );
      text(
        page,
        regular,
        'Erstellt ' +
          created +
          ' · Seite ' +
          document.getPageCount() +
          ' · NENNBOX',
        mm(16),
        22,
        8,
      );
    }
  }
}

/** Internal paper output: QR payload is the admin URL only, never participant details. */
export async function createPrintDocumentsPdf(
  input: PrintDocumentsInput,
): Promise<Uint8Array> {
  if (!['waiver_pdf', 'stamp_card_pdf'].includes(input.kind))
    throw new Error('Unsupported print document kind');
  if (!input.entries.length) throw new Error('At least one entry is required');
  calendarDate(input.eventStartsOn);
  const kit = await printDocument();
  kit.document.setTitle(
    (input.kind === 'waiver_pdf' ? 'Haftverzicht' : 'Stempelkarte') +
      ' – ' +
      input.eventName,
  );
  kit.document.setAuthor(input.organizationName);
  const created =
    new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  if (input.kind === 'waiver_pdf')
    await waiverPages(
      {
        ...input,
        waiverText: input.waiverText
          .replaceAll('{verein}', input.organizationName)
          .replaceAll('{veranstaltung}', input.eventName),
      },
      kit,
      created,
    );
  else await stampPages(input, kit, created);
  return kit.document.save({ useObjectStreams: false, addDefaultPage: false });
}
