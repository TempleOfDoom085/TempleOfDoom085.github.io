// Service worker for templeofdoom085.github.io
//
// Rules:
// - Only same-origin GET requests are handled. Third-party APIs (DNS, NVD,
//   HIBP, GitHub, Supabase, ...) go straight to the network and are never
//   cached: their responses can be user-specific, must be live, and must not
//   sit on the visitor's disk.
// - Pages: network first, then the cached copy, then offline.html (503).
// - Other same-origin files: stale-while-revalidate.
// - Google Fonts (immutable files) are the one cross-origin exception.
//
// Bump CACHE_VERSION whenever a precached file changes so old caches are purged.
const CACHE_VERSION = 'v22';
const STATIC_CACHE = `temple-static-${CACHE_VERSION}`;
const DYNAMIC_CACHE = `temple-dynamic-${CACHE_VERSION}`;
const FONT_CACHE = 'temple-fonts-v1';
const OFFLINE_URL = '/offline.html';

// Small app shell precached on install. Heavy pages (games, 3D demos, REALM,
// three.js) are cached the first time a visitor opens them, not up front.
// Every entry MUST exist: cache.addAll() rejects the whole install on one 404.
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/offline.html',
  '/404.html',
  '/manifest.json',
  '/favicon.ico',
  '/img/icons/favicon.svg',
  '/img/icons/apple-touch-icon.png',
  '/assets/css/tokens.css',
  '/assets/css/shell.css',
  '/assets/css/site.css',
  '/assets/js/motion.js',
  '/assets/js/main.js',
  '/assets/js/particles.js',
  '/assets/js/visitor-intel.js',
  '/assets/js/escape.js',
  '/img/snhu-logo.webp',
  '/img/cu-boulder-logo.webp',
  '/career.html',
  '/ai-security.html',
  // Temple Tools: small, self-contained, meant to work offline
  '/tools/index.html',
  '/tools/tools.css',
  '/tools/tools.js',
  '/tools/manifest.webmanifest',
  '/tools/llm-top10.html',
  '/tools/sysprompt-analyzer.html',
  '/tools/bluetooth-locator.html',
  '/tools/cidr.html',
  '/tools/cracker.html',
  '/tools/cron.html',
  '/tools/cve.html',
  '/tools/dns.html',
  '/tools/email.html',
  '/tools/encode.html',
  '/tools/hash.html',
  '/tools/headers.html',
  '/tools/http-builder.html',
  '/tools/jwt.html',
  '/tools/osint.html',
  '/tools/password.html',
  '/tools/payloads.html',
  '/tools/pentest.html',
  '/tools/pwgen.html',
  '/tools/recon.html',
  '/tools/regex.html',
  '/tools/scanner.html',
  '/tools/ssl.html',
  '/tools/whois.html',
];

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// ── INSTALL ──────────────────────────────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      // cache: 'reload' bypasses the HTTP cache so a deploy never precaches a
      // stale copy that the browser happened to have.
      .then(cache => cache.addAll(PRECACHE_URLS.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// ── ACTIVATE ─────────────────────────────────────────────────────────────────
self.addEventListener('activate', event => {
  const keep = [STATIC_CACHE, DYNAMIC_CACHE, FONT_CACHE];
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(n => !keep.includes(n)).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// ── FETCH ─────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    if (FONT_HOSTS.includes(url.hostname)) event.respondWith(staleWhileRevalidate(request, FONT_CACHE));
    return; // every other cross-origin request: browser default, never cached
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, DYNAMIC_CACHE));
});

// ── STRATEGIES ────────────────────────────────────────────────────────────────
const cacheable = r => r && r.ok && (r.type === 'basic' || r.type === 'cors');

async function networkFirstPage(request) {
  try {
    const response = await fetch(request);
    if (cacheable(response) && response.status === 200) {
      const cache = await caches.open(DYNAMIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    if (offline) {
      return new Response(offline.body, {
        status: 503,
        statusText: 'Offline',
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response('<h1>Offline</h1><p>This page is not available offline.</p>', {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await caches.match(request);
  const network = fetch(request).then(response => {
    if (cacheable(response) && response.status === 200) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  if (cached) return cached;
  return (await network) || new Response('Unavailable offline.', { status: 503 });
}
