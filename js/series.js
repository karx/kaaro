// Pure helpers: group repos into franchises and number sequels.
// Used by the page (js/main.js), the data builder (tools/build-data.mjs) and the tests.

const ROMAN = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];

export function roman(n) {
  if (!Number.isInteger(n) || n < 1 || n > 3999) throw new RangeError('roman(): 1..3999 only');
  let out = '';
  for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; }
  return out;
}

// Sequels are ordered by created date (oldest = I). Missing dates sort last; ties break by name.
export function sequelOrder(a, b) {
  const ca = a.created || '9999-99-99', cb = b.created || '9999-99-99';
  return ca < cb ? -1 : ca > cb ? 1 : a.name.localeCompare(b.name);
}

/**
 * projects: array of {name, created, ...}
 * seriesDefs: [{id, title, members:[name...], subtitles?:{name: 'text'}}]
 * Returns franchises in tile order: [{id, title, isSeries, members:[{...project, sequel, numeral, subtitle}]}]
 * A series needs >= 2 members that exist in `projects`; otherwise members stand alone.
 * Tile order: newest activity first (max last-pushed across members), standalone and series alike.
 */
export function buildFranchises(projects, seriesDefs = []) {
  const byName = new Map(projects.map((p) => [p.name, p]));
  const used = new Set();
  const out = [];
  for (const def of seriesDefs) {
    const found = def.members.map((n) => byName.get(n)).filter(Boolean);
    if (found.length < 2) continue;
    const members = found.slice().sort(sequelOrder).map((p, i) => ({
      ...p, sequel: i + 1, numeral: roman(i + 1), subtitle: (def.subtitles && def.subtitles[p.name]) || '',
    }));
    members.forEach((m) => used.add(m.name));
    out.push({ id: def.id, title: def.title, isSeries: true, members });
  }
  for (const p of projects) {
    if (used.has(p.name)) continue;
    out.push({ id: p.id, title: p.name, isSeries: false, members: [{ ...p, sequel: 1, numeral: '', subtitle: '' }] });
  }
  const key = (f) => f.members.reduce((m, p) => (p.pushed && p.pushed > m ? p.pushed : m), '');
  return out.sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : a.title.localeCompare(b.title)));
}

export const STATUS_LABEL = { active: 'NOW PLAYING', dormant: 'CLASSIC', broken: 'OUT OF ORDER' };
export const GENRES = ['web experience', 'product', 'tool', 'experiment', 'library', 'content'];
