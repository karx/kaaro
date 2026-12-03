# kaaro

Kartik Arora's homepage as a CRT arcade game-select screen. Every project is a cartridge; related repos are sequels in a series (`kaaroClip` → `kaaroClip II: 11ty`).

- Live preview: https://karx.github.io/kaaro/ (served from `feat/v1` until v1 merges)
- Static: HTML, CSS and vanilla JS. No framework, no trackers, no cookies.
- Keys: arrows or WASD move the cursor, Enter opens a game, Esc goes back. Swipe left/right in a game to change game. Sound is off until you switch it on.
- `prefers-reduced-motion`: no blink, no roll bar, no flicker; scanlines are static and dimmed.

## Run it
```
python3 -m http.server 8777    # any static server
```
Open http://localhost:8777/. (It needs a server because it `fetch`es `data/*.json`.)

## Tests
```
node --test tests/*.test.mjs                 # series grouping, sequel numbering, data validation
cd tools && npm i && cd ..                   # dev-only: playwright-core + axe-core, needs Chrome
node tests/smoke.mjs                         # desktop + mobile, keyboard nav, detail, PLAY links, axe
REDUCED=1 node tests/smoke.mjs               # same with prefers-reduced-motion
SHOTS=/tmp/shots LIVECHECK=1 node tests/smoke.mjs   # screenshots, and HEAD every PLAY url
```

## Data
`data/projects.json` is generated from the kaaro inventory (GitHub repos + old homepage listings):
```
node tools/build-data.mjs /path/to/inventory.json
```
It drops private repos (and `kaaroKeys`), never writes descriptions that only repeat the repo name, and keeps empty descriptions empty (shown as `NO MANUAL`). Fields: `name, genre, status (active|dormant|broken), description, stack, created, pushed, stars, fork, repo, play, deadLink`.

Arcade labels: `active` = NOW PLAYING, `dormant` = CLASSIC, `broken` = OUT OF ORDER (dead links are kept in `deadLink` and never linked as PLAY). Genres: web experience, product, tool, experiment, library, content (plus `fork`, hidden unless SHOW FORKS is ticked).

## How to add a game
1. Add the repo or site to the inventory (or edit the entry in `data/projects.json` for a one-off; the builder overwrites that file).
2. Re-run `node tools/build-data.mjs <inventory.json>`.
3. Run `node --test tests/*.test.mjs`.
4. Open a PR.

A game is *featured* under NOW PLAYING when it is `active`, not a fork and has a live URL.

## How to add a sequel / series
Edit `data/series.json`:
```json
{ "id": "kaaroclip", "title": "kaaroClip", "members": ["kaaroClip", "kaaroClip-11ty"], "subtitles": { "kaaroClip-11ty": "11ty" } }
```
- `members` are repo names as in `projects.json`. Sequels are numbered I, II, III… by **created date** (missing dates last). A series needs 2+ members that exist; others are ignored.
- `subtitles` is optional text shown as `kaaroClip II: 11ty`.
- Members that are private, or not in the data, are skipped. Today `kaaroPoker` and `kaaroStreamAIOverlay` are private, so Poker has two sequels and kaaroStream is not a series.

## Sources
- Tokens: Register A, karx/kaaroClaudeSessions `experience/design-tokens.mjs` (same values as karx/kaaroTaken `styles/tokens.css`).
- Fonts: Press Start 2P and VT323, SIL OFL (licences in `assets/fonts/`).
- OG image: `tools/og.html` (SVG) → `assets/og/og.png` via `node tools/render-og.mjs`.
