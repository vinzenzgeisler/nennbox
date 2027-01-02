// Usage: npx tsx scripts/audit-artifacts/images.ts [outDir]
// Renders mails (600px, light+dark) and PDF pages to PNG. Needs pdftoppm + Playwright Chromium.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';

const src = new URL('../../docs/testing/artifact-audit/', import.meta.url)
  .pathname;
const out =
  process.argv[2] ?? `${homedir()}/Developer/msc/review/artifact-audit`;
mkdirSync(`${out}/mails`, { recursive: true });
mkdirSync(`${out}/pdfs`, { recursive: true });

const browser = await chromium.launch();
for (const scheme of ['light', 'dark'] as const) {
  const ctx = await browser.newContext({
    viewport: { width: 600, height: 800 },
    colorScheme: scheme,
  });
  const page = await ctx.newPage();
  for (const f of readdirSync(`${src}mails`).filter((n) =>
    n.endsWith('.html'),
  )) {
    await page.goto(`file://${src}mails/${f}`);
    await page.screenshot({
      path: `${out}/mails/${f.replace('.html', '')}.${scheme}.png`,
      fullPage: true,
    });
  }
  await ctx.close();
}
await browser.close();
for (const f of readdirSync(`${src}pdfs`).filter((n) => n.endsWith('.pdf'))) {
  const base = f.replace('.pdf', '');
  execFileSync('pdftoppm', [
    '-png',
    '-r',
    '80',
    `${src}pdfs/${f}`,
    `${out}/pdfs/${base}`,
  ]);
}
console.log('images ->', out);
