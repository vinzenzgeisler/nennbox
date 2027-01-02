#!/usr/bin/env node
// Checks the licenses of all production (non-dev) packages in package-lock.json
// against scripts/license-policy.json. Exceptions need a reason (see ADR 0008).
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const lock = JSON.parse(
  readFileSync(new URL('package-lock.json', root), 'utf8'),
);
const policy = JSON.parse(
  readFileSync(new URL('scripts/license-policy.json', root), 'utf8'),
);
const allowed = new Set(policy.allowed);
const denied = new Set(policy.denied);
const exceptions = new Map();
for (const e of policy.exceptions) {
  if (!e.package || !e.reason)
    throw new Error('license exception needs package and reason');
  exceptions.set(e.package, e);
}

function licenseOf(entry) {
  const l = entry.license;
  if (!l) return undefined;
  if (typeof l === 'string') return l;
  if (Array.isArray(l)) return l.map((x) => x.type ?? x).join(' OR ');
  return l.type;
}

// SPDX expression: OR = any branch must be allowed, AND = all must be.
function ok(expr) {
  const e = expr.replace(/[()]/g, ' ').trim();
  const parse = (s) =>
    s
      .split(/\s+OR\s+/i)
      .some((alt) =>
        alt
          .split(/\s+AND\s+/i)
          .every((id) => allowed.has(id.trim()) && !denied.has(id.trim())),
      );
  return parse(e);
}

const problems = [];
const used = new Set();
let checked = 0;
for (const [path, entry] of Object.entries(lock.packages)) {
  if (path === '' || entry.link || entry.dev || !path.includes('node_modules/'))
    continue;
  const name =
    entry.name ??
    path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
  const version = entry.version;
  checked += 1;
  const ex = exceptions.get(`${name}@${version}`) ?? exceptions.get(name);
  if (ex) {
    used.add(ex.package);
    continue;
  }
  const license = licenseOf(entry);
  if (!license) problems.push(`${name}@${version}: no license declared`);
  else if (!ok(license))
    problems.push(`${name}@${version}: ${license} is not allowed`);
}
for (const ex of exceptions.keys()) {
  if (!used.has(ex)) problems.push(`unused license exception: ${ex}`);
}
if (problems.length) {
  console.error(
    `License check failed (${problems.length}):\n- ${problems.join('\n- ')}`,
  );
  process.exit(1);
}
console.log(`License check passed: ${checked} production packages.`);
