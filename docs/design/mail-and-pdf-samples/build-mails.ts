// Usage: npx tsx docs/design/mail-and-pdf-samples/build-mails.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { variants } from './lib.js';
import { mails } from './mails.js';
import { renderMail } from './mail-template.js';

const out = new URL('./mails/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
for (const [name, spec] of Object.entries(mails))
  for (const v of variants)
    writeFileSync(`${out}${name}.${v.key}.html`, renderMail(spec, v));
console.log('mails:', Object.keys(mails).length * variants.length);
