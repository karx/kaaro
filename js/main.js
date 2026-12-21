import { buildShelves, filterCards, timeline, STATUS_LABEL, ERAS, yearOf } from './catalog.js';
import { createGamepadMapper } from './ant-core.js';
import { createSoundEngine } from './sound.js';
import { mountAntHero } from './ant-hero.js';
import { mountFeaturedPreviews, supportsOffscreenWorker } from './previews.js';
import { mountSecrets } from './secrets.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SVGNS = 'http://www.w3.org/2000/svg';
const pad = (n, w) => String(n).padStart(w, '0');

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}

/** View Transitions when the browser has them and motion is welcome; a plain update otherwise. */
function transition(update, type) {
  if (!document.startViewTransition || reduced.matches) { update(); return Promise.resolve(); }
  document.documentElement.dataset.vt = type || '';
  const t = document.startViewTransition(update);
  t.finished.finally(() => { delete document.documentElement.dataset.vt; });
  return t.updateCallbackDone;
}

// ── data ─────────────────────────────────────────────────────────────
const data = await fetch('data/kaaro.json').then((r) => r.json());
const { cabinets, cards, featured, archive, onShelf } = buildShelves(data);
const cabById = new Map(cabinets.map((c) => [c.id, c]));
const cardById = new Map(cards.map((c) => [c.id, c]));
const cardOfProject = new Map(cards.flatMap((c) => c.members.map((m, i) => [m.id, { card: c, i }])));
const hiScore = Math.max(0, ...onShelf.map((p) => p.stars));

$('#st-cabinets').textContent = cabinets.length;
$('#st-cards').textContent = cards.length;
$('#st-projects').textContent = onShelf.length;
$('#st-active').textContent = onShelf.filter((p) => p.status === 'active').length;
$('#hi').textContent = pad(hiScore, 6);
$('#gen').textContent = `DATA ${data.generated}`;

// ── sound (off by default; nothing stored) ───────────────────────────
const sound = createSoundEngine();
const bleep = (freq, ms, type) => sound.bleep(freq, ms, type);
$('#sound').addEventListener('click', (e) => {
  const on = sound.toggle();
  $('#sound-state').textContent = on ? 'ON' : 'OFF';
  e.currentTarget.setAttribute('aria-pressed', String(on));
});

// ── pixel icon: deterministic 7x7 mirrored sprite from the name ──────
function hash(str) { let x = 2166136261; for (const c of str) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; }
function fillIcon(svg, name) {
  svg.replaceChildren();
  let x = hash(name);
  for (let y = 0; y < 7; y++) for (let c = 0; c < 4; c++) {
    x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0; x ^= x >>> 13;
    if ((x & 3) < 2 || (y === 3 && c === 3)) for (const cx of c === 3 ? [3] : [c, 6 - c]) {
      const r = document.createElementNS(SVGNS, 'rect');
      r.setAttribute('x', cx); r.setAttribute('y', y); r.setAttribute('width', 1); r.setAttribute('height', 1); r.setAttribute('fill', 'currentColor');
      svg.append(r);
    }
  }
  svg.setAttribute('shape-rendering', 'crispEdges');
}
function icon(name, cls = 'icon') {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 7 7'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  fillIcon(svg, name); return svg;
}

/** A published install line (e.g. `npx kaaro-sessions`), copyable. Never invent these: only render p.install from the catalog. */
function copyInstall(cmd, { compact } = {}) {
  const status = h('span', { class: 'install-status', 'aria-live': 'polite' }, '');
  const btn = h('button', {
    type: 'button', class: 'install-line',
    onclick: async (e) => {
      e.preventDefault(); e.stopPropagation();
      try { await navigator.clipboard.writeText(cmd); status.textContent = 'COPIED'; }
      catch { status.textContent = 'COPY FAILED'; }
      bleep(1320, 60);
      setTimeout(() => { status.textContent = ''; }, 1600);
    },
  }, h('span', { class: 'lab' }, 'INSTALL'), h('code', {}, cmd), status);
  return compact ? btn : h('div', { class: 'install-wrap' }, btn);
}

// ── cartridge tiles ──────────────────────────────────────────────────
function cartButton(card, { i = 0, ctx, rank = 0, title } = {}) {
  const m = card.members[i];
  const st = card.kind === 'bundle' && !rank ? card.status : m.status;
  const name = title || card.title;
  const preview = rank
    ? h('canvas', { class: 'cart-preview', width: 120, height: 56, 'aria-hidden': 'true', 'data-sketch': m.name })
    : null;
  const top = rank
    ? h('span', { class: 'cart-top' }, icon(m.name), preview)
    : icon(card.title);
  return h('button', { type: 'button', class: `cart is-${st}`, tabindex: '-1', 'data-id': card.id, 'data-i': i,
    onclick: (e) => openDetail(card, i, ctx(), e.currentTarget) },
    rank ? h('span', { class: 'rank' }, ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'][rank - 1]) : null,
    top,
    h('span', { class: 'cart-name' }, name),
    h('span', { class: 'cart-manual' }, rank ? m.manual : card.manual),
    h('span', { class: 'cart-meta' },
      h('span', { class: `tag s-${st}` }, STATUS_LABEL[st]),
      card.kind === 'bundle' && !rank ? h('span', { class: 'tag series' }, card.members.length > 1 ? `BUNDLE ×${card.members.length}` : 'BUNDLE') : null,
      card.private ? h('span', { class: 'tag story' }, 'STORY') : null,
      h('span', { class: 'yr' }, rank ? String(yearOf(m) || '') : card.years)));
}

// featured: HI-SCORES (public projects only, curated order)
const fl = $('#featured-list');
const featCtx = featured.map((f) => f.card);
featured.forEach((f, k) => fl.append(h('li', { class: 'cart-wrap' },
  cartButton(f.card, { i: f.index, ctx: () => featCtx, rank: k + 1, title: f.project.name }),
  f.project.install ? copyInstall(f.project.install, { compact: true }) : null)));
const previewCaps = mountFeaturedPreviews(fl, { reduced });

// ── cabinets ─────────────────────────────────────────────────────────
const state = { cab: 'all', status: 'all', era: 'all', q: '' };
const cl = $('#cab-list');
for (const c of cabinets) {
  const projects = c.cards.reduce((n, k) => n + k.members.length, 0);
  const live = c.cards.filter((k) => k.status === 'active').length;
  const sample = c.cards.filter((k) => !k.private).slice(0, 3).map((k) => k.title);
  cl.append(h('li', {}, h('button', { type: 'button', class: 'cart cab', tabindex: '-1', 'data-cab': c.id, 'aria-pressed': 'false', 'aria-controls': 'shelf',
    title: `${c.cards.length} cartridges, ${projects} projects`, onclick: () => pickCabinet(c.id, true) },
    h('span', { class: 'cab-flavor' }, c.flavor),
    icon(c.flavor, 'icon cab-icon'),
    h('span', { class: 'cart-name' }, c.name),
    h('span', { class: 'cab-blurb' }, c.blurb),
    h('span', { class: 'cab-sample' }, sample.join(' · ')),
    h('span', { class: 'cart-meta' }, h('span', { class: 'tag' }, `${c.cards.length} CARTS`), live ? h('span', { class: 'tag s-active' }, `${live} LIVE`) : null))));
}

// status + era chips: native radios, styled as chips (:has() does the pressed look)
function chips(box, name, options) {
  for (const [value, label] of options) {
    box.append(h('label', { class: 'chip' }, h('input', { type: 'radio', name, value, checked: value === 'all' }), h('span', {}, label)));
  }
  box.addEventListener('change', (e) => { state[name] = e.target.value; bleep(520, 50); renderShelf(true); });
}
chips($('#f-status'), 'status', [['all', 'ALL'], ['active', 'NOW PLAYING'], ['dormant', 'CLASSIC'], ['broken', 'OUT OF ORDER']]);
chips($('#f-era'), 'era', [['all', 'ALL'], ...ERAS.map((e) => [e.id, e.label])]);
$('#q').addEventListener('input', (e) => { state.q = e.target.value; renderShelf(false); });

let visible = [];
function renderShelf(animate) {
  const update = () => {
    const c = cabById.get(state.cab);
    $('#shelf-title').textContent = c ? `${c.flavor} · ${c.name}` : 'ALL CABINETS';
    $('#shelf-blurb').textContent = c ? c.blurb : 'Every cartridge on every shelf. Pick a cabinet above to narrow it down.';
    $$('.cab').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cab === state.cab)));
    visible = filterCards(c ? c.cards : cards, state);
    // the all-cabinets view keeps story cards (private repos) at the back of the shelf
    if (!c) visible = [...visible.filter((k) => !k.private), ...visible.filter((k) => k.private)];
    const grid = $('#grid'); grid.replaceChildren();
    if (!visible.length) grid.append(h('li', { class: 'empty' }, 'NO CARTRIDGES MATCH. TRY ANOTHER ERA.'));
    for (const k of visible) {
      const inst = k.kind === 'project' ? k.members[0].install : '';
      grid.append(h('li', { class: 'cart-wrap' }, cartButton(k, { ctx: () => visible }), inst ? copyInstall(inst, { compact: true }) : null));
    }
    setRoving(grid);
    const n = visible.reduce((s, k) => s + k.members.length, 0);
    $('#count').textContent = `${visible.length} cartridge${visible.length === 1 ? '' : 's'} · ${n} project${n === 1 ? '' : 's'}`;
  };
  return animate ? transition(update, 'shelf') : (update(), Promise.resolve());
}
async function pickCabinet(id, fromClick) {
  state.cab = state.cab === id && fromClick ? 'all' : id;
  if (state.cab === 'all') bleep(420, 70);
  else sound.cabinetMotif(state.cab);
  await renderShelf(true);
  setHash(state.cab === 'all' ? '' : `#/cabinet/${state.cab}`);
  if (fromClick) $('#shelf').scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
}

// ── save file (timeline) ─────────────────────────────────────────────
const yl = $('#years');
for (const { year, projects } of timeline(onShelf)) {
  const col = h('li', { class: 'year' }, h('h3', { class: 'year-label' }, year), h('span', { class: 'year-count' }, pad(projects.length, 2)));
  const blocks = h('ul', { class: 'blocks', 'aria-label': `${year}: ${projects.length} projects` });
  for (const p of projects) {
    const { card, i } = cardOfProject.get(p.id);
    blocks.append(h('li', {}, h('button', { type: 'button', class: `cart block is-${p.status}`, tabindex: '-1', 'data-id': card.id, 'data-i': i,
      'aria-label': `${p.name}, ${year}, ${STATUS_LABEL[p.status]}${p.private ? ', story' : ''}`, title: p.name,
      onclick: (e) => openDetail(card, i, cards, e.currentTarget) })));
  }
  col.append(blocks); yl.append(col);
}

// ── power-ups: live feature detection, honestly reported ─────────────
const supports = (q) => { try { return CSS.supports(q); } catch { return false; } };
const hasWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
const hasGamepad = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
const powers = [
  ['VIEW TRANSITIONS', !!document.startViewTransition, 'cartridges morph into the title screen'],
  ['SCROLL-DRIVEN ANIMATION', supports('animation-timeline: view()'), 'sections power on as you scroll; the HUD bar is your level progress'],
  ['CONTAINER QUERIES', supports('container-type: inline-size'), 'cartridges grow a manual when they have room'],
  [':HAS() SELECTOR', supports('selector(:has(a))'), 'the chips, the CRT pause, the cabinet glow'],
  ['POPOVER', typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype, 'the help card and the attic'],
  ['DIALOG', typeof HTMLDialogElement === 'function', 'the title screen and secret CRT test screen'],
  ['WEBGPU', false, 'probing adapter; Canvas 2D fallback ready', 'pw-webgpu'],
  ['CANVAS 2D', !!document.createElement('canvas').getContext, 'the playable ant and cartridge previews'],
  ['OFFSCREEN WORKER', previewCaps.offscreen || supportsOffscreenWorker(), 'HI-SCORES sketches run off the main thread'],
  ['GAMEPAD API', hasGamepad, 'Player 2 ready — plug in a controller', 'pw-gamepad'],
  ['WEB AUDIO', sound.hasWebAudio(), 'cabinet motifs, coin chimes & panned ant ticks, opt-in'],
  ['WEB SHARE', hasWebShare, 'native share sheet on every cartridge (clipboard fallback)'],
  ['CLIPBOARD', !!(navigator.clipboard && navigator.clipboard.writeText), 'COPY LINK and install commands on cartridges'],
];
const pl = $('#powers');
for (const [name, ok, what, id] of powers) {
  pl.append(h('li', { class: ok ? 'on' : 'off', id: id || null },
    h('span', { class: 'pw-mark', 'aria-hidden': 'true' }, ok ? '■' : '□'),
    h('span', { class: 'pw-name' }, name),
    h('span', { class: 'pw-what' }, ok ? what : (id === 'pw-webgpu' ? what : 'not here; the page works without it'))));
}
function setPowerRow(id, ok, what) {
  const row = document.getElementById(id);
  if (!row) return;
  row.className = ok ? 'on' : 'off';
  const mark = row.querySelector('.pw-mark');
  const txt = row.querySelector('.pw-what');
  if (mark) mark.textContent = ok ? '■' : '□';
  if (txt) txt.textContent = what;
}

// ── the attic (archive tier) ─────────────────────────────────────────
const al = $('#attic-list');
for (const p of archive) al.append(h('li', {}, h('span', { class: 'cart-name' }, p.name), h('span', {}, p.manual), p.repo ? h('a', { href: p.repo, target: '_blank', rel: 'noopener' }, 'SOURCE') : null));

// ── arrow / WASD / Gamepad navigation (roving tabindex per [data-nav] list) ──
function tilesOf(list) { return $$('.cart', list); }
function setRoving(list, focusEl) {
  const t = tilesOf(list); t.forEach((b) => b.setAttribute('tabindex', '-1'));
  const pick = focusEl || t[0]; if (pick) pick.setAttribute('tabindex', '0');
}
[fl, cl, yl].forEach((l) => setRoving(l));
document.addEventListener('focusin', (e) => {
  const b = e.target.closest && e.target.closest('.cart'); if (!b) return;
  const list = b.closest('[data-nav]'); if (!list) return;
  tilesOf(list).forEach((x) => x.setAttribute('tabindex', '-1')); b.setAttribute('tabindex', '0');
});
const KEYDIR = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd', Home: 'home', End: 'end' };
function neighbour(tiles, cur, dir) {
  const i = tiles.indexOf(cur);
  if (dir === 'l') return tiles[i - 1]; if (dir === 'r') return tiles[i + 1];
  if (dir === 'home') return tiles[0]; if (dir === 'end') return tiles[tiles.length - 1];
  const rect = cur.getBoundingClientRect(), cx = rect.left + rect.width / 2;
  const rows = tiles.filter((t) => { const r = t.getBoundingClientRect(); return dir === 'd' ? r.top > rect.top + 4 : r.top < rect.top - 4; });
  if (!rows.length) return null;
  const rowTop = dir === 'd' ? Math.min(...rows.map((t) => t.getBoundingClientRect().top)) : Math.max(...rows.map((t) => t.getBoundingClientRect().top));
  return rows.filter((t) => Math.abs(t.getBoundingClientRect().top - rowTop) < 4)
    .sort((a, b) => Math.abs(a.getBoundingClientRect().left + a.offsetWidth / 2 - cx) - Math.abs(b.getBoundingClientRect().left + b.offsetWidth / 2 - cx))[0];
}
const navOrder = () => [fl, cl, $('#grid'), yl];
function moveCursor(dir, fromEl) {
  const b = (fromEl && fromEl.closest && fromEl.closest('.cart')) || tilesOf(fl)[0];
  if (!b) return;
  const list = b.closest('[data-nav]');
  const tiles = tilesOf(list);
  let next = neighbour(tiles, b, dir);
  const order = navOrder();
  const li = order.indexOf(list);
  if (!next && dir === 'd') for (let k = li + 1; k < order.length && !next; k++) next = tilesOf(order[k])[0];
  if (!next && dir === 'u') for (let k = li - 1; k >= 0 && !next; k--) next = tilesOf(order[k]).slice(-1)[0];
  if (next) {
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' });
    bleep(740, 35);
  }
}

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const typing = e.target.closest && e.target.closest('input, textarea, [contenteditable]');
  if (!typing && !$('#detail').open && !$('#secret-crt').open) {
    if (e.key === '/') { e.preventDefault(); $('#q').focus(); $('#shelf').scrollIntoView({ block: 'start', behavior: reduced.matches ? 'auto' : 'smooth' }); return; }
    if (e.key === '?') { e.preventDefault(); $('#help').togglePopover?.(); return; }
    if ((e.key === 'r' || e.key === 'R') && !(e.target.closest && e.target.closest('.cart'))) { e.preventDefault(); randomGame(); return; }
  }
  const b = e.target.closest && e.target.closest('.cart'); if (!b) return;
  if (e.key === 'r' || e.key === 'R') { e.preventDefault(); randomGame(); return; }
  const dir = KEYDIR[e.key]; if (!dir) return;
  e.preventDefault();
  moveCursor(dir, b);
});

function randomGame() {
  const pub = cards.filter((c) => !c.private);
  const c = pub[Math.floor(Math.random() * pub.length)];
  bleep(1200, 40); setTimeout(() => bleep(1500, 60), 50);
  openDetail(c, 0, cards, document.activeElement);
}

// ── Gamepad as Player 2 ──────────────────────────────────────────────
if (hasGamepad) {
  const mapper = createGamepadMapper();
  const p2Badge = $('#p2-badge');
  let gpRaf = 0;
  let activePad = false;

  function activeGamepads() {
    try { return [...(navigator.getGamepads() || [])].filter(Boolean); }
    catch { return []; }
  }
  function updateP2(connected, padId) {
    if (connected === activePad) return;
    activePad = connected;
    if (p2Badge) p2Badge.hidden = !connected;
    setPowerRow('pw-gamepad', true, connected
      ? `PLAYER 2 CONNECTED (${String(padId || 'gamepad').slice(0, 28)})`
      : 'Player 2 ready — plug in a controller');
    if (connected) sound.coinArpeggio();
  }
  function pollGamepad(now) {
    const pads = activeGamepads();
    if (!pads.length) {
      updateP2(false);
      gpRaf = 0;
      return;
    }
    const gp = pads[0];
    updateP2(true, gp.id);
    const actions = mapper(gp, now);
    for (const act of actions) {
      if ($('#secret-crt').open) {
        if (act === 'back') $('#secret-crt').close();
        continue;
      }
      if (dlg.open) {
        if (act === 'l') step(-1);
        else if (act === 'r') step(1);
        else if (act === 'back') dlg.close();
        else if (act === 'confirm') {
          const el = document.activeElement;
          if (el && dlg.contains(el) && el.click) el.click();
        }
        continue;
      }
      if (act === 'u' || act === 'd' || act === 'l' || act === 'r') {
        moveCursor(act, document.activeElement);
      } else if (act === 'confirm') {
        const el = document.activeElement && document.activeElement.closest && document.activeElement.closest('.cart, .btn');
        if (el) el.click();
      } else if (act === 'start') {
        $('#start').click();
      }
    }
    gpRaf = requestAnimationFrame(pollGamepad);
  }
  window.addEventListener('gamepadconnected', (e) => {
    updateP2(true, e.gamepad && e.gamepad.id);
    if (!gpRaf) gpRaf = requestAnimationFrame(pollGamepad);
  });
  window.addEventListener('gamepaddisconnected', () => {
    if (!activeGamepads().length) updateP2(false);
  });
  if (activeGamepads().length) gpRaf = requestAnimationFrame(pollGamepad);
}

// ── detail dialog (title screen) ─────────────────────────────────────
const dlg = $('#detail');
let cur = { card: null, i: 0, ctx: [], opener: null };

function openDetail(card, i, ctx, opener) {
  cur = { card, i, ctx: ctx && ctx.length ? ctx : cards, opener: opener || document.activeElement };
  const show = () => { renderDetail(); if (!dlg.open) dlg.showModal(); };
  // name the tile and the screen alike so the View Transition morphs one into the other
  const tile = opener && opener.closest && opener.closest('.cart');
  if (tile) tile.style.viewTransitionName = 'pick';
  transition(() => { if (tile) tile.style.viewTransitionName = ''; show(); }, 'open').then(() => $('#d-close').focus());
  if (!document.startViewTransition || reduced.matches) $('#d-close').focus();
  bleep(990, 80);
  setHash(`#/game/${card.members[i].id}`);
}
function linkBtn(kind, p) {
  const label = kind === 'read' ? 'READ' : 'PLAY';
  return h('a', { class: 'btn btn-primary', href: p.link, target: '_blank', rel: 'noopener', 'aria-label': `${label} ${p.name} (opens in a new tab)` }, label);
}
function renderDetail() {
  const { card, i, ctx } = cur; const p = card.members[i];
  const st = p.status; const isBundle = card.kind === 'bundle';
  $('#d-name').textContent = isBundle ? card.title : p.name;
  $('#d-num').textContent = isBundle ? p.numeral : '';
  const sub = $('#d-sub'); sub.hidden = !isBundle; sub.textContent = isBundle ? p.name : '';
  fillIcon($('#d-icon'), isBundle ? card.title : p.name);
  $('.d-title').className = `d-title is-${st}`;
  const badge = $('#d-status'); badge.textContent = STATUS_LABEL[st]; badge.className = `d-badge s-${st}`;
  const cab = cabById.get(card.cabinet); $('#d-cab').textContent = cab ? cab.flavor : '';
  $('#d-story').hidden = !p.private;
  const bb = $('#d-bundle'); bb.hidden = !isBundle; bb.textContent = isBundle ? `BUNDLE · ${card.members.length}` : '';
  $('#d-pos').textContent = `CART ${ctx.indexOf(card) + 1}/${ctx.length}`;
  const desc = $('#d-desc'); desc.replaceChildren();
  const showBundleLine = isBundle && card.manual && card.manual !== p.manual;
  if (showBundleLine) desc.append(h('span', { class: 'bundle-line' }, card.manual));
  if (p.manual) desc.append(h('span', { class: 'own-line' }, p.manual));
  if (!p.manual && !showBundleLine) desc.append('NO MANUAL');
  desc.className = desc.textContent === 'NO MANUAL' ? 'manual none' : 'manual';
  const dl = $('#d-score'); dl.replaceChildren();
  const row = (k, v) => dl.append(h('div', {}, h('dt', {}, k), h('dd', {}, v)));
  row('YEAR', String(yearOf(p) || '—')); row('STACK', p.stack || '—'); row('STARS', pad(p.stars, 6)); row('LAST PUSHED', p.pushed || '—');
  const act = $('#d-actions'); act.replaceChildren();
  if (p.link) act.append(linkBtn(p.linkKind, p));
  else if (st === 'broken') act.append(h('span', { class: 'btn off', role: 'note', 'aria-label': 'Out of order. The live link is dead.' }, 'PLAY'), h('span', { class: 'd-note err' }, 'OUT OF ORDER', h('br'), 'LIVE LINK IS DEAD'));
  else act.append(h('span', { class: 'btn off', role: 'note', 'aria-label': 'No live build' }, 'PLAY'), h('span', { class: 'd-note' }, 'NO LIVE BUILD'));
  if (p.repo) act.append(h('a', { class: 'btn', href: p.repo, target: '_blank', rel: 'noopener', 'aria-label': `Source code for ${p.name} (opens GitHub in a new tab)` }, 'SOURCE'));
  else if (p.private) act.append(h('span', { class: 'd-note' }, 'THE SOURCE IS PRIVATE.', h('br'), 'THE STORY ISN\'T.'));
  else act.append(h('span', { class: 'd-note' }, 'NO PUBLIC SOURCE'));
  let inst = $('#d-install');
  if (!inst) { inst = h('div', { id: 'd-install' }); act.after(inst); }
  inst.replaceChildren();
  if (p.install) inst.append(copyInstall(p.install));
  const wrap = $('#d-members-wrap'); wrap.hidden = !isBundle;
  const ol = $('#d-members'); ol.replaceChildren();
  if (isBundle) card.members.forEach((m, k) => ol.append(h('li', {}, h('button', { type: 'button', class: 'seq', 'aria-current': String(k === i), onclick: () => { cur.i = k; renderDetail(); bleep(660, 50); setHash(`#/game/${m.id}`); $('#d-members [aria-current="true"]').focus(); } },
    h('span', { class: 'num' }, m.numeral), h('span', {}, m.name), m.private ? h('span', { class: 'tag story' }, 'STORY') : null, h('span', { class: `tag s-${m.status}` }, STATUS_LABEL[m.status]), h('span', { class: 'yr' }, String(yearOf(m) || ''))))));
  const ml = $('#d-mentions'); ml.replaceChildren();
  for (const x of card.mentions) ml.append(h('li', {}, h('span', { class: 'tag' }, 'NOT ON THE SHELF'), h('b', {}, x.name), h('span', {}, x.note)));
  const only = ctx.length < 2; $('#d-prev').disabled = only; $('#d-next').disabled = only;
  $('#d-share').textContent = hasWebShare ? 'SHARE LINK' : 'COPY LINK';
}
function step(d) {
  const { ctx, card } = cur; if (ctx.length < 2) return;
  const n = ctx[(ctx.indexOf(card) + d + ctx.length) % ctx.length];
  transition(() => { cur.card = n; cur.i = 0; renderDetail(); }, d > 0 ? 'next' : 'prev');
  bleep(d > 0 ? 780 : 560, 45); setHash(`#/game/${n.members[0].id}`);
}
$('#d-close').addEventListener('click', () => dlg.close());
$('#d-prev').addEventListener('click', () => step(-1));
$('#d-next').addEventListener('click', () => step(1));
$('#d-share').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const url = location.href;
  const label = hasWebShare ? 'SHARE LINK' : 'COPY LINK';
  const title = cur.card ? `kaaro — ${cur.card.title}` : document.title;
  if (hasWebShare) {
    try {
      await navigator.share({ title, url });
      btn.textContent = 'SHARED!';
      bleep(1320, 60);
      setTimeout(() => { btn.textContent = label; }, 1600);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  try { await navigator.clipboard.writeText(url); btn.textContent = 'COPIED!'; }
  catch { btn.textContent = 'COPY FAILED'; }
  bleep(1320, 60);
  setTimeout(() => { btn.textContent = label; }, 1600);
});
dlg.addEventListener('close', () => {
  setHash(state.cab === 'all' ? '' : `#/cabinet/${state.cab}`);
  const o = cur.opener; if (o && o.isConnected && o !== document.body) o.focus();
  else { const t = document.querySelector(`.cart[data-id="${cur.card && cur.card.id}"]`); if (t) t.focus(); }
});
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) { e.preventDefault(); step(-1); }
  else if (['ArrowRight', 'd', 'D'].includes(e.key)) { e.preventDefault(); step(1); }
});
let sx = 0, sy = 0;
dlg.addEventListener('touchstart', (e) => { sx = e.changedTouches[0].clientX; sy = e.changedTouches[0].clientY; }, { passive: true });
dlg.addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  if (Math.abs(dx) > 60 && Math.abs(dy) < 45) step(dx < 0 ? 1 : -1);
}, { passive: true });

// ── deep links: #/game/<id>, #/cabinet/<id> ──────────────────────────
let quietHash = false;
function setHash(hash) {
  const want = hash || ' ';
  if ((location.hash || ' ') === want) return;
  quietHash = true;
  history.replaceState(null, '', hash || location.pathname + location.search);
  queueMicrotask(() => { quietHash = false; });
}
function route() {
  if (quietHash) return;
  const [, kind, id] = (location.hash.match(/^#\/(game|cabinet)\/(.+)$/) || []);
  if (kind === 'cabinet' && cabById.has(id)) { state.cab = id; renderShelf(false); $('#shelf').scrollIntoView({ block: 'start' }); }
  if (kind === 'game') { const hit = cardOfProject.get(decodeURIComponent(id)) || (cardById.has(id) && { card: cardById.get(id), i: 0 }); if (hit) openDetail(hit.card, hit.i, cards, null); }
}
addEventListener('hashchange', route);

// ── attract mode ─────────────────────────────────────────────────────
let credits = 0;
$('#coin').addEventListener('click', () => {
  credits = Math.min(99, credits + 1);
  sound.coinArpeggio();
  $('#insert-label').textContent = credits > 1 ? `CREDITS ${pad(credits, 2)}. IT WAS FREE ANYWAY.` : 'CREDIT 01. IT\'S THE WEB, IT\'S FREE.';
});
$('#start').addEventListener('click', () => {
  bleep(880, 80);
  $('#featured').scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth' });
  const first = tilesOf(fl)[0]; if (first) first.focus({ preventScroll: true });
});
const lines = ['SELECT YOUR CABINET', `${cabinets.length} CABINETS · ${cards.length} CARTRIDGES`, 'NO TRACKERS. NO COOKIES. NO FRAMEWORK.', 'ARROWS TO MOVE. ENTER TO PLAY.', 'POWERED BY THE BROWSER YOU ALREADY HAVE', 'PRESS START'];
let li = 0; const line = $('#attract-line');
if (!reduced.matches) setInterval(() => { li = (li + 1) % lines.length; line.textContent = lines[li]; }, 3600);

// ── Playable Langton's ant (WebGPU phosphor primary, Canvas 2D fallback) ──
const antHero = mountAntHero({
  canvas: $('#ant'),
  section: $('#attract'),
  stepEl: $('#ant-step'),
  countEl: $('#ant-count'),
  modeBtn: $('#ant-mode'),
  insertBtn: $('#ant-insert'),
  resetBtn: $('#ant-reset'),
  engineEl: $('#ant-engine'),
  reduced,
  sound,
  onBackend(kind) {
    if (kind === 'webgpu') {
      setPowerRow('pw-webgpu', true, 'phosphor Langton\'s ant compute shader active');
    } else {
      setPowerRow('pw-webgpu', false, 'not available here; Canvas 2D fallback running');
    }
  },
});

// ── Hidden secret cartridges ─────────────────────────────────────────
mountSecrets({
  antHero,
  sound,
  reduced,
  toastEl: $('#secret-toast'),
  crtDialog: $('#secret-crt'),
  crtCanvas: $('#crt-canvas'),
  crtCloseBtn: $('#crt-close'),
  crtFsBtn: $('#crt-fs'),
});

renderShelf(false);
route();
document.documentElement.dataset.ready = '1';
