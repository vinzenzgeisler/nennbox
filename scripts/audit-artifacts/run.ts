// Usage: npx tsx scripts/audit-artifacts/run.ts  (no stack needed; needs built workspace packages)
import { mkdir, writeFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { renderAllMails } from './mails.js';
import { renderAllPdfs } from './pdfs.js';

const out = new URL('../../docs/testing/artifact-audit/', import.meta.url)
  .pathname;
await mkdir(out + 'mails', { recursive: true });
await mkdir(out + 'pdfs', { recursive: true });
const rows: string[] = [];
for (const m of renderAllMails()) {
  await writeFile(`${out}mails/${m.key}.html`, m.html);
  rows.push(
    `| mail | ${m.key} | mails/${m.key}.html | worker/src/mail.ts + mail-layout.ts | ${m.text.length} | ${m.subject.replace(/\|/g, '/')} | – |`,
  );
}
for (const p of await renderAllPdfs()) {
  await writeFile(`${out}pdfs/${p.key}.pdf`, p.bytes);
  const pages = (await PDFDocument.load(p.bytes)).getPageCount();
  rows.push(
    `| pdf | ${p.key} | pdfs/${p.key}.pdf | ${p.generator} | – | – | ${pages} |`,
  );
}
const head =
  '| Art | Name | Datei | Erzeuger | Textlänge (Zeichen, Klartext) | Betreff | Seiten |\n|---|---|---|---|---|---|---|\n';
await writeFile(`${out}inventory.md`, head + rows.join('\n') + '\n');
console.log(rows.length + ' Stücke');
