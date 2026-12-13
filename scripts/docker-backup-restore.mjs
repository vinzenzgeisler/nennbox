// Backup and restore against the real production stack: a verified backup that cannot be
// overwritten, damaged backups that abort the restore with production untouched, and the
// successful (plain and encrypted) round trips. Called by docker-first-start.mjs once the
// club exists and an upload is stored.
import { expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function exerciseBackupRestore({
  docker,
  compose,
  context,
  secretFingerprint,
  originalSecrets,
  setupClosed,
  backup,
  setupToken,
}) {
  const operationsEnv = {
    ...process.env,
    COMPOSE_FILE: 'docker-compose.yml:deploy/compose.smoke.yml',
    COMPOSE_PROFILES: 'dev',
    // The project name, not a generic "yes", confirms an unattended restore.
    NENNBOX_RESTORE_CONFIRM: process.env.COMPOSE_PROJECT_NAME,
  };
  const operation = (script, argument, extra = {}) =>
    spawnSync('bash', [`deploy/${script}.sh`, argument], {
      env: { ...operationsEnv, ...extra },
      encoding: 'utf8',
      timeout: 300000,
    });
  const dockerBase = docker.slice(0, docker.indexOf('compose'));
  const untouched = async (label) => {
    expect(secretFingerprint(), label).toBe(originalSecrets);
    await setupClosed();
    expect(
      compose('exec', '-T', 'api', 'cat', '/data/uploads/smoke.txt'),
      label,
    ).toBe('persistent upload');
    const response = await context.request.get('/admin/organization');
    expect(response.ok(), label).toBe(true);
    expect(JSON.stringify(await response.json()), label).toContain(
      'Docker Testverein',
    );
  };
  // Rehearsal containers and scratch volumes must never outlive a run.
  const noLeftovers = (label) => {
    const names = execFileSync(
      dockerBase[0],
      [
        ...dockerBase.slice(1),
        'ps',
        '-a',
        '--format',
        '{{.Names}}',
        '--filter',
        'name=nennbox-restore-check',
      ],
      { encoding: 'utf8' },
    );
    const volumes = execFileSync(
      dockerBase[0],
      [
        ...dockerBase.slice(1),
        'volume',
        'ls',
        '-q',
        '--filter',
        `name=${process.env.COMPOSE_PROJECT_NAME}-restore-`,
      ],
      { encoding: 'utf8' },
    );
    expect(`${names}${volumes}`.trim(), label).toBe('');
  };
  const preRestoreBackups = () =>
    existsSync('backups')
      ? readdirSync('backups').filter((name) => name.startsWith('pre-restore-'))
      : [];
  const checkSafetyBackup = () => {
    const [saved, ...others] = preRestoreBackups();
    expect(saved, 'restore saved the previous state first').toBeDefined();
    expect(others).toEqual([]);
    for (const file of [
      'database.dump',
      'data.tar.gz',
      'MANIFEST',
      'SHA256SUMS',
    ])
      expect(existsSync(`backups/${saved}/${file}`), file).toBe(true);
    rmSync(`backups/${saved}`, { recursive: true, force: true });
  };

  const made = operation('backup', backup);
  expect(made.status, made.stderr).toBe(0);
  expect(preRestoreBackups()).toEqual([]);
  // A backup is verified, carries checksums and a manifest, and cannot be overwritten.
  const sums = readFileSync(`${backup}/SHA256SUMS`, 'utf8');
  expect(readdirSync(backup).sort()).toEqual(
    ['MANIFEST', 'SHA256SUMS', 'data.tar.gz', 'database.dump', 'env'].sort(),
  );
  const again = operation('backup', backup);
  expect(again.status).not.toBe(0);
  expect(again.stderr).toMatch(/already exists/);
  expect(readFileSync(`${backup}/SHA256SUMS`, 'utf8')).toBe(sums);
  expect(existsSync(`${backup}.partial`)).toBe(false);

  // Back in production: from here on every failed attempt must leave a running,
  // fully working installation behind.
  compose('up', '-d', '--wait', '--wait-timeout', '180');

  // Damaged backups: the restore aborts and production keeps running, untouched.
  const truncated = join(tmpdir(), `nennbox-docker-truncated-${process.pid}`);
  cpSync(backup, truncated, { recursive: true });
  const archive = readFileSync(`${truncated}/data.tar.gz`);
  writeFileSync(
    `${truncated}/data.tar.gz`,
    archive.subarray(0, archive.length >> 1),
  );
  const cut = operation('restore', truncated);
  expect(cut.status).not.toBe(0);
  expect(cut.stderr).toMatch(/checksum mismatch/);
  await untouched('truncated archive');
  rmSync(truncated, { recursive: true, force: true });

  // Checksums that match a useless dump (a faulty backup run): the rehearsal catches it.
  const useless = join(tmpdir(), `nennbox-docker-useless-${process.pid}`);
  cpSync(backup, useless, { recursive: true });
  writeFileSync(`${useless}/database.dump`, 'this is not a PostgreSQL dump');
  execFileSync(
    'sh',
    ['-c', 'sha256sum database.dump data.tar.gz MANIFEST env > SHA256SUMS'],
    { cwd: useless },
  );
  const rehearsed = operation('restore', useless);
  expect(rehearsed.status).not.toBe(0);
  expect(rehearsed.stderr).toMatch(/pg_restore/);
  expect(rehearsed.stderr).toMatch(/ABORTED before any change/);
  expect(preRestoreBackups()).toEqual([]);
  await untouched('useless dump');
  noLeftovers('after aborted restores');
  rmSync(useless, { recursive: true, force: true });

  // A typed confirmation that is not the project name changes nothing either.
  const unconfirmed = operation('restore', backup, {
    NENNBOX_RESTORE_CONFIRM: 'yes',
  });
  expect(unconfirmed.status).not.toBe(0);
  await untouched('wrong confirmation');

  const restoredRun = operation('restore', backup);
  expect(restoredRun.status, restoredRun.stderr).toBe(0);
  expect(restoredRun.stdout).toMatch(/Rehearsal succeeded/);
  checkSafetyBackup();
  noLeftovers('after restore');
  await untouched('restore');

  // Legacy backups can contain the original token even though membership exists.
  // Repack a real configured backup with that token; checksums must still validate.
  const legacy = backup + '-legacy-token';
  const payload = backup + '-legacy-payload';
  cpSync(backup, legacy, { recursive: true });
  // Empty extraction directory: do not accidentally add backup metadata to /data.
  const extracted = mkdtempSync(payload);

  try {
    execFileSync('tar', ['-xzf', legacy + '/data.tar.gz', '-C', extracted]);
    writeFileSync(extracted + '/secrets/SETUP_TOKEN', setupToken, {
      mode: 0o600,
    });
    // Host extraction uses the runner UID; restore the image's node ownership.
    execFileSync('tar', [
      '--owner=1000',
      '--group=1000',
      '-czf',
      legacy + '/data.tar.gz',
      '-C',
      extracted,
      'secrets',
      'uploads',
    ]);
    execFileSync(
      'sh',
      ['-c', 'sha256sum database.dump data.tar.gz MANIFEST env > SHA256SUMS'],
      { cwd: legacy },
    );
    expect(
      execFileSync(
        'tar',
        ['-xOzf', legacy + '/data.tar.gz', 'secrets/SETUP_TOKEN'],
        { encoding: 'utf8' },
      ),
    ).toBe(setupToken);
    const legacyRestore = operation('restore', legacy);
    expect(legacyRestore.status, legacyRestore.stderr).toBe(0);
    checkSafetyBackup();
    await untouched('restore with archived stale setup token');
    const closedLink = spawnSync(
      docker[0],
      [
        ...docker.slice(1),
        'exec',
        '-T',
        'api',
        'node',
        'deploy/nennbox-cli.mjs',
        'setup-link',
      ],
      { encoding: 'utf8' },
    );
    expect(closedLink.status).not.toBe(0);
    expect(closedLink.stdout).not.toContain(setupToken);
    noLeftovers('after legacy token restore');
  } finally {
    rmSync(legacy, { recursive: true, force: true });
    rmSync(extracted, { recursive: true, force: true });
  }

  if (process.env.NENNBOX_SMOKE_AGE) {
    // Encrypted backup: only ciphertext on disk, wrong key aborts, right key restores.
    const keys = mkdtempSync(join(tmpdir(), 'nennbox-docker-keys-'));
    for (const name of ['right', 'wrong'])
      execFileSync('age-keygen', ['-o', `${keys}/${name}.key`], {
        stdio: 'ignore',
      });
    const recipient = execFileSync('age-keygen', ['-y', `${keys}/right.key`], {
      encoding: 'utf8',
    }).trim();
    compose('stop', 'caddy', 'api', 'worker');
    const encrypted = join(keys, 'encrypted');
    const sealed = operation('backup', encrypted, {
      NENNBOX_BACKUP_AGE_RECIPIENT: recipient,
    });
    expect(sealed.status, sealed.stderr).toBe(0);
    expect(existsSync(`${encrypted}.tar.age`)).toBe(true);
    expect(existsSync(encrypted)).toBe(false);
    expect(existsSync(`${encrypted}.partial`)).toBe(false);
    expect(readFileSync(`${encrypted}.tar.age`, 'utf8')).not.toContain('PGDMP');
    const refused = operation('restore', `${encrypted}.tar.age`, {
      NENNBOX_RESTORE_AGE_IDENTITY: `${keys}/wrong.key`,
    });
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toMatch(/could not be decrypted/);
    const opened = operation('restore', `${encrypted}.tar.age`, {
      NENNBOX_RESTORE_AGE_IDENTITY: `${keys}/right.key`,
    });
    expect(opened.status, opened.stderr).toBe(0);
    checkSafetyBackup();
    noLeftovers('after encrypted restore');
    expect(
      readdirSync('backups').filter((name) => name.startsWith('.restore-')),
    ).toEqual([]);
    await untouched('encrypted restore');
    rmSync(keys, { recursive: true, force: true });
  }
}
