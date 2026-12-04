import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Match only the exact broken placeholder, never an organizer's real upload.
export const legacyDemoDocumentHash = createHash('sha256')
  .update('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF')
  .digest('hex');

export async function createDemoDocument(
  name: string,
  typeKey: string,
  eventName: string,
) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Demo-Unterlage: ${typeKey}`);
  pdf.setSubject('Synthetische NENNBOX-Demodaten, kein gültiges Dokument');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595, 842]);
  const lines = [
    'NENNBOX · DEMO-UNTERLAGE',
    typeKey === 'fahrerlizenz' ? 'Fahrerlizenz' : 'Fahrzeugschein',
    `Teilnehmer: ${name}`,
    eventName,
    'Ausschließlich synthetische Beispieldaten.',
    'Kein gültiger Nachweis. Nicht zur Teilnahme verwenden.',
    'In der Demo: Unterlage öffnen, prüfen oder ablehnen.',
  ];
  lines.forEach((text, index) => {
    page.drawText(text, {
      x: 48,
      y: 770 - index * 42,
      size: index === 0 ? 20 : 13,
      font,
      color: rgb(0.15, 0.25, 0.2),
    });
  });
  return pdf.save();
}
