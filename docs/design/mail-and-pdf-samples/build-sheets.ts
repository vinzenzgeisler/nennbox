// Usage: npx tsx docs/design/mail-and-pdf-samples/build-sheets.ts [outDir]
// Kontaktbögen (JPEG, 1400 px, je 6 Stücke): Zeile = Muster, Spalte = Variante. Braucht Playwright + pdftoppm.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { variants } from './lib.js';
import { mails } from './mails.js';

const src = new URL('./', import.meta.url).pathname;
const out = process.argv[2] ?? `${homedir()}/Developer/msc/review/design-509`;
const tmp = `${out}/single`;
mkdirSync(tmp, { recursive: true });
const browser = await chromium.launch();
for (const scheme of ['light', 'dark'] as const) {
  const page = await (
    await browser.newContext({ viewport: { width: 600, height: 800 }, colorScheme: scheme })
  ).newPage();
  for (const f of readdirSync(`${src}mails`)) {
    await page.goto(`file://${src}mails/${f}`);
    await page.screenshot({ path: `${tmp}/${f.replace('.html', '')}.${scheme}.png`, fullPage: true });
  }
}
const pdfRows: string[][] = [];
for (const n of ['nennbestaetigung', 'zahlungsbeleg', 'kassenabschluss'])
  for (const v of variants)
    execFileSync('pdftoppm', ['-png', '-r', '70', `${src}pdfs/${n}.${v.key}.pdf`, `${tmp}/${n}.${v.key}`]);
const pages = (n: string, p: number) => variants.map((v) => `${tmp}/${n}.${v.key}-${p}.png`);
pdfRows.push(pages('nennbestaetigung', 1), pages('zahlungsbeleg', 1));
const sheets: [string, string[][]][] = [];
const names = Object.keys(mails);
for (const scheme of ['light', 'dark'])
  for (let i = 0; i < names.length; i += 2)
    sheets.push([
      `mails-${scheme}-${i / 2 + 1}`,
      names.slice(i, i + 2).map((n) => variants.map((v) => `${tmp}/${n}.${v.key}.${scheme}.png`)),
    ]);
sheets.push(['pdfs-1', pdfRows], ['pdfs-2', [pages('kassenabschluss', 1), pages('kassenabschluss', 2)]]);
const page = await (await browser.newContext({ viewport: { width: 1400, height: 600 } })).newPage();
for (const [name, rows] of sheets) {
  const html = `<body style="margin:0;background:#888;font:14px sans-serif"><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px">${rows
    .flat()
    .map((f) => `<img src="file://${f}" style="width:100%;object-fit:contain;object-position:top;background:#fff">`)
    .join('')}</div>`;
  writeFileSync(`${tmp}/sheet.html`, html);
  await page.goto(`file://${tmp}/sheet.html`);
  await page.screenshot({ path: `${out}/sheet-${name}.jpg`, type: 'jpeg', quality: 82, fullPage: true });
}
await browser.close();
console.log('sheets:', sheets.length, out);
