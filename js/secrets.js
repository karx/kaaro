// Hidden "secret cartridges":
// 1. Konami code (↑↑↓↓←→←→BA) -> CRT SMPTE calibration & phosphor test screen (with optional Fullscreen)
// 2. Typing HEX or ANT -> Multi-ant swarm overdrive in the hero
import { createSecretDetector } from './ant-core.js';

export function mountSecrets({ antHero, sound, reduced, toastEl, crtDialog, crtCanvas, crtCloseBtn, crtFsBtn }) {
  const pushKey = createSecretDetector();
  let toastTimer = 0;
  let crtRaf = 0;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3400);
  }

  function drawCrtPattern(ts) {
    if (!crtCanvas) return;
    const ctx = crtCanvas.getContext && crtCanvas.getContext('2d');
    if (!ctx) return;
    const w = crtCanvas.width;
    const h = crtCanvas.height;
    const t = ts * 0.001;

    // Top 66%: SMPTE-inspired arcade calibration bars
    const topH = Math.floor(h * 0.66);
    const bars = ['#e8e8e8', '#e8e000', '#00cccc', '#00ff88', '#ff6600', '#ff3333', '#ffaa00'];
    const bw = w / bars.length;
    bars.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.floor(i * bw), 0, Math.ceil(bw), topH);
    });

    // Middle strip: convergence grid & phosphor ramp
    const midH = Math.floor(h * 0.14);
    ctx.fillStyle = '#080808';
    ctx.fillRect(0, topH, w, midH);
    for (let i = 0; i < 16; i++) {
      const shade = Math.floor((i / 15) * 255);
      ctx.fillStyle = `rgb(${shade},${Math.floor(shade * 0.67)},0)`;
      ctx.fillRect(Math.floor((i / 16) * w), topH + 4, Math.ceil(w / 16) - 2, midH - 8);
    }

    // Bottom: phosphor oscilloscope + crosshair calibration
    const botY = topH + midH;
    const botH = h - botY;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, botY, w, botH);
    ctx.strokeStyle = 'rgba(0, 204, 204, 0.35)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 24) { ctx.beginPath(); ctx.moveTo(x, botY); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = botY; y < h; y += 18) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    ctx.strokeStyle = '#00ff88';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < w; x += 3) {
      const y = botY + botH * 0.5 + Math.sin(x * 0.06 + t * 5) * (botH * 0.32);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Subtle moving horizontal beam when motion is allowed
    if (!reduced.matches) {
      const beamY = ((t * 90) % h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, beamY, w, 6);
      crtRaf = crtDialog && crtDialog.open ? requestAnimationFrame(drawCrtPattern) : 0;
    }
  }

  function openCrtTest() {
    if (!crtDialog) return;
    if (!crtDialog.open) crtDialog.showModal();
    if (crtFsBtn) crtFsBtn.hidden = !document.fullscreenEnabled;
    if (sound) sound.secretFanfare();
    showToast('SECRET CARTRIDGE: CRT TEST PATTERN');
    cancelAnimationFrame(crtRaf);
    drawCrtPattern(performance.now());
    if (crtCloseBtn) crtCloseBtn.focus();
  }

  if (crtCloseBtn && crtDialog) {
    crtCloseBtn.addEventListener('click', () => crtDialog.close());
    crtDialog.addEventListener('close', () => {
      cancelAnimationFrame(crtRaf);
      if (document.fullscreenElement === crtDialog && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    });
    crtDialog.addEventListener('click', (e) => { if (e.target === crtDialog) crtDialog.close(); });
  }

  if (crtFsBtn && crtDialog) {
    crtFsBtn.addEventListener('click', () => {
      if (!document.fullscreenEnabled) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (crtDialog.requestFullscreen) {
        crtDialog.requestFullscreen().catch(() => {});
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const typing = e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]');
    if (typing) return;
    const hit = pushKey(e.key);
    if (!hit) return;
    if (hit === 'crt-test') {
      openCrtTest();
    } else if (hit === 'swarm-hex' || hit === 'swarm-ant') {
      if (antHero) antHero.burstSwarm(hit === 'swarm-hex' ? 'hex' : 'square');
      if (sound) sound.secretFanfare();
      showToast(hit === 'swarm-hex' ? 'SECRET CARTRIDGE: HEX SWARM OVERDRIVE' : 'SECRET CARTRIDGE: ANT SWARM OVERDRIVE');
      const hero = document.getElementById('attract');
      if (hero) hero.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
    }
  });

  return { openCrtTest, showToast };
}
