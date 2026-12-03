import { chromium, type FullConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  claimFirstAdministrator,
  signInThroughUi,
} from './support/admin-session.js';

/**
 * One real browser sign-in for the whole run (parallel workers would otherwise
 * invalidate each other's codes). Fresh stacks claim the administrator through
 * the setup page; a restored or reused stack signs in normally.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = String(
    config.projects[0]?.use.baseURL ??
      process.env.NENNBOX_APP_URL ??
      'http://127.0.0.1:5173',
  );
  const browser = await chromium.launch();
  const context = await browser.newContext({ baseURL, locale: 'de-DE' });
  const page = await context.newPage();
  const settings = (await (await fetch(`${baseURL}/auth/config`)).json()) as {
    setup?: boolean;
  };
  const token = process.env.NENNBOX_SETUP_TOKEN;
  if (settings.setup && token) await claimFirstAdministrator(page, token);
  else await signInThroughUi(page);
  await page
    .getByRole('heading', { level: 1, name: 'Nennungen' })
    .waitFor({ timeout: 60_000 });
  const path = join(mkdtempSync(join(tmpdir(), 'nennbox-e2e-')), 'admin.json');
  await context.storageState({ path });
  process.env.NENNBOX_ADMIN_STORAGE_STATE = path;
  await browser.close();
}
