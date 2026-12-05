import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { migrate } from './database-service.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const migrationsFolder = new URL('../migrations', import.meta.url).pathname;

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

describe.skipIf(!url)('0072 legacy memory consents (PostgreSQL)', () => {
  it('keeps unambiguous consents with their owner and purges only the ambiguous ones', async () => {
    const name = `nb_mig_${crypto.randomUUID().replaceAll('-', '')}`;
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const databaseUrl = new URL(url!);
    databaseUrl.pathname = `/${name}`;
    try {
      await migrate(databaseUrl.toString(), {
        migrationsFolder: migrationsUpTo('0071_event_archive_guards'),
      });
      const client = new pg.Client({
        connectionString: databaseUrl.toString(),
      });
      await client.connect();
      try {
        const {
          rows: [org],
        } = await client.query(
          `insert into organization (slug,name,timezone,locale) values ($1,'Legacy','UTC','de') returning id`,
          [`legacy-${name}`],
        );
        const {
          rows: [other],
        } = await client.query(
          `insert into organization (slug,name,timezone,locale) values ($1,'Other','UTC','de') returning id`,
          [`other-${name}`],
        );
        const person = async (
          organization: string,
          email: string,
          first: string,
          deleted = false,
        ) =>
          (
            await client.query(
              `insert into person (organization_id,first_name,last_name,email,email_normalized,deleted_at,deletion_reason)
               values ($1,$2,'Driver',$3,$3,$4,$5) returning id`,
              [
                organization,
                first,
                email,
                deleted ? new Date() : null,
                deleted ? 'test' : null,
              ],
            )
          ).rows[0].id as string;
        await person(org.id, 'solo@example.test', 'Solo');
        await person(org.id, 'shared@example.test', 'Parent');
        await person(org.id, 'shared@example.test', 'Child');
        await person(org.id, 'gone@example.test', 'Gone', true);
        // The same address in another organization must not make "solo" ambiguous.
        await person(other.id, 'solo@example.test', 'Foreign');
        const consent = (email: string) =>
          client.query(
            `insert into participant_memory_consent (organization_id,email,wording_version,wording_hash)
             values ($1,$2,'2026-11-27.2','hash')`,
            [org.id, email],
          );
        const memory = async (email: string) => {
          await client.query(
            `insert into participant_memory_profile (organization_id,email,first_name,last_name,blood_group,source_event_name,source_event_starts_on)
             values ($1,$2,'F','L','0+','Ev','2026-01-01')`,
            [org.id, email],
          );
          await client.query(
            `insert into participant_memory_vehicle (organization_id,email,fingerprint,make,model)
             values ($1,$2,'fp','Make','Model')`,
            [org.id, email],
          );
          await client.query(
            `insert into participant_memory_passenger (organization_id,email,first_name,last_name)
             values ($1,$2,'P','Q')`,
            [org.id, email],
          );
        };
        for (const email of [
          'solo@example.test',
          'shared@example.test',
          'gone@example.test',
          'nobody@example.test',
        ]) {
          await consent(email);
          await memory(email);
        }
        await client.end();
        await migrate(databaseUrl.toString());
      } finally {
        await client.end().catch(() => undefined);
      }
      const after = new pg.Client({ connectionString: databaseUrl.toString() });
      await after.connect();
      try {
        const open = await after.query(
          `select email, owner_person_id from participant_memory_consent
           where revoked_at is null order by email`,
        );
        expect(open.rows.map((r) => r.email)).toEqual(['solo@example.test']);
        expect(open.rows[0].owner_person_id).not.toBeNull();
        const closed = await after.query(
          `select email, revoked_reason, owner_person_id from participant_memory_consent
           where revoked_at is not null`,
        );
        expect(closed.rows).toHaveLength(3);
        for (const row of closed.rows) {
          expect(row.email).toBeNull();
          expect(row.revoked_reason).toBe('superseded');
        }
        const profiles = await after.query(
          `select email, blood_group from participant_memory_profile order by email`,
        );
        // Unambiguous consent: data kept (non-health part), health nulled everywhere.
        expect(profiles.rows).toEqual([
          { email: 'solo@example.test', blood_group: null },
        ]);
        const vehicles = await after.query(
          `select email from participant_memory_vehicle order by email`,
        );
        expect(vehicles.rows.map((r) => r.email)).toEqual([
          'solo@example.test',
        ]);
        expect(
          (await after.query(`select 1 from participant_memory_passenger`))
            .rowCount,
        ).toBe(0);
      } finally {
        await after.end();
      }
    } finally {
      await admin.query(`drop database if exists ${name} with (force)`);
      await admin.end();
    }
  }, 120_000);
});
