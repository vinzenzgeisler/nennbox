// Rendert assets/logo.svg nach assets/logo.png (für Mail und PDF).
import { chromium } from 'playwright';
const dir = new URL('./assets/', import.meta.url).pathname;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 96, height: 96 }, deviceScaleFactor: 2 });
await p.goto(`file://${dir}logo.svg`);
await p.screenshot({ path: `${dir}logo.png`, omitBackground: true });
await b.close();
