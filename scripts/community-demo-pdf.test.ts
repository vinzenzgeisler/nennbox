import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { createDemoDocument } from './community-demo-pdf.js';

describe('demo document downloads', () => {
  it.each([
    ['fahrerlizenz', 'Fahrerlizenz'],
    ['fahrzeugschein', 'Fahrzeugschein'],
  ])(
    'creates a readable one-page %s instead of a broken placeholder',
    async (key, label) => {
      const bytes = await createDemoDocument(
        'Anja Richter',
        key,
        'Demo-Bergpreis 2028',
      );
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBe(1);
      expect(pdf.getTitle()).toBe(`Demo-Unterlage: ${key}`);
      expect(pdf.getSubject()).toContain('kein gültiges Dokument');
      const directory = await mkdtemp(join(tmpdir(), 'nennbox-demo-pdf-'));
      try {
        const path = join(directory, 'document.pdf');
        await writeFile(path, bytes);
        // A real PDF reader checks the page tree, fonts and extracted page contents.
        const text = execFileSync('pdftotext', ['-layout', path, '-'], {
          encoding: 'utf8',
        });
        for (const expected of [
          label,
          'Anja Richter',
          'Demo-Bergpreis 2028',
          'Ausschließlich synthetische Beispieldaten.',
          'Kein gültiger Nachweis.',
        ])
          expect(text).toContain(expected);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  );
});
