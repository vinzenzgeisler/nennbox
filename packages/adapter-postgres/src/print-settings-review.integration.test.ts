import { describe, expect, it } from 'vitest';
import { defaultPrintDocumentSettings } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createPrintDocumentRepository } from './print-documents.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { eventPrintSettings } from './schema/print-documents.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('print settings storage invariants', () => {
  it('rejects empty and duplicate settings through adapter and database', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const a = await seed('settings-review');
      const repo = createPrintDocumentRepository(db);
      for (const invalid of [
        { waiverText: '' },
        { waiverText: '   ' },
        { stations: [] },
        { fields: [] },
        { stations: ['paperwork', 'paperwork'] },
        { fields: ['driver', 'driver'] },
      ]) {
        const settings = { ...defaultPrintDocumentSettings(), ...invalid };
        await expect(
          repo.saveSettings(a.ctx, a.event.id, settings),
        ).rejects.toThrow('Invalid print settings');
        await expect(
          db.insert(eventPrintSettings).values({
            organizationId: a.org.id,
            eventId: a.event.id,
            ...settings,
          }),
        ).rejects.toThrow();
      }
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});
