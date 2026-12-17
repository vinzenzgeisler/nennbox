import { expect, test } from '@playwright/test';

test('without the flag there is no preview endpoint or visible sign-in hint', async ({
  page,
  request,
}) => {
  const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
  expect(
    (
      await request.post(api + '/public/preview-mailbox', {
        data: { ticket: 'not-a-ticket' },
      })
    ).status(),
  ).toBe(404);
  const config = await (await request.get(api + '/auth/config')).json();
  expect(config).not.toHaveProperty('previewMailbox');
  await page.goto('/app');
  await expect(
    page.getByRole('heading', { name: 'Anmelden', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('VORSCHAU', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Vorschau: Code')).toHaveCount(0);
});
