import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const metrics = [
  'lines',
  'hex',
  'colorFunctions',
  'px',
  'eslintExceptions',
  'stylelintExceptions',
];
const empty = () => Object.fromEntries(metrics.map((key) => [key, 0]));

export function stripTrivia(css) {
  return css.replace(
    /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g,
    (match) => match.replace(/[^\r\n]/g, ' '),
  );
}

export function outsideVar(css) {
  const stack = [];
  let result = '';
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '(') {
      const name = css
        .slice(0, i)
        .match(/[\w-]+\s*$/)?.[0]
        .trim()
        .toLowerCase();
      stack.push(name === 'var' || stack.includes(true));
    }
    result += stack.includes(true) ? ' ' : css[i];
    if (css[i] === ')') stack.pop();
  }
  return result;
}

export function countCss(css) {
  const clean = stripTrivia(css);
  const nonTokens = clean.replace(/--[\w-]+\s*:[^;{}]*(?:;|(?=\}))/g, '');
  return {
    ...empty(),
    lines: css === '' ? 0 : css.split('\n').length - Number(css.endsWith('\n')),
    hex: [...clean.matchAll(/#[\da-f]{3,8}\b/gi)].filter(([value]) =>
      [4, 5, 7, 9].includes(value.length),
    ).length,
    colorFunctions: [...outsideVar(clean).matchAll(/\b(?:rgba?|hsla?)\s*\(/gi)]
      .length,
    px: [
      ...nonTokens.matchAll(/(?<![\w.-])[+-]?(?:\d*\.\d+|\d+)px\b/gi),
    ].filter(([value]) => ![0, 1].includes(Math.abs(Number.parseFloat(value))))
      .length,
  };
}

export function compare(current, baseline) {
  return metrics.map((key) => ({
    key,
    delta: current.totals[key] - baseline.totals[key],
  }));
}

export function collect(root) {
  const files = {};
  function walk(dir) {
    for (const entry of readdirSync(resolve(root, dir), {
      withFileTypes: true,
    }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = dir + '/' + entry.name;
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.css'))
        files[path] = countCss(readFileSync(resolve(root, path), 'utf8'));
    }
  }
  walk('packages/app/src');
  for (const [kind, lists] of [
    ['eslintExceptions', ['max-lines', 'native-control']],
    ['stylelintExceptions', ['stylelint']],
  ]) {
    const paths = new Set(
      lists.flatMap((list) =>
        JSON.parse(
          readFileSync(
            resolve(root, 'scripts/' + list + '-exceptions.json'),
            'utf8',
          ),
        ),
      ),
    );
    for (const path of [...paths].sort()) {
      if (!path.startsWith('packages/app/')) continue;
      files[path] ??= empty();
      files[path][kind]++;
    }
  }
  const totals = empty();
  for (const counts of Object.values(files))
    for (const key of metrics) totals[key] += counts[key];
  return { version: 1, totals, files };
}

export function run(root, args) {
  const path = resolve(root, 'scripts/css-ratchet.baseline.json');
  const baseline = JSON.parse(readFileSync(path, 'utf8'));
  const current = collect(root);
  // Reject ceiling increases against the target branch, not just current CSS.
  const targetPath = 'scripts/css-ratchet.baseline.json';
  const tracked = execFileSync(
    'git',
    ['ls-tree', '--name-only', 'origin/main', '--', targetPath],
    { cwd: root, encoding: 'utf8' },
  ).trim();
  // Only the bootstrap PR may have no target baseline; Git/JSON errors fail closed.
  const target = tracked
    ? JSON.parse(
        execFileSync('git', ['show', 'origin/main:' + targetPath], {
          cwd: root,
          encoding: 'utf8',
        }),
      )
    : null;
  if (target && compare(baseline, target).some(({ delta }) => delta > 0)) {
    throw new Error(
      'CSS-Ratchet: Baseline darf gegenüber origin/main niemals steigen.',
    );
  }
  const changes = compare(current, baseline);
  for (const { key, delta } of changes)
    console.log(
      key +
        ': ' +
        current.totals[key] +
        ' (Baseline ' +
        baseline.totals[key] +
        ', Delta ' +
        delta +
        ')',
    );
  for (const file of [
    ...new Set([...Object.keys(baseline.files), ...Object.keys(current.files)]),
  ].sort()) {
    const diffs = metrics
      .map((key) => [
        key,
        (current.files[file]?.[key] ?? 0) - (baseline.files[file]?.[key] ?? 0),
      ])
      .filter(([, delta]) => delta !== 0);
    if (diffs.length)
      console.log(
        file +
          ': ' +
          diffs
            .map(([key, delta]) => key + ' ' + (delta > 0 ? '+' : '') + delta)
            .join(', '),
      );
  }
  if (changes.some(({ delta }) => delta > 0))
    throw new Error(
      'CSS-Ratchet: Werte dürfen nur sinken; Baseline nicht erhöhen.',
    );
  if (args.includes('--update')) {
    writeFileSync(path, JSON.stringify(current, null, 2) + '\n');
    console.log('CSS-Ratchet: Baseline gesenkt/aktualisiert.');
  } else if (changes.some(({ delta }) => delta < 0)) {
    console.log('Baseline senken: npm run check:css-ratchet -- --update');
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    run(
      resolve(fileURLToPath(new URL('..', import.meta.url))),
      process.argv.slice(2),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
