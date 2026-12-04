import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { permissionsForRole } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createPrintDocumentRepository } from './print-documents.js';
import { createEntryStatusDimensionRepository } from './entry-status-dimensions.js';
import { createEntryRepository } from './entry-repository.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('single waiver source', () => {
  it('migration preserves existing signatures and imports legacy receipts', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    const client = await pool.connect();
    try {
      const a = await seed('legacy-signed');
      const b = await seed('legacy-receipt');
      await client.query('BEGIN');
      await client.query(
        'ALTER TABLE entry ADD COLUMN waiver_received boolean NOT NULL DEFAULT false',
      );
      await client.query(
        "INSERT INTO entry_status_dimension_value(organization_id,event_id,entry_id,dimension,value) VALUES($1,$2,$3,'waiver','bf_signed') ON CONFLICT (organization_id,entry_id,dimension) DO UPDATE SET value='bf_signed'",
        [a.org.id, a.event.id, a.entry.id],
      );
      await client.query('UPDATE entry SET waiver_received=true WHERE id=$1', [
        b.entry.id,
      ]);
      const statements = readFileSync(
        new URL(
          '../migrations/0064_print_document_invariants.sql',
          import.meta.url,
        ),
        'utf8',
      ).split('--> statement-breakpoint');
      for (const statement of statements.slice(0, 3))
        await client.query(statement);
      const rows = await client.query(
        'SELECT entry_id,value FROM entry_status_dimension_value WHERE entry_id=ANY($1::uuid[])',
        [[a.entry.id, b.entry.id]],
      );
      expect(rows.rows).toEqual(
        expect.arrayContaining([
          { entry_id: a.entry.id, value: 'bf_signed' },
          { entry_id: b.entry.id, value: 'f_signed' },
        ]),
      );
      expect(
        (
          await client.query(
            'SELECT actor FROM entry_status_dimension_audit WHERE entry_id=$1',
            [b.entry.id],
          )
        ).rows,
      ).toEqual([{ actor: 'migration' }]);
    } finally {
      await client.query('ROLLBACK');
      client.release();
      await seed.cleanup();
      await pool.end();
    }
  });

  it('projects existing signed dimensions and audits both authorized write paths consistently', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const a = await seed('waiver-review');
      const ctx = {
        ...a.ctx,
        permissions: permissionsForRole('scrutineer'),
        subject: { issuer: 'test', subject: 'inspector' },
      };
      const dimensions = createEntryStatusDimensionRepository(db);
      const print = createPrintDocumentRepository(db);
      const read = createEntryRepository(db);
      await dimensions.transition(
        ctx,
        a.entry.id,
        'waiver',
        'f_signed',
        'inspector',
        'paper received',
      );
      expect((await read.getById(ctx, a.entry.id))?.waiverReceived).toBe(true);
      expect(
        await print.listEntries(ctx, a.event.id, { waiverReceived: true }),
      ).toHaveLength(1);
      expect(await print.markWaiver(ctx, a.event.id, a.entry.id, false)).toBe(
        true,
      );
      const entry = await read.getById(ctx, a.entry.id);
      expect(entry?.waiverReceived).toBe(false);
      expect(
        entry?.statusProjection?.dimensions.find((d) => d.key === 'waiver')
          ?.value,
      ).toBe('f_pending');
      expect(await print.markWaiver(ctx, a.event.id, a.entry.id, true)).toBe(
        true,
      );
      expect((await read.getById(ctx, a.entry.id))?.waiverReceived).toBe(true);
      const audit = await pool.query(
        'select * from entry_status_dimension_audit where entry_id=$1 order by occurred_at',
        [a.entry.id],
      );
      expect(audit.rows).toHaveLength(3);
      expect(audit.rows[2]).toMatchObject({
        actor: 'test#inspector',
        from_value: 'f_pending',
        to_value: 'f_signed',
      });
      await expect(
        print.markWaiver(
          { ...ctx, permissions: new Set(['entry:write']) },
          a.event.id,
          a.entry.id,
          true,
        ),
      ).rejects.toThrow('Forbidden');
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});
