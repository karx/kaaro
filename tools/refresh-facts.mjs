// Refresh the *fact* fields in data/kaaro.json from a kaaro inventory export.
//   node tools/refresh-facts.mjs /path/to/inventory.json [--dry]
// Touches only: status, created, pushed, stack, stars, private, fork, repo, link, linkKind, deadLink.
// Never touches curation (shelf, cabinet, bundle, manual, featured): that comes from Kartik's review.
// Never adds projects: a new repo must be placed by hand (and reviewed) before it can appear.
import { readFileSync, writeFileSync } from 'node:fs';

const [invPath, flag] = process.argv.slice(2);
if (!invPath) { console.error('usage: node tools/refresh-facts.mjs <inventory.json> [--dry]'); process.exit(2); }
const file = new URL('../data/kaaro.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const inv = JSON.parse(readFileSync(invPath, 'utf8'));
const byName = new Map((inv.items || inv).map((i) => [i.name, i]));
const NOT_PLAYABLE = new Set(['unpublished', 'unverified']); // live_http values that mean "not a playable build"
const day = (s) => (s || '').slice(0, 10);

let changed = 0; const unknown = [];
for (const p of data.projects) {
  const i = byName.get(p.name);
  if (!i) { unknown.push(p.name); continue; }
  // pinFacts: Kartik curated the live link / status (e.g. a Pages URL the inventory still flags via a dead custom-domain redirect). Leave fact fields alone.
  if (p.pinFacts) { console.log(`${p.name}: facts pinned, skipped`); continue; }
  const status = ['active', 'dormant', 'broken'].includes(i.status) ? i.status : 'dormant';
  const live = i.live_url || '';
  const playable = !!live && status !== 'broken' && !NOT_PLAYABLE.has(String(i.live_http));
  const next = {
    status, created: day(i.created_at), pushed: day(i.last_pushed_at), stack: i.stack || '', stars: Number(i.stars) || 0,
    private: !!i.is_private, fork: !!i.is_fork,
    repo: i.is_private ? '' : (i.repo_url || ''), // private repos are story cards: the source is never linked
    link: playable ? live : '', linkKind: live.includes('akriya.co.in/projects') ? 'read' : 'play',
    deadLink: live && !playable && status === 'broken' ? live : '',
  };
  for (const [k, v] of Object.entries(next)) if (p[k] !== v) { console.log(`${p.name}.${k}: ${JSON.stringify(p[k])} -> ${JSON.stringify(v)}`); p[k] = v; changed++; }
}
const fresh = [...byName.keys()].filter((n) => !data.projects.some((p) => p.name === n));
if (unknown.length) console.log(`\nnot in inventory (left as is): ${unknown.join(', ')}`);
if (fresh.length) console.log(`\nin inventory but not placed (needs a review first): ${fresh.length}`);
if (flag !== '--dry' && changed) { data.generated = new Date().toISOString().slice(0, 10); writeFileSync(file, JSON.stringify(data, null, 1) + '\n'); }
console.log(`\n${changed} field change(s)${flag === '--dry' ? ' (dry run, nothing written)' : ''}`);
