import {
  rmSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { migrate } from './database-service.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const migrationsFolder = new URL('../migrations', import.meta.url).pathname;

async function withDatabase<T>(run: (databaseUrl: string) => Promise<T>) {
  const name = `nb_mig_${crypto.randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`create database ${name}`);
  const databaseUrl = new URL(url!);
  databaseUrl.pathname = `/${name}`;
  try {
    return await run(databaseUrl.toString());
  } finally {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.end();
  }
}

function migrationsUpTo(tag: string): string {
  const folder = mkdtempSync(join(tmpdir(), 'nennbox-migrations-'));
  cpSync(migrationsFolder, folder, { recursive: true });
  const journalPath = join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
    entries: Array<{ tag: string }>;
  };
  const last = journal.entries.findIndex((entry) => entry.tag === tag);
  if (last < 0) throw new Error(`Unknown migration ${tag}`);
  journal.entries = journal.entries.slice(0, last + 1);
  writeFileSync(journalPath, JSON.stringify(journal));
  return folder;
}

describe.skipIf(!url)('form configuration migration 0067', () => {
  it('carries the old portal field list over as change rights and adds the health consent text', async () => {
    await withDatabase(async (databaseUrl) => {
      const folder = migrationsUpTo('0066_standard_workflow_label');
      try {
        await migrate(databaseUrl, { migrationsFolder: folder });
        const client = new pg.Client({ connectionString: databaseUrl });
        await client.connect();
        const one = async (text: string, values: unknown[] = []) =>
          (await client.query(text, values)).rows[0];
        const org = await one(
          `insert into organization (slug, name, timezone, locale, currency) values ('legacy', 'Legacy', 'UTC', 'de', 'EUR') returning id`,
        );
        const event = async (slug: string, config: object | null) =>
          (
            await one(
              `insert into event (organization_id, slug, name, starts_on, ends_on, status, registration_form_config) values ($1, $2, $2, '2030-01-01', '2030-01-01', 'open', $3) returning id`,
              [org.id, slug, config ? JSON.stringify(config) : null],
            )
          ).id as string;
        const listed = await event('listed', { welcomeText: 'Hallo' });
        const unlisted = await event('unlisted', null);
        const hiddenHealth = await event('hidden', {
          fields: {
            emergencyContact: { state: 'hidden' },
            bloodGroup: { state: 'hidden' },
          },
        });
        for (const key of [
          'phone',
          'emergencyContactName',
          'licenseNumber',
        ] as const)
          await client.query(
            `insert into event_driver_portal_field (organization_id, event_id, field_key) values ($1, $2, $3)`,
            [org.id, listed, key],
          );
        await client.end();

        await migrate(databaseUrl, { migrationsFolder });

        const after = new pg.Client({ connectionString: databaseUrl });
        await after.connect();
        try {
          const config = async (id: string) =>
            (
              await after.query(
                'select registration_form_config as config, consent_terms as terms from event where id=$1',
                [id],
              )
            ).rows[0];
          const migrated = await config(listed);
          expect(migrated.config).toMatchObject({
            welcomeText: 'Hallo',
            changeRights: {
              phone: 'free',
              emergencyContact: 'free',
              licenseNumber: 'free',
              street: 'locked',
              postalCode: 'locked',
              city: 'locked',
            },
          });
          // Events that never released a field keep their configuration and get the new defaults.
          expect((await config(unlisted)).config).toBeNull();
          const audit = await after.query(
            "select event_id from registration_form_config_audit where actor like 'migration:0067%'",
          );
          expect(audit.rows).toEqual([{ event_id: listed }]);
          expect(
            (
              await after.query(
                "select to_regclass('event_driver_portal_field') as t",
              )
            ).rows[0].t,
          ).toBeNull();
          // The emergency contact is asked by default, so those events get the optional health text.
          for (const id of [listed, unlisted]) {
            const terms = (await config(id)).terms as Array<{
              key: string;
              language: string;
              text: string;
              hash: string;
              required: boolean;
            }>;
            expect(
              terms
                .filter((term) => term.key === 'health')
                .map((t) => t.language),
            ).toEqual(['de', 'en']);
            for (const term of terms.filter((item) => item.key === 'health')) {
              expect(term.required).toBe(false);
              expect(term.hash).toBe(
                createHash('sha256').update(term.text).digest('hex'),
              );
            }
          }
          expect((await config(hiddenHealth)).terms).toEqual([]);
        } finally {
          await after.end();
        }
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
  });
});
