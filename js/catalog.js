// Pure catalog logic, shared by the page and the tests. No DOM here.
// data/kaaro.json -> cabinets of cards. A card is a bundle (members inside) or a single project.

export const STATUS_LABEL = { active: 'NOW PLAYING', dormant: 'CLASSIC', broken: 'OUT OF ORDER' };
export const ON_SHELF = new Set(['cabinet', 'bundle']);
export const ERAS = [
  { id: 'early', label: '2014-18', test: (y) => y >= 2014 && y <= 2018 },
  { id: 'akriya', label: '2019-20', test: (y) => y >= 2019 && y <= 2020 },
  { id: 'between', label: '2021-24', test: (y) => y >= 2021 && y <= 2024 },
  { id: 'now', label: '2025-26', test: (y) => y >= 2025 },
  { id: 'undated', label: 'UNDATED', test: (y) => !y },
];

export function roman(n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('roman(n) needs a positive integer');
  const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return s;
}

export const yearOf = (p) => (p && p.created ? Number(p.created.slice(0, 4)) : 0);
export const eraOf = (p) => ERAS.find((e) => e.test(yearOf(p))).id;
/** Oldest first; undated last; then by name. */
export function byCreated(a, b) {
  const ca = a.created || '9999', cb = b.created || '9999';
  return ca < cb ? -1 : ca > cb ? 1 : a.name.localeCompare(b.name);
}
/** A bundle is NOW PLAYING if any member is, OUT OF ORDER only if all are. */
export function bundleStatus(members) {
  if (members.some((m) => m.status === 'active')) return 'active';
  if (members.length && members.every((m) => m.status === 'broken')) return 'broken';
  return 'dormant';
}
export function yearSpan(members) {
  const ys = members.map(yearOf).filter(Boolean).sort();
  if (!ys.length) return '';
  return ys[0] === ys[ys.length - 1] ? String(ys[0]) : `${ys[0]}-${String(ys[ys.length - 1]).slice(2)}`;
}
const lastPush = (members) => members.reduce((m, p) => (p.pushed && p.pushed > m ? p.pushed : m), '');

/**
 * Build the shelves.
 * Returns { cabinets: [{...cabinet, cards}], cards, featured, archive, onShelf }
 * card: { id, kind: 'bundle'|'project', title, manual, cabinet, status, members: [project+numeral], mentions, private, featured }
 */
export function buildShelves(data) {
  const byName = new Map(data.projects.map((p) => [p.name, p]));
  const onShelf = data.projects.filter((p) => ON_SHELF.has(p.shelf));
  const cards = [];
  for (const b of data.bundles) {
    const members = b.members.map((n) => byName.get(n)).filter((p) => p && ON_SHELF.has(p.shelf)).sort(byCreated)
      .map((p, i) => ({ ...p, numeral: roman(i + 1) }));
    if (!members.length) continue;
    cards.push({
      id: b.id, kind: 'bundle', title: b.title, manual: b.manual, cabinet: b.cabinet, status: bundleStatus(members),
      members, mentions: b.mentions || [], private: members.every((m) => m.private), years: yearSpan(members), pushed: lastPush(members),
    });
  }
  for (const p of onShelf.filter((x) => x.shelf === 'cabinet')) {
    cards.push({
      id: p.id, kind: 'project', title: p.name, manual: p.manual, cabinet: p.cabinet, status: p.status,
      members: [{ ...p, numeral: '' }], mentions: [], private: p.private, years: yearSpan([p]), pushed: p.pushed,
    });
  }
  // newest activity first, then title
  cards.sort((a, b) => (a.pushed < b.pushed ? 1 : a.pushed > b.pushed ? -1 : a.title.localeCompare(b.title)));
  const cabinets = data.cabinets.map((c) => ({ ...c, cards: cards.filter((k) => k.cabinet === c.id) }));
  // featured: public projects only, in the curated order; each points at the card that holds it
  const featured = onShelf.filter((p) => p.featured && !p.private).sort((a, b) => a.featured - b.featured).map((p) => {
    const card = cards.find((k) => k.members.some((m) => m.name === p.name));
    return { project: p, card, index: card.members.findIndex((m) => m.name === p.name) };
  });
  const archive = data.projects.filter((p) => p.shelf === 'archive').sort((a, b) => a.name.localeCompare(b.name));
  return { cabinets, cards, featured, archive, onShelf };
}

/** Filter cards by status ('all'|status), era ('all'|era id) and a free-text query over titles, members and manuals. */
export function filterCards(cards, { status = 'all', era = 'all', q = '' } = {}) {
  const needle = q.trim().toLowerCase();
  return cards.filter((c) => {
    if (status !== 'all' && !c.members.some((m) => m.status === status)) return false;
    if (era !== 'all' && !c.members.some((m) => eraOf(m) === era)) return false;
    if (needle) {
      const hay = [c.title, c.manual, ...c.members.map((m) => `${m.name} ${m.manual}`), ...c.mentions.map((x) => x.name)].join(' ').toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

/** Timeline: on-shelf projects grouped by created year (undated last). */
export function timeline(onShelf) {
  const map = new Map();
  for (const p of onShelf.slice().sort(byCreated)) {
    const y = yearOf(p) || 'UNDATED';
    if (!map.has(y)) map.set(y, []);
    map.get(y).push(p);
  }
  return [...map.entries()].map(([year, projects]) => ({ year: String(year), projects }));
}
