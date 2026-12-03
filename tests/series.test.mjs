// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { roman, buildFranchises, sequelOrder, STATUS_LABEL, GENRES } from '../js/series.js';

const load = async (f) => JSON.parse(await readFile(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const { projects } = await load('projects.json');
const { series } = await load('series.json');

test('roman numerals', () => {
  assert.deepEqual([1, 2, 3, 4, 9, 14, 40].map(roman), ['I', 'II', 'III', 'IV', 'IX', 'XIV', 'XL']);
  assert.throws(() => roman(0));
});

test('sequels are numbered by created date, missing dates last', () => {
  const ps = [
    { name: 'c', created: '' }, { name: 'b', created: '2021-02-01' }, { name: 'a', created: '2019-02-25' }, { name: 'z', created: '2024-01-01' },
  ];
  const f = buildFranchises(ps, [{ id: 's', title: 'S', members: ['z', 'c', 'b', 'a'] }]);
  assert.equal(f.length, 1);
  assert.deepEqual(f[0].members.map((m) => `${m.numeral}:${m.name}`), ['I:a', 'II:b', 'III:z', 'IV:c']);
  assert.ok(ps.slice().sort(sequelOrder)[0].name === 'a');
});

test('a series needs two members that exist; otherwise they stay standalone', () => {
  const ps = [{ name: 'only', created: '2020-01-01', id: 'only' }, { name: 'x', created: '2020-01-01', id: 'x' }];
  const f = buildFranchises(ps, [{ id: 's', title: 'S', members: ['only', 'ghost'] }]);
  assert.equal(f.length, 2);
  assert.ok(f.every((x) => !x.isSeries));
});

test('every project appears in exactly one franchise', () => {
  const f = buildFranchises(projects, series);
  const names = f.flatMap((x) => x.members.map((m) => m.name));
  assert.equal(names.length, projects.length);
  assert.equal(new Set(names).size, projects.length);
});

test('series.json: ids unique, members unique across series, subtitles refer to members', () => {
  assert.equal(new Set(series.map((s) => s.id)).size, series.length);
  const seen = new Set();
  for (const s of series) {
    for (const m of s.members) { assert.ok(!seen.has(m), `${m} in two series`); seen.add(m); }
    for (const k of Object.keys(s.subtitles || {})) assert.ok(s.members.includes(k), `subtitle for non-member ${k}`);
  }
});

test('the requested franchises exist with the right order', () => {
  const f = buildFranchises(projects, series);
  const order = (id) => f.find((x) => x.id === id).members.map((m) => m.name);
  assert.deepEqual(order('kaaroclip'), ['kaaroClip', 'kaaroClip-11ty']);
  assert.deepEqual(order('taunts'), ['aoe2taunts', 'agentTaunts', 'aoe2-taunts']);
  assert.deepEqual(order('sellable'), ['sellable-digital-goods', 'sellable-digital-products']);
  assert.deepEqual(order('poker'), ['kaaroHands', 'kaaroCastPoker']);
});

test('projects.json: schema and values', () => {
  assert.ok(projects.length > 100);
  const ids = new Set();
  for (const p of projects) {
    assert.ok(p.id && !ids.has(p.id), `dup/empty id ${p.name}`); ids.add(p.id);
    assert.ok(p.name);
    assert.ok(Object.keys(STATUS_LABEL).includes(p.status), `${p.name} status`);
    assert.ok(p.fork ? p.genre === 'fork' : GENRES.includes(p.genre), `${p.name} genre ${p.genre}`);
    assert.equal(typeof p.description, 'string');
    assert.ok(Number.isInteger(p.stars) && p.stars >= 0);
    for (const d of [p.created, p.pushed]) assert.match(d, /^(\d{4}-\d{2}-\d{2})?$/);
    for (const u of [p.repo, p.play, p.deadLink]) assert.match(u, /^(https?:\/\/\S+)?$/);
  }
});

test('privacy: no kaaroKeys, no private repos', async () => {
  const names = new Set(projects.map((p) => p.name));
  assert.ok(!names.has('kaaroKeys'));
  const inv = JSON.parse(await readFile('/workspace/kaaro-inventory/inventory.json', 'utf8').catch(() => 'null'));
  if (inv) for (const i of inv.items.filter((x) => x.is_private)) assert.ok(!names.has(i.name), `private repo leaked: ${i.name}`);
  assert.ok(!JSON.stringify(projects).includes('Private matter please'));
});

test('broken games never link PLAY; dead links are kept apart', () => {
  for (const p of projects.filter((x) => x.status === 'broken')) assert.equal(p.play, '', `${p.name} must not link PLAY`);
  assert.ok(projects.some((p) => p.deadLink));
  for (const p of projects) assert.ok(!(p.play && p.deadLink));
});

test('descriptions are never invented: empty stays empty', () => {
  for (const p of projects) assert.notEqual(p.description.toLowerCase(), p.name.toLowerCase());
  assert.ok(projects.some((p) => p.description === ''));
});
