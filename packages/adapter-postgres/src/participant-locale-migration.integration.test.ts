import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('prepared participant locale migration', () => {
  it('preserves legacy DE/EN, nullable groups and defaults while widening only allowed locales', async () => {
    const { pool } = await createDatabase(url!);
    const client = await pool.connect();
    try {
      await client.query(
        "CREATE TEMP TABLE passenger_locale_legacy (language text NOT NULL DEFAULT 'de', CONSTRAINT entry_passenger_language_check CHECK (language in ('de','en')))",
      );
      await client.query(
        "CREATE TEMP TABLE group_locale_legacy (language text, CONSTRAINT registration_group_language_check CHECK (language is null or language in ('de','en')))",
      );
      await client.query(
        "CREATE TEMP TABLE outbox_locale_legacy (locale text NOT NULL, CONSTRAINT email_outbox_locale_check CHECK (locale in ('de','en')))",
      );
      await client.query(
        "INSERT INTO passenger_locale_legacy VALUES ('de'), ('en')",
      );
      await client.query(
        "INSERT INTO group_locale_legacy VALUES ('de'), ('en'), (NULL)",
      );
      await client.query(
        "INSERT INTO outbox_locale_legacy VALUES ('de'), ('en')",
      );
      const migration = await readFile(
        new URL('../migrations/0099_passenger_locales.sql', import.meta.url),
        'utf8',
      );
      await client.query(
        migration
          .replaceAll('"entry_passenger"', '"passenger_locale_legacy"')
          .replaceAll('"registration_group"', '"group_locale_legacy"')
          .replaceAll('"email_outbox"', '"outbox_locale_legacy"'),
      );
      expect(
        (await client.query('SELECT language FROM passenger_locale_legacy'))
          .rows,
      ).toEqual([{ language: 'de' }, { language: 'en' }]);
      expect(
        (await client.query('SELECT language FROM group_locale_legacy')).rows,
      ).toEqual([{ language: 'de' }, { language: 'en' }, { language: null }]);
      expect(
        (await client.query('SELECT locale FROM outbox_locale_legacy')).rows,
      ).toEqual([{ locale: 'de' }, { locale: 'en' }]);
      await client.query('INSERT INTO passenger_locale_legacy DEFAULT VALUES');
      expect(
        (
          await client.query('SELECT language FROM passenger_locale_legacy')
        ).rows.at(-1),
      ).toEqual({ language: 'de' });
      for (const table of [
        'passenger_locale_legacy',
        'group_locale_legacy',
        'outbox_locale_legacy',
      ]) {
        await client.query('INSERT INTO ' + table + " VALUES ('cs'), ('pl')");
        await expect(
          client.query('INSERT INTO ' + table + " VALUES ('fr')"),
        ).rejects.toMatchObject({ code: '23514' });
      }
    } finally {
      client.release();
      await pool.end();
    }
  });
});
