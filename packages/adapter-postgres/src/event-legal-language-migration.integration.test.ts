import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { evaluateEventOpenReadiness } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const migrations = fileURLToPath(new URL('../migrations', import.meta.url));
const term = (
  language: 'de' | 'en',
  key = 'participation',
  required = true,
) => ({
  key,
  language,
  required,
  version: '1',
  text: language === 'de' ? 'Eigener Rechtstext' : 'Authored legal text',
  hash: 'unchanged',
});

describe.skipIf(!url)('existing event legal language migration', () => {
  it('narrows only existing offered languages, preserves participant data and leaves future defaults unchanged', async () => {
    const name = 'legal_languages_' + crypto.randomUUID().replaceAll('-', '');
    const admin = new Pool({ connectionString: url! });
    const folder = mkdtempSync(join(tmpdir(), 'legal-languages-'));
    await admin.query('CREATE DATABASE ' + name);
    const target = new URL(url!);
    target.pathname = '/' + name;
    const { db, pool } = await createDatabase(target.toString());
    try {
      cpSync(migrations, folder, { recursive: true });
      const journal = JSON.parse(
        readFileSync(join(folder, 'meta/_journal.json'), 'utf8'),
      );
      journal.entries = journal.entries.filter(
        (entry: { idx: number }) => entry.idx < 101,
      );
      writeFileSync(
        join(folder, 'meta/_journal.json'),
        JSON.stringify(journal),
      );
      await migrate(drizzle(pool), { migrationsFolder: folder });
      const seed = await workbasketSeed(db)('legal-migration');
      const terms = [term('de')];
      await pool.query('UPDATE event SET consent_terms=$2 WHERE id=$1', [
        seed.event.id,
        JSON.stringify(terms),
      ]);
      await pool.query(
        "UPDATE registration_group SET language='en' WHERE id=$1",
        [seed.group.id],
      );
      await pool.query(
        "INSERT INTO registration_form_draft(organization_id,event_id,email_normalized,recipient_email,language,draft_data,resume_token_hash,expires_at) VALUES($1,$2,'legacy-109h@example.test','legacy-109h@example.test','en',$3,$4,now()+interval '1 day')",
        [
          seed.org.id,
          seed.event.id,
          JSON.stringify({ original: 'English draft' }),
          'a'.repeat(64),
        ],
      );
      await pool.query(
        "INSERT INTO consent_evidence(organization_id,event_id,registration_group_id,text_key,text_version,language,text_hash,text_snapshot,accepted_at) VALUES($1,$2,$3,'participation','1','en',$4,'Original English consent',now())",
        [
          seed.org.id,
          seed.event.id,
          seed.group.id,
          createHash('sha256').update('Original English consent').digest('hex'),
        ],
      );
      const cases = [
        {
          slug: 'bilingual',
          terms: [term('de'), term('en')],
          languages: ['de', 'en'],
          expected: ['de', 'en'],
          ready: true,
        },
        {
          slug: 'required-key',
          terms: [term('de'), term('en'), term('de', 'privacy')],
          languages: ['de', 'en'],
          expected: ['de'],
          ready: true,
        },
        {
          slug: 'optional-key',
          terms: [term('de'), term('en'), term('de', 'photo', false)],
          languages: ['de', 'en'],
          expected: ['de', 'en'],
          ready: true,
        },
        {
          slug: 'english-only',
          terms: [term('en')],
          languages: ['en'],
          expected: ['en'],
          ready: true,
        },
        {
          slug: 'no-text',
          terms: [],
          languages: ['de', 'en'],
          expected: ['de'],
          ready: false,
        },
        {
          slug: 'empty-english',
          terms: [term('de'), { ...term('en'), text: ' \n\t' }],
          languages: ['de', 'en'],
          expected: ['de'],
          ready: true,
        },
        {
          slug: 'not-offered',
          terms: [term('de'), term('en')],
          languages: ['de'],
          expected: ['de'],
          ready: true,
        },
      ];
      const ids: string[] = [];
      for (const test of cases) {
        const result = await pool.query(
          "INSERT INTO event(organization_id,slug,name,starts_on,ends_on,consent_terms,languages) VALUES($1,$2,$2,'2030-01-01','2030-01-02',$3,$4) RETURNING id",
          [seed.org.id, test.slug, JSON.stringify(test.terms), test.languages],
        );
        ids.push(result.rows[0].id);
      }
      const snapshot = async () =>
        (
          await pool.query(
            "SELECT * FROM (SELECT 'group' AS kind,to_jsonb(r) AS data FROM registration_group r UNION ALL SELECT 'entry',to_jsonb(e) FROM entry e UNION ALL SELECT 'draft',to_jsonb(d) FROM registration_form_draft d UNION ALL SELECT 'consent',to_jsonb(c) FROM consent_evidence c) snapshots ORDER BY kind,data::text",
          )
        ).rows;
      const before = await snapshot();
      const originals = (
        await pool.query(
          "SELECT to_jsonb(e) - 'languages' AS data FROM event e ORDER BY id",
        )
      ).rows;
      await migrate(drizzle(pool), { migrationsFolder: migrations });
      expect(await snapshot()).toEqual(before);
      expect(
        (
          await pool.query(
            "SELECT to_jsonb(e) - 'languages' AS data FROM event e ORDER BY id",
          )
        ).rows,
      ).toEqual(originals);
      const check = (
        languages: ('de' | 'en')[],
        texts: ReturnType<typeof term>[],
      ) =>
        evaluateEventOpenReadiness({
          classes: [{ id: 'class', closed: false }],
          prices: [{ classId: 'class' }],
          terms: texts,
          languages,
        }).ready;
      const legacy = (
        await pool.query('SELECT languages FROM event WHERE id=$1', [
          seed.event.id,
        ])
      ).rows[0];
      expect(legacy.languages).toEqual(['de']);
      expect(check(legacy.languages, terms)).toBe(true);
      for (const [index, test] of cases.entries()) {
        const row = (
          await pool.query('SELECT languages FROM event WHERE id=$1', [
            ids[index],
          ])
        ).rows[0];
        expect(row.languages, test.slug).toEqual(test.expected);
        expect(check(row.languages, test.terms), test.slug).toBe(test.ready);
      }
      const future = (
        await pool.query(
          "INSERT INTO event(organization_id,slug,name,starts_on,ends_on,consent_terms) VALUES($1,'future','Future','2030-01-01','2030-01-02',$2) RETURNING languages",
          [seed.org.id, JSON.stringify(terms)],
        )
      ).rows[0];
      expect(future.languages).toEqual(['de', 'en']);
      expect(check(future.languages, terms)).toBe(false);
      expect(check(future.languages, [term('de'), term('en')])).toBe(true);
      await migrate(drizzle(pool), { migrationsFolder: migrations });
      expect(
        (await pool.query("SELECT languages FROM event WHERE slug='future'"))
          .rows[0],
      ).toEqual(future);
    } finally {
      await pool.end();
      await admin.query('DROP DATABASE ' + name);
      await admin.end();
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
