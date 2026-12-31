import { expect, test } from '@playwright/test';

// #464: in the production build the service worker installs on the first visit and claims the
// page. That used to reload it after `/setup#token=` had been consumed, so the first-start link
// fell back to the token form. Needs the production bundle (the dev server registers no worker).
test('setup link keeps its token through the first service worker takeover', async ({
  page,
  request,
  baseURL,
}) => {
  const dev = await request.get(`${baseURL}/@vite/client`);
  test.skip(
    (dev.headers()['content-type'] ?? '').includes('javascript'),
    'Service worker only exists in the production build',
  );
  // Setup is closed once the stack has an administrator; the page itself is what is under test.
  await page.route('**/auth/config', async (route) => {
    const response = await route.fetch();
    const config = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...config, setup: true } });
  });
  const token = 'A'.repeat(43);
  await page.goto(`/setup#token=${token}`);
  const email = page.getByLabel('E-Mail-Adresse');
  await expect(email).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { setupProbe: number }).setupProbe = 1;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForTimeout(1500);
  expect(
    await page.evaluate(
      () => (window as unknown as { setupProbe?: number }).setupProbe,
    ),
  ).toBe(1);
  await expect(email).toBeVisible();
  await expect(page.locator('input[name="setup-token"]')).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
});
