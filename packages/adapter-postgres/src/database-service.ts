import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate as drizzleMigrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool, PoolClient } from 'pg';

/** Fixed key of the session lock that serializes schema migrations of one database. */
const MIGRATION_LOCK_KEY = '4208150042';

/**
 * Applies pending migrations. A session advisory lock makes parallel callers
 * (several service processes at start-up, parallel test runs) take turns: the
 * second one finds nothing left to apply instead of racing the first.
 */
export async function migrate(
  databaseUrl: string,
  options: { migrationsFolder?: string } = {},
): Promise<void> {
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: databaseUrl });
  let lock: PoolClient | undefined;
  try {
    lock = await pool.connect();
    // Bound lock acquisition, not migration execution on the separate pool.
    await lock.query("set lock_timeout = '60s'");
    await lock.query('select pg_advisory_lock($1::bigint)', [
      MIGRATION_LOCK_KEY,
    ]);
    await drizzleMigrate(drizzle(pool), {
      migrationsFolder:
        options.migrationsFolder ??
        new URL('../migrations', import.meta.url).pathname,
    });
  } finally {
    await lock
      ?.query('select pg_advisory_unlock($1::bigint)', [MIGRATION_LOCK_KEY])
      .catch(() => undefined);
    lock?.release();
    await pool.end();
  }
}

export { withOrganizationTransaction } from './guards/organization-transaction.js';

export async function createDatabase(databaseUrl: string) {
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: databaseUrl });
  return { db: drizzle(pool), pool: pool as Pool };
}
