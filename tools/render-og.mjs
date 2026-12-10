// node tools/render-og.mjs  ->  assets/og/og.png (1200x630) from tools/og.html (inline SVG)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto('file://' + fileURLToPath(new URL('./og.html', import.meta.url)));
await p.evaluate(async () => { await document.fonts.load("20px 'Press Start 2P'"); await document.fonts.load('20px VT323'); });
await p.waitForTimeout(300);
await p.screenshot({ path: fileURLToPath(new URL('../assets/og/og.png', import.meta.url)) });
await b.close();
