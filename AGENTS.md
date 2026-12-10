# AGENTS.md — kaaro (arcade landing page)

Guidance for AI agents and humans changing this repo.

## What this is
Kartik Arora's public homepage: a CRT arcade. One page (`index.html`), plain ES modules, vanilla CSS. Six cabinets; projects are cartridges; related work is a bundle. It shows off the web platform (View Transitions, scroll-driven animation, container queries, `:has()`, popover, dialog, canvas), always as progressive enhancement.

## Hard rules
1. **Branch + PR.** Work on a branch, open a PR. **Never merge a PR, and never push to `main`, without Kartik's explicit approval.** Never force-push.
2. **Static only.** No framework, no bundler, no build step for the site, no runtime dependencies. `tools/` holds dev-only helpers (Playwright, axe) and is never loaded by the page.
3. **Nothing leaves the tab.** No analytics, CDNs, remote fonts or third-party requests. The CSP meta tag enforces `default-src 'self'`; do not loosen it. No cookies, no localStorage.
4. **Reduced motion is a contract.** Under `prefers-reduced-motion: reduce`: no blink, no roll bar, no hum/flicker, no hover bounce, no scroll-driven reveals or View Transitions, the ant is a still frame, scanlines static and dimmed. Nothing may flash more than 3 times per second (WCAG 2.3.1); the one blink is 0.8 Hz and low-amplitude.
5. **Accessible.** Real `<button>`/`<a>`, visible focus ring styled as the arcade cursor, accessible names that contain the visible text. `node tests/smoke.mjs` runs axe and must report 0 violations.
6. **Text, not HTML.** Build DOM with `h()` / `textContent`. Project data is rendered as text only.
7. **Data honesty.** Card text is Kartik's own words from his review, lightly tightened; never invent it and never fall back to GitHub descriptions. Empty renders `NO MANUAL`. Private repos may appear only as story cards: `repo` empty, never featured (tests enforce this). Skipped/hidden projects never get a card; a bundle may *name* one in `mentions`, never link it. Dead live links are `OUT OF ORDER` and never linked as PLAY.
8. **Tokens.** Colours are kaaroDesign Register A (`css/tokens.css`, same values as karx/kaaroTaken). One meaning per hue: orange interactive, amber labels, yellow data, cyan focus/selected, green live, red broken.
9. Sound is off by default and only turns on from the SOUND toggle.
10. **Progressive enhancement.** Every modern feature sits behind `@supports` or a feature check and the page works without it. The PLAYER 1 power-ups panel must report detection honestly.

## Layout
- `data/kaaro.json` the one data file. Curation fields are hand-edited (`shelf`, `cabinet`, `bundle`, `manual`, `featured`, optional `install`, optional `pinFacts`); fact fields are refreshed by `node tools/refresh-facts.mjs <inventory.json>`. `pinFacts` means leave that project's facts alone (used when the live link was curated by hand).
- `js/catalog.js` pure shelf/bundle/filter/timeline logic (shared by page and tests). `js/main.js` the page.
- `tests/catalog.test.mjs` unit tests + curation rules, `tests/smoke.mjs` Playwright + axe.

## Before you open a PR
```
node --test tests/*.test.mjs
python3 -m http.server 8777 &
node tests/smoke.mjs && REDUCED=1 node tests/smoke.mjs
```
Describe what changed and attach screenshots (`SHOTS=/dir node tests/smoke.mjs`).
