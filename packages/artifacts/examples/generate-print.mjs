// npm run build --workspace @nennbox/artifacts && node packages/artifacts/examples/generate-print.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { createPrintDocumentsPdf } from '../dist/pdf.js';
import { defaultWaiverText } from '@nennbox/core';

const output = new URL('../../../examples/print/', import.meta.url);
await mkdir(output, { recursive: true });
const input = {
  organizationName: 'MSC Hohenstein e. V.',
  eventName: 'Historischer Bergpreis 2027',
  eventStartsOn: '2027-05-02',
  eventTimezone: 'Europe/Berlin',
  waiverText:
    'Ich erkläre mit meiner Unterschrift den Verzicht auf Ansprüche jeder Art für Schäden, die im Zusammenhang mit der Veranstaltung entstehen, und zwar gegen den Veranstalter, die Sportwarte, die Helfer, die Straßenbaulastträger, die Erfüllungsgehilfen der Genannten sowie gegen die Behörden und alle anderen Personen, die mit der Organisation der Veranstaltung in Verbindung stehen.\n\nDer Haftungsausschluss wird mit Abgabe dieser Erklärung allen Beteiligten gegenüber wirksam. Er gilt für Ansprüche aus jeglichem Rechtsgrund, insbesondere für Schadensersatzansprüche aus vertraglicher und außervertraglicher Haftung und für Ansprüche aus unerlaubter Handlung. Die Haftung für Schäden aus der Verletzung des Lebens, des Körpers oder der Gesundheit sowie für sonstige Schäden, die auf einer vorsätzlichen oder grob fahrlässigen Pflichtverletzung beruhen, bleibt unberührt.\n\nIch habe die Erklärung gelesen und verstanden.',
  stations: ['paperwork', 'technical', 'Zeitnahme', 'Rückgabe'],
  fields: ['driver', 'class', 'startNumber', 'vehicle', 'orgaCode'],
  entries: [
    {
      entryId: 'entry-47',
      adminUrl: 'https://example.org/admin/entries/entry-47',
      driverName: 'Tom Müller',
      codriverName: 'Lena Muster',
      driverBirthDate: '1979-03-14',
      codriverBirthDate: '2010-06-15',
      vehicle: 'Opel Kadett C',
      className: 'Tourenwagen bis 1600',
      startNumber: '47',
      orgaCode: 'BP27-4417',
    },
  ],
};
await writeFile(
  new URL('waiver.pdf', output),
  await createPrintDocumentsPdf({ ...input, kind: 'waiver_pdf' }),
);
await writeFile(
  new URL('waiver-full-contract.pdf', output),
  await createPrintDocumentsPdf({
    ...input,
    waiverText: defaultWaiverText,
    kind: 'waiver_pdf',
  }),
);
await writeFile(
  new URL('stamp-cards.pdf', output),
  await createPrintDocumentsPdf({
    ...input,
    kind: 'stamp_card_pdf',
    entries: Array.from({ length: 11 }, (_, i) => ({
      ...input.entries[0],
      driverName: i ? 'Anna Beispiel ' + i : 'Tom Müller',
      startNumber: String(47 + i),
    })),
  }),
);

// Standalone minor's page makes the additional guardian signature easy to inspect.
await writeFile(
  new URL('waiver-minor.pdf', output),
  await createPrintDocumentsPdf({
    ...input,
    kind: 'waiver_pdf',
    entries: [
      {
        ...input.entries[0],
        driverName: 'Lena Muster',
        driverBirthDate: '2010-06-15',
        codriverName: null,
      },
    ],
  }),
);
