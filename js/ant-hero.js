// Playable attract Langton's ant: WebGPU phosphor primary + Canvas 2D fallback.
import { createAntState, stepSquareAnt, stepHexAnt, spawnAnt, nudgeAnt } from './ant-core.js';
import { createWebGpuAnt } from './ant-gpu.js';

const CELL = 6;
const MAX_ANTS_2D = 24;
const pad = (n, w) => String(n).padStart(w, '0');

export function mountAntHero({ canvas, section, stepEl, countEl, modeBtn, insertBtn, resetBtn, engineEl, reduced, sound, onBackend }) {
  if (!canvas) return null;

  let mode = 'square';
  let gpu = null;
  let ctx2d = null;
  let state2d = null;
  let running = false;
  let raf = 0;
  let W = 0, H = 0;
  let usingGpu = false;

  function measure() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(16, Math.floor((r.width || 640) / CELL));
    H = Math.max(16, Math.floor((r.height || 400) / CELL));
    canvas.width = W * CELL * dpr;
    canvas.height = H * CELL * dpr;
    return { W, H, dpr };
  }

  function updateHud() {
    const st = usingGpu && gpu ? gpu.getStats() : { steps: state2d ? state2d.steps : 0, ants: state2d ? state2d.ants.length : 1 };
    if (stepEl) stepEl.textContent = pad(st.steps, 5);
    if (countEl) countEl.textContent = pad(st.ants, 2);
    if (modeBtn) {
      modeBtn.setAttribute('aria-pressed', String(mode === 'hex'));
      modeBtn.textContent = mode === 'hex' ? 'MODE: HEX' : 'MODE: SQUARE';
    }
    if (engineEl) engineEl.textContent = usingGpu ? 'WEBGPU' : 'CANVAS 2D';
  }

  function drawCell2D(x, y, on, isHead = false) {
    if (!ctx2d) return;
    const stagger = mode === 'hex' && (y & 1) ? CELL * 0.5 : 0;
    const px = x * CELL + stagger;
    const py = y * CELL;
    if (isHead) {
      ctx2d.fillStyle = 'rgba(0, 255, 136, 0.85)';
    } else if (on) {
      ctx2d.fillStyle = mode === 'hex' ? 'rgba(255, 140, 0, 0.24)' : 'rgba(255, 170, 0, 0.18)';
    } else {
      ctx2d.fillStyle = '#000';
    }
    ctx2d.fillRect(px, py, CELL - 1, CELL - 1);
  }

  function reset2d() {
    const { W: w, H: h, dpr } = measure();
    if (!ctx2d) ctx2d = canvas.getContext && canvas.getContext('2d');
    if (!ctx2d) return;
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w * CELL, h * CELL);
    state2d = createAntState(w, h, mode);
    updateHud();
  }

  function tick2d(substeps, playAudio = true) {
    if (!state2d || !ctx2d) return;
    const stepFn = mode === 'hex' ? stepHexAnt : stepSquareAnt;
    let lastFlip = null;
    for (let s = 0; s < substeps; s++) {
      for (let i = 0; i < state2d.ants.length; i++) {
        const a = state2d.ants[i];
        const res = stepFn(state2d.grid, state2d.w, state2d.h, a);
        drawCell2D(res.prevX, res.prevY, res.flippedTo === 1, false);
        state2d.steps++;
        if (i === state2d.ants.length - 1) lastFlip = { x: a.x, flippedTo: res.flippedTo };
      }
    }
    for (const a of state2d.ants) drawCell2D(a.x, a.y, true, true);
    if (playAudio && lastFlip && sound) {
      sound.antTick(lastFlip.x / Math.max(1, state2d.w), mode, lastFlip.flippedTo);
    }
    updateHud();
  }

  function resetAll() {
    if (usingGpu && gpu) {
      const { W: w, H: h } = measure();
      gpu.reset(w, h, mode);
      if (reduced.matches) gpu.renderFrame(600);
      updateHud();
    } else {
      reset2d();
      if (reduced.matches) tick2d(mode === 'hex' ? 6000 : 11000, false);
    }
  }

  function setMode(nextMode) {
    mode = nextMode === 'hex' ? 'hex' : 'square';
    resetAll();
  }

  function insertAtCell(cx, cy) {
    if (usingGpu && gpu) {
      gpu.spawnAt(cx, cy);
      if (reduced.matches) gpu.renderFrame(40);
    } else if (state2d) {
      spawnAnt(state2d, cx, cy, MAX_ANTS_2D);
      if (reduced.matches) tick2d(120, false);
      else for (const a of state2d.ants) drawCell2D(a.x, a.y, true, true);
    }
    updateHud();
    if (sound) sound.coinArpeggio();
  }

  function insertNearCenter() {
    const count = usingGpu && gpu ? gpu.getStats().ants : (state2d ? state2d.ants.length : 1);
    const angle = count * 2.39996;
    const dist = Math.min(W, H) * (0.12 + (count % 5) * 0.05);
    const cx = Math.floor((W >> 1) + Math.cos(angle) * dist);
    const cy = Math.floor((H >> 1) + Math.sin(angle) * dist);
    insertAtCell(cx, cy);
  }

  function burstSwarm(nextMode) {
    if (nextMode) mode = nextMode;
    resetAll();
    if (usingGpu && gpu) {
      gpu.burst(12);
      if (reduced.matches) gpu.renderFrame(120);
    } else if (state2d) {
      const rad = Math.max(4, Math.min(W, H) >> 3);
      for (let i = 0; i < 12; i++) {
        const ang = (Math.PI * 2 * i) / 12;
        spawnAnt(state2d, (W >> 1) + Math.cos(ang) * rad, (H >> 1) + Math.sin(ang) * rad, MAX_ANTS_2D);
      }
      if (reduced.matches) tick2d(240, false);
    }
    updateHud();
  }

  function loop() {
    if (!running) { raf = 0; return; }
    if (usingGpu && gpu) {
      const st = gpu.getStats();
      const sub = Math.max(2, Math.floor(18 / Math.max(1, Math.sqrt(st.ants))));
      gpu.renderFrame(sub);
      if (sound && st.steps % 3 === 0) sound.antTick(((st.steps * 17) % 100) / 100, mode, 1);
      if (st.steps > 90000) resetAll();
      updateHud();
    } else if (state2d) {
      const sub = Math.max(2, Math.floor(24 / Math.max(1, Math.sqrt(state2d.ants.length))));
      tick2d(sub, true);
      if (state2d.steps > 45000) resetAll();
    }
    raf = running ? requestAnimationFrame(loop) : 0;
  }

  function startLoop() {
    if (reduced.matches) return;
    if (running && !raf) raf = requestAnimationFrame(loop);
  }

  // Click / tap anywhere on the hero background (outside interactive controls) to insert an ant
  if (section) {
    section.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest && e.target.closest('button, a, input, summary, [popover]')) return;
      const r = canvas.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      const cx = Math.floor((e.clientX - r.left) / CELL);
      const cy = Math.floor((e.clientY - r.top) / CELL);
      insertAtCell(cx, cy);
    });
  }

  // Keyboard steering when the hero canvas itself is focused
  canvas.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      insertNearCenter();
      return;
    }
    if (usingGpu && gpu) {
      const map = { ArrowUp: 0, w: 0, W: 0, ArrowRight: 1, d: 1, D: 1, ArrowDown: 2, s: 2, S: 2, ArrowLeft: 3, a: 3, A: 3 };
      if (e.key in map) {
        e.preventDefault();
        gpu.nudge(map[e.key]);
        if (reduced.matches) gpu.renderFrame(12);
        updateHud();
        if (sound) sound.bleep(620, 35);
      }
    } else if (state2d && state2d.ants.length) {
      const active = state2d.ants[state2d.ants.length - 1];
      if (nudgeAnt(active, e.key, state2d.w, state2d.h, mode)) {
        e.preventDefault();
        tick2d(4, true);
        if (sound) sound.bleep(620, 35);
      }
    }
  });

  if (insertBtn) insertBtn.addEventListener('click', () => insertNearCenter());
  if (modeBtn) modeBtn.addEventListener('click', () => {
    setMode(mode === 'hex' ? 'square' : 'hex');
    if (sound) sound.bleep(mode === 'hex' ? 920 : 680, 65);
  });
  if (resetBtn) resetBtn.addEventListener('click', () => {
    resetAll();
    if (sound) sound.bleep(440, 60);
  });

  (async () => {
    measure();
    const attempt = await createWebGpuAnt(canvas, {
      onLost() {
        usingGpu = false;
        gpu = null;
        reset2d();
        if (onBackend) onBackend('canvas2d');
      },
    });
    if (attempt) {
      gpu = attempt;
      usingGpu = true;
      resetAll();
      if (onBackend) onBackend('webgpu');
    } else {
      usingGpu = false;
      resetAll();
      if (onBackend) onBackend('canvas2d');
    }
    if (!reduced.matches) {
      new IntersectionObserver(([e]) => {
        running = e.isIntersecting && !document.hidden;
        startLoop();
      }).observe(canvas);
      document.addEventListener('visibilitychange', () => {
        running = !document.hidden;
        startLoop();
      });
    }
  })();

  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(resetAll, 200);
  });

  return {
    setMode,
    insertNearCenter,
    burstSwarm,
    reset: resetAll,
    isWebGpu: () => usingGpu,
  };
}
