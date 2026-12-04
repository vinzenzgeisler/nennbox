import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { defaultWaiverText, defaultPrintDocumentSettings } from '@nennbox/core';
import QRCode from 'qrcode';
import { describe, expect, it, vi } from 'vitest';
import { createPrintDocumentsPdf, type PrintDocumentsInput } from './pdf.js';

const input: PrintDocumentsInput = {
  kind: 'waiver_pdf',
  organizationName: 'MSC Hohenstein e. V.',
  eventName: 'Historischer Bergpreis 2027',
  eventStartsOn: '2027-05-02',
  waiverText:
    'Ich erkläre mit meiner Unterschrift den Verzicht auf Ansprüche.\nDie Haftung bei Vorsatz und grober Fahrlässigkeit bleibt unberührt.\nIch habe die Erklärung gelesen und verstanden.',
  stations: ['paperwork', 'technical', 'Zeitnahme', 'Rückgabe'],
  fields: ['driver', 'class', 'startNumber', 'vehicle', 'orgaCode'],
  entries: [
    {
      entryId: 'entry-1',
      adminUrl: 'https://example.org/admin/entries/entry-1',
      driverName: 'Tom Müller',
      codriverName: 'Lena Muster',
      driverBirthDate: '2009-05-02',
      codriverBirthDate: '2009-05-03',
      vehicle: 'Opel Kadett C',
      className: 'Historische Tourenwagen',
      startNumber: '47',
      orgaCode: 'BP27-4417',
    },
  ],
};

// Poppler reads the actual embedded Unicode font mappings, not implementation text calls.
async function extract(bytes: Uint8Array) {
  const directory = await mkdtemp(join(tmpdir(), 'nennbox-print-'));
  try {
    const path = join(directory, 'document.pdf');
    await writeFile(path, bytes);
    return execFileSync('pdftotext', ['-layout', path, '-'], {
      encoding: 'utf8',
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('print documents', () => {
  it('creates one waiver per person and uses age on the event day, including the 18th birthday', async () => {
    const qr = vi.spyOn(QRCode, 'toBuffer');
    try {
      const bytes = await createPrintDocumentsPdf(input);
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBe(2);
      const pages = (await extract(bytes)).split('\f');
      expect(pages[0]).toContain('Tom Müller');
      expect(pages[0]).toContain('Fahrer');
      expect(pages[0]).not.toContain('Erziehungsberechtigte');
      expect(pages[1]).toContain('Lena Muster');
      expect(pages[1]).toContain('Beifahrer');
      expect(pages[1]).toContain('Unterschrift Erziehungsberechtigte/r');
      for (const page of pages.slice(0, 2)) {
        expect(page).toContain('BP27-4417');
        expect(page).toContain(
          'Die Haftung bei Vorsatz und grober Fahrlässigkeit bleibt unberührt.',
        );
        expect(page).toContain('Erstellt');
        expect(page).toContain('NENNBOX');
      }
      expect(qr).toHaveBeenCalledWith(
        input.entries[0]!.adminUrl,
        expect.objectContaining({ errorCorrectionLevel: 'M', margin: 4 }),
      );
      expect(qr).toHaveBeenCalledTimes(1);
    } finally {
      qr.mockRestore();
    }
  });

  it('renders only the driver when no codriver exists, preserves Unicode and unknown birth date', async () => {
    const bytes = await createPrintDocumentsPdf({
      ...input,
      entries: [
        {
          ...input.entries[0]!,
          codriverName: null,
          driverBirthDate: null,
          startNumber: null,
        },
      ],
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    const value = await extract(bytes);
    expect(value).toContain('Tom Müller');
    expect(value).not.toContain('Erziehungsberechtigte');
    expect(value).toContain('–');
  });

  it('lays out ten cards per A4 with one card per entry and only the admin URL in QR payloads', async () => {
    const qr = vi.spyOn(QRCode, 'toBuffer');
    try {
      const entries = Array.from({ length: 11 }, (_, i) => ({
        ...input.entries[0]!,
        driverName: 'Person ' + i,
      }));
      const bytes = await createPrintDocumentsPdf({
        ...input,
        kind: 'stamp_card_pdf',
        entries,
      });
      expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
      const value = await extract(bytes);
      for (let i = 0; i < 11; i++) expect(value).toContain('PERSON ' + i);
      for (const station of [
        'Papierabnahme',
        'Technische',
        'Abnahme',
        'Zeitnahme',
        'Rückgabe',
      ])
        expect(value).toContain(station);
      expect(value).toContain('Opel Kadett C');
      expect(value).toContain('BP27-4417');
      expect(qr).toHaveBeenCalledTimes(11);
      expect(
        qr.mock.calls.every(
          ([payload]) => payload === input.entries[0]!.adminUrl,
        ),
      ).toBe(true);
    } finally {
      qr.mockRestore();
    }
  });

  it('prints the full legacy contract for adults and minors without dropping legal wording', async () => {
    const bytes = await createPrintDocumentsPdf({
      ...input,
      waiverText: defaultWaiverText,
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    const pages = (await extract(bytes)).split('\f');
    for (const page of pages.slice(0, 2)) {
      expect(page.replace(/\s+/g, ' ')).toContain(
        '9. Abschließende Bestätigung und Unterschrift',
      );
      expect(page).not.toContain('{verein}');
      expect(page).not.toContain('{veranstaltung}');
      expect(page.replace(/\s+/g, ' ')).toContain(
        'beim Veranstalter aufbewahrt.',
      );
    }
    const cards = await createPrintDocumentsPdf({
      ...input,
      ...defaultPrintDocumentSettings(),
      kind: 'stamp_card_pdf',
    });
    expect(await extract(cards)).toContain('Transponder');
  }, 30000);

  it('does not silently truncate oversized legal text', async () => {
    await expect(
      createPrintDocumentsPdf({
        ...input,
        waiverText: 'Verbindlicher Rechtstext. '.repeat(4000),
      }),
    ).rejects.toThrow('does not fit');
  });

  it.each(['2027-02-29', 'not-a-date'])(
    'rejects invalid calendar date %s',
    async (eventStartsOn) => {
      await expect(
        createPrintDocumentsPdf({ ...input, eventStartsOn }),
      ).rejects.toThrow('calendar date');
    },
  );

  it('rejects non-URL QR data and invalid station configurations', async () => {
    await expect(
      createPrintDocumentsPdf({
        ...input,
        entries: [{ ...input.entries[0]!, adminUrl: 'javascript:alert(1)' }],
      }),
    ).rejects.toThrow('HTTP(S)');
    await expect(
      createPrintDocumentsPdf({
        ...input,
        kind: 'stamp_card_pdf',
        stations: ['Station '.repeat(30)],
      }),
    ).rejects.toThrow('labels');
  });
});
