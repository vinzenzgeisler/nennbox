// Linkcheck für den statischen Build in dist/: prüft interne Links und Anker.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const dist = resolve('dist');
if (!existsSync(dist)) {
  console.error('dist/ fehlt – zuerst `npm run build` ausführen.');
  process.exit(1);
}

const htmlFiles = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') && htmlFiles.push(p);
  }
})(dist);

const ids = new Map();
const read = (f) => {
  if (!ids.has(f)) {
    const h = readFileSync(f, 'utf8');
    ids.set(f, new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  return ids.get(f);
};

function resolveTarget(path) {
  const rel = decodeURIComponent(path).replace(/^\//, '');
  const cands = [join(dist, rel), join(dist, rel, 'index.html'), join(dist, `${rel}.html`)];
  return cands.find((c) => existsSync(c) && statSync(c).isFile());
}

const errors = [];
for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/<a\s[^>]*?href="([^"]*)"/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    if (/^(https?:|mailto:|tel:|javascript:|data:)/.test(href) || href === '') continue;
    const [pathPart, hash] = href.split('#');
    let target;
    if (pathPart === '') target = file;
    else if (pathPart.startsWith('/')) target = resolveTarget(pathPart.split('?')[0]);
    else target = resolveTarget(join(dirname(file), pathPart).replace(dist, '').split('?')[0]);
    if (!target) errors.push(`${file.replace(dist, '')}: Ziel fehlt → ${href}`);
    else if (hash && target.endsWith('.html') && !read(target).has(hash))
      errors.push(`${file.replace(dist, '')}: Anker fehlt → ${href}`);
  }
}
if (errors.length) {
  console.error(`${errors.length} defekte Links:\n` + [...new Set(errors)].join('\n'));
  process.exit(1);
}
console.log(`Linkcheck ok: ${htmlFiles.length} Seiten.`);
