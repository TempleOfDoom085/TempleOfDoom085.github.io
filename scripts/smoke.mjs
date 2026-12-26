#!/usr/bin/env node
// Browser smoke test: open every page in headless Chromium and fail on
// uncaught page errors or failed same-origin requests (404s and the like).
//
//   node scripts/smoke.mjs                 # every page
//   node scripts/smoke.mjs game.html tools/dns.html
//   node scripts/smoke.mjs --jobs 2 --wait 3000 --root /path/to/copy
//
// Serves the repo itself (no python needed), blocks every external request so
// results don't depend on third-party APIs, and runs WebGL on SwiftShader.
// Service workers are blocked so each page is tested fresh from disk.
// Needs Playwright with Chromium: in CI `npx playwright install --with-deps chromium`.
import { createServer } from 'node:http';
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, extname, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i < 0 ? def : args.splice(i, 2)[1];
};
const ROOT = resolve(opt('--root', join(dirname(fileURLToPath(import.meta.url)), '..')));
const JOBS = Number(opt('--jobs', 4));
const WAIT = Number(opt('--wait', 1500)); // ms to keep a page open after load, for late errors
const PORT = Number(opt('--port', 0)); // 0 = any free port

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.geojson': 'application/json',
  '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
};

// Static server that behaves like GitHub Pages for our purposes: directories
// serve index.html, /dir redirects to /dir/, anything missing is a 404.
function serve() {
  const server = createServer((req, res) => {
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { path = '/'; }
    let file = resolve(ROOT, '.' + path);
    if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    let st = statSync(file, { throwIfNoEntry: false });
    if (st?.isDirectory()) {
      if (!path.endsWith('/')) { res.writeHead(301, { Location: path + '/' }).end(); return; }
      file = join(file, 'index.html');
      st = statSync(file, { throwIfNoEntry: false });
    }
    if (!st?.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(PORT, '127.0.0.1', () => ok(server)));
}

function allPages() {
  const html = (dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.html')).sort();
  return [...html('.'), ...html('tools').map((f) => `tools/${f}`), 'shadow-keep/'];
}

function loadPlaywright() {
  // createRequire honours NODE_PATH, so a globally installed Playwright works too.
  const require = createRequire(import.meta.url);
  try { return require('playwright'); } catch { return require('playwright-core'); }
}

async function launch(chromium) {
  const options = { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
  try {
    return await chromium.launch(options);
  } catch (e) {
    // Local fallback: the installed Playwright may expect a different browser build
    // than the one preinstalled under PLAYWRIGHT_BROWSERS_PATH. Use the newest present.
    const dir = process.env.PLAYWRIGHT_BROWSERS_PATH;
    if (!dir || !/Executable doesn't exist/.test(e.message)) throw e;
    const candidates = readdirSync(dir)
      .filter((d) => /^chromium_headless_shell-\d+$/.test(d))
      .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
      .flatMap((d) => ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/headless_shell'].map((p) => join(dir, d, p)))
      .filter((p) => statSync(p, { throwIfNoEntry: false }));
    if (!candidates.length) throw e;
    console.log(`note: using preinstalled ${candidates[0]}`);
    return chromium.launch({ ...options, executablePath: candidates[0] });
  }
}

async function check(browser, origin, url) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  const warnings = [];
  const local = (u) => u.startsWith(origin);
  const short = (u) => (local(u) ? u.slice(origin.length) : u);

  await ctx.route('**/*', (route) => (local(route.request().url()) ? route.continue() : route.abort('blockedbyclient')));
  page.on('pageerror', (e) => errors.push(`uncaught ${e.name || 'Error'}: ${e.message.split('\n')[0]}`));
  const httpErrors = new Set();
  page.on('response', (r) => {
    if (!local(r.url()) || r.status() < 400) return;
    httpErrors.add(r.url());
    errors.push(`HTTP ${r.status()} ${short(r.url())}`);
  });
  page.on('requestfailed', (r) => {
    if (!local(r.url()) || httpErrors.has(r.url())) return;
    const why = r.failure()?.errorText || 'failed';
    // ERR_ABORTED is the browser cancelling a request itself (navigation, media), not a missing file.
    (why === 'net::ERR_ABORTED' ? warnings : errors).push(`request ${why} ${short(r.url())}`);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // External requests are blocked on purpose; same-origin failures are already errors above.
    if (/Failed to load resource/.test(m.text())) return;
    warnings.push(`console.error: ${m.text().split('\n')[0].slice(0, 200)}`);
  });

  const t0 = Date.now();
  try {
    const res = await page.goto(origin + '/' + url, { waitUntil: 'load', timeout: 30000 });
    if (res && res.status() >= 400) errors.push(`page returned HTTP ${res.status()}`);
    await page.waitForTimeout(WAIT);
  } catch (e) {
    errors.push(`navigation: ${e.message.split('\n')[0]}`);
  }
  const ms = Date.now() - t0;
  await ctx.close();
  return { url, ms, errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

const pages = args.length ? args : allPages();
const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const { chromium } = loadPlaywright();
const browser = await launch(chromium);
const started = Date.now();

const results = [];
let next = 0;
await Promise.all(Array.from({ length: Math.min(JOBS, pages.length) }, async () => {
  while (next < pages.length) {
    const r = await check(browser, origin, pages[next++]);
    results.push(r);
    const status = r.errors.length ? 'FAIL' : 'ok  ';
    console.log(`${status} ${r.url} (${(r.ms / 1000).toFixed(1)}s)`);
    for (const e of r.errors) console.log(`       error: ${e}`);
    for (const w of r.warnings) console.log(`       warn:  ${w}`);
  }
}));

await browser.close();
server.close();
const failed = results.filter((r) => r.errors.length);
console.log(`smoke: ${results.length} pages in ${((Date.now() - started) / 1000).toFixed(1)}s, ${failed.length} failed` +
  (failed.length ? `: ${failed.map((r) => r.url).join(', ')}` : ''));
process.exit(failed.length ? 1 : 0);
