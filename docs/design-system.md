# Design system: tokens + page shell

Two shared stylesheets give every page the same colours, type, focus ring, motion
rules, header, footer and back link. There is no build step: pages link the CSS
directly.

| File | What it holds |
| --- | --- |
| `assets/css/tokens.css` | CSS custom properties, plus a small base layer: `color-scheme: dark`, `:focus-visible` ring, `.skip-link`, `.visually-hidden`, reduced-motion kill switch |
| `assets/css/shell.css` | `.site-header` / `.site-nav`, `.site-footer`, `.back-link`, `.site-container` |

Pilot pages already migrated: `career.html`, `ai-security.html`, `404.html`, `offline.html`.
Use them as worked examples.

Visual identity: ink `#0e0e0e` background, paper `#f5f2ec` text, gold `#b8933a`
accent family, neon `#00d4ff` as a sparing second accent. Cormorant Garamond
(serif, display and body) with DM Mono (labels and UI).

---

## 1. Tokens (`assets/css/tokens.css`)

### Colour

| Token | Value | Use |
| --- | --- | --- |
| `--ink` / `--surface-0` | `#0e0e0e` | page background |
| `--surface-1` | `#121418` | cards, panels |
| `--surface-2` | `#171a20` | raised / hover |
| `--surface-3` | `#1d2129` | menus, highest layer |
| `--navy` / `--surface-navy` | `#0f1623` | "cyber" band behind page heroes |
| `--text-strong` | `#f5f2ec` | headings, key text (17.3:1 on ink) |
| `--text` | `#d9d4ca` | body copy (13.1:1) |
| `--text-muted` | `#a39e95` | secondary text, captions, footer (7.3:1 on ink, 6.1:1 on surface-3) |
| `--gold` | `#b8933a` | accent text and fills (6.7:1) |
| `--gold-light` | `#d4a84b` | italic display accents, links, active nav (8.7:1) |
| `--gold-bright` | `#f0c040` | hover highlight |
| `--neon` | `#00d4ff` | secondary accent; use sparingly (10.9:1) |
| `--red` `--amber` `--green` `--violet` | `#ef6b61` `#e8a33a` `#4ad98a` `#a98bff` | status; each ≥ 4.5:1 on every surface |
| `--text-on-accent` | ink | text on a gold or neon fill |
| `--gold-a06` … `--gold-a35`, `--neon-a06` … `--neon-a35` | rgba tints | fills and decorative borders only, **never text** |
| `--border-subtle` | gold 16% | decorative card outlines, header/footer rule |
| `--border` | gold 35% | dividers, chips |
| `--border-neutral` | paper 14% | neutral decorative outline |
| `--border-ui` | `#8a7234` | outline of a control (button, input): ≥ 3:1 |
| `--border-ui-neutral` | `#6b6a66` | neutral control outline: ≥ 3:1 |
| `--focus-ring` | gold-light | focus outline colour |

### Type

| Token | Value | Use |
| --- | --- | --- |
| `--font-serif` | Cormorant Garamond, Georgia… | display and body |
| `--font-mono` | DM Mono, ui-monospace… | labels, nav, buttons, tags |
| `--fs-label` | 0.8125rem (13px) | mono labels, kickers, tags, dates: **the floor** |
| `--fs-ui` | 0.875rem (14px) | mono buttons, nav links |
| `--fs-small` | 1rem (16px) | smallest serif text |
| `--fs-body` | 1.1875rem (19px) | serif body |
| `--fs-lead` | 1.3125rem | intro paragraph |
| `--fs-h4` `--fs-h3` | 1.25rem, 1.5rem | |
| `--fs-h2` | clamp(2rem, 4vw, 3.5rem) | |
| `--fs-h1` | clamp(2.5rem, 6vw, 5rem) | |
| `--fs-display` | clamp(3rem, 9vw, 7rem) | hero only |
| `--lh-tight` `--lh-snug` `--lh-body` | 1.1, 1.3, 1.7 | |
| `--ls-label` | 0.12em | uppercase mono labels |
| `--fw-light` `--fw-regular` `--fw-semibold` | 300, 400, 600 | |

Sizes are in `rem`, so **don't set `html { font-size }`** on a page.

### Space, size, radius, layers, motion

- Space (4px grid): `--space-1` 4px, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32, `--space-7` 48, `--space-8` 64, `--space-9` 96.
- `--gutter` page side padding (clamp 20–48px), `--content-max` 1100px, `--tap-min` 44px.
- `--header-h` 64px (56px under 720px). `html` gets `scroll-padding-top` from it, so `#anchor` links land below the sticky header.
- Radius: `--radius-0` 0, `--radius-sm` 2px, `--radius` 4px, `--radius-pill`. The site is mostly square-edged.
- Z-index: `--z-base` 0, `--z-raised` 10, `--z-sticky` 50, `--z-header` 100, `--z-overlay` 500, `--z-modal` 1000, `--z-toast` 1100, `--z-skip` 2000.
- Motion: `--dur-fast` 150ms, `--dur` 250ms, `--dur-slow` 600ms, `--ease`. All become 0.01ms under reduced motion.

---

## 2. Page skeleton (copy-paste)

### In `<head>`

Put these after the Google Fonts `<link>` and **before** the page's own `<style>`,
so page rules can override the base layer. Always use root-absolute paths (`/assets/...`):
404.html is served at any URL, and pages in `tools/` sit one level down.

```html
<meta name="theme-color" content="#0e0e0e">
<link rel="stylesheet" href="/assets/css/tokens.css">
<link rel="stylesheet" href="/assets/css/shell.css">
```

CSP: these are same-origin files, so `style-src 'self'` already allows them.
Nothing to change in the page's CSP. No JavaScript is needed for the shell.

### Start of `<body>`: skip link + header + `<main>`

Set `aria-current="page"` on the link for the current page (remove it from the
others). Keep `class="site-nav__item--home"` on the Portfolio item: it is hidden
under 720px because the wordmark already links home.

```html
<a class="skip-link" href="#main">Skip to content</a>

<header class="site-header">
  <div class="site-header__inner">
    <a class="site-wordmark" href="/">Brian Temple</a>
    <nav class="site-nav" aria-label="Primary">
      <ul class="site-nav__list">
        <li class="site-nav__item--home"><a class="site-nav__link" href="/">Portfolio</a></li>
        <li><a class="site-nav__link" href="/career.html">Career</a></li>
        <li><a class="site-nav__link" href="/ai-security.html">AI Security</a></li>
        <li><a class="site-nav__link" href="/tools/">Tools</a></li>
        <li><a class="site-nav__link" href="/#game-section">Lab</a></li>
      </ul>
    </nav>
  </div>
</header>

<main id="main">
  <!-- page content: exactly one <h1> lives in here -->
```

### End of `<body>`: close `<main>` + footer

```html
</main>

<footer class="site-footer">
  <div class="site-footer__inner">
    <nav class="site-footer__nav" aria-label="Footer">
      <ul>
        <li><a href="/">Portfolio</a></li>
        <li><a href="/career.html">Career</a></li>
        <li><a href="/ai-security.html">AI Security</a></li>
        <li><a href="/tools/">Tools</a></li>
        <li><a href="/#contact">Contact</a></li>
      </ul>
    </nav>
    <!-- optional, only if the page already had a footer note: -->
    <p class="site-footer__note">Page-specific note, wording unchanged.</p>
    <p class="site-footer__legal">&copy; 2026 Brian Temple &nbsp;&middot;&nbsp; Towaco, New Jersey</p>
  </div>
</footer>
```

Owner decision pending: index/career/ctf footers end with "· Deus Vult". Where a
page already has that wording, keep it in `site-footer__legal`. Don't add it to
pages that don't have it, and don't remove it.

### Demo, game and full-screen pages: back link

Where the full header doesn't fit (games, 3D demos, full-screen dashboards),
skip the header and pin a back link top-left instead:

```html
<a class="back-link back-link--fixed" href="/"><span aria-hidden="true">←</span> Portfolio</a>
```

Leave out `back-link--fixed` to place it inline in an existing toolbar. Keep the
page's existing link text if it has one (for example "← Portfolio"). These pages
still need the skip link, a `<main>` and one `<h1>`. The `<h1>` may be `.visually-hidden`
if the design has no visible title.

---

## 3. Migrating a page (mechanical steps)

1. Add the three `<head>` lines above.
2. Delete the page's `:root { --ink…; --gold…; --serif…; }` block. Rename variables to tokens:

   | old (per-page) | token |
   | --- | --- |
   | `--serif` / `--mono` | `--font-serif` / `--font-mono` |
   | `--cyber` | `--navy` |
   | `--gold2` | `--gold-bright` |
   | `--neon-dim` | `--neon-a12` |
   | `--ink2` / `--ink3` | `--surface-1` / `--surface-2` |
   | `--dim`, `--faint`, `--muted`, any `rgba(245,242,236,0.2–0.65)` **text** | `--text-muted` |
   | `rgba(245,242,236,0.7–0.9)` text | `--text` |
   | `#3c3c3a` `#393839` `#3e3d3d` `#535251` `#5f5e5c` `#61605e` `#767572` (text) | `--text-muted` |
   | `rgba(184,147,58,0.5–0.8)` **text** | `--gold` or `--gold-light` |
   | `rgba(0,212,255,0.5–0.8)` **text** | `--neon` |
   | `--line`, gold-tint borders | `--border-subtle` / `--border` |
   | `#e0524a` (red text) | `--red` |

   `--ink`, `--paper`, `--cream`, `--gold`, `--gold-light`, `--neon`, `--amber`, `--green`, `--violet` keep their names.
3. Delete the page's own `nav { … }`, `.nav-logo`, `.nav-links…`, `.nav-hamburger`, and `footer { … }` CSS. Element selectors such as `nav {` or `footer {` would also restyle the shared shell.
4. Replace the old `<nav>` markup with the skip link + header, and the old `<footer>` with the shared footer. Keep the page's own hero `<header>` but make it a `<div>`, and put it **inside** `<main>`. A `<header>` outside `<main>` becomes a second banner landmark.
5. Remove the fixed-nav offset (`padding-top: 70px`, `8rem` hero tops and so on). The shell header is `position: sticky` and takes up its own space.
6. Mono label sizes: replace `font-size: 0.5–0.75rem` on mono text with `var(--fs-label)`, or with `var(--fs-ui)` on buttons and CTAs. Reduce huge tracking (`0.3em`) if a label starts to wrap.
7. Delete custom cursors: `cursor: none`, `#cursor`, `#cursor-ring`, `.cursor-trail` and the `mousemove` script that drives them.
8. Delete the page's `@media (prefers-reduced-motion)` duration overrides, because tokens.css does that. Keep or add a rule that **shows** content that JS reveals on scroll: `.fade-in, .reveal { opacity: 1; transform: none; }`.
9. Remove `outline: none` / `outline: 0` unless it is replaced by an equally visible focus style.
10. JS: gate decorative effects (particles, click bursts, typewriters, canvas loops) on
    `matchMedia('(prefers-reduced-motion: no-preference)')`, and on `(pointer: fine)` for pointer-only effects. Use `behavior: 'auto'` for programmatic scrolling under reduced motion.
11. Check: exactly one `<h1>`, the skip link, `<main id="main">`, and no horizontal scroll at 375px.

---

## 4. Rules

- **Contrast:** body and label text ≥ 4.5:1 against its actual background; large text (≥ 24px, or ≥ 18.7px bold) ≥ 3:1; control outlines and focus rings ≥ 3:1. Every text token above passes on every surface token. Never colour text with an `rgba()` alpha tint or `opacity` below 1. Use `--text-muted` instead.
- **Sizes:** nothing readable under 13px (`--fs-label`). Mono UI is 13–14px, and serif body text is at least 16px (19px default).
- **Tap targets:** every link and button in navigation, toolbars and footers is at least 44×44px (`min-height: var(--tap-min)`). Inline links inside paragraphs are exempt.
- **Focus:** tokens.css draws a 3px `--focus-ring` outline with a 3px offset on `:focus-visible`. Never remove it without a replacement of equal visibility. On SVG `<g tabindex>` nodes, stroke the shape instead (see `.node:focus-visible rect` in ai-security.html).
- **Motion:** decoration must stop under `prefers-reduced-motion: reduce`. CSS durations are zeroed for you, and JS loops must check the media query themselves. Content must never depend on an animation finishing to become visible.
- **Cursor:** never hide the native cursor (`cursor: none` is banned). A decorative follower is allowed only on top of the native cursor, only under `(pointer: fine) and (prefers-reduced-motion: no-preference)`.
- **Header:** one row at every width. It is solid (`--ink`), never translucent. On narrow screens the link row scrolls sideways, and it never wraps.
- **Landmarks:** skip link first; one site `<header>` (banner), one `<main id="main">`, one site `<footer>` (contentinfo); all content inside a landmark.
- **Dark only:** `color-scheme: dark` is set in tokens.css, so native controls and scrollbars render dark. Add `<meta name="theme-color" content="#0e0e0e">`.
- **Wording:** migrating a page doesn't change its copy.
