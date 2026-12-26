#!/usr/bin/env node
// Syntax-check every inline <script> in every HTML page.
//
//   node scripts/check_inline_js.mjs [root]
//
// Classic scripts (no type, text/javascript, ...) and type="module" scripts are
// parsed as JavaScript; importmap / ld+json / application/json blocks must be
// valid JSON. Other types (shader source, templates) are skipped. Most of the
// site's code is inline, so this is the main guard against a broken page.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkClassic, checkModule } from './js_syntax.mjs';

const ROOT = resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..'));
const SKIP = new Set(['.git', 'node_modules', 'vendor', 'docs', 'dist', 'test-results', 'playwright-report']);
const JS_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript']);
const JSON_TYPES = new Set(['importmap', 'application/ld+json', 'application/json', 'speculationrules']);

function* pages(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, ent.name);
    const rel = relative(ROOT, p).split(sep).join('/');
    if (ent.isDirectory()) {
      // shadow-keep/src/ holds fragments; the built shadow-keep/index.html is what's checked.
      if (!SKIP.has(ent.name) && !ent.name.startsWith('.') && rel !== 'shadow-keep/src') yield* pages(p);
    } else if (ent.name.endsWith('.html')) yield rel;
  }
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;
let checked = 0, json = 0, skipped = 0;
const failures = [];

for (const page of pages(ROOT)) {
  const html = readFileSync(join(ROOT, page), 'utf8');
  // Like the HTML tokenizer: a script's text runs to the first </script.
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const [, attrs, code] = m;
    if (/(?:^|\s)src\s*=/i.test(attrs) || !code.trim()) continue;
    const typeAttr = attrs.match(/(?:^|\s)type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const type = (typeAttr ? typeAttr[1] ?? typeAttr[2] ?? typeAttr[3] : '').trim().toLowerCase();
    // Line of the first character of the script body in the page.
    const first = lineAt(html, m.index + m[0].indexOf('>') + 1);
    let error = null;
    if (type === 'module') {
      checked++;
      error = checkModule(code, first);
    } else if (JS_TYPES.has(type)) {
      checked++;
      error = checkClassic(code, page, first);
    } else if (JSON_TYPES.has(type)) {
      json++;
      try { JSON.parse(code); } catch (e) { error = `JSON: ${e.message.split('\n')[0]}`; }
    } else {
      skipped++;
      continue;
    }
    if (error) failures.push(`${page}: <script${type ? ` type="${type}"` : ''}> at line ${first}: ${error}`);
  }
}

for (const line of failures) console.log(`FAIL ${line}`);
console.log(`check_inline_js: ${checked} inline scripts and ${json} JSON blocks checked` +
  `${skipped ? `, ${skipped} non-JS blocks skipped` : ''}, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
