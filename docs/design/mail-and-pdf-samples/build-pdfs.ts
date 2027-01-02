// Usage: npx tsx docs/design/mail-and-pdf-samples/build-pdfs.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { variants } from './lib.js';
import { newDoc } from './pdf-kit.js';
import { cashReport, entryConfirmation, footers, receipt } from './pdfs.js';

const out = new URL('./pdfs/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const docs = { nennbestaetigung: entryConfirmation, zahlungsbeleg: receipt, kassenabschluss: cashReport };
for (const [name, fn] of Object.entries(docs))
  for (const v of variants) {
    const d = await newDoc(v, name);
    await fn(d);
    footers(d);
    d.document.setTitle(name);
    writeFileSync(`${out}${name}.${v.key}.pdf`, await d.document.save());
  }
console.log('pdfs:', Object.keys(docs).length * variants.length);
