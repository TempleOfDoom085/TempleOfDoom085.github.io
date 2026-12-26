# CLAUDE.md

Brian Temple's personal portfolio and security-tools site, served by GitHub Pages from this repo
(https://templeofdoom085.github.io). Vanilla HTML/CSS/JS. **No build step for the site**: every file is served
as committed, so don't add bundlers, frameworks or transpiled sources. The only build is Shadow Keep (below).
The root `package.json` holds dev/CI tooling only (Playwright, html-validate).

## Layout
- `index.html` + `assets/css/site.css` + `assets/js/` (main.js, particles.js, visitor-intel.js, ...): portfolio homepage
- `*.html` at the root: standalone pages and demos (career, soc, threat-globe, pentest-sim, insane-engine, ...)
- `tools/`: Temple Tools, one HTML page per tool, sharing `tools/tools.css` + `tools/tools.js`. All client-side.
- `game.html` + `game3d/`: Knights Templar. game3d/*.js are classic scripts that read globals defined in
  game.html's inline script (STATE, ENEMIES, ...), so load order matters.
- `world.html` + `src/`: REALM, ES modules on three.js r158 via an import map.
- `shadow-keep/`: Shadow Keep. Source in `shadow-keep/src/`, built into the committed `shadow-keep/index.html`.
- `vendor/`: third-party files. `vendor/three` is r128 (UMD global `THREE`: game.html, insane-engine, soc,
  threat-globe); `vendor/three-r158` is ESM (REALM). Don't mix the two APIs.
- `sw.js` (service worker), `manifest.json`, `sitemap.xml`, `robots.txt`, `404.html`, `offline.html`
- `scripts/`: checks and helpers. `docs/`: design notes, including `docs/design-system.md`.

## Run locally
```bash
python3 -m http.server 8080   # then open http://localhost:8080 (SW and absolute / paths need http, not file://)
npm ci                        # once, for the smoke test and HTML validation tooling
```

## Checks (CI runs all of these: .github/workflows/site-checks.yml)
```bash
node scripts/check_js.mjs                          # syntax of every first-party .js/.mjs (modules parsed as modules)
node scripts/check_inline_js.mjs                   # syntax of every inline <script>, JSON in importmap/ld+json
python3 scripts/check_site.py --base origin/main   # links, SW precache + CACHE_VERSION bump, sitemap, page metadata
node scripts/smoke.mjs [page ...]                  # opens every page in Chromium: fails on page errors / same-origin 404s
cd shadow-keep && npm run build && git diff --exit-code index.html && npm test   # then: rm -rf dist
npm run lint:html                                  # html-validate, report only (existing pages still have errors)
```
CI installs Chromium with `npx playwright install --with-deps chromium`. Locally use a Playwright that is already
installed; smoke.mjs falls back to the newest browser under `$PLAYWRIGHT_BROWSERS_PATH` if versions differ.
Plain `node --check` does NOT catch syntax errors in ES modules; use the scripts above.

## Conventions
- Untrusted data (API responses, DNS/WHOIS records, headers, pasted input, URL params, localStorage) goes
  through `assets/js/escape.js` (`esc()`, the `html` tagged template, `safeUrl()`) or `textContent`, never raw
  into `innerHTML`.
- Service worker: handles same-origin GET only (Google Fonts is the one cross-origin exception); never cache
  third-party API responses. Every `PRECACHE_URLS` entry must exist (one 404 breaks the install). Bump
  `CACHE_VERSION` whenever a precached file or the list changes.
- After changing any page, run `python3 scripts/update_sitemap.py` (CI fails on a stale `<lastmod>`). A new public
  page also goes into `sitemap.xml`.
- Every page needs `<html lang>`, `<title>`, a meta description and a CSP `<meta>`. Hosts a page calls must be in
  its CSP `connect-src`, or the request fails silently.
- Shadow Keep: edit `shadow-keep/src/*`, then `node build.mjs github` and commit the regenerated
  `shadow-keep/index.html`. Never hand-edit it. Its Supabase key is a publishable (RLS-protected) key; never add a
  service_role key.
- Design: colours, type, spacing and the shared page shell are documented in `docs/design-system.md`; use its
  tokens rather than new hard-coded values. Keep text contrast at least 4.5:1, visible `:focus-visible`, and
  honour `prefers-reduced-motion`.
- No tracking, analytics or third-party scripts. Tools stay 100% client-side.
- 2-space indent, single quotes, `const`/`let`, no new inline `on*=` handlers.
- Verify UI changes in a real browser (Playwright) and check the console for errors and 404s.
