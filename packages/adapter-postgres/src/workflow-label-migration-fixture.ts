import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { workbasketSeed } from './workbasket-test-fixture.js';
import type { Database } from './database.js';

const migrations = fileURLToPath(new URL('../migrations', import.meta.url));
export const labelMigrationSql = readFileSync(
  join(migrations, '0066_standard_workflow_label.sql'),
  'utf8',
);

export async function labelMigrationFixture(url: string) {
  const name = `label_migration_${crypto.randomUUID().replaceAll('-', '')}`;
  const admin = new Pool({ connectionString: url });
  const folder = mkdtempSync(join(tmpdir(), 'label-migrations-'));
  await admin.query(`CREATE DATABASE ${name}`);
  const target = new URL(url);
  target.pathname = `/${name}`;
  const pool = new Pool({ connectionString: target.toString() });
  const cleanup = async () => {
    await pool.end();
    await admin.query(`DROP DATABASE ${name}`);
    await admin.end();
    rmSync(folder, { recursive: true, force: true });
  };
  try {
    mkdirSync(join(folder, 'meta'));
    const journal = JSON.parse(
      readFileSync(join(migrations, 'meta/_journal.json'), 'utf8'),
    );
    const previous = journal.entries.filter(
      (entry: { idx: number }) => entry.idx < 66,
    );
    writeFileSync(
      join(folder, 'meta/_journal.json'),
      JSON.stringify({ ...journal, entries: previous }),
    );
    for (const entry of previous)
      cpSync(
        join(migrations, `${entry.tag}.sql`),
        join(folder, `${entry.tag}.sql`),
      );
    const db = drizzle(pool) as Database;
    await migrate(db, { migrationsFolder: folder });
    const seed = workbasketSeed(db);
    const current = async (org: string, event: string | null) =>
      (
        await pool.query(
          `SELECT r.* FROM entry_workflow_current c JOIN entry_workflow_revision r
        ON r.organization_id=c.organization_id AND r.id=c.workflow_revision_id
        WHERE c.organization_id=$1 AND c.event_id IS NOT DISTINCT FROM $2::uuid`,
          [org, event],
        )
      ).rows[0];
    return {
      pool,
      seed,
      current,
      upgrade: () => migrate(db, { migrationsFolder: migrations }),
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
