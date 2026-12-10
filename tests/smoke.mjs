// Playwright smoke: desktop + mobile (+ reduced motion with REDUCED=1).
//   python3 -m http.server 8777 &   then   BASE=http://localhost:8777/ node tests/smoke.mjs
//   REDUCED=1 ...  runs the same checks with prefers-reduced-motion: reduce
//   SHOTS=/dir     writes screenshots   LIVECHECK=1 also GETs every PLAY/READ url
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
const req = createRequire(new URL('../tools/package.json', import.meta.url));
const { chromium } = req('playwright-core');
const axeSrc = await readFile(req.resolve('axe-core/axe.min.js'), 'utf8');

const BASE = process.env.BASE || 'http://localhost:8777/';
const SHOTS = process.env.SHOTS || '';
const REDUCED = !!process.env.REDUCED;
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
let failed = 0;
const fail = (m) => { failed++; console.log('  FAIL', m); };
const ok = (m) => console.log('  ok  ', m);
const check = (c, m) => (c ? ok(m) : fail(m));
const tag = REDUCED ? 'reduced' : '';
const axe = (page) => page.evaluate(async (src) => { if (!window.axe) eval(src); const r = await window.axe.run(); return r.violations.map((v) => `${v.id}: ${v.nodes.length} ${v.nodes[0].target}`); }, axeSrc);
const settle = (page) => page.waitForFunction(() => !document.documentElement.dataset.vt).then(() => page.waitForTimeout(450));

for (const vp of [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'mobile', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
]) {
  console.log(`\n${vp.name}${REDUCED ? ' (reduced motion)' : ''}`);
  const ctx = await browser.newContext({ ...vp, reducedMotion: REDUCED ? 'reduce' : 'no-preference' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const page = await ctx.newPage();
  const bad = []; const foreign = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) bad.push(m.text()); });
  page.on('pageerror', (e) => bad.push(String(e)));
  page.on('request', (r) => { const u = new URL(r.url()); if (!r.url().startsWith('data:') && u.origin !== new URL(BASE).origin) foreign.push(r.url()); });
  const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${[n, vp.name, tag].filter(Boolean).join('-')}.png` });
  const goto = async (y) => { await page.evaluate((s) => document.querySelector(s).scrollIntoView({ behavior: 'instant', block: 'start' }), y); await page.waitForTimeout(350); };
  const open = async (q) => { await page.fill('#q', q); await page.locator('#grid .cart').first().click(); await page.waitForSelector('dialog[open]'); await settle(page); };
  const close = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog[open]')); };

  await page.goto(BASE); await page.waitForSelector('html[data-ready]');
  await page.waitForTimeout(400);
  check((await page.locator('h1').innerText()).replace(/\s/g, '') === 'KAARO', 'attract hero title');
  check(await page.locator('#insert-label').isVisible(), 'INSERT COIN visible');
  check((await page.locator('#featured-list .cart').count()) === 6, 'HI-SCORES row has the featured six');
  check((await page.locator('#cab-list .cab').count()) === 6, 'six cabinet tiles');
  check(await page.$$eval('#featured-list .cart', (b) => b.every((x) => !x.querySelector('.tag.story'))), 'no story (private) card in the featured row');
  const total = await page.locator('#grid .cart').count();
  check(total > 40, `all-cabinets shelf renders (${total} cartridges)`);
  check(await page.evaluate(() => { const a = [...document.querySelectorAll('#grid .cart')].map((b) => !!b.querySelector('.tag.story')); return a.indexOf(true) === -1 || a.slice(a.indexOf(true)).every(Boolean); }), 'all-cabinets view keeps story cards at the back');
  const antDrawn = await page.evaluate(() => { const c = document.getElementById('ant'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; });
  check(antDrawn, "Langton's ant canvas draws");
  await shot('01-hero');

  const anim = await page.evaluate(() => ({
    blink: getComputedStyle(document.querySelector('.blink')).animationName,
    roll: getComputedStyle(document.querySelector('.crt-roll')).display,
    scan: +getComputedStyle(document.querySelector('.crt-scan')).opacity,
    body: getComputedStyle(document.body).animationName,
    reveal: getComputedStyle(document.querySelector('#featured > h2')).animationName,
  }));
  if (REDUCED) check(anim.blink === 'none' && anim.roll === 'none' && anim.scan < 0.5 && anim.body === 'none' && anim.reveal === 'none', `reduced motion: no blink/roll/hum/scroll reveals, scanlines dimmed (${anim.scan})`);
  else check(anim.blink !== 'none' && anim.roll !== 'none' && anim.reveal === 'power-on', 'full motion: blink, roll, scroll-driven power-on');

  // PRESS START focuses the first featured cartridge
  await page.click('#start');
  check(await page.evaluate(() => document.activeElement.classList.contains('cart') && !!document.activeElement.closest('#featured-list')), 'PRESS START focuses first featured cartridge');
  await goto('#featured'); await shot('02-hi-scores');

  // keyboard: arrows / WASD inside a list, down falls through to the next list
  const name = () => page.evaluate(() => document.activeElement.querySelector('.cart-name')?.textContent);
  await page.evaluate(() => document.querySelector('#featured-list .cart').focus());
  const n0 = await name();
  await page.keyboard.press('ArrowRight'); const n1 = await name();
  check(n1 && n1 !== n0, `ArrowRight moves the cursor (${n0} → ${n1})`);
  await page.keyboard.press('d'); const n2 = await name();
  check(n2 && n2 !== n1, `WASD "d" moves the cursor (→ ${n2})`);
  await page.keyboard.press('a'); check((await name()) === n1, 'WASD "a" moves back');
  for (let i = 0; i < 8 && !(await page.evaluate(() => !!document.activeElement.closest('#cab-list'))); i++) await page.keyboard.press('ArrowDown');
  check(await page.evaluate(() => !!document.activeElement.closest('#cab-list')), 'ArrowDown walks from HI-SCORES into the cabinets');
  check(await page.evaluate(() => [...document.querySelectorAll('#cab-list .cart')].filter((b) => b.tabIndex === 0).length === 1), 'roving tabindex: one tab stop per list');

  // pick a cabinet: shelf narrows, deep link, :has() dims the others
  await page.click('.cab[data-cab="ventures"]'); await settle(page);
  const vent = await page.locator('#grid .cart').count();
  check(vent > 0 && vent < total, `cabinet THE MACHINES narrows the shelf (${vent})`);
  check(page.url().endsWith('#/cabinet/ventures'), 'cabinet deep link #/cabinet/ventures');
  check((await page.locator('.cab[aria-pressed="true"]').count()) === 1, 'chosen cabinet is aria-pressed');
  check(+(await page.$eval('.cab[data-cab="play"]', (e) => getComputedStyle(e).opacity)) < 1, ':has() dims the other cabinets');
  await goto('#shelf'); await shot('03-shelf-machines');

  // Gratification Machines bundle: members, story cards with no source
  await open('gratification');
  check((await page.locator('#d-name').innerText()) === 'Gratification Machines', 'Gratification Machines bundle opens');
  check(await page.locator('#d-bundle').isVisible(), 'BUNDLE badge shown');
  const mem = await page.$$eval('#d-members .seq', (b) => b.map((x) => x.textContent));
  check(mem.length === 8 && mem.some((t) => t.includes('dlf-six-kiosk')) && mem.some((t) => t.includes('wendorEvents-bridge')), `bundle lists 8 members incl. the engagement pair (${mem.length})`);
  await page.locator('#d-members .seq', { hasText: 'dlf-six-kiosk' }).click();
  check(await page.locator('#d-story').isVisible(), 'private member shows STORY badge');
  check((await page.locator('#d-actions a', { hasText: 'SOURCE' }).count()) === 0, 'private member has no SOURCE link');
  check((await page.locator('#d-actions').innerText()).includes('THE SOURCE IS PRIVATE'), 'private member says the source is private');
  check(page.url().endsWith('#/game/dlf-six-kiosk'), 'member deep link #/game/dlf-six-kiosk');
  await shot('04-bundle-story');
  const ax1 = await axe(page);
  check(ax1.length === 0, `axe: 0 violations with detail open${ax1.length ? ' — ' + ax1.join(' | ') : ''}`);
  await close();
  check(await page.evaluate(() => document.activeElement.classList.contains('cart')), 'ESC closes detail and returns focus to the cartridge');

  // back to all cabinets; Respawn.Live mentions are names, not links
  await page.fill('#q', '');
  await page.click('.cab[data-cab="ventures"]'); await settle(page);
  check((await page.locator('#grid .cart').count()) === total, 'clicking the chosen cabinet again shows all cabinets');
  await open('lal qila');
  check((await page.locator('#d-name').innerText()) === 'Respawn.Live', 'search finds Respawn.Live through its mentions');
  const ment = await page.$$eval('#d-mentions li', (l) => l.map((x) => ({ t: x.textContent, a: x.querySelectorAll('a').length })));
  check(ment.length === 2 && ment.every((m) => m.a === 0 && m.t.includes('NOT ON THE SHELF')), 'Taj Mahal + Lal Qila listed as NOT ON THE SHELF, no links');
  await shot('05-respawn-live');
  await close();

  // a public, live game: PLAY + SOURCE valid
  await open('hex-automaton');
  check((await page.locator('#d-status').innerText()) === 'NOW PLAYING', 'active → NOW PLAYING');
  const links = await page.$$eval('#d-actions a', (as) => as.map((a) => ({ t: a.textContent, href: a.href, rel: a.rel, target: a.target })));
  check(links.length === 2 && links.every((l) => /^https:\/\//.test(l.href) && l.rel.includes('noopener') && l.target === '_blank'), `PLAY + SOURCE are https, noopener, new tab (${links.map((l) => l.t).join('/')})`);
  await page.click('#d-share');
  await page.waitForTimeout(200);
  check(/COPIED|FAILED/.test(await page.locator('#d-share').innerText()), 'COPY LINK responds');
  await close();
  await open('kaaroSessions');
  check((await page.locator('#d-status').innerText()) === 'NOW PLAYING', 'kaaroSessions is live (NOW PLAYING), not OUT OF ORDER');
  const sess = await page.$$eval('#d-actions a', (as) => as.map((a) => ({ t: a.textContent, href: a.href })));
  check(sess.some((l) => l.t === 'PLAY' && l.href === 'https://karx.github.io/kaaroSessions/'), `PLAY uses the GitHub Pages URL (${JSON.stringify(sess)})`);
  check((await page.locator('#d-install .install-line code').innerText()) === 'npx kaaro-sessions', 'title screen shows the published npx line');
  check((await page.locator('#d-desc').innerText()).includes('Calm Groove'), 'manual mentions the Calm Groove preset');
  await page.click('#d-install .install-line'); await page.waitForTimeout(200);
  check(/COPIED|FAILED/.test(await page.locator('#d-install .install-status').innerText()), 'install line is copyable');
  await close();
  check(await page.locator('#featured-list .cart-wrap', { hasText: 'kaaroSessions' }).locator('.install-line code').innerText().then((t) => t === 'npx kaaro-sessions').catch(() => false), 'featured card shows the npx line');
  await open('kaaroBrain');
  check((await page.locator('#d-status').innerText()) === 'OUT OF ORDER', 'broken → OUT OF ORDER');
  check((await page.locator('#d-actions a', { hasText: 'PLAY' }).count()) === 0, 'broken game has no PLAY link');
  await close();
  await open('kaaroPoker');
  await page.locator('#d-members .seq', { hasText: 'kaaroPoker' }).click();
  check((await page.locator('#d-desc').innerText()).includes('studying') || (await page.locator('#d-desc').innerText()) === 'NO MANUAL', 'member without its own manual shows the bundle line, never invented text');
  await close();

  // status + era chips (radios), empty state
  await page.fill('#q', '');
  await page.locator('#f-status label', { hasText: 'NOW PLAYING' }).click(); await settle(page);
  const live = await page.locator('#grid .cart').count();
  check(live > 0 && live < total, `status chip NOW PLAYING narrows (${live})`);
  await page.locator('#f-era label', { hasText: '2014-18' }).click(); await settle(page);
  check((await page.locator('#grid .empty, #grid .cart').count()) >= 1, 'era + status combine (or show the empty state)');
  await page.locator('#f-status label', { hasText: 'ALL' }).click(); await page.locator('#f-era label', { hasText: 'ALL' }).click(); await settle(page);

  // detail navigation: arrows / swipe
  await page.locator('#featured-list .cart').first().click();
  await page.waitForSelector('dialog[open]'); await settle(page);
  const t0 = await page.locator('#d-name').innerText();
  if (vp.isMobile) {
    await page.evaluate(() => {
      const d = document.getElementById('detail');
      const mk = (type, x) => d.dispatchEvent(new TouchEvent(type, { bubbles: true, changedTouches: [new Touch({ identifier: 1, target: d, clientX: x, clientY: 300 })] }));
      mk('touchstart', 300); mk('touchend', 120);
    });
  } else await page.keyboard.press('ArrowRight');
  await settle(page);
  const t1 = await page.locator('#d-name').innerText();
  check(t1 !== t0, `${vp.isMobile ? 'swipe' : 'ArrowRight'} in detail moves to the next cartridge (${t0} → ${t1})`);
  await close();

  // hotkeys: "/" focuses search, "?" opens help popover, deep link opens a game
  await page.waitForTimeout(400); // let the dialog's focus restore and any View Transition finish
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('/');
  await page.waitForTimeout(100);
  check(await page.evaluate(() => document.activeElement.id === 'q'), '"/" focuses FIND');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Shift+Slash');
  check(await page.evaluate(() => document.getElementById('help').matches(':popover-open')), '"?" opens the help popover');
  await shot('06-help');
  await page.keyboard.press('Escape');
  await goto('#credits'); await page.click('#attic-btn');
  check((await page.locator('#attic-list li').count()) === 3, 'THE ATTIC lists the 3 archived cartridges');
  await shot('07-attic');
  await page.keyboard.press('Escape');
  await page.goto(BASE + '#/game/hex-automaton-explore'); await page.waitForSelector('html[data-ready]');
  await page.waitForSelector('dialog[open]');
  check((await page.locator('#d-name').innerText()) === 'hex-automaton-explore', 'deep link #/game/<id> opens that cartridge');
  await close();

  await goto('#savefile'); await shot('08-save-file');
  check((await page.locator('#years .block').count()) === await page.evaluate(() => +document.getElementById('st-projects').textContent), 'SAVE FILE has one block per project');
  await goto('#player1'); await shot('09-player1');
  check((await page.locator('#powers li').count()) >= 8, 'power-ups panel reports feature detection');

  check((await page.innerText('#sound')).includes('OFF'), 'sound is off by default');
  // axe on the settled page: scroll-driven reveals finish once a section has entered, so audit from the bottom
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await page.waitForTimeout(400);
  const ax2 = await axe(page);
  check(ax2.length === 0, `axe: 0 violations on the page${ax2.length ? ' — ' + ax2.join(' | ') : ''}`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow');
  check(await page.evaluate(() => !document.cookie && localStorage.length === 0 && sessionStorage.length === 0), 'no cookies, nothing stored');
  check(foreign.length === 0, `no third-party requests${foreign.length ? ': ' + foreign : ''}`);
  check(bad.length === 0, `no console errors/warnings${bad.length ? ': ' + bad.join(' | ') : ''}`);
  if (vp.isMobile) { await goto('#cabinets'); await shot('10-mobile-cabinets'); }
  await ctx.close();
}

if (process.env.LIVECHECK) {
  console.log('\nlive PLAY/READ urls');
  const { projects } = JSON.parse(await readFile(new URL('../data/kaaro.json', import.meta.url), 'utf8'));
  for (const p of projects.filter((x) => x.link && ['cabinet', 'bundle'].includes(x.shelf))) {
    try { const r = await fetch(p.link, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000) }); (r.status < 400 ? ok : fail)(`${p.name} ${r.status} ${p.link}`); }
    catch (e) { fail(`${p.name} ${e.message} ${p.link}`); }
  }
}
await browser.close();
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
