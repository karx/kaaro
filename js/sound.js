// Chiptune cabinet soundscape (Web Audio API). OFF by default; nothing stored.

const CABINET_MOTIFS = {
  play:     { type: 'square',   notes: [523.25, 659.25, 783.99, 1046.5], step: 0.055, cutoff: 2600 }, // C major arcade arpeggio
  tools:    { type: 'triangle', notes: [440, 554.37, 659.25],            step: 0.06,  cutoff: 2000 }, // A major crisp workbench ping
  gaming:   { type: 'sawtooth', notes: [392, 493.88, 587.33, 783.99],    step: 0.05,  cutoff: 1900 }, // G major stream fanfare
  ventures: { type: 'square',   notes: [293.66, 369.99, 440],            step: 0.07,  cutoff: 1600 }, // D major hardware relay
  mind:     { type: 'sine',     notes: [587.33, 739.99, 880, 1174.66],   step: 0.065, cutoff: 2400 }, // D major luminous bell
  together: { type: 'triangle', notes: [493.88, 587.33, 739.99, 987.77], step: 0.055, cutoff: 2200 }, // B minor/co-op chime
};

export function createSoundEngine() {
  let ctx = null;
  let on = false;
  let lastAntTick = 0;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone({ freq = 660, ms = 70, type = 'square', gain = 0.04, delay = 0, pan = 0, cutoff = 0 } = {}) {
    if (!on) return;
    const ac = ensure();
    if (!ac) return;
    const t = ac.currentTime + delay;
    const dur = ms / 1000;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    let node = o;
    if (cutoff > 0 && ac.createBiquadFilter) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, t);
      node.connect(f);
      node = f;
    }
    node.connect(g);
    if (pan !== 0 && ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), t);
      g.connect(p).connect(ac.destination);
    } else {
      g.connect(ac.destination);
    }
    o.start(t);
    o.stop(t + dur + 0.025);
  }

  return {
    isOn: () => on,
    hasWebAudio: () => !!(window.AudioContext || window.webkitAudioContext),
    hasStereoPan: () => typeof StereoPannerNode !== 'undefined',
    toggle() {
      on = !on;
      if (on) {
        ensure();
        this.coinArpeggio();
      }
      return on;
    },
    bleep(freq = 660, ms = 70, type = 'square') {
      tone({ freq, ms, type, gain: 0.038 });
    },
    coinArpeggio() {
      // Classic arcade coin chime: B5 -> E6 -> G#6
      tone({ freq: 987.77, ms: 65, type: 'square', gain: 0.04, delay: 0, cutoff: 2800 });
      tone({ freq: 1318.51, ms: 120, type: 'square', gain: 0.045, delay: 0.065, cutoff: 3000 });
      tone({ freq: 1661.22, ms: 140, type: 'triangle', gain: 0.035, delay: 0.125, cutoff: 3200 });
    },
    cabinetMotif(cabId) {
      const m = CABINET_MOTIFS[cabId];
      if (!m) { this.bleep(880, 70); return; }
      m.notes.forEach((freq, i) => {
        tone({ freq, ms: 80, type: m.type, gain: 0.035, delay: i * m.step, cutoff: m.cutoff });
      });
    },
    antTick(normX = 0.5, mode = 'square', flippedTo = 1) {
      if (!on) return;
      const now = performance.now();
      // Rate-limited to keep it musical and calm (inspired by kaaroSessions Calm Groove)
      if (now - lastAntTick < 115) return;
      lastAntTick = now;
      const scale = mode === 'hex' ? [329.63, 392.0, 440.0, 523.25, 587.33, 659.25] : [261.63, 329.63, 392.0, 493.88, 523.25];
      const idx = Math.floor(Math.max(0, Math.min(0.999, normX)) * scale.length);
      const base = scale[idx] * (flippedTo ? 1 : 0.75);
      const pan = (normX - 0.5) * 1.4;
      tone({ freq: base, ms: 42, type: 'triangle', gain: 0.014, pan, cutoff: 1400 });
    },
    secretFanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((freq, i) => {
        tone({ freq, ms: 95, type: 'square', gain: 0.04, delay: i * 0.065, cutoff: 3000 });
      });
    },
  };
}
