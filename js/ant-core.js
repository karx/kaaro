// Pure simulation & input logic for kaaro (shared by page and unit tests).

// Square grid directions: 0=N, 1=E, 2=S, 3=W
export const SQ_DX = [0, 1, 0, -1];
export const SQ_DY = [-1, 0, 1, 0];

// Hex grid (odd-r offset coordinates), 6 directions clockwise from E:
// 0=E, 1=SE, 2=SW, 3=W, 4=NW, 5=NE
const HEX_EVEN_DX = [1, 0, -1, -1, -1, 0];
const HEX_EVEN_DY = [0, 1, 1, 0, -1, -1];
const HEX_ODD_DX  = [1, 1, 0, -1, 0, 1];
const HEX_ODD_DY  = [0, 1, 1, 0, -1, -1];

export function stepSquareAnt(grid, w, h, ant) {
  const idx = ant.y * w + ant.x;
  const on = grid[idx] & 1;
  ant.dir = (ant.dir + (on ? 3 : 1)) & 3;
  grid[idx] = on ^ 1;
  const prevX = ant.x;
  const prevY = ant.y;
  ant.x = (ant.x + SQ_DX[ant.dir] + w) % w;
  ant.y = (ant.y + SQ_DY[ant.dir] + h) % h;
  return { prevX, prevY, flippedTo: grid[idx] };
}

/**
 * Hexagonal Langton's ant (odd-r offset grid, 2-state mirror-symmetric rule).
 * On state 0: turn +1 (60° CW), flip to 1.
 * On state 1: turn -1 (60° CCW), flip to 0.
 * Inspired by karx/hex-automaton-explore.
 */
export function stepHexAnt(grid, w, h, ant) {
  const idx = ant.y * w + ant.x;
  const on = grid[idx] & 1;
  ant.dir = (ant.dir + (on ? 5 : 1)) % 6;
  grid[idx] = on ^ 1;
  const prevX = ant.x;
  const prevY = ant.y;
  const odd = ant.y & 1;
  const dx = odd ? HEX_ODD_DX[ant.dir] : HEX_EVEN_DX[ant.dir];
  const dy = odd ? HEX_ODD_DY[ant.dir] : HEX_EVEN_DY[ant.dir];
  ant.x = (ant.x + dx + w) % w;
  ant.y = (ant.y + dy + h) % h;
  return { prevX, prevY, flippedTo: grid[idx] };
}

export function createAntState(w, h, mode = 'square') {
  const cx = w >> 1;
  const cy = h >> 1;
  return {
    w,
    h,
    mode: mode === 'hex' ? 'hex' : 'square',
    grid: new Uint8Array(w * h),
    ants: [{ x: cx, y: cy, dir: 0 }],
    steps: 0,
  };
}

export function spawnAnt(state, x, y, maxAnts = 24) {
  const cx = ((Math.floor(x) % state.w) + state.w) % state.w;
  const cy = ((Math.floor(y) % state.h) + state.h) % state.h;
  const dirs = state.mode === 'hex' ? 6 : 4;
  const ant = { x: cx, y: cy, dir: state.ants.length % dirs };
  if (state.ants.length >= maxAnts) state.ants.shift();
  state.ants.push(ant);
  return ant;
}

export function nudgeAnt(ant, key, w, h, mode = 'square') {
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (mode === 'hex') {
    const map = { ArrowRight: 0, d: 0, ArrowDown: 1, s: 1, ArrowLeft: 3, a: 3, ArrowUp: 4, w: 4 };
    if (!(k in map)) return false;
    ant.dir = map[k];
    const odd = ant.y & 1;
    const dx = odd ? HEX_ODD_DX[ant.dir] : HEX_EVEN_DX[ant.dir];
    const dy = odd ? HEX_ODD_DY[ant.dir] : HEX_EVEN_DY[ant.dir];
    ant.x = (ant.x + dx + w) % w;
    ant.y = (ant.y + dy + h) % h;
    return true;
  }
  const map = { ArrowUp: 0, w: 0, ArrowRight: 1, d: 1, ArrowDown: 2, s: 2, ArrowLeft: 3, a: 3 };
  if (!(k in map)) return false;
  ant.dir = map[k];
  ant.x = (ant.x + SQ_DX[ant.dir] + w) % w;
  ant.y = (ant.y + SQ_DY[ant.dir] + h) % h;
  return true;
}

// ── Secret cartridge code detector ───────────────────────────────────
const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
const WORD_HEX = ['h', 'e', 'x'];
const WORD_ANT = ['a', 'n', 't'];

function endsWithSeq(buf, seq) {
  if (buf.length < seq.length) return false;
  const off = buf.length - seq.length;
  for (let i = 0; i < seq.length; i++) if (buf[off + i] !== seq[i]) return false;
  return true;
}

export function createSecretDetector() {
  const buf = [];
  return function push(key) {
    if (!key || typeof key !== 'string') return null;
    const norm = key.toLowerCase();
    if (norm === 'shift' || norm === 'control' || norm === 'alt' || norm === 'meta') return null;
    buf.push(norm);
    if (buf.length > 16) buf.shift();
    if (endsWithSeq(buf, KONAMI)) { buf.length = 0; return 'crt-test'; }
    if (endsWithSeq(buf, WORD_HEX)) { buf.length = 0; return 'swarm-hex'; }
    if (endsWithSeq(buf, WORD_ANT)) { buf.length = 0; return 'swarm-ant'; }
    return null;
  };
}

// ── Gamepad input mapper (pure, testable) ────────────────────────────
export const GAMEPAD_DEADZONE = 0.45;
export const GAMEPAD_REPEAT_INITIAL_MS = 320;
export const GAMEPAD_REPEAT_MS = 150;

export function readGamepadDir(gp) {
  const b = gp && gp.buttons ? gp.buttons : [];
  const ax = gp && gp.axes ? gp.axes : [];
  const pressed = (i) => !!(b[i] && (typeof b[i] === 'object' ? b[i].pressed : b[i] > 0.5));
  if (pressed(12) || (ax[1] || 0) < -GAMEPAD_DEADZONE) return 'u';
  if (pressed(13) || (ax[1] || 0) > GAMEPAD_DEADZONE) return 'd';
  if (pressed(14) || (ax[0] || 0) < -GAMEPAD_DEADZONE) return 'l';
  if (pressed(15) || (ax[0] || 0) > GAMEPAD_DEADZONE) return 'r';
  return null;
}

export function createGamepadMapper() {
  let prevDir = null;
  let dirSince = 0;
  let lastRepeat = 0;
  let prevA = false;
  let prevB = false;
  let prevStart = false;

  return function poll(gp, now = 0) {
    const actions = [];
    if (!gp) {
      prevDir = null; prevA = false; prevB = false; prevStart = false;
      return actions;
    }
    const b = gp.buttons || [];
    const pressed = (i) => !!(b[i] && (typeof b[i] === 'object' ? b[i].pressed : b[i] > 0.5));
    const dir = readGamepadDir(gp);
    if (dir && dir !== prevDir) {
      actions.push(dir);
      dirSince = now;
      lastRepeat = now;
    } else if (dir && dir === prevDir) {
      if (now - dirSince >= GAMEPAD_REPEAT_INITIAL_MS && now - lastRepeat >= GAMEPAD_REPEAT_MS) {
        actions.push(dir);
        lastRepeat = now;
      }
    }
    prevDir = dir;

    const a = pressed(0);
    const back = pressed(1);
    const start = pressed(9);
    if (a && !prevA) actions.push('confirm');
    if (back && !prevB) actions.push('back');
    if (start && !prevStart) actions.push('start');
    prevA = a; prevB = back; prevStart = start;
    return actions;
  };
}
