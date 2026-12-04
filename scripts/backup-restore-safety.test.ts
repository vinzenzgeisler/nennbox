// Regression tests for deploy/backup.sh and deploy/restore.sh. Docker is replaced by a
// recording stub, so no containers run. What matters here: a damaged or unconfirmed
// restore stops before the first state-changing command, and a backup never overwrites
// or half-writes a target.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const config = [
  'name: nennbox',
  'services:',
  '  api:',
  '    image: example/nennbox:1.0.0',
  '    environment:',
  '      NENNBOX_DOMAIN: club.example.org',
  '  postgres:',
  '    image: postgres:16-alpine',
  'volumes:',
  '  nennbox-data:',
  '    name: nennbox_nennbox-data',
  '  nennbox-postgres:',
  '    name: nennbox_nennbox-postgres',
  '',
].join('\n');

let dir: string;
let log: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nennbox-safety-'));
  log = join(dir, 'docker.log');
  writeFileSync(log, '');
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'compose.env'), 'NENNBOX_DOMAIN=club.example.org\n');
  writeFileSync(join(dir, 'config.txt'), config);
  // Records every call. `compose config` answers; `info` succeeds; everything else fails,
  // which is what a stopped Docker daemon or database looks like.
  const stub = join(dir, 'bin', 'docker');
  writeFileSync(
    stub,
    `#!/usr/bin/env bash
echo "$*" >> "${log}"
case " $* " in
  *" config"*) cat "${join(dir, 'config.txt')}"; exit 0 ;;
esac
[[ "$1" == info ]] && exit 0
exit 1
`,
  );
  chmodSync(stub, 0o755);
  env = {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
    HOME: dir,
    NENNBOX_ENV_FILE: join(dir, 'compose.env'),
  };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const dockerCalls = () =>
  readFileSync(log, 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('info'));
// Anything that could change an installation or a volume.
const destructive = () =>
  dockerCalls().filter((call) =>
    /\b(down|stop|up|run|rm|volume|create|kill)\b/.test(call),
  );

/** A structurally valid backup: real archive, real checksums. */
function makeBackup(name: string) {
  const backup = join(dir, name);
  mkdirSync(backup);
  const payload = join(dir, `${name}-payload`);
  mkdirSync(join(payload, 'secrets'), { recursive: true });
  writeFileSync(join(payload, 'secrets', 'POSTGRES_PASSWORD'), 'secret');
  execFileSync('tar', [
    '-czf',
    join(backup, 'data.tar.gz'),
    '-C',
    payload,
    '.',
  ]);
  writeFileSync(join(backup, 'database.dump'), 'PGDMP-not-really');
  writeFileSync(
    join(backup, 'MANIFEST'),
    'format=1\ncreated_utc=2026-12-04T00:00:00Z\nimage=example/nennbox:1.0.0\nschema_migrations=3\n',
  );
  seal(backup);
  return backup;
}
const seal = (backup: string) =>
  execFileSync(
    'sh',
    ['-c', 'sha256sum database.dump data.tar.gz MANIFEST > SHA256SUMS'],
    { cwd: backup },
  );
const restore = (backup: string, extra: NodeJS.ProcessEnv = {}) =>
  spawnSync('bash', [join(root, 'deploy/restore.sh'), backup], {
    env: { ...env, ...extra },
    encoding: 'utf8',
    input: '',
  });
const backupScript = (target: string) =>
  spawnSync('bash', [join(root, 'deploy/backup.sh'), target], {
    env,
    encoding: 'utf8',
  });

describe('restore refuses damaged backups before touching anything', () => {
  it('rejects a truncated data archive (checksum mismatch)', () => {
    const backup = makeBackup('truncated');
    const archive = join(backup, 'data.tar.gz');
    writeFileSync(archive, readFileSync(archive).subarray(0, 20));
    const result = restore(backup, { NENNBOX_RESTORE_CONFIRM: 'nennbox' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/checksum mismatch/);
    expect(dockerCalls()).toEqual([]);
  });

  it('rejects a modified database dump', () => {
    const backup = makeBackup('modified');
    writeFileSync(join(backup, 'database.dump'), 'something else');
    const result = restore(backup, { NENNBOX_RESTORE_CONFIRM: 'nennbox' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/checksum mismatch/);
    expect(dockerCalls()).toEqual([]);
  });

  it('rejects an archive that is not a tarball even when its checksum matches', () => {
    const backup = makeBackup('garbage');
    writeFileSync(join(backup, 'data.tar.gz'), 'this is not gzip');
    seal(backup);
    const result = restore(backup, { NENNBOX_RESTORE_CONFIRM: 'nennbox' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/not a valid archive/);
    expect(dockerCalls()).toEqual([]);
  });

  it('rejects a backup without checksums or manifest', () => {
    const backup = makeBackup('unsealed');
    rmSync(join(backup, 'SHA256SUMS'));
    const noSums = restore(backup, { NENNBOX_RESTORE_CONFIRM: 'nennbox' });
    expect(noSums.status).not.toBe(0);
    expect(noSums.stderr).toMatch(/SHA256SUMS is missing/);
    const other = makeBackup('no-manifest');
    rmSync(join(other, 'MANIFEST'));
    expect(restore(other).status).not.toBe(0);
    expect(dockerCalls()).toEqual([]);
  });

  it('rejects an empty database dump', () => {
    const backup = makeBackup('empty');
    writeFileSync(join(backup, 'database.dump'), '');
    seal(backup);
    const result = restore(backup, { NENNBOX_RESTORE_CONFIRM: 'nennbox' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/database\.dump is missing or empty/);
    expect(dockerCalls()).toEqual([]);
  });
});

describe('restore needs the project name, not a generic yes', () => {
  it.each(['yes', 'restore', 'other-project'])(
    'stops on NENNBOX_RESTORE_CONFIRM=%s without any state-changing command',
    (answer) => {
      const result = restore(makeBackup('valid'), {
        NENNBOX_RESTORE_CONFIRM: answer,
      });
      expect(result.status).not.toBe(0);
      expect(result.stdout).toContain('project : nennbox');
      expect(result.stdout).toContain('domain  : club.example.org');
      expect(result.stderr).toMatch(/must equal the project name 'nennbox'/);
      expect(destructive()).toEqual([]);
    },
  );

  it('does not proceed when it cannot ask', () => {
    const result = restore(makeBackup('valid'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/NENNBOX_RESTORE_CONFIRM=nennbox/);
    expect(destructive()).toEqual([]);
  });

  it('with the right name, stops at the rehearsal when Docker cannot run it', () => {
    const result = restore(makeBackup('valid'), {
      NENNBOX_RESTORE_CONFIRM: 'nennbox',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/ABORTED before any change/);
    // Only the scratch volume of the rehearsal; never down, stop or the real volumes.
    expect(
      dockerCalls().filter((call) => /\b(down|stop|up)\b/.test(call)),
    ).toEqual([]);
    expect(
      dockerCalls().filter(
        (call) =>
          call.startsWith('volume ') && !/ nennbox-restore-\d/.test(call),
      ),
    ).toEqual([]);
  });
});

describe('backup never overwrites and never leaves half a backup', () => {
  it('refuses an existing target and leaves it byte for byte unchanged', () => {
    const target = join(dir, 'good-backup');
    mkdirSync(target);
    writeFileSync(join(target, 'database.dump'), 'precious');
    const result = backupScript(target);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/already exists/);
    expect(readdirSync(target)).toEqual(['database.dump']);
    expect(readFileSync(join(target, 'database.dump'), 'utf8')).toBe(
      'precious',
    );
    expect(dockerCalls()).toEqual([]);
  });

  it('refuses an existing encrypted backup of the same name', () => {
    writeFileSync(join(dir, 'enc.tar.age'), 'precious');
    const result = backupScript(join(dir, 'enc'));
    expect(result.status).not.toBe(0);
    expect(readFileSync(join(dir, 'enc.tar.age'), 'utf8')).toBe('precious');
  });

  it('removes its partial directory and creates no target when a step fails', () => {
    const target = join(dir, 'backups', 'new');
    mkdirSync(join(dir, 'backups'));
    const other = join(dir, 'backups', 'older');
    mkdirSync(other);
    writeFileSync(join(other, 'database.dump'), 'older but fine');
    const result = backupScript(target); // the stub's database "is not running"
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/PostgreSQL is not running/);
    expect(existsSync(target)).toBe(false);
    expect(existsSync(`${target}.partial`)).toBe(false);
    expect(readdirSync(join(dir, 'backups')).sort()).toEqual(['older']);
    expect(readFileSync(join(other, 'database.dump'), 'utf8')).toBe(
      'older but fine',
    );
  });

  it('does not take over a partial directory of a possibly running backup', () => {
    const target = join(dir, 'busy');
    mkdirSync(`${target}.partial`);
    writeFileSync(join(`${target}.partial`, 'database.dump'), 'in progress');
    const result = backupScript(target);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/\.partial exists/);
    expect(
      readFileSync(join(`${target}.partial`, 'database.dump'), 'utf8'),
    ).toBe('in progress');
  });
});
