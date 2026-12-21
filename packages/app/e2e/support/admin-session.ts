import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { readFileSync } from 'node:fs';

export const adminEmail = () =>
  process.env.COMMUNITY_ADMIN_EMAIL ?? 'admin@nennbox.local';
const mailpit = () =>
  process.env.NENNBOX_MAILPIT_URL ??
  process.env.COMMUNITY_MAILPIT_BASE_URL ??
  'http://localhost:8025';
export const sessionCookieName = '__Host-nennbox-session';

async function signInMessages(email: string) {
  const list = (await (
    await fetch(
      `${mailpit()}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    )
  ).json()) as { messages?: { ID: string; Created: string }[] };
  return list.messages ?? [];
}

/** Snapshot before resending, so clock tolerance cannot select a consumed old code. */
export async function existingSignInMailIds(email: string) {
  return new Set((await signInMessages(email)).map((item) => item.ID));
}

/** The newest six-digit sign-in code mailed to `email` after `since` (ms epoch). */
export async function latestSignInCode(
  email: string,
  since: number,
  excludedMessageIds: ReadonlySet<string> = new Set(),
): Promise<string> {
  let code = '';
  await expect
    .poll(
      async () => {
        const fresh = (await signInMessages(email))
          .filter(
            (item) =>
              !excludedMessageIds.has(item.ID) &&
              Date.parse(item.Created) >= since - 2000,
          )
          .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created));
        for (const item of fresh) {
          const body = (await (
            await fetch(`${mailpit()}/api/v1/message/${item.ID}`)
          ).json()) as { Text?: string; Subject?: string };
          if (!/Anmeldecode|sign-in code/i.test(body.Subject ?? '')) continue;
          code = body.Text?.match(/\b(\d{6})\b/)?.[1] ?? '';
          if (code) return true;
        }
        return false;
      },
      { timeout: 60_000, message: `sign-in code mail for ${email}` },
    )
    .toBe(true);
  return code;
}

/** Drives the real German sign-in screen: address, mailed code, administration. */
export async function signInThroughUi(
  page: Page,
  email = adminEmail(),
  startPath = '/app',
): Promise<void> {
  await page.goto(startPath);
  await page.getByLabel('E-Mail-Adresse').fill(email);
  const requested = Date.now();
  await page.getByRole('button', { name: 'Weiter' }).click();
  const code = await latestSignInCode(email, requested);
  await page.getByLabel('Sechsstelliger Code').fill(code);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
}

/** First start: the setup page claims the administrator with the operator's token. */
export async function claimFirstAdministrator(
  page: Page,
  token: string,
  email = adminEmail(),
): Promise<void> {
  await page.goto(`/setup#token=${token}`);
  await page.getByLabel('E-Mail-Adresse').fill(email);
  const requested = Date.now();
  await page.getByRole('button', { name: 'Weiter' }).click();
  const code = await latestSignInCode(email, requested);
  await page.getByLabel('Sechsstelliger Code').fill(code);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  const clubName = page.getByLabel('Name des Vereins');
  await clubName.waitFor();
  if (!(await clubName.inputValue())) await clubName.fill('NENNBOX');
  await page.getByRole('button', { name: 'Speichern und weiter' }).click();
  await page.getByRole('button', { name: 'Trotzdem weiter' }).click();
}

/** Administrator session established once by global setup (see global-setup.ts). */
export function adminStorageState(): string {
  const path = process.env.NENNBOX_ADMIN_STORAGE_STATE;
  if (!path) throw new Error('Global setup did not provide an admin session');
  return path;
}

const appOrigin = () =>
  new URL(process.env.NENNBOX_APP_URL ?? 'http://localhost:5173').origin;

/** The cookies exactly as the browser stored them during the one real sign-in. */
function adminCookies(): Parameters<BrowserContext['addCookies']>[0] {
  const state = JSON.parse(readFileSync(adminStorageState(), 'utf8')) as {
    cookies: Parameters<BrowserContext['addCookies']>[0];
  };
  return state.cookies;
}

/** Signs the page's context in as the administrator without a second code round trip. */
export async function signInAsAdmin(page: Page, path = '/app'): Promise<void> {
  await page.context().addCookies(adminCookies());
  await page.goto(path);
}

export async function newAdminContext(
  browser: Browser,
): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: 'de-DE' });
  await context.addCookies(adminCookies());
  return context;
}

/**
 * Credentials for direct API calls from test code: the administrator's session
 * cookie plus the canonical Origin that every cookie-authenticated write needs.
 */
export async function adminApiHeaders(
  context: BrowserContext,
): Promise<Record<string, string>> {
  const cookie = (await context.cookies()).find(
    (item) => item.name === sessionCookieName,
  );
  if (!cookie) throw new Error('No administrator session in this browser');
  return {
    cookie: `${sessionCookieName}=${cookie.value}`,
    origin: appOrigin(),
  };
}

/** Event setup lives in settings since the menu rework: Einstellungen, then "Eckdaten, Klassen und Gebühren". */
export async function openEventSetup(page: Page): Promise<void> {
  // Phone (#316): the settings sit in the account sheet behind the profile button.
  const account = page.getByRole('button', { name: 'Konto', exact: true });
  const settings = page.getByRole('button', {
    name: 'Einstellungen',
    exact: true,
  });
  // reload() resolves before React has rendered the navigation. Wait for either
  // real entry point before choosing a route; absence during boot is not desktop.
  await expect(account.or(settings).first()).toBeVisible();
  if (await account.isVisible()) {
    await account.click();
    await page
      .getByRole('dialog', { name: 'Konto' })
      .getByRole('button', { name: 'Einstellungen', exact: true })
      .click();
  } else
    await page
      .getByRole('button', { name: 'Einstellungen', exact: true })
      .click();
  await page
    .getByRole('button', { name: 'Eckdaten, Klassen und Gebühren' })
    .click();
}
