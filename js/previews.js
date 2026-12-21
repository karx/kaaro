// Live cartridge previews on HI-SCORES tiles.
// Uses OffscreenCanvas + same-origin module Worker when supported, with main-thread Canvas 2D fallback.
import { sketchKindFor, drawSketch } from './preview-sketches.js';

export function supportsOffscreenWorker() {
  return (
    typeof OffscreenCanvas !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'transferControlToOffscreen' in HTMLCanvasElement.prototype
  );
}

export function mountFeaturedPreviews(listEl, { reduced }) {
  if (!listEl) return { offscreen: false };
  const canvases = [...listEl.querySelectorAll('canvas.cart-preview')];
  if (!canvases.length) return { offscreen: false };

  let worker = null;
  let useWorker = false;
  if (supportsOffscreenWorker()) {
    try {
      worker = new Worker(new URL('./preview-worker.js', import.meta.url), { type: 'module' });
      useWorker = true;
    } catch {
      worker = null;
      useWorker = false;
    }
  }

  const localItems = new Map();
  let localRaf = 0;

  function localTick(ts) {
    let any = false;
    const t = ts * 0.001;
    for (const it of localItems.values()) {
      if (!it.active) continue;
      any = true;
      drawSketch(it.ctx, it.w, it.h, it.kind, t + it.seed);
    }
    localRaf = any ? requestAnimationFrame(localTick) : 0;
  }

  const entries = new Map();

  canvases.forEach((cv, idx) => {
    const id = 'p' + idx;
    const kind = sketchKindFor(cv.dataset.sketch);
    const seed = idx * 1.37;
    const btn = cv.closest('.cart');
    const state = { id, cv, btn, kind, seed, inView: false, hovered: false, active: false };
    entries.set(cv, state);

    if (useWorker && worker) {
      try {
        const off = cv.transferControlToOffscreen();
        worker.postMessage({ type: 'init', id, canvas: off, kind, seed }, [off]);
      } catch {
        useWorker = false;
      }
    }
    if (!useWorker) {
      const ctx = cv.getContext && cv.getContext('2d');
      if (ctx) {
        const it = { ctx, w: cv.width, h: cv.height, kind, seed, active: false };
        localItems.set(id, it);
        drawSketch(ctx, it.w, it.h, it.kind, 1.2 + seed);
      }
    }

    const sync = () => {
      const want = !reduced.matches && !document.hidden && state.inView && state.hovered;
      if (want === state.active) return;
      state.active = want;
      if (useWorker && worker) {
        worker.postMessage({ type: 'active', id, active: want });
      } else {
        const it = localItems.get(id);
        if (it) {
          it.active = want;
          if (want && !localRaf) localRaf = requestAnimationFrame(localTick);
        }
      }
    };

    if (btn) {
      btn.addEventListener('pointerenter', () => { state.hovered = true; sync(); });
      btn.addEventListener('pointerleave', () => { state.hovered = false; sync(); });
      btn.addEventListener('focus', () => { state.hovered = true; sync(); });
      btn.addEventListener('blur', () => { state.hovered = false; sync(); });
    }
    state.sync = sync;
  });

  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const io = new IntersectionObserver((recs) => {
    for (const r of recs) {
      const st = entries.get(r.target);
      if (!st) continue;
      st.inView = r.isIntersecting;
      // On touch devices without hover, lightly animate while visible in viewport
      if (coarse) st.hovered = r.isIntersecting;
      st.sync();
    }
  }, { threshold: 0.25 });

  canvases.forEach((cv) => io.observe(cv));
  document.addEventListener('visibilitychange', () => {
    for (const st of entries.values()) st.sync();
  });

  return { offscreen: useWorker };
}
