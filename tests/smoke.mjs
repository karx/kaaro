// Playwright smoke: desktop + mobile (+ reduced motion with REDUCED=1).
//   python3 -m http.server 8777 &   then   BASE=http://localhost:8777/ node tests/smoke.mjs
//   REDUCED=1 ...  runs the same checks with prefers-reduced-motion: reduce
//   SHOTS=/dir     writes screenshots   LIVECHECK=1 also HEADs every PLAY url
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
const req = createRequire(new URL('../tools/package.json', import.meta.url));
const { chromium } = req('playwright-core');
const axeSrc = await readFile(req.resolve('axe-core/axe.min.js'), 'utf8');

const BASE = process.env.BASE || 'http://localhost:8777/';
const SHOTS = process.env.SHOTS || '';
const REDUCED = !!process.env.REDUCED;
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
let failed = 0;
const fail = (m) => { failed++; console.log('  FAIL', m); };
const ok = (m) => console.log('  ok  ', m);
const check = (c, m) => (c ? ok(m) : fail(m));
const tag = REDUCED ? 'reduced' : '';

for (const vp of [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'mobile', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
]) {
  console.log(`\n${vp.name}${REDUCED ? ' (reduced motion)' : ''}`);
  const ctx = await browser.newContext({ ...vp, reducedMotion: REDUCED ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const bad = []; const foreign = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) bad.push(m.text()); });
  page.on('pageerror', (e) => bad.push(String(e)));
  page.on('request', (r) => { const u = new URL(r.url()); if (!r.url().startsWith('data:') && u.origin !== new URL(BASE).origin) foreign.push(r.url()); });
  const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${[n, vp.name, tag].filter(Boolean).join('-')}.png` });
  const goto = (y) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ behavior: 'instant', block: 'start' }), y);

  await page.goto(BASE); await page.waitForSelector('html[data-ready]');
  await page.waitForTimeout(300);
  check((await page.locator('#grid .cart').count()) > 50, 'library grid renders > 50 cartridges');
  check((await page.locator('#featured-list .cart').count()) >= 6, 'NOW PLAYING row has featured games');
  check((await page.locator('h1').innerText()).replace(/\s/g, '') === 'KAARO', 'attract hero title');
  check(await page.locator('#insert-label').isVisible(), 'INSERT COIN visible');
  await shot('01-hero-attract');

  // reduced motion contract
  const anim = await page.evaluate(() => ({
    blink: getComputedStyle(document.querySelector('.blink')).animationName,
    roll: getComputedStyle(document.querySelector('.crt-roll')).display,
    scan: +getComputedStyle(document.querySelector('.crt-scan')).opacity,
    body: getComputedStyle(document.body).animationName,
  }));
  if (REDUCED) check(anim.blink === 'none' && anim.roll === 'none' && anim.scan < 0.5 && anim.body === 'none', `reduced motion: no blink/roll/hum, scanlines dimmed (${anim.scan})`);
  else check(anim.blink !== 'none' && anim.roll !== 'none', 'full motion: blink + roll present');

  // PRESS START focuses the first featured cartridge
  await page.click('#start');
  check(await page.evaluate(() => document.activeElement.classList.contains('cart') && !!document.activeElement.closest('#featured-list')), 'PRESS START focuses first featured cartridge');
  await shot('02-featured');

  // keyboard navigation in the library grid
  await page.evaluate(() => document.querySelector('#grid .cart').focus());
  await goto('#library');
  const name = () => page.evaluate(() => document.activeElement.querySelector('.cart-name')?.textContent);
  const n0 = await name();
  await page.keyboard.press('ArrowRight'); const n1 = await name();
  check(n1 && n1 !== n0, `ArrowRight moves the cursor (${n0} → ${n1})`);
  await page.keyboard.press('d'); const n2 = await name();
  check(n2 && n2 !== n1, `WASD "d" moves the cursor (→ ${n2})`);
  await page.keyboard.press('a'); check((await name()) === n1, 'WASD "a" moves back');
  const y0 = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
  await page.keyboard.press('ArrowDown'); const y1 = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
  check(y1 !== y0 || (await name()) !== n1, 'ArrowDown moves to the next row');
  await page.keyboard.press('ArrowUp'); check((await name()) === n1, 'ArrowUp returns');
  const roving = await page.evaluate(() => [...document.querySelectorAll('#grid .cart')].filter((b) => b.tabIndex === 0).length);
  check(roving === 1, 'roving tabindex: exactly one tab stop in the grid');
  await shot('03-grid');

  // genre filter + fork toggle + search
  await page.click('.chip[data-genre="product"]');
  const prod = await page.locator('#grid .cart').count();
  check(prod > 0 && prod < 60, `genre filter "product" narrows the grid (${prod})`);
  await page.click('.chip[data-genre="all"]');
  const before = await page.locator('#grid .cart').count();
  await page.check('#forks');
  const after = await page.locator('#grid .cart').count();
  check(after > before + 30, `forks hidden by default, toggle reveals them (${before} → ${after})`);
  await page.uncheck('#forks');

  // series: kaaroClip detail with sequels
  await page.fill('#q', 'kaaroClip');
  await page.waitForSelector('#grid .cart');
  await page.locator('#grid .cart').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog[open]');
  check((await page.locator('#d-title').innerText()).replace(/\s+/g, ' ').trim() === 'kaaroClip I', 'detail title screen shows name + sequel numeral');
  check(await page.locator('#d-series').isVisible(), 'SERIES badge shown');
  check((await page.locator('#d-sequels .seq').count()) === 2, 'sequel list has 2 entries');
  await page.locator('#d-sequels .seq').nth(1).click();
  check((await page.locator('#d-title').innerText()).replace(/\s+/g, ' ').trim() === 'kaaroClip II', 'sequel II selected');
  check((await page.locator('#d-sub').innerText()).includes('11ty'), 'sequel subtitle ": 11ty"');
  check((await page.locator('#d-status').innerText()) === 'CLASSIC', 'dormant → CLASSIC');
  await shot('04-detail-sequels');
  // PLAY / SOURCE links valid
  const links = await page.$$eval('#d-actions a', (as) => as.map((a) => ({ t: a.textContent, href: a.href, rel: a.rel, target: a.target })));
  check(links.length === 2 && links.every((l) => /^https:\/\//.test(l.href) && l.rel.includes('noopener') && l.target === '_blank'), `PLAY + SOURCE are https, noopener, new tab (${links.map((l) => l.t).join('/')})`);
  const ax1 = await page.evaluate(async (src) => { eval(src); const r = await axe.run(); return r.violations.map((v) => `${v.id}: ${v.nodes.length}`); }, axeSrc);
  check(ax1.length === 0, `axe: 0 violations with detail open${ax1.length ? ' — ' + ax1.join(', ') : ''}`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(await page.evaluate(() => document.activeElement.classList.contains('cart')), 'ESC closes detail and returns focus to the cartridge');

  // broken game: OUT OF ORDER, no PLAY link, NO MANUAL
  await page.fill('#q', 'Thought Jumper'); await page.locator('#grid .cart').first().click();
  await page.waitForSelector('dialog[open]');
  check((await page.locator('#d-status').innerText()) === 'OUT OF ORDER', 'broken → OUT OF ORDER');
  check((await page.locator('#d-actions a:has-text("PLAY")').count()) === 0, 'broken game has no PLAY link');
  await page.keyboard.press('Escape');
  await page.fill('#q', 'kaaroCastPoker'); await page.locator('#grid .cart').first().click();
  await page.waitForSelector('dialog[open]');
  check((await page.locator('#d-desc').innerText()) === 'NO MANUAL' || (await page.locator('#d-sequels-wrap').isVisible()), 'empty description shows NO MANUAL (or series view)');
  await page.keyboard.press('Escape');
  await page.fill('#q', 'ramshalaka'); await page.locator('#grid .cart').first().click();
  await page.waitForSelector('dialog[open]');
  check((await page.locator('#d-status').innerText()) === 'NOW PLAYING', 'active → NOW PLAYING');
  check((await page.locator('#d-actions a:has-text("PLAY")').count()) === 1, 'active with live URL has PLAY');
  await page.keyboard.press('Escape');
  await page.fill('#q', '');

  // swipe in detail (touch) / arrows (desktop) moves to the next game
  await page.locator('#featured-list .cart').first().click();
  await page.waitForSelector('dialog[open]');
  const t0 = await page.locator('#d-pos').innerText();
  if (vp.isMobile) {
    await page.evaluate(() => {
      const d = document.getElementById('detail');
      const mk = (type, x) => d.dispatchEvent(new TouchEvent(type, { bubbles: true, changedTouches: [new Touch({ identifier: 1, target: d, clientX: x, clientY: 300 })] }));
      mk('touchstart', 300); mk('touchend', 120);
    });
  } else await page.keyboard.press('ArrowRight');
  const t1 = await page.locator('#d-pos').innerText();
  check(t1 !== t0, `${vp.isMobile ? 'swipe' : 'ArrowRight'} in detail moves to next game (${t0} → ${t1})`);
  await shot('05-detail-featured');
  await page.keyboard.press('Escape');

  // sound toggle off by default
  check((await page.innerText('#sound')).includes('OFF'), 'sound is off by default');
  await goto('#attract'); await page.waitForTimeout(100);
  const ax2 = await page.evaluate(async (src) => { eval(src); const r = await axe.run(); return r.violations.map((v) => `${v.id}: ${v.nodes.length} ${v.nodes[0].target}`); }, axeSrc);
  check(ax2.length === 0, `axe: 0 violations on the page${ax2.length ? ' — ' + ax2.join(' | ') : ''}`);
  const ov = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  check(ov, 'no horizontal overflow');
  check(foreign.length === 0, `no third-party requests${foreign.length ? ': ' + foreign : ''}`);
  check(bad.length === 0, `no console errors/warnings${bad.length ? ': ' + bad.join(' | ') : ''}`);
  if (vp.isMobile) { await goto('#featured'); await shot('06-mobile-featured'); await goto('#library'); await shot('07-mobile-library'); }
  await ctx.close();
}

if (process.env.LIVECHECK) {
  console.log('\nlive PLAY urls');
  const { projects } = JSON.parse(await readFile(new URL('../data/projects.json', import.meta.url), 'utf8'));
  for (const p of projects.filter((x) => x.play && !x.fork)) {
    try { const r = await fetch(p.play, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000) }); (r.status < 400 ? ok : fail)(`${p.name} ${r.status} ${p.play}`); }
    catch (e) { fail(`${p.name} ${e.message} ${p.play}`); }
  }
}
await browser.close();
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
