// Renders the PWA icons from the brand app icon (packages/ui/src/brand/app-icon.svg).
// The glyph already sits inside the 80 % maskable safe zone, so one source serves
// the "any" and the "maskable" icons. Run: node scripts/generate-pwa-icons.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const root = new URL('../', import.meta.url);
const source = await readFile(
  new URL('packages/ui/src/brand/app-icon.svg', root),
  'utf8',
);
const out = new URL('packages/app/public/icons/', root);
await mkdir(out, { recursive: true });
const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
];
const browser = await chromium.launch();
try {
  for (const [name, size] of targets) {
    const page = await browser.newPage({
      viewport: { width: size, height: size },
      deviceScaleFactor: 1,
    });
    await page.setContent(
      `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
    );
    await writeFile(new URL(name, out), await page.screenshot({ type: 'png' }));
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(new URL('icon.svg', out), source);
