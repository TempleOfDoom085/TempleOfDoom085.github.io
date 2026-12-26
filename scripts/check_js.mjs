#!/usr/bin/env node
// Syntax-check every first-party .js/.mjs file in the repo.
//
//   node scripts/check_js.mjs [root]
//
// ES modules: *.mjs, everything under src/ (REALM), and any file an HTML page
// loads with <script type="module" src>. Everything else is a classic script
// (sw.js, assets/js, tools/tools.js, game3d/). vendor/ and node_modules/ are
// third-party; shadow-keep/src/ fragments are checked inside the built
// shadow-keep/index.html by check_inline_js.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkClassic, checkModule } from './js_syntax.mjs';

const ROOT = resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..'));
const SKIP = new Set(['.git', 'node_modules', 'vendor', 'dist', 'test-results', 'playwright-report']);

function* walk(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, ent.name);
    const rel = relative(ROOT, p).split(sep).join('/');
    if (ent.isDirectory()) {
      if (!SKIP.has(ent.name) && !ent.name.startsWith('.') && rel !== 'shadow-keep/src') yield* walk(p);
    } else yield rel;
  }
}

const files = [...walk(ROOT)];

// Files pages load as modules.
const moduleSrc = new Set();
for (const page of files.filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(join(ROOT, page), 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    const attrs = m[1];
    const src = attrs.match(/(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!src || !/(?:^|\s)type\s*=\s*["']?module\b/i.test(attrs)) continue;
    const url = (src[1] ?? src[2] ?? src[3]).split(/[?#]/)[0];
    if (/^[a-z]+:|^\/\//i.test(url)) continue;
    const path = url.startsWith('/') ? url.slice(1) : relative(ROOT, resolve(ROOT, dirname(page), url)).split(sep).join('/');
    moduleSrc.add(path);
  }
}

let classic = 0, modules = 0;
const failures = [];
for (const f of files.filter((x) => /\.m?js$/.test(x))) {
  const code = readFileSync(join(ROOT, f), 'utf8');
  const isModule = f.endsWith('.mjs') || f.startsWith('src/') || moduleSrc.has(f);
  const error = isModule ? checkModule(code) : checkClassic(code, f);
  isModule ? modules++ : classic++;
  if (error) failures.push(`${f} (${isModule ? 'module' : 'classic'}) ${error}`);
}

for (const line of failures) console.log(`FAIL ${line}`);
console.log(`check_js: ${classic} classic scripts and ${modules} ES modules checked, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
