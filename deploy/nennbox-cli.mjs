#!/usr/bin/env node
// Small operator helper that ships in the app image.
//   init-secrets   create missing secrets (first start); never prints them
//   setup-link     print the first-start link for the browser assistant
//   migrate        apply database migrations (advisory-locked), fail cleanly
//   healthcheck    http (API) or db (worker)
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const dataDir = process.env.NENNBOX_DATA_DIR ?? '/data';
const secretsDir = join(dataDir, 'secrets');
const [command, argument] = process.argv.slice(2);

const generators = {
  STAFF_EMAIL_CODE_KEY: () => randomBytes(32).toString('hex'),
  TEAM_INVITATION_TOKEN_KEY: () => randomBytes(32).toString('hex'),
  // Hex, so it needs no escaping in a database URL; 32+ characters as the API requires.
  POSTGRES_PASSWORD: () => randomBytes(24).toString('hex'),
  SETUP_TOKEN: () => randomBytes(24).toString('base64url'),
};

function fail(message) {
  console.error(`NENNBOX: ${message}`);
  process.exit(1);
}

function initSecrets() {
  mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
  chmodSync(secretsDir, 0o700);
  const created = [];
  for (const [name, generate] of Object.entries(generators)) {
    // A value from .env replaces the generated one; do not create a second source of truth.
    if (process.env[name]) continue;
    const file = join(secretsDir, name);
    // An empty file is the leftover of an interrupted run; it is not a secret.
    if (existsSync(file) && readFileSync(file, 'utf8').trim() !== '') {
      chmodSync(file, 0o600);
      continue;
    }
    // Write elsewhere, then rename: the secret appears complete or not at all.
    const temporary = `${file}.${process.pid}.tmp`;
    writeFileSync(temporary, generate(), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
    created.push(name);
  }
  console.log(
    created.length
      ? `NENNBOX: generated secrets: ${created.join(', ')} (stored in the data volume, mode 600)`
      : 'NENNBOX: secrets already present',
  );
}

async function setupLink() {
  // Never disclose a stale environment/file token after setup (also after restore).
  // `docker compose exec` bypasses entrypoint.sh and its exported variables.
  const password =
    process.env.POSTGRES_PASSWORD || readSecret('POSTGRES_PASSWORD');
  const databaseUrl =
    process.env.DATABASE_URL ||
    (password
      ? `postgres://nennbox:${encodeURIComponent(password)}@postgres:5432/nennbox`
      : '');
  if (!databaseUrl) fail('DATABASE_URL is not set; cannot verify setup state.');
  const { default: pg } = await import('pg');
  const client = new pg.Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 4000,
    query_timeout: 4000,
  });
  let completed;
  try {
    await client.connect();
    const result = await client.query(
      'select exists(select 1 from organization_membership) as completed',
    );
    completed = result.rows[0]?.completed;
  } finally {
    await client.end();
  }
  if (completed !== false) {
    rmSync(join(secretsDir, 'SETUP_TOKEN'), { force: true });
    fail('setup is already complete; no setup link is available.');
  }
  const token = process.env.SETUP_TOKEN || readSecret('SETUP_TOKEN');
  if (!token) fail('no setup token found; start the stack once first.');
  const base =
    process.env.CANONICAL_BASE_URL ||
    (process.env.NENNBOX_DOMAIN ? `https://${process.env.NENNBOX_DOMAIN}` : '');
  if (!base) fail('NENNBOX_DOMAIN is not set.');
  console.log(`${base}/setup#token=${token}`);
}

function readSecret(name) {
  try {
    return readFileSync(join(secretsDir, name), 'utf8').trim();
  } catch {
    return '';
  }
}

async function migrate() {
  const url = process.env.DATABASE_URL;
  if (!url) fail('DATABASE_URL is not set.');
  const { migrate: run } = await import('@nennbox/adapter-postgres');
  try {
    await run(url);
  } catch (error) {
    fail(
      `database migration failed: ${error instanceof Error ? error.message : 'unknown error'}. ` +
        'API and worker startup was blocked. Restore the backup from before the upgrade if needed.',
    );
  }
  console.log('NENNBOX: database is up to date');
}

async function healthcheck() {
  if (argument === 'db') {
    const { default: pg } = await import('pg');
    const client = new pg.Client({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 4000,
      query_timeout: 4000,
    });
    await client.connect();
    await client.query('select 1');
    await client.end();
    return;
  }
  const response = await fetch(
    `http://127.0.0.1:${process.env.PORT ?? 3000}/health`,
    {
      signal: AbortSignal.timeout(4000),
    },
  );
  if (!response.ok) throw new Error(`health returned ${response.status}`);
}

try {
  if (command === 'init-secrets') initSecrets();
  else if (command === 'setup-link') await setupLink();
  else if (command === 'migrate') await migrate();
  else if (command === 'healthcheck') await healthcheck();
  else
    fail(
      'usage: nennbox-cli <init-secrets|setup-link|migrate|healthcheck [http|db]>',
    );
} catch (error) {
  if (command === 'healthcheck') process.exit(1);
  fail(error instanceof Error ? error.message : 'unexpected error');
}
