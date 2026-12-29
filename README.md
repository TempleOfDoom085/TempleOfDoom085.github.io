# Brian Temple — Personal Portfolio

**Live site:** [templeofdoom085.github.io](https://templeofdoom085.github.io)

> AI Security Advisor @ Cranium AI · AI Agent Builder · Cybersecurity Student

Personal portfolio for Brian Temple — AI Security Advisor at [Cranium AI](https://cranium.ai) (Short Hills, NJ), working with CISOs, Chief AI Officers and third-party risk leaders at regulated enterprises on AI visibility, governance and runtime security. Background building and deploying production AI agent systems. SNHU Cyber Security student, based in Towaco, NJ.

Built from scratch in vanilla HTML, CSS and JavaScript. No framework, no build step, no tracking. Hosted on GitHub Pages.

---

## Pages

| Page | What it is |
|---|---|
| [`index.html`](index.html) | Main portfolio — about, experience, skills, projects, certifications, education, contact. Includes a Ctrl+K command palette, an interactive terminal (press `` ` ``), achievements and a few easter eggs. |
| [`ai-security.html`](ai-security.html) | **Securing AI systems** — interactive LLM-agent attack-surface map, six-layer defence-in-depth model, and a defender's prompt-injection playbook (detection, mitigation, safe testing). |
| [`career.html`](career.html) | Career timeline — Cranium AI, Unblinded, and a decade of consultative sales. |
| [`tools/`](tools/) | **Temple Tools** — 24 client-side security utilities (hash analyzer, OSINT dashboard, JWT decoder, CIDR calculator, header grader, CVE search, Bluetooth locator, and more). Zero server, zero tracking. Installable as a PWA. |
| [`ctf-writeups.html`](ctf-writeups.html) | CTF challenge writeups with methodology. |
| [`threat-globe.html`](threat-globe.html) | Live 3D threat globe (Three.js / WebGL). |
| [`soc.html`](soc.html) | SOC dashboard — CVE feed, alerts, topology. |
| [`attack-viz.html`](attack-viz.html) | Animated explainers for SQL injection, XSS, buffer overflow. |
| [`pentest-sim.html`](pentest-sim.html) | Pentest simulator. |
| [`hacker-feed.html`](hacker-feed.html) | Live GitHub activity rendered as a security ops console. |
| [`insane-engine.html`](insane-engine.html) | Deep-field renderer — volumetric dust, blackbody stars, Hα/OIII nebula (WebGL). |
| [`game.html`](game.html) + [`game3d/`](game3d/) | **Knights Templar: The Siege of the Undead** — browser RPG that grew out of an SNHU IT 140 Python assignment. Every room is rendered in real-time 3D (three.js): procedural PBR textures, torchlight and shadows, bloom and film grading, and animated combat. On desktop the **Ultra** tier adds a cinematic pipeline: volumetric light shafts through shadow-mapped fog, ambient occlusion, screen-space reflections, depth of field, lens effects and a rainstorm — and a photo mode (press **P**) to orbit the camera. Since v13 you walk the knight freely (WASD, gamepad or tap-to-move) over a walkable-floor map computed from each room's geometry, foes wait and close in, and combat has its own generated music. v14 adds the Sunken Crypt — a flooded three-room wing with a new foe, character and quest — and stages the Necromancer's three phases in the 3D arena. v15 adds cinematics (a storm flyover opening, a dawn ending, Saint Michael's descent), hit-stop and slow-motion combat with an effect for every ability, and a living fortress of bats, rats, ravens and ghosts that brightens as you win. v16 adds a ⚙ settings menu (F10) — graphics quality and per-effect toggles, resolution, volumes, and comfort options for camera shake, hit-stop, reduced motion, simple attacks and larger text — plus an on-screen joystick for phones and tablets. v17 adds temporal anti-aliasing, parallax-occlusion stone, contact-hardening soft shadows, lens flares, high-resolution textures rebuilt in a Web Worker, simulated cloth capes and banners, and remodelled characters. v18 opens the Ember Vaults — a fire wing with the Cinder Knight and the three-phase Ashen Warden — and adds parry-and-riposte combat with new attack, stagger and death animation, a skill tree, a bestiary and new achievements in the Codex (C), weather fronts with moonlight and lightning through the windows, a night that wears on toward dawn, and water caustics and ripples. v19 gives it a score — a generative choir, Gregorian chant and church bells in a cathedral reverb that change with each wing — and thunder after every lightning strike, rain, lava and splashing water. v20 adds real physics and pathfinding: Jolt Physics (WebAssembly) for pushable, smashable props, ragdolls and exploding Greek fire, and Recast/Detour navigation meshes for foes that hunt you, rat packs and tap-to-move that routes around obstacles. You play inside the scene: click glowing exit sigils to walk between rooms, click relics, scrolls and NPCs, land timed strikes for critical hits, and hear a procedural ambient soundscape. Falls back to the original SVG art without WebGL; a ◆ 3D / ◇ 2D toggle sits in the top bar. |
| [`shadow-keep/`](shadow-keep/) | **Shadow Keep** — 16-bit style AI security quest themed around Cranium. Hunt shadow AI across six zones, validate third-party AI at the Vendor Gate, and red team the Rogue Model and the Supply Chain Hydra. Hand-rolled canvas engine with a WebGL CRT pass, procedural chiptune, touch controls, a Supabase team leaderboard (row-level security + anti-cheat triggers) and a headless test suite. [Screenshots →](shadow-keep/#screenshots) |
| [`world.html`](world.html) + [`src/`](src/) | **REALM** — modular open-world 3D sandbox (procedural terrain, day/night, weather, vehicles, quests). |

---

## Repository layout

```
.
├── index.html            # main portfolio (markup only)
├── favicon.svg           # site-wide tab icon
├── assets/
│   ├── css/site.css      # all portfolio styles (card colours: accent-* classes)
│   └── js/
│       ├── main.js       # tabs, fade-ins, nav, terminal, achievements, hero
│       ├── particles.js  # hero particle-text explosion
│       └── visitor-intel.js
├── career.html, ctf-writeups.html, soc.html, ...   # standalone pages
├── tools/                # Temple Tools (one HTML file per tool)
│   ├── base.css          # shared nav / hero / panel skeleton (linked before each page's <style>)
│   └── tools.css, tools.js  # shared cursor / click-burst chrome
├── src/                  # REALM open-world engine modules (ES modules)
├── shadow-keep/          # Shadow Keep game (source in src/, built index.html, screenshots/)
├── game3d/               # real-time 3D renderer for game.html (textures, props, rooms, cinematic post-processing, navigation, engine, world interaction, boss staging, combat effects, physics, pathfinding, cinematics, ambient life)
├── vendor/three/         # three.js r128 + post-processing + Earth textures (globe, SOC, engine, game)
├── vendor/jolt/          # Jolt Physics 1.1.2 (WebAssembly, MIT), unmodified — game3d/physics.js
├── vendor/recast/        # recast-navigation-js 0.44.0 (WebAssembly, MIT) — game3d/crowd.js; core + generators bundled with esbuild
├── vendor/three-r158/    # three.js r158 ES modules for REALM
├── scripts/              # site checks + sitemap updater (Python, stdlib only)
├── .github/workflows/    # CI: runs the site checks on every PR and push to main
├── docs/                 # design notes (Knights Templar art guide)
├── img/                  # logos, social card, optional .webp room art for game.html
├── sw.js                 # service worker (offline cache for tools + portfolio)
├── manifest.json         # PWA manifest for Temple Tools
├── 404.html              # GitHub Pages not-found page
├── robots.txt, sitemap.xml
└── README.md
```

---

## Run locally

Everything is static, but the service worker and absolute asset paths need an HTTP origin (not `file://`):

```bash
python -m http.server 8080
```

Then open <http://localhost:8080>.

---

## Checks

CI (`.github/workflows/site-checks.yml`) runs on every pull request and push to `main`. Run the same checks locally before pushing:

```bash
python3 scripts/check_site.py --base origin/main
```

It verifies that every local link and asset exists, every file the service worker precaches exists (one 404 breaks its install), `CACHE_VERSION` in `sw.js` was bumped when a precached file changed, every page is in `sitemap.xml` with an up-to-date `<lastmod>`, and every page has `lang`, a title, a meta description and a CSP.

After editing pages, refresh the sitemap dates:

```bash
python3 scripts/update_sitemap.py
```

---

## Tech stack

```
Markup / styling:  HTML5 · CSS3 (custom properties, no preprocessor)
Scripting:         Vanilla JavaScript (ES6+), ES modules for REALM
3D / graphics:     Three.js (globe, engine, REALM) · hand-coded SVG · Canvas 2D
Audio:             Web Audio API — 100% procedural, no audio files
Data sources:      GitHub API · HIBP · Shodan InternetDB · URLhaus · NVD
Offline:           Service worker + PWA manifest
Hosting:           GitHub Pages
```

---

## Certifications

- Anthropic: AI Fluency, Claude Code in Action, Claude 101, Introduction to Subagents, Introduction to Claude Cowork (2026)
- Mastercard Cybersecurity Job Simulation — Forage (Feb 2024)
- University of Colorado Boulder (2023): DFIR & Threat Hunting · Ethical Hacking · Python for Security · Cybersecurity Infrastructure & Technology · Network Security · Linux Security · Cloud Security · Computer Networking · Microsoft Security
- Oracle Cloud ERP Financials 2021 Sales Specialist

---

## Contact

- Email: btemp085@gmail.com
- LinkedIn: [linkedin.com/in/briantemple1](https://www.linkedin.com/in/briantemple1)
- GitHub: [github.com/TempleOfDoom085](https://github.com/TempleOfDoom085)
