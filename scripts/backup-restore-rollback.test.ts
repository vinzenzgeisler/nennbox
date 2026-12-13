// Real shell scripts + real tar/checksums; only Docker is simulated. The recording
// harness originated in the independent PR #263 failure-injection review.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let dir: string;
let env: NodeJS.ProcessEnv;
const root = resolve(import.meta.dirname, '..');
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nb-bk268-'));
  cpSync(join(root, 'deploy'), join(dir, 'deploy'), { recursive: true });
  mkdirSync(join(dir, 'bin'));
  cpSync(
    join(root, 'scripts/fixtures/backup-restore/docker-stub'),
    join(dir, 'bin/docker'),
  );
  chmodSync(join(dir, 'bin/docker'), 0o755);
  seed('new');
  writeFileSync(join(dir, 'log'), '');
  writeFileSync(join(dir, 'compose.env'), 'NENNBOX_VERSION=1.0.0\n');
  writeFileSync(
    join(dir, 'config.txt'),
    `name: nb-bk268-test
services:
  api:
    image: nennbox:1.0.0
    environment:
      NENNBOX_DOMAIN: club.example.org
  postgres:
    image: postgres:16-alpine
volumes:
  nennbox-data:
    name: nb-bk268-test_nennbox-data
  nennbox-postgres:
    name: nb-bk268-test_nennbox-postgres
`,
  );
  env = {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
    HOME: dir,
    STUB_STATE: dir,
    NENNBOX_ENV_FILE: join(dir, 'compose.env'),
    NENNBOX_RESTORE_CONFIRM: 'nb-bk268-test',
  };
  const result = spawnSync(
    'bash',
    [join(dir, 'deploy/backup.sh'), join(dir, 'source')],
    { env, encoding: 'utf8' },
  );
  expect(result.status, result.stderr).toBe(0);
  seed('old');
  for (const file of readdirSync(dir).filter((f) => f.startsWith('cnt_')))
    rmSync(join(dir, file));
  writeFileSync(join(dir, 'log'), '');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const restore = (extra: NodeJS.ProcessEnv = {}) =>
  spawnSync('bash', [join(dir, 'deploy/restore.sh'), join(dir, 'source')], {
    env: { ...env, ...extra },
    encoding: 'utf8',
    timeout: 10000,
  });
const log = () => readFileSync(join(dir, 'log'), 'utf8');
const safety = () =>
  readdirSync(join(dir, 'backups')).map((p) => join(dir, 'backups', p));

const dataVolume = 'volumes/nb-bk268-test_nennbox-data';
const pgVolume = 'volumes/nb-bk268-test_nennbox-postgres';
function seed(state: string) {
  mkdirSync(join(dir, dataVolume, 'secrets'), { recursive: true });
  mkdirSync(join(dir, dataVolume, 'uploads'), { recursive: true });
  mkdirSync(join(dir, pgVolume), { recursive: true });
  writeFileSync(
    join(dir, dataVolume, 'secrets/POSTGRES_PASSWORD'),
    state + '-secret',
  );
  writeFileSync(join(dir, dataVolume, 'uploads/file'), state + '-upload');
  writeFileSync(join(dir, pgVolume, 'database'), state + '-database');
}
function expectState(state: string) {
  expect(readFileSync(join(dir, pgVolume, 'database'), 'utf8')).toBe(
    state + '-database',
  );
  expect(readFileSync(join(dir, dataVolume, 'uploads/file'), 'utf8')).toBe(
    state + '-upload',
  );
  expect(
    readFileSync(join(dir, dataVolume, 'secrets/POSTGRES_PASSWORD'), 'utf8'),
  ).toBe(state + '-secret');
}
function archived(archive: string, file: string) {
  return execFileSync('tar', ['-xOzf', archive, './' + file], {
    encoding: 'utf8',
  });
}

describe('restore rollback and disaster recovery', () => {
  it.each(['inspect:1', 'inspect:2', 'uppg:1,inspect:3', 'uppg:1,inspect:4'])(
    'aborts on ambiguous volume inspection (%s) before deletion',
    (failure) => {
      const result = restore({
        FAIL_SPEC: failure,
        NENNBOX_RESTORE_SKIP_SAFETY: 'nb-bk268-test',
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('cannot determine whether volume');
      expect(result.stderr).toContain('Docker daemon');
      expect(log()).not.toMatch(/ down\n/);
      expect(log()).not.toContain('volume rm nb-bk268-test_nennbox-');
      expectState('old');
    },
  );
  it.each(['down:1', 'volrm:1', 'sh:1', 'pgrestore:1', 'upall:1'])(
    'rolls back after %s',
    (failure) => {
      const result = restore({ FAIL_SPEC: failure });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('rolled back;');
      expectState('old');
      expect(safety()).toHaveLength(1);
      expect(statSync(safety()[0]).mode & 0o777).toBe(0o700);
      expect(existsSync(join(safety()[0], 'database.dump'))).toBe(true);
    },
  );
  it('retains the backup and gives a usable override after a double failure', () => {
    const result = restore({ FAIL_SPEC: 'pgrestore:1,pgrestore:2' });
    expect(result.stderr).toContain('ROLLBACK FAILED');
    expect(readFileSync(join(safety()[0], 'database.dump'), 'utf8')).toBe(
      'old-database',
    );
    expect(archived(join(safety()[0], 'data.tar.gz'), 'uploads/file')).toBe(
      'old-upload',
    );
    expect(
      archived(join(safety()[0], 'data.tar.gz'), 'secrets/POSTGRES_PASSWORD'),
    ).toBe('old-secret');
    expect(result.stderr).toContain(
      'NENNBOX_RESTORE_SKIP_SAFETY=nb-bk268-test',
    );
    expect(existsSync(join(safety()[0], 'SHA256SUMS'))).toBe(true);
  });
  it('does not replace anything when the safety dump fails', () => {
    const result = restore({ FAIL_SPEC: 'list:1' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ABORTED before any change');
    expect(log()).not.toMatch(/ down\n/);
    expect(safety()).toEqual([]);
  });
  it.each(['list:1', 'uppg:1'])(
    'uses stopped volume copies only after logical failure %s and a typed override',
    (failure) => {
      const result = restore({
        FAIL_SPEC: failure,
        NENNBOX_RESTORE_SKIP_SAFETY: 'nb-bk268-test',
      });
      expect(result.status, result.stderr).toBe(0);
      expectState('new');
      expect(result.stderr).toContain('no logical safety backup');
      const pre = safety()[0];
      for (const file of [
        'postgres.tar.gz',
        'data.tar.gz',
        'env',
        'SHA256SUMS',
      ]) {
        expect(statSync(join(pre, file)).mode & 0o777).toBe(0o600);
      }
      execFileSync('sha256sum', ['--check', 'SHA256SUMS'], { cwd: pre });
      expect(log().indexOf(' stop\n')).toBeLessThan(
        log().indexOf('/source:ro'),
      );
    },
  );
  it('refuses a mistyped override before changing services', () => {
    const result = restore({ NENNBOX_RESTORE_SKIP_SAFETY: 'yes' });
    expect(result.status).toBe(1);
    expect(log()).not.toMatch(/ stop | down/);
  });
  it('aborts if a physical copy fails, even with override', () => {
    const result = restore({
      FAIL_SPEC: 'uppg:1,rawcopy:2',
      NENNBOX_RESTORE_SKIP_SAFETY: 'nb-bk268-test',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('physical safety copy failed');
    expect(log()).not.toMatch(/ down\n/);
  });
  it('restores physical copies on apply failure without claiming a healthy database', () => {
    const result = restore({
      FAIL_SPEC: 'uppg:1,upall:1',
      NENNBOX_RESTORE_SKIP_SAFETY: 'nb-bk268-test',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('physical copies restored');
    expect(result.stderr).toContain('Services remain stopped');
    expectState('old');
    expect(readFileSync(join(dir, 'services'), 'utf8').trim()).toBe('stopped');
    for (const [volume, archive] of [
      [pgVolume, 'postgres'],
      [dataVolume, 'data'],
    ]) {
      const files = execFileSync(
        'tar',
        ['-tzf', join(safety()[0], archive + '.tar.gz')],
        { encoding: 'utf8' },
      );
      for (const file of files
        .split('\n')
        .filter((name) => name && !name.endsWith('/'))) {
        expect(readFileSync(join(dir, volume, file))).toEqual(
          execFileSync('tar', [
            '-xOzf',
            join(safety()[0], archive + '.tar.gz'),
            file,
          ]),
        );
      }
    }
  });
  it('keeps the logical backup when override is set but database is healthy', () => {
    const result = restore({ NENNBOX_RESTORE_SKIP_SAFETY: 'nb-bk268-test' });
    expect(result.status, result.stderr).toBe(0);
    expect(existsSync(join(safety()[0], 'database.dump'))).toBe(true);
    expect(log()).not.toContain('/source:ro');
    expectState('new');
  });
  it('backs up a postgres-only installation', () => {
    const result = restore({ ABSENT_VOLUME: 'nb-bk268-test_nennbox-data' });
    expect(result.status, result.stderr).toBe(0);
    expect(existsSync(join(safety()[0], 'database.dump'))).toBe(true);
  });
  it.each([
    ['INT', 130],
    ['TERM', 143],
  ])('reports the recovery location on %s during apply', (signal, code) => {
    const result = restore({
      SIGNAL_SPEC: 'sh:1',
      STUB_SIGNAL: String(signal),
    });
    expect(result.status).toBe(code);
    expect(result.stderr).toContain('installation may be incomplete');
    expect(result.stderr).toContain('Previous state: backups/pre-restore-');
    expect(existsSync(join(safety()[0], 'database.dump'))).toBe(true);
  });
  it('does not install a missing env until confirmation', () => {
    rmSync(join(dir, 'compose.env'));
    const result = restore({ NENNBOX_RESTORE_CONFIRM: 'wrong' });
    expect(result.status).toBe(1);
    expect(existsSync(join(dir, 'compose.env'))).toBe(false);
  });
  it('bootstraps a missing env for interpolation and service env_file', () => {
    rmSync(join(dir, 'compose.env'));
    const result = restore({ CHECK_SERVICE_ENV: '1' });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(dir, 'compose.env'), 'utf8')).toBe(
      'NENNBOX_VERSION=1.0.0\n',
    );
    expect(statSync(join(dir, 'compose.env')).mode & 0o777).toBe(0o600);
  });
  it('requires checksum coverage of env even with an existing config', () => {
    const sums = join(dir, 'source/SHA256SUMS');
    writeFileSync(
      sums,
      readFileSync(sums, 'utf8')
        .split('\n')
        .filter((s) => !s.endsWith('  env'))
        .join('\n'),
    );
    const result = restore();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('SHA256SUMS does not cover env');
    expect(log()).toMatch(/^info\n$/);
  });
});
