// Build data/projects.json from the kaaro inventory.
//   node tools/build-data.mjs /path/to/inventory.json
// Drops private repos and anything on the exclude list. Never invents text: empty stays empty.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const EXCLUDE = new Set(['kaaroKeys']); // 'Private matter please'. Private repos are dropped anyway.
const src = process.argv[2] || '/workspace/kaaro-inventory/inventory.json';
const inv = JSON.parse(await readFile(src, 'utf8'));
const day = (s) => (s ? String(s).slice(0, 10) : '');
const NOT_PLAYABLE_HTTP = new Set(['unpublished', 'unverified']);

const projects = [];
let dropped = 0;
for (const i of inv.items) {
  if (i.is_private || EXCLUDE.has(i.name)) { dropped++; continue; }
  let description = String(i.description || '').trim();
  // A description that only repeats the repo name says nothing: treat as empty ("NO MANUAL").
  if (description.toLowerCase() === i.name.toLowerCase()) description = '';
  const status = ['active', 'dormant', 'broken'].includes(i.status) ? i.status : 'dormant';
  const live = String(i.live_url || '');
  const playable = !!live && status !== 'broken' && !NOT_PLAYABLE_HTTP.has(i.live_http);
  projects.push({
    id: i.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name: i.name,
    genre: i.is_fork ? 'fork' : i.category,
    status,
    description,
    stack: i.stack || '',
    created: day(i.created_at),
    pushed: day(i.last_pushed_at),
    stars: Number(i.stars) || 0,
    fork: !!i.is_fork,
    repo: i.repo_url || '',
    play: playable ? live : '',
    deadLink: !!live && !playable && status === 'broken' ? live : '',
  });
}
projects.sort((a, b) => a.name.localeCompare(b.name));
const out = { generated: day(inv.as_of) || new Date().toISOString().slice(0, 10), count: projects.length, projects };
const dest = fileURLToPath(new URL('../data/projects.json', import.meta.url));
await writeFile(dest, JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${projects.length} projects (${dropped} private/excluded dropped) -> data/projects.json`);
