// Unit tests: catalog logic + the curation rules Kartik set in the review (2026-12-07).
//   node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildShelves, filterCards, timeline, bundleStatus, roman, eraOf, yearSpan, ON_SHELF } from '../js/catalog.js';

const data = JSON.parse(readFileSync(new URL('../data/kaaro.json', import.meta.url), 'utf8'));
const S = buildShelves(data);
const byName = new Map(data.projects.map((p) => [p.name, p]));
const shownNames = new Set(S.cards.flatMap((c) => c.members.map((m) => m.name)));

test('roman numerals', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9, 14, 40].map(roman), ['I', 'II', 'III', 'IV', 'V', 'IX', 'XIV', 'XL']);
  assert.throws(() => roman(0));
});

test('bundle status: live if any member is live, broken only if all are', () => {
  assert.equal(bundleStatus([{ status: 'dormant' }, { status: 'active' }]), 'active');
  assert.equal(bundleStatus([{ status: 'broken' }, { status: 'broken' }]), 'broken');
  assert.equal(bundleStatus([{ status: 'broken' }, { status: 'dormant' }]), 'dormant');
});

test('eras and year spans', () => {
  assert.equal(eraOf({ created: '2016-01-01' }), 'early');
  assert.equal(eraOf({ created: '2020-05-01' }), 'akriya');
  assert.equal(eraOf({ created: '2026-01-01' }), 'now');
  assert.equal(eraOf({ created: '' }), 'undated');
  assert.equal(yearSpan([{ created: '2019-01-01' }, { created: '2021-01-01' }]), '2019-21');
});

test('six cabinets, Option A, plain names first', () => {
  assert.deepEqual(data.cabinets.map((c) => c.id), ['play', 'tools', 'gaming', 'ventures', 'mind', 'together']);
  for (const c of S.cabinets) assert.ok(c.cards.length > 0, `${c.id} has cards`);
});

test('ids are unique and every project has a valid shelf + cabinet', () => {
  const ids = data.projects.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  const cabs = new Set(data.cabinets.map((c) => c.id));
  for (const p of data.projects) {
    assert.ok(['cabinet', 'bundle', 'archive', 'hidden', 'skip'].includes(p.shelf), `${p.name} shelf`);
    if (ON_SHELF.has(p.shelf)) assert.ok(cabs.has(p.cabinet), `${p.name} cabinet`);
  }
});

test('skipped, hidden and archived projects never get a card', () => {
  for (const p of data.projects.filter((x) => !ON_SHELF.has(x.shelf))) assert.ok(!shownNames.has(p.name), `${p.name} must not be on a shelf`);
  for (const n of ['entity-collector-UI', 'kaaroEmailer', 'kaaroLED', 'awesome-specification', 'kaaroLadder']) assert.equal(byName.get(n).shelf, 'hidden', n);
  for (const n of ['instagram-calculator', 'watch-along', 'twitch-scope']) assert.equal(byName.get(n).shelf, 'archive', n);
  assert.deepEqual(S.archive.map((p) => p.name).sort(), ['instagram-calculator', 'twitch-scope', 'watch-along']);
});

test('private repos are story cards: no source link, never featured', () => {
  for (const p of data.projects.filter((x) => x.private)) {
    assert.equal(p.repo, '', `${p.name} must not link its source`);
    assert.ok(!p.featured, `${p.name} must not be featured`);
  }
});

test('featured six (provisional), all public and on a shelf', () => {
  assert.deepEqual(S.featured.map((f) => f.project.name), ['art-of-intent', 'kaaroViewer', 'hex-automaton-explore', 'agentTaunts', 'kaaroSessions', 'CREAM (digitalIcon)']);
  for (const f of S.featured) assert.ok(f.card && !f.project.private);
});

test('bundles: Gratification Machines and Respawn.Live as Kartik described them', () => {
  const b = (id) => data.bundles.find((x) => x.id === id);
  const gm = b('gratification-machines');
  for (const n of ['dlf-six-kiosk', 'wendorEvents-bridge', 'InstaWend', 'wheel-user']) assert.ok(gm.members.includes(n), `GM has ${n}`);
  const rl = b('respawn-live');
  assert.ok(rl.members.includes('DAW-lotus-temple') && rl.members.includes('thehorseking_tour'));
  assert.deepEqual(rl.mentions.map((m) => m.name).sort(), ['Lal Qila', 'Taj Mahal']);
  for (const x of data.bundles) for (const m of x.members) assert.ok(byName.has(m), `${x.id}: ${m} exists`);
  // a bundle mention is a name, never a link
  for (const x of data.bundles) for (const m of x.mentions || []) assert.deepEqual(Object.keys(m).sort(), ['name', 'note']);
});

test('links are https', () => {
  for (const p of data.projects) {
    if (p.link) assert.match(p.link, /^https:\/\//, p.name);
    if (p.repo) assert.match(p.repo, /^https:\/\/github\.com\//, p.name);
  }
});

test('card text comes from the review: only the known gaps have no manual', () => {
  const missing = S.onShelf.filter((p) => !p.manual).map((p) => p.name).sort();
  assert.deepEqual(missing, ['TJI-API', 'kaaroPoker']);
});

test('filterCards: status, era, search', () => {
  const all = S.cards;
  assert.equal(filterCards(all).length, all.length);
  const live = filterCards(all, { status: 'active' });
  assert.ok(live.length > 0 && live.length < all.length && live.every((c) => c.members.some((m) => m.status === 'active')));
  assert.ok(filterCards(all, { era: 'akriya' }).length > 0);
  assert.equal(filterCards(all, { q: 'lal qila' })[0].id, 'respawn-live', 'mentions are searchable');
  assert.equal(filterCards(all, { q: 'zzzz-nothing' }).length, 0);
});

test('timeline covers every on-shelf project once', () => {
  const t = timeline(S.onShelf);
  assert.equal(t.reduce((n, y) => n + y.projects.length, 0), S.onShelf.length);
  assert.equal(t[t.length - 1].year, 'UNDATED');
});

test('kaaroSessions is live on GitHub Pages, with the published npx line', () => {
  const p = byName.get('kaaroSessions');
  assert.equal(p.status, 'active');
  assert.equal(p.link, 'https://karx.github.io/kaaroSessions/');
  assert.equal(p.deadLink, '');
  assert.equal(p.install, 'npx kaaro-sessions');
  assert.equal(p.pinFacts, true);
  assert.match(p.manual, /Calm Groove preset for sounds/);
  assert.equal(p.featured, 5);
});

test('pinning kaaroSessions does not clear other OUT OF ORDER shelves', () => {
  for (const n of ['DAW-lotus-temple', 'gratification-machines', 'kaaroBrain']) {
    assert.equal(byName.get(n).status, 'broken', n);
    assert.ok(!byName.get(n).link, n);
  }
});

test('netlify.app links fill shown public projects that had no live link (2026-12-08)', () => {
  const want = {
    kaaroCatalogue: 'https://kaarocat.netlify.app/',
    kaaroMarbles: 'https://kaaromarbles.netlify.app/',
    'instaPrint-FE': 'https://instaprint.netlify.app/',
  };
  for (const [n, url] of Object.entries(want)) {
    const p = byName.get(n);
    assert.equal(p.link, url, n);
    assert.equal(p.pinFacts, true, `${n} pinned so refresh-facts keeps the curated link`);
    assert.ok(['cabinet', 'bundle'].includes(p.shelf) && !p.private, `${n} is shown and public`);
  }
});

test('opposite-entity is live on GitHub Pages', () => {
  const p = byName.get('opposite-entity');
  assert.equal(p.status, 'active');
  assert.equal(p.link, 'https://karx.github.io/opposite-entity/');
  assert.equal(p.pinFacts, true, 'pinned so refresh-facts keeps the curated link');
  assert.ok(p.shelf === 'cabinet' && !p.private, 'shown and public');
});

test('projects Kartik marked hidden, skipped or private get no new netlify.app link', () => {
  for (const n of ['dlf-six-kiosk', 'wheel-panel', 'wheel-user', 'thehorseking_tour', 'dream-docs', 'kaaroBrain', 'IG-calculator', 'instagram-calculator']) {
    const p = byName.get(n);
    assert.equal(p.link, '', n);
  }
});
