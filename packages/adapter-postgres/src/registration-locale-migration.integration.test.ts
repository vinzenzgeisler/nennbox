import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('registration locale migration', () => {
  it('preserves actual legacy languages and evidence while accepting only the four prepared locales', async () => {
    const { pool } = await createDatabase(url!);
    const client = await pool.connect();
    try {
      await client.query(
        "CREATE TEMP TABLE draft_locale_legacy (language text NOT NULL, payload text NOT NULL, CONSTRAINT registration_form_draft_language_check CHECK (language in ('de','en')))",
      );
      await client.query(
        "CREATE TEMP TABLE evidence_locale_legacy (language text NOT NULL, payload text NOT NULL, CONSTRAINT consent_evidence_language_check CHECK (language in ('de','en')))",
      );
      for (const table of ['draft_locale_legacy', 'evidence_locale_legacy'])
        await client.query(
          'INSERT INTO ' +
            table +
            " VALUES ('de','Original DE'), ('en','Original EN')",
        );
      const migration = await readFile(
        new URL('../migrations/0100_registration_locales.sql', import.meta.url),
        'utf8',
      );
      await client.query(
        migration
          .replaceAll('"registration_form_draft"', '"draft_locale_legacy"')
          .replaceAll('"consent_evidence"', '"evidence_locale_legacy"'),
      );
      for (const table of ['draft_locale_legacy', 'evidence_locale_legacy']) {
        expect((await client.query('SELECT * FROM ' + table)).rows).toEqual([
          { language: 'de', payload: 'Original DE' },
          { language: 'en', payload: 'Original EN' },
        ]);
        await client.query(
          'INSERT INTO ' +
            table +
            " VALUES ('cs','Original CS'), ('pl','Original PL')",
        );
        await expect(
          client.query(
            'INSERT INTO ' + table + " VALUES ('fr','Unrecognized')",
          ),
        ).rejects.toMatchObject({ code: '23514' });
        await expect(
          client.query('INSERT INTO ' + table + " VALUES (NULL,'No language')"),
        ).rejects.toMatchObject({ code: '23502' });
      }
    } finally {
      client.release();
      await pool.end();
    }
  });
});
