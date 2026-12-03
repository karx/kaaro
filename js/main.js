import { buildFranchises, STATUS_LABEL, GENRES } from './series.js';

const $ = (s, r = document) => r.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SVGNS = 'http://www.w3.org/2000/svg';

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

// ── data ─────────────────────────────────────────────────────────────
const [projData, seriesData] = await Promise.all([
  fetch('data/projects.json').then((r) => r.json()),
  fetch('data/series.json').then((r) => r.json()),
]);
const all = projData.projects;
const franchises = buildFranchises(all, seriesData.series);
const originals = all.filter((p) => !p.fork);
const seriesCount = franchises.filter((f) => f.isSeries).length;
const hiScore = Math.max(0, ...all.map((p) => p.stars));
const pad = (n, w) => String(n).padStart(w, '0');

$('#st-games').textContent = originals.length;
$('#st-series').textContent = seriesCount;
$('#st-active').textContent = originals.filter((p) => p.status === 'active').length;
$('#st-broken').textContent = originals.filter((p) => p.status === 'broken').length;
$('#hi').textContent = pad(hiScore, 6);
$('#gen').textContent = `DATA ${projData.generated}`;

// ── sound (off by default; nothing stored) ───────────────────────────
let audio = null; let soundOn = false;
function bleep(freq = 660, ms = 70, type = 'square') {
  if (!soundOn || !audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.04, t); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
}
$('#sound').addEventListener('click', (e) => {
  soundOn = !soundOn;
  if (soundOn && !audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  $('#sound-state').textContent = soundOn ? 'ON' : 'OFF';
  bleep(880, 90);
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

// ── tiles ────────────────────────────────────────────────────────────
const lead = (f) => f.members[0];
const worstStatus = (f) => (f.members.some((m) => m.status === 'active') ? 'active' : f.members.every((m) => m.status === 'broken') ? 'broken' : 'dormant');
const yearOf = (p) => (p.created ? p.created.slice(0, 4) : '????');
const franchiseYears = (f) => { const y = f.members.map(yearOf).filter((v) => v !== '????'); return y.length ? (y[0] === y[y.length - 1] ? y[0] : `${y[0]}-${y[y.length - 1].slice(2)}`) : '????'; };

function tile(f, ctx) {
  const st = worstStatus(f);
  const seriesLabel = f.isSeries ? ` Series of ${f.members.length} games.` : '';
  const btn = h('button', { type: 'button', class: `cart is-${st}`, tabindex: '-1', 'data-id': f.id,
    onclick: () => openDetail(f, 0, ctx()) },
    icon(f.title),
    h('span', { class: 'cart-name' }, f.title),
    h('span', { class: 'cart-meta' },
      h('span', { class: `tag s-${st}` }, STATUS_LABEL[st]),
      f.isSeries ? h('span', { class: 'tag series' }, `SERIES ×${f.members.length}`) : null,
      lead(f).fork && !f.isSeries ? h('span', { class: 'tag fork' }, 'FORK') : null,
      h('span', {}, franchiseYears(f))));
  return h('li', {}, btn);
}

// ── library state ────────────────────────────────────────────────────
const state = { genre: 'all', q: '', forks: false };
const featuredList = franchises.filter((f) => !f.members[0].fork && f.members.some((m) => m.status === 'active' && m.play)).slice(0, 12);
let visible = [];

function matches(f) {
  const members = state.forks ? f.members : f.members.filter((m) => !m.fork);
  if (!members.length) return false;
  if (state.genre !== 'all' && !members.some((m) => m.genre === state.genre)) return false;
  if (state.q) { const q = state.q.toLowerCase(); if (!f.title.toLowerCase().includes(q) && !members.some((m) => m.name.toLowerCase().includes(q))) return false; }
  return true;
}

function renderGenres() {
  const box = $('#genres'); box.replaceChildren();
  const base = franchises.filter((f) => state.forks || !f.members[0].fork || f.isSeries);
  const mk = (id, label, n) => h('button', { type: 'button', class: 'chip', 'data-genre': id, 'aria-pressed': String(state.genre === id), onclick: () => { state.genre = id; bleep(520, 50); renderLibrary(); } }, label, h('small', {}, n));
  box.append(mk('all', 'ALL', base.length));
  for (const g of GENRES.concat(state.forks ? ['fork'] : [])) box.append(mk(g, g.toUpperCase(), base.filter((f) => f.members.some((m) => m.genre === g)).length));
}

function renderLibrary() {
  renderGenres();
  visible = franchises.filter(matches);
  const grid = $('#grid'); grid.replaceChildren();
  if (!visible.length) grid.append(h('li', { class: 'empty' }, 'NO GAMES FOUND'));
  for (const f of visible) grid.append(tile(f, () => visible));
  setRoving(grid);
  const games = visible.reduce((n, f) => n + (state.forks ? f.members.length : f.members.filter((m) => !m.fork).length), 0);
  $('#count').textContent = `${visible.length} cartridges · ${games} games${state.forks ? ' (forks shown)' : ''}`;
}
$('#q').addEventListener('input', (e) => { state.q = e.target.value.trim(); renderLibrary(); });
$('#forks').addEventListener('change', (e) => { state.forks = e.target.checked; if (!state.forks && state.genre === 'fork') state.genre = 'all'; bleep(420, 60); renderLibrary(); });

const fl = $('#featured-list');
for (const f of featuredList) fl.append(tile(f, () => featuredList));
if (!featuredList.length) $('#featured').hidden = true;

// ── arrow / WASD navigation (roving tabindex) ────────────────────────
function tilesOf(list) { return [...list.querySelectorAll('.cart')]; }
function setRoving(list, focusEl) {
  const t = tilesOf(list); t.forEach((b) => b.setAttribute('tabindex', '-1'));
  const pick = focusEl || t[0]; if (pick) pick.setAttribute('tabindex', '0');
}
setRoving(fl);
document.addEventListener('focusin', (e) => {
  const b = e.target.closest && e.target.closest('.cart'); if (!b) return;
  const list = b.closest('[data-nav]'); tilesOf(list).forEach((x) => x.setAttribute('tabindex', '-1')); b.setAttribute('tabindex', '0');
});
const KEYDIR = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd', Home: 'home', End: 'end' };
function neighbour(tiles, cur, dir) {
  const i = tiles.indexOf(cur);
  if (dir === 'l') return tiles[i - 1]; if (dir === 'r') return tiles[i + 1];
  if (dir === 'home') return tiles[0]; if (dir === 'end') return tiles[tiles.length - 1];
  const rect = cur.getBoundingClientRect(), cx = rect.left + rect.width / 2;
  const rows = tiles.filter((t) => { const r = t.getBoundingClientRect(); return dir === 'd' ? r.top > rect.top + 8 : r.top < rect.top - 8; });
  if (!rows.length) return null;
  const rowTop = dir === 'd' ? Math.min(...rows.map((t) => t.getBoundingClientRect().top)) : Math.max(...rows.map((t) => t.getBoundingClientRect().top));
  return rows.filter((t) => Math.abs(t.getBoundingClientRect().top - rowTop) < 8)
    .sort((a, b) => Math.abs(a.getBoundingClientRect().left + a.offsetWidth / 2 - cx) - Math.abs(b.getBoundingClientRect().left + b.offsetWidth / 2 - cx))[0];
}
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const b = e.target.closest && e.target.closest('.cart'); if (!b) return;
  const dir = KEYDIR[e.key]; if (!dir) return;
  const list = b.closest('[data-nav]'); const tiles = tilesOf(list);
  let next = neighbour(tiles, b, dir);
  if (!next && dir === 'd' && list === fl) next = tilesOf($('#grid'))[0];
  if (!next && dir === 'u' && list === $('#grid')) next = tilesOf(fl).slice(-1)[0];
  e.preventDefault();
  if (next) { next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' }); bleep(740, 35); }
});

// ── detail dialog ────────────────────────────────────────────────────
const dlg = $('#detail');
let cur = { f: null, i: 0, ctx: [], opener: null };

function openDetail(f, i, ctx) {
  cur = { f, i, ctx, opener: document.activeElement };
  renderDetail();
  if (!dlg.open) dlg.showModal();
  bleep(990, 80);
  $('#d-close').focus();
}
function renderDetail() {
  const { f, i, ctx } = cur; const p = f.members[i];
  const st = p.status;
  $('#d-name').textContent = f.isSeries ? f.title : p.name;
  $('#d-num').textContent = p.numeral;
  const sub = $('#d-sub'); sub.hidden = !p.subtitle; sub.textContent = p.subtitle ? `: ${p.subtitle}` : '';
  if (f.isSeries && p.name !== f.title && !p.subtitle) { sub.hidden = false; sub.textContent = `(${p.name})`; }
  fillIcon($('#d-icon'), p.name);
  $('.d-title').className = `d-title is-${st}`;
  const badge = $('#d-status'); badge.textContent = STATUS_LABEL[st]; badge.className = `d-badge s-${st}`;
  $('#d-genre').textContent = p.genre.toUpperCase();
  $('#d-fork').hidden = !p.fork;
  const sb = $('#d-series'); sb.hidden = !f.isSeries; sb.textContent = f.isSeries ? `SERIES · ${f.members.length} GAMES` : '';
  const pos = ctx.indexOf(f); $('#d-pos').textContent = `GAME ${pos + 1}/${ctx.length}`;
  const desc = $('#d-desc');
  desc.textContent = p.description || 'NO MANUAL'; desc.className = p.description ? 'manual' : 'manual none';
  const dl = $('#d-score'); dl.replaceChildren();
  const row = (k, v) => dl.append(h('div', {}, h('dt', {}, k), h('dd', {}, v)));
  row('YEAR', yearOf(p)); row('STACK', p.stack || '—'); row('STARS', pad(p.stars, 6)); row('LAST PUSHED', p.pushed || '—');
  const act = $('#d-actions'); act.replaceChildren();
  if (p.play) act.append(h('a', { class: 'btn btn-primary', href: p.play, target: '_blank', rel: 'noopener', 'aria-label': `Play ${p.name} (opens live site in a new tab)` }, 'PLAY'));
  else if (st === 'broken') act.append(h('span', { class: 'btn off', role: 'note', 'aria-label': 'Out of order. The live link is dead.' }, 'PLAY'), h('span', { class: 'd-note err' }, 'OUT OF ORDER', h('br'), 'LIVE LINK IS DEAD'));
  else act.append(h('span', { class: 'btn off', role: 'note', 'aria-label': 'No live build' }, 'PLAY'), h('span', { class: 'd-note' }, 'NO LIVE BUILD'));
  if (p.repo) act.append(h('a', { class: 'btn', href: p.repo, target: '_blank', rel: 'noopener', 'aria-label': `Source code for ${p.name} (opens GitHub in a new tab)` }, 'SOURCE'));
  else act.append(h('span', { class: 'd-note' }, 'NO PUBLIC SOURCE'));
  const wrap = $('#d-sequels-wrap'); wrap.hidden = !f.isSeries;
  const ol = $('#d-sequels'); ol.replaceChildren();
  if (f.isSeries) f.members.forEach((m, k) => ol.append(h('li', {}, h('button', { type: 'button', class: 'seq', 'aria-current': String(k === i), onclick: () => { cur.i = k; renderDetail(); bleep(660, 50); $('#d-sequels [aria-current="true"]').focus(); } },
    h('span', { class: 'num' }, m.numeral), h('span', {}, m.subtitle ? `${f.title}: ${m.subtitle}` : m.name), h('span', { class: `tag s-${m.status}` }, STATUS_LABEL[m.status]), h('span', { class: 'yr' }, yearOf(m))))));
  const only = ctx.length < 2; $('#d-prev').disabled = only; $('#d-next').disabled = only;
}
function step(d) {
  const { ctx, f } = cur; if (ctx.length < 2) return;
  const n = ctx[(ctx.indexOf(f) + d + ctx.length) % ctx.length];
  cur.f = n; cur.i = 0; renderDetail(); bleep(d > 0 ? 780 : 560, 45);
}
$('#d-close').addEventListener('click', () => dlg.close());
$('#d-prev').addEventListener('click', () => step(-1));
$('#d-next').addEventListener('click', () => step(1));
dlg.addEventListener('close', () => { const o = cur.opener; if (o && o.isConnected) o.focus(); else { const t = document.querySelector(`.cart[data-id="${cur.f && cur.f.id}"]`); if (t) t.focus(); } });
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) { e.preventDefault(); step(-1); }
  else if (['ArrowRight', 'd', 'D'].includes(e.key)) { e.preventDefault(); step(1); }
});
// swipe left/right on touch moves to the next/previous game
let sx = 0, sy = 0;
dlg.addEventListener('touchstart', (e) => { sx = e.changedTouches[0].clientX; sy = e.changedTouches[0].clientY; }, { passive: true });
dlg.addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  if (Math.abs(dx) > 60 && Math.abs(dy) < 45) step(dx < 0 ? 1 : -1);
}, { passive: true });

// ── attract mode ─────────────────────────────────────────────────────
let credits = 0;
$('#coin').addEventListener('click', () => { credits = Math.min(99, credits + 1); $('#credit').textContent = pad(credits, 2); bleep(1320, 60); setTimeout(() => bleep(1760, 90), 70); });
$('#start').addEventListener('click', () => {
  bleep(880, 80);
  const first = tilesOf(fl)[0] || tilesOf($('#grid'))[0];
  const target = $('#featured').hidden ? $('#library') : $('#featured');
  target.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth' });
  if (first) first.focus({ preventScroll: true });
});
const top3 = originals.slice().sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name)).slice(0, 3);
const lines = ['SELECT YOUR GAME', `${originals.length} GAMES · ${seriesCount} SERIES`, `HI-SCORE ${pad(hiScore, 6)} ${top3[0] ? top3[0].name.toUpperCase() : ''}`, 'PRESS START'];
let li = 0; const line = $('#attract-line');
if (!reduced.matches) setInterval(() => { li = (li + 1) % lines.length; line.textContent = lines[li]; }, 3600);

renderLibrary();
document.documentElement.dataset.ready = '1';
