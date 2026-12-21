import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAntState,
  stepSquareAnt,
  stepHexAnt,
  spawnAnt,
  nudgeAnt,
  createSecretDetector,
  readGamepadDir,
  createGamepadMapper,
  GAMEPAD_REPEAT_INITIAL_MS,
  GAMEPAD_REPEAT_MS,
} from '../js/ant-core.js';
import { sketchKindFor } from '../js/preview-sketches.js';

test('stepSquareAnt: turns right on 0, left on 1, flips cell and wraps toroidally', () => {
  const st = createAntState(5, 5, 'square');
  const ant = st.ants[0];
  assert.deepEqual(ant, { x: 2, y: 2, dir: 0 });

  // Cell (2,2) is 0 -> turn CW to dir=1 (E), flip to 1, move to (3,2)
  const r1 = stepSquareAnt(st.grid, 5, 5, ant);
  assert.equal(r1.flippedTo, 1);
  assert.equal(st.grid[2 * 5 + 2], 1);
  assert.deepEqual(ant, { x: 3, y: 2, dir: 1 });

  // Set (3,2) to 1 -> turn CCW to dir=0 (N), flip to 0, move to (3,1)
  st.grid[2 * 5 + 3] = 1;
  const r2 = stepSquareAnt(st.grid, 5, 5, ant);
  assert.equal(r2.flippedTo, 0);
  assert.deepEqual(ant, { x: 3, y: 1, dir: 0 });

  // Wrap around top edge
  ant.y = 0; ant.dir = 3; st.grid[0 * 5 + ant.x] = 0; // dir 3 + 1 -> 0 (N) -> y wraps to 4
  stepSquareAnt(st.grid, 5, 5, ant);
  assert.equal(ant.y, 4);
});

test('stepHexAnt: 6-direction odd-r offset transitions stay in bounds and flip cells', () => {
  const st = createAntState(16, 16, 'hex');
  const ant = st.ants[0];
  for (let i = 0; i < 1000; i++) {
    stepHexAnt(st.grid, st.w, st.h, ant);
    assert.ok(ant.x >= 0 && ant.x < st.w, 'x in bounds');
    assert.ok(ant.y >= 0 && ant.y < st.h, 'y in bounds');
    assert.ok(ant.dir >= 0 && ant.dir < 6, 'dir in 0..5');
  }
  const lit = st.grid.reduce((a, b) => a + b, 0);
  assert.ok(lit > 0, 'hex ant flips cells');
});

test('spawnAnt respects cap and wraps coordinates; nudgeAnt steers in square & hex', () => {
  const st = createAntState(10, 10, 'square');
  for (let i = 0; i < 10; i++) spawnAnt(st, -3 + i, 12 + i, 4);
  assert.equal(st.ants.length, 4);
  for (const a of st.ants) {
    assert.ok(a.x >= 0 && a.x < 10 && a.y >= 0 && a.y < 10);
  }
  const a = { x: 5, y: 5, dir: 0 };
  assert.equal(nudgeAnt(a, 'ArrowRight', 10, 10, 'square'), true);
  assert.deepEqual(a, { x: 6, y: 5, dir: 1 });
  assert.equal(nudgeAnt(a, 'x', 10, 10, 'square'), false);

  const h = { x: 5, y: 5, dir: 0 };
  assert.equal(nudgeAnt(h, 'w', 10, 10, 'hex'), true);
  assert.equal(h.dir, 4);
});

test('createSecretDetector recognizes Konami code, HEX, and ANT', () => {
  const push = createSecretDetector();
  const konami = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let hit = null;
  for (const k of konami) hit = push(k);
  assert.equal(hit, 'crt-test');

  assert.equal(push('Shift'), null);
  assert.equal(push('H'), null);
  assert.equal(push('e'), null);
  assert.equal(push('X'), 'swarm-hex');

  assert.equal(push('a'), null);
  assert.equal(push('n'), null);
  assert.equal(push('t'), 'swarm-ant');
});

test('readGamepadDir & createGamepadMapper handle deadzone, edge detection, and repeat throttle', () => {
  const pad = (opts = {}) => ({
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: !!(opts.btns && opts.btns.includes(i)) })),
    axes: opts.axes || [0, 0],
  });

  assert.equal(readGamepadDir(pad({ axes: [0.2, -0.2] })), null);
  assert.equal(readGamepadDir(pad({ axes: [0.8, 0] })), 'r');
  assert.equal(readGamepadDir(pad({ btns: [12] })), 'u');

  const poll = createGamepadMapper();
  // Initial press fires immediately
  assert.deepEqual(poll(pad({ btns: [15, 0] }), 100), ['r', 'confirm']);
  // Holding before initial delay fires nothing (and A does not repeat)
  assert.deepEqual(poll(pad({ btns: [15, 0] }), 100 + GAMEPAD_REPEAT_INITIAL_MS - 10), []);
  // After initial delay, direction repeats
  assert.deepEqual(poll(pad({ btns: [15, 0] }), 100 + GAMEPAD_REPEAT_INITIAL_MS + 10), ['r']);
  // Before repeat interval, nothing
  assert.deepEqual(poll(pad({ btns: [15] }), 100 + GAMEPAD_REPEAT_INITIAL_MS + 10 + GAMEPAD_REPEAT_MS - 10), []);
  // After repeat interval, fires again
  assert.deepEqual(poll(pad({ btns: [15] }), 100 + GAMEPAD_REPEAT_INITIAL_MS + 10 + GAMEPAD_REPEAT_MS + 10), ['r']);
  // B button triggers back once
  assert.deepEqual(poll(pad({ btns: [1] }), 1000), ['back']);
  assert.deepEqual(poll(pad({ btns: [1] }), 1050), []);
});

test('sketchKindFor maps all six featured cartridges to bespoke sketches', () => {
  assert.equal(sketchKindFor('art-of-intent'), 'intent');
  assert.equal(sketchKindFor('kaaroViewer'), 'graph');
  assert.equal(sketchKindFor('hex-automaton-explore'), 'hex');
  assert.equal(sketchKindFor('agentTaunts'), 'taunts');
  assert.equal(sketchKindFor('kaaroSessions'), 'sessions');
  assert.equal(sketchKindFor('CREAM (digitalIcon)'), 'cream');
  assert.equal(sketchKindFor('something-else'), 'wave');
});
