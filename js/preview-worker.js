// Same-origin ES module Worker for OffscreenCanvas HI-SCORES cartridge previews.
import { drawSketch } from './preview-sketches.js';

const items = new Map();
let raf = 0;

function tick(ts) {
  let anyActive = false;
  const t = ts * 0.001;
  for (const it of items.values()) {
    if (!it.active) continue;
    anyActive = true;
    drawSketch(it.ctx, it.w, it.h, it.kind, t + it.seed);
  }
  raf = anyActive ? requestAnimationFrame(tick) : 0;
}

self.onmessage = (e) => {
  const msg = e.data;
  if (!msg) return;
  if (msg.type === 'init') {
    const ctx = msg.canvas.getContext('2d');
    if (!ctx) return;
    const it = { ctx, w: msg.canvas.width, h: msg.canvas.height, kind: msg.kind, active: false, seed: msg.seed || 0 };
    items.set(msg.id, it);
    drawSketch(ctx, it.w, it.h, it.kind, 1.2 + it.seed);
  } else if (msg.type === 'active') {
    const it = items.get(msg.id);
    if (!it) return;
    it.active = !!msg.active;
    if (it.active && !raf) raf = requestAnimationFrame(tick);
  }
};
