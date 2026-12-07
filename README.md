# kaaro

Kartik Arora's homepage as a CRT arcade. Six cabinets, one browser, no framework.

- Live preview: https://karx.github.io/kaaro/ (Pages serves `feat/v1` until v1 merges; this branch previews locally, below)
- Static: HTML, CSS and vanilla ES modules. No framework, no build step, no trackers, no cookies, nothing stored.
- Keys: arrows or WASD move, Enter opens, Esc backs out, `/` finds, `R` picks a random cartridge, `?` shows help. Swipe left/right on a title screen. Sound is off until you switch it on.
- Every cabinet and cartridge has a link: `#/cabinet/<id>`, `#/game/<id>`.

## The flow
1. **Attract**: KAARO logo over a live Langton's ant (canvas, pauses off-screen, a still frame under reduced motion).
2. **HI-SCORES**: the featured six, each one Kartik called a favorite.
3. **PICK A CABINET**: six tiles. A tile opens its shelf with a CRT wipe; status and era are filters, FIND searches titles, text and bundle mentions.
4. **SAVE FILE**: every project on the shelves as a block in the year it started. Green is still running.
5. **PLAYER 1**: a short about, plus YOUR BROWSER'S POWER-UPS, a live feature-detection panel.
6. **CREDITS**, with THE ATTIC (archived cartridges) in a popover.

Cabinets (Option A, plain names first, arcade flavor second):

| id | name | flavor |
|---|---|---|
| play | Play: web toys and experiments | FREE PLAY |
| tools | Agent and maker tools | WORKBENCH |
| gaming | Gaming and streaming | THE STREAM |
| ventures | Ventures and devices, the Akriya years | THE MACHINES |
| mind | Mind and knowledge | MEMORY CARD |
| together | Hackathons, partners and community | CO-OP |

## Web platform features in use
All progressive: the page works without each one.

| feature | where |
|---|---|
| View Transitions (same-document) | cartridge → title screen morph, CRT wipe between shelves, prev/next slide |
| Scroll-driven animations (`animation-timeline: scroll()` / `view()`) | HUD level-progress bar, sections "power on" as they enter |
| Container queries | cartridges show more of the manual when their column is wide |
| `:has()` | radio chips, dimming the other cabinets, pausing the CRT roll while a dialog or popover is open, dashed story cards |
| Popover API | help card, THE ATTIC |
| `<dialog>` | the title screen (focus trap, Esc, returns focus) |
| `text-wrap: balance / pretty`, `content-visibility: auto` | headings; lazy rendering of lower bands |
| Canvas 2D, IntersectionObserver | Langton's ant, paused when not visible |
| Web Audio | opt-in square-wave bleeps |
| Clipboard API | COPY LINK |

## Run it
```
python3 -m http.server 8777    # any static server
```
Open http://localhost:8777/. (It needs a server because it `fetch`es `data/kaaro.json`.)

## Tests
```
node --test tests/*.test.mjs                 # catalog logic + Kartik's curation rules
cd tools && npm i && cd ..                   # dev-only: playwright-core + axe-core, needs Chrome
node tests/smoke.mjs                         # desktop + mobile: flow, keys, deep links, axe = 0
REDUCED=1 node tests/smoke.mjs               # same with prefers-reduced-motion
SHOTS=/tmp/shots LIVECHECK=1 node tests/smoke.mjs   # screenshots, and GET every PLAY/READ url
```

## Data: `data/kaaro.json`
One file: `cabinets[]`, `bundles[]`, `projects[]`.

- **Curation fields** come from Kartik's review and are edited by hand: `shelf`, `cabinet`, `bundle`, `manual`, `featured`.
  - `shelf`: `cabinet` (own card), `bundle` (shown inside its bundle), `archive` (THE ATTIC), `hidden` / `skip` (never rendered).
  - `manual`: Kartik's own words, lightly tightened. Never invented. Empty renders `NO MANUAL`.
  - `featured`: 1-6, the HI-SCORES row. Public projects only.
- **Fact fields** come from the inventory: `status, created, pushed, stack, stars, private, fork, repo, link, linkKind, deadLink`.
  ```
  node tools/refresh-facts.mjs /path/to/inventory.json [--dry]
  ```
  It never touches curation and never adds projects.
- **Bundles** are the card unit for related work. `members` are project names (numbered I, II, III… by created date). `mentions` are names a bundle needs to tell its story (projects that are skipped or never had a repo, e.g. Taj Mahal, Lal Qila); they render as `NOT ON THE SHELF` and never link anywhere.
- **Private repos** are story cards: they can appear inside a cabinet or bundle with a `STORY` badge, never in HI-SCORES, and `repo` is always empty. The all-cabinets view keeps them at the back of the shelf.
- Status labels: `active` = NOW PLAYING, `dormant` = CLASSIC, `broken` = OUT OF ORDER (dead links are kept in `deadLink`, never linked as PLAY).

## How to add a project
1. Get Kartik's take on it (one line in his words).
2. Add it to `projects[]` with `shelf`, `cabinet` (or `bundle`) and `manual`; run `node tools/refresh-facts.mjs <inventory.json>` to fill the facts.
3. `node --test tests/*.test.mjs`, then open a PR.

## Sources
- Tokens: Register A, karx/kaaroClaudeSessions `experience/design-tokens.mjs` (same values as karx/kaaroTaken `styles/tokens.css`).
- Fonts: Press Start 2P and VT323, SIL OFL (licences in `assets/fonts/`).
- OG image: `tools/og.html` (SVG) → `assets/og/og.png` via `node tools/render-og.mjs`.
