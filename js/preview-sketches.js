// Bespoke miniature same-origin canvas sketches for the HI-SCORES cartridges.
// Runs identically on CanvasRenderingContext2D (main thread) and OffscreenCanvasRenderingContext2D (Worker).

export function sketchKindFor(name) {
  const s = String(name || '').toLowerCase();
  if (s.includes('hex-automaton')) return 'hex';
  if (s.includes('kaaroviewer')) return 'graph';
  if (s.includes('agenttaunts')) return 'taunts';
  if (s.includes('kaarosessions')) return 'sessions';
  if (s.includes('cream') || s.includes('digitalicon')) return 'cream';
  if (s.includes('art-of-intent')) return 'intent';
  return 'wave';
}

export function drawSketch(ctx, w, h, kind, t) {
  ctx.fillStyle = '#050505';
  ctx.fillRect(0, 0, w, h);

  if (kind === 'hex') {
    const r = 6;
    const dx = r * 1.75;
    const dy = r * 1.5;
    const cols = Math.ceil(w / dx) + 1;
    const rows = Math.ceil(h / dy) + 1;
    const cx = cols * 0.5;
    const cy = rows * 0.5;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const px = col * dx + (row & 1 ? dx * 0.5 : 0);
        const py = row * dy;
        const dist = Math.hypot(col - cx, row - cy);
        const wave = Math.sin(dist * 0.9 - t * 2.6) + Math.cos((col ^ row) * 0.7 + t * 1.3);
        if (wave > 0.35) {
          ctx.fillStyle = wave > 1.25 ? '#00ff88' : wave > 0.85 ? '#ffaa00' : 'rgba(255, 102, 0, 0.55)';
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i - Math.PI / 6;
            const hx = px + Math.cos(a) * (r * 0.72);
            const hy = py + Math.sin(a) * (r * 0.72);
            if (i === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    return;
  }

  if (kind === 'graph') {
    const nodes = 7;
    const pts = [];
    for (let i = 0; i < nodes; i++) {
      const a = (Math.PI * 2 * i) / nodes + t * 0.65;
      const rx = w * (0.22 + 0.14 * Math.sin(t * 0.9 + i * 1.7));
      const ry = h * (0.26 + 0.12 * Math.cos(t * 0.7 + i * 1.3));
      pts.push([w * 0.5 + Math.cos(a) * rx, h * 0.5 + Math.sin(a) * ry]);
    }
    ctx.strokeStyle = 'rgba(0, 204, 204, 0.48)';
    ctx.lineWidth = 1;
    for (let i = 0; i < nodes; i++) {
      for (let j = i + 1; j < nodes; j++) {
        if ((i + j) % 2 === 0 || j === i + 1) {
          ctx.beginPath();
          ctx.moveTo(pts[i][0], pts[i][1]);
          ctx.lineTo(pts[j][0], pts[j][1]);
          ctx.stroke();
        }
      }
    }
    pts.forEach(([x, y], i) => {
      ctx.fillStyle = i === 0 ? '#00ff88' : i % 2 === 0 ? '#ffaa00' : '#00cccc';
      ctx.fillRect(x - 2, y - 2, 4, 4);
    });
    return;
  }

  if (kind === 'taunts') {
    const bars = 14;
    const bw = Math.floor((w - 12) / bars);
    for (let i = 0; i < bars; i++) {
      const v = Math.abs(Math.sin(t * 4.2 + i * 0.65) * Math.cos(t * 1.8 - i * 0.35));
      const bh = Math.max(4, Math.floor(v * (h - 16)));
      ctx.fillStyle = v > 0.65 ? '#00ff88' : v > 0.35 ? '#ffaa00' : '#ff6600';
      ctx.fillRect(6 + i * bw, h - 6 - bh, Math.max(2, bw - 2), bh);
    }
    const taunts = ['14', '11', '01', '02', '30'];
    const label = taunts[Math.floor(t * 0.9) % taunts.length];
    ctx.fillStyle = '#e8e000';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('#' + label, 6, 13);
    return;
  }

  if (kind === 'sessions') {
    const lanes = 4;
    const lh = Math.floor((h - 10) / lanes);
    for (let l = 0; l < lanes; l++) {
      const y = 6 + l * lh + Math.floor(lh * 0.5);
      ctx.fillStyle = 'rgba(255, 170, 0, 0.22)';
      ctx.fillRect(6, y, w - 12, 1);
      for (let p = 0; p < 5; p++) {
        const px = ((t * (22 + l * 9) + p * 26 + l * 13) % (w - 16)) + 8;
        ctx.fillStyle = p === 0 ? '#00ff88' : l % 2 === 0 ? '#00cccc' : '#ffaa00';
        ctx.fillRect(px, y - 2, 5, 5);
      }
    }
    return;
  }

  if (kind === 'cream') {
    // LED subscriber-count digital icon display
    ctx.strokeStyle = 'rgba(255, 102, 0, 0.45)';
    ctx.strokeRect(4.5, 4.5, w - 9, h - 9);
    const val = 1024 + Math.floor(t * 7) % 880;
    ctx.fillStyle = '#ff6600';
    ctx.fillRect(10, 14, 14, 10);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(15, 16);
    ctx.lineTo(21, 19);
    ctx.lineTo(15, 22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#00ff88';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(String(val).padStart(5, '0'), 30, 24);
    // status LED dots
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = ((Math.floor(t * 4) + i) % 3 === 0) ? '#ffaa00' : 'rgba(255, 170, 0, 0.2)';
      ctx.fillRect(10 + i * 12, h - 13, 6, 4);
    }
    return;
  }

  if (kind === 'intent') {
    // Console perspective grid + moving intent reticle
    ctx.strokeStyle = 'rgba(255, 102, 0, 0.35)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += 14) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    const rx = w * 0.5 + Math.cos(t * 1.6) * (w * 0.28);
    const ry = h * 0.5 + Math.sin(t * 2.1) * (h * 0.26);
    ctx.strokeStyle = '#00cccc';
    ctx.strokeRect(rx - 7, ry - 7, 14, 14);
    ctx.fillStyle = '#00ff88';
    ctx.fillRect(rx - 2, ry - 2, 4, 4);
    return;
  }

  // Fallback CRT oscilloscope wave
  ctx.strokeStyle = '#00ff88';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 0; x < w; x += 2) {
    const y = h * 0.5 + Math.sin(x * 0.12 + t * 4) * (h * 0.28);
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
}
