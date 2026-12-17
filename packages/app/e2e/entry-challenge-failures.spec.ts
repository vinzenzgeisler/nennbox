import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { adminApiHeaders, newAdminContext } from './support/admin-session.js';
import { chooseEventById } from './support/phone.js';
import { expireStepUp, withDatabase } from './support/database.js';
import { registerAndMailLink } from './support/participant-mail-link.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';

/**
 * #321: failed security questions of the participant show in the entry history
 * of the office, summarised and without the typed answer; a hard lock shows as
 * a state with the hint that the participant lifts it with the mail code.
 */
test('office sees failed security questions in the history, summarised and without content', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(300_000);
  const { link, address, name } = await registerAndMailLink(
    page,
    request,
    true,
  );
  const wrongAnswers = ['10115', '20095', '80331'];

  const portalContext = await browser.newContext({ locale: 'de-DE' });
  const portal = await portalContext.newPage();
  await portal.goto(link);
  await expect(
    portal.getByRole('heading', { level: 1, name, exact: true }),
  ).toBeVisible({
    timeout: 60_000,
  });
  // The loading shell already has a heading; wait for redeem and session loading
  // to finish before expiring that session and reloading (which aborts requests).
  await expect(portal).toHaveURL(/\/my-entry$/);
  await expect(
    portal
      .locator('details > summary', { hasText: 'Angaben und Änderungsanträge' })
      .first(),
  ).toBeVisible();
  // A link younger than 15 minutes unlocks on its own: let that window run out.
  await expireStepUp(address);
  await portal.reload();
  await portal
    .locator('details > summary', { hasText: 'Angaben und Änderungsanträge' })
    .first()
    .click();
  await portal.getByRole('button', { name: 'Anzeigen', exact: true }).click();
  const dialog = portal.getByRole('dialog');
  for (const [index, answer] of wrongAnswers.entries()) {
    await dialog.getByLabel('Postleitzahl').fill(answer);
    await dialog.getByRole('button', { name: 'Anzeigen', exact: true }).click();
    await expect(dialog).toContainText(`Du hast noch ${4 - index} Versuche`);
  }

  // Find the registration of this run in the administration.
  const adminContext = await newAdminContext(browser);
  const adminPage = await adminContext.newPage();
  const events = (await (
    await adminContext.request.get(`${api}/admin/events`, {
      headers: await adminApiHeaders(adminContext),
    })
  ).json()) as
    | Array<{ id: string; slug: string }>
    | { items: Array<{ id: string; slug: string }> };
  const slug = `plink-${address.split('@')[0]!.slice('plink-'.length)}`;
  const eventId = (Array.isArray(events) ? events : events.items).find(
    (event) => event.slug === slug,
  )!.id;

  const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (evidence) mkdirSync(evidence, { recursive: true });
  const openHistory = async (width: number) => {
    await adminPage.setViewportSize({ width, height: 1000 });
    await adminPage.goto('/app');
    await expect(
      adminPage.getByRole('heading', { level: 1, name: 'Nennungen' }),
    ).toBeVisible({ timeout: 15_000 });
    await chooseEventById(adminPage, eventId);
    const phone = width < 600;
    const row = adminPage
      .locator(phone ? '.nb-mrow' : '.nb-entry-list-row')
      .first();
    await expect(row).toBeVisible();
    if (phone) await row.locator('[data-entry-action]').click();
    else await row.locator('[data-entry-action]').dblclick();
    const detail = adminPage.locator('.nb-entry-page');
    await expect(detail).toBeVisible();
    await detail.getByRole('tab', { name: 'Verlauf', exact: true }).click();
    return detail;
  };

  // 1. Three wrong answers: one summarised entry, no lock yet.
  let detail = await openHistory(1440);
  const history = adminPage.getByRole('region', { name: 'Verlauf' });
  await expect(history).toContainText(
    /Sicherheitsabfrage: 3 falsche Antworten \(\d\d\.\d\d\., \d\d:\d\d(–\d\d:\d\d)?\)/,
  );
  await expect(history.getByText(/Sicherheitsabfrage: \d falsche/)).toHaveCount(
    1,
  );
  await expect(detail).not.toContainText('gesperrt');
  for (const answer of wrongAnswers)
    await expect(adminPage.locator('body')).not.toContainText(answer);

  // 2. The hard lock (15 wrong answers over several sessions) cannot be driven
  //    through the UI within its rate limit: write the audit rows it would write.
  await withDatabase(async (query) => {
    const group = (
      await query(
        `SELECT id, organization_id, event_id FROM registration_group WHERE contact_email = $1`,
        [address],
      )
    ).rows[0] as { id: string; organization_id: string; event_id: string };
    const sessionId = (
      await query(
        `SELECT id FROM driver_portal_session WHERE registration_group_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [group.id],
      )
    ).rows[0].id as string;
    // Five wrong answers per session at most: two more in the real session,
    // then two further sessions with five each (3 + 2 + 5 + 5 = 15).
    const sessions = [
      { id: sessionId, extra: 2, minutes: 0 },
      { id: randomUUID(), extra: 5, minutes: -120 },
      { id: randomUUID(), extra: 5, minutes: -60 },
    ];
    for (const session of sessions)
      for (let i = 0; i < session.extra; i++)
        await query(
          `INSERT INTO driver_portal_audit_event(organization_id,event_id,registration_group_id,session_id,action,occurred_at)
           VALUES($1,$2,$3,$4,'challenge-fail', now() + make_interval(mins => $5, secs => $6))`,
          [
            group.organization_id,
            group.event_id,
            group.id,
            session.id,
            session.minutes,
            i,
          ],
        );
    await query(
      `INSERT INTO driver_portal_audit_event(organization_id,event_id,registration_group_id,session_id,action,occurred_at)
       VALUES($1,$2,$3,$4,'challenge-lock', now() + interval '1 minute')`,
      [group.organization_id, group.event_id, group.id, sessionId],
    );
  });
  for (const width of [1440, 390]) {
    detail = await openHistory(width);
    const lock = detail.getByRole('status').filter({
      hasText: 'Sicherheitsabfrage gesperrt',
    });
    await expect(lock).toBeVisible();
    await expect(lock).toContainText('Code per Mail');
    const windows = adminPage
      .getByRole('region', { name: 'Verlauf' })
      .getByText(/Sicherheitsabfrage: 5 falsche Antworten/);
    await expect(windows).toHaveCount(3);
    await expect(
      adminPage
        .getByRole('region', { name: 'Verlauf' })
        .getByText('Sicherheitsabfrage gesperrt nach 15 falschen Antworten'),
    ).toBeVisible();
    // The office only sees the state: no unlock action.
    await expect(
      adminPage.getByRole('button', { name: /entsperr/i }),
    ).toHaveCount(0);
    for (const answer of wrongAnswers)
      await expect(adminPage.locator('body')).not.toContainText(answer);
    if (evidence)
      await adminPage.screenshot({
        path: `${evidence}/entry-challenge-history-${width}.png`,
        fullPage: true,
      });
    await detail.getByRole('tab', { name: /^Übersicht/ }).click();
    await expect(
      detail
        .getByRole('status')
        .filter({ hasText: 'Sicherheitsabfrage gesperrt' }),
    ).toBeVisible();
    if (evidence)
      await adminPage.screenshot({
        path: `${evidence}/entry-challenge-overview-${width}.png`,
        fullPage: true,
      });
  }
  await adminContext.close();
  await portalContext.close();
});
