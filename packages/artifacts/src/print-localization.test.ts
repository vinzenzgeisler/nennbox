import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createPrintDocumentsPdf, type PrintDocumentsInput } from './pdf.js';

const input: PrintDocumentsInput = {
  kind: 'waiver_pdf',
  organizationName: 'MSC Hohenstein e. V.',
  eventName: 'Bergpreis 2027',
  eventStartsOn: '2027-05-02T00:00:00+14:00',
  eventTimezone: 'Europe/Berlin',
  waiverText: 'Ich habe die Erklärung gelesen und verstanden.',
  stations: ['paperwork', 'technical', 'transponder', 'Zeitnahme'],
  fields: ['driver', 'startNumber'],
  entries: [
    {
      entryId: 'entry-1',
      adminUrl: 'https://example.org/admin/entries/entry-1',
      driverName: 'Lena Muster',
      driverBirthDate: '2010-06-15T00:00:00+14:00',
      vehicle: 'Opel Kadett',
      className: 'Tourenwagen',
      startNumber: '47',
      orgaCode: 'BP27-4417',
    },
  ],
};

async function extract(input: PrintDocumentsInput) {
  const directory = await mkdtemp(join(tmpdir(), 'nennbox-localization-'));
  try {
    const path = join(directory, 'document.pdf');
    await writeFile(path, await createPrintDocumentsPdf(input));
    return execFileSync('pdftotext', ['-raw', path, '-'], { encoding: 'utf8' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('print localization in actual PDF output', () => {
  it('prints German event and birth dates without shifting literal calendar days', async () => {
    const text = await extract(input);
    expect(text).toContain('02.05.2027');
    expect(text).toContain('15.06.2010');
    expect(text).not.toContain('2027-05-02');
    expect(text).not.toContain('2010-06-15');
    expect(text).toContain('Unterschrift Erziehungsberechtigte/r');
  });

  it.each(['waiver_pdf', 'stamp_card_pdf'] as const)(
    'uses the event timezone for the %s generation footer, including DST and date rollover',
    async (kind) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(new Date('2027-05-01T22:30:00Z'));
        expect(await extract({ ...input, kind })).toContain(
          'Erstellt 02.05.2027 00:30 MESZ',
        );
        vi.setSystemTime(new Date('2027-01-01T23:30:00Z'));
        expect(await extract({ ...input, kind })).toContain(
          'Erstellt 02.01.2027 00:30 MEZ',
        );
        expect(
          await extract({ ...input, kind, eventTimezone: 'UTC' }),
        ).toContain('Erstellt 01.01.2027 23:30 UTC');
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('prints full configured station labels, including custom names and legacy aliases', async () => {
    for (const stations of [input.stations, ['PA', 'TA', 'TR', 'Zeitnahme']]) {
      const text = (
        await extract({ ...input, kind: 'stamp_card_pdf', stations })
      ).replace(/\s+/g, ' ');
      for (const label of [
        'Papierabnahme',
        'Technische Abnahme',
        'Transponder',
        'Zeitnahme',
      ]) {
        expect(text).toContain(label);
      }
      expect(text).toContain('02.05.2027');
      expect(text).not.toMatch(/\b(PA|TA|TR)\b/);
    }
  });
});
