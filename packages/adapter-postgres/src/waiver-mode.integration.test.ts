import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { permissionsForRole } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createPrintDocumentRepository } from './print-documents.js';
import { createEntryRepository } from './entry-repository.js';
import { workbasketSeed } from './workbasket-test-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const migration = readFileSync(
  new URL('../migrations/0093_event_waiver_mode.sql', import.meta.url),
  'utf8',
);

describe.skipIf(!url)('event waiver mode', () => {
  it('migration keeps existing events on advance while new events default to on_site', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    const client = await pool.connect();
    try {
      const existing = await seed('waiver-mode-migration');
      await client.query('BEGIN');
      await client.query('ALTER TABLE event DROP COLUMN waiver_mode');
      for (const statement of migration.split('--> statement-breakpoint'))
        await client.query(statement);
      expect(
        (
          await client.query('SELECT waiver_mode FROM event WHERE id=$1', [
            existing.event.id,
          ])
        ).rows,
      ).toEqual([{ waiver_mode: 'advance' }]);
      expect(
        (
          await client.query(
            `SELECT column_default FROM information_schema.columns
             WHERE table_name='event' AND column_name='waiver_mode'`,
          )
        ).rows,
      ).toEqual([{ column_default: "'on_site'::text" }]);
      await expect(
        client.query('UPDATE event SET waiver_mode=$1 WHERE id=$2', [
          'sometimes',
          existing.event.id,
        ]),
      ).rejects.toThrow(/event_waiver_mode_check/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
      await seed.cleanup();
      await pool.end();
    }
  });

  it('stores the mode per event, tenant-scoped, and projects it on entries', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const a = await seed('waiver-mode-a');
      const b = await seed('waiver-mode-b');
      const ctx = {
        ...a.ctx,
        permissions: permissionsForRole('admin'),
        subject: { issuer: 'test', subject: 'office' },
      };
      const print = createPrintDocumentRepository(db);
      const read = createEntryRepository(db);
      const waiver = async () =>
        (await read.getById(ctx, a.entry.id))?.statusProjection;
      const dimension = async () =>
        (await waiver())?.dimensions.find((item) => item.key === 'waiver');
      const setDays = (days: number) =>
        pool.query(
          `UPDATE event SET starts_on=current_date + $1::int, ends_on=current_date + $1::int WHERE id=$2`,
          [days, a.event.id],
        );
      const settings = (await print.getSettings(ctx, a.event.id))!;
      const save = (waiverMode?: 'on_site' | 'advance' | 'off') =>
        print.saveSettings(ctx, a.event.id, {
          waiverText: settings.waiverText,
          stations: settings.stations,
          fields: settings.fields,
          ...(waiverMode ? { waiverMode } : {}),
        });

      expect(settings.waiverMode).toBe('on_site');
      await setDays(30);
      expect(await dimension()).toMatchObject({
        meaning: 'in_progress',
        deferred: true,
      });
      await setDays(0);
      expect(await dimension()).toMatchObject({ meaning: 'missing' });

      expect(await save('advance')).toBe(true);
      await setDays(30);
      expect(await dimension()).toMatchObject({ meaning: 'missing' });

      expect(await save('off')).toBe(true);
      expect(await dimension()).toMatchObject({
        meaning: 'not_relevant',
        required: false,
      });
      const entry = await read.getById(ctx, a.entry.id);
      expect(
        entry?.documentProjection?.lines.some((l) => l.kind === 'waiver'),
      ).toBe(false);

      // Saving without a mode keeps the stored one.
      expect(await save()).toBe(true);
      expect((await print.getSettings(ctx, a.event.id))?.waiverMode).toBe(
        'off',
      );

      // A foreign tenant can neither read nor change the mode.
      expect(await print.getSettings(b.ctx, a.event.id)).toBeNull();
      expect(
        await print.saveSettings(b.ctx, a.event.id, {
          waiverText: 'x',
          stations: ['paperwork'],
          fields: ['driver'],
          waiverMode: 'advance',
        }),
      ).toBe(false);
      expect((await print.getSettings(ctx, a.event.id))?.waiverMode).toBe(
        'off',
      );
      await expect(
        print.saveSettings(ctx, a.event.id, {
          ...settings,
          waiverMode: 'sometimes' as never,
        }),
      ).rejects.toThrow('Invalid print settings');
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});
