// WebGPU "phosphor" Langton's ant: WGSL compute + render pipeline.
// Falls back cleanly to Canvas 2D whenever WebGPU or an adapter is unavailable.

const MAX_ANTS = 64;

const COMPUTE_WGSL = /* wgsl */ `
struct Params {
  w: u32,
  h: u32,
  antCount: u32,
  mode: u32, // 0 = square, 1 = hex
  substeps: u32,
  decay: f32,
  pad0: u32,
  pad1: u32,
};

struct Ant {
  x: u32,
  y: u32,
  dir: u32,
  alive: u32,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> grid: array<u32>;
@group(0) @binding(2) var<storage, read_write> phosphor: array<f32>;
@group(0) @binding(3) var<storage, read_write> ants: array<Ant>;

@compute @workgroup_size(64)
fn decayPass(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  let total = params.w * params.h;
  if (idx >= total) { return; }
  let on = grid[idx] & 1u;
  let target = select(0.0, 0.24, on == 1u);
  let p = phosphor[idx];
  phosphor[idx] = target + (p - target) * params.decay;
}

fn stepSquare(a: ptr<function, Ant>) {
  let idx = (*a).y * params.w + (*a).x;
  let on = grid[idx] & 1u;
  let d = ((*a).dir + select(1u, 3u, on == 1u)) & 3u;
  (*a).dir = d;
  let nextVal = on ^ 1u;
  grid[idx] = nextVal;
  phosphor[idx] = select(0.42, 1.0, nextVal == 1u);
  var dx: i32 = 0;
  var dy: i32 = 0;
  if (d == 0u) { dy = -1; }
  else if (d == 1u) { dx = 1; }
  else if (d == 2u) { dy = 1; }
  else { dx = -1; }
  let w = i32(params.w);
  let h = i32(params.h);
  (*a).x = u32((i32((*a).x) + dx + w) % w);
  (*a).y = u32((i32((*a).y) + dy + h) % h);
}

fn stepHex(a: ptr<function, Ant>) {
  let idx = (*a).y * params.w + (*a).x;
  let on = grid[idx] & 1u;
  let d = ((*a).dir + select(1u, 5u, on == 1u)) % 6u;
  (*a).dir = d;
  let nextVal = on ^ 1u;
  grid[idx] = nextVal;
  phosphor[idx] = select(0.42, 1.0, nextVal == 1u);
  let odd = ((*a).y & 1u) == 1u;
  var dx: i32 = 0;
  var dy: i32 = 0;
  if (d == 0u) { dx = 1; dy = 0; }
  else if (d == 1u) { dx = select(0, 1, odd); dy = 1; }
  else if (d == 2u) { dx = select(-1, 0, odd); dy = 1; }
  else if (d == 3u) { dx = -1; dy = 0; }
  else if (d == 4u) { dx = select(-1, 0, odd); dy = -1; }
  else { dx = select(0, 1, odd); dy = -1; }
  let w = i32(params.w);
  let h = i32(params.h);
  (*a).x = u32((i32((*a).x) + dx + w) % w);
  (*a).y = u32((i32((*a).y) + dy + h) % h);
}

@compute @workgroup_size(1)
fn stepPass() {
  let count = min(params.antCount, 64u);
  for (var s: u32 = 0u; s < params.substeps; s = s + 1u) {
    for (var i: u32 = 0u; i < count; i = i + 1u) {
      var a = ants[i];
      if (a.alive == 0u) { continue; }
      if (params.mode == 1u) { stepHex(&a); } else { stepSquare(&a); }
      ants[i] = a;
    }
  }
}
`;

const RENDER_WGSL = /* wgsl */ `
struct Params {
  w: u32,
  h: u32,
  antCount: u32,
  mode: u32,
  substeps: u32,
  decay: f32,
  pad0: u32,
  pad1: u32,
};

struct Ant {
  x: u32,
  y: u32,
  dir: u32,
  alive: u32,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> grid: array<u32>;
@group(0) @binding(2) var<storage, read> phosphor: array<f32>;
@group(0) @binding(3) var<storage, read> ants: array<Ant>;

struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vsMain(@builtin(vertex_index) vid: u32) -> VOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -3.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 3.0,  1.0)
  );
  var out: VOut;
  let xy = p[vid];
  out.pos = vec4<f32>(xy, 0.0, 1.0);
  out.uv = vec2<f32>(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
  return out;
}

@fragment
fn fsMain(in: VOut) -> @location(0) vec4<f32> {
  let fw = f32(params.w);
  let fh = f32(params.h);
  let gy = clamp(u32(in.uv.y * fh), 0u, params.h - 1u);
  let stagger = select(0.0, 0.5, params.mode == 1u && (gy & 1u) == 1u);
  let fx = in.uv.x * fw - stagger;
  let gx = u32((i32(floor(fx)) + i32(params.w)) % i32(params.w));
  let cellFrac = vec2<f32>(fract(fx), fract(in.uv.y * fh));

  let idx = gy * params.w + gx;
  let p = phosphor[idx];

  // Subtle neighbor glow for authentic CRT phosphor bloom
  let lx = (gx + params.w - 1u) % params.w;
  let rx = (gx + 1u) % params.w;
  let uy = (gy + params.h - 1u) % params.h;
  let dy = (gy + 1u) % params.h;
  let halo = 0.25 * (
    phosphor[gy * params.w + lx] +
    phosphor[gy * params.w + rx] +
    phosphor[uy * params.w + gx] +
    phosphor[dy * params.w + gx]
  );

  // Crisp cell interior (square or rounded hex dot)
  let dCenter = length(cellFrac - vec2<f32>(0.5, 0.5));
  let mask = select(
    select(0.0, 1.0, cellFrac.x < 0.84 && cellFrac.y < 0.84),
    smoothstep(0.49, 0.34, dCenter),
    params.mode == 1u
  );

  // kaaroDesign Register A palette: warm amber (#ffaa00) + hot orange (#ff6600)
  let hot = vec3<f32>(1.0, 0.58, 0.08);
  let steady = vec3<f32>(1.0, 0.67, 0.0);
  var col = mix(steady, hot, clamp(p * 1.15, 0.0, 1.0)) * (p * 0.72 * mask + halo * 0.14);

  // Draw active ant heads in phosphor green (#00ff88)
  let count = min(params.antCount, 64u);
  for (var i: u32 = 0u; i < count; i = i + 1u) {
    let a = ants[i];
    if (a.alive != 0u && a.x == gx && a.y == gy) {
      col = mix(col, vec3<f32>(0.0, 1.0, 0.53), 0.92);
      break;
    }
  }

  return vec4<f32>(col, 1.0);
}
`;

function hasSoftwareRendererOnly() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(r);
  } catch {
    return false;
  }
}

export async function createWebGpuAnt(canvas, { onLost } = {}) {
  if (typeof navigator === 'undefined' || !navigator.gpu) return null;
  if (hasSoftwareRendererOnly()) return null;
  let adapter = null;
  try {
    adapter = await navigator.gpu.requestAdapter({ powerPreference: 'low-power' });
  } catch {
    return null;
  }
  if (!adapter) return null;

  let device = null;
  try {
    device = await adapter.requestDevice();
  } catch {
    return null;
  }

  const ctx = canvas.getContext('webgpu');
  if (!ctx) return null;

  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });

  let lost = false;
  device.lost.then(() => {
    lost = true;
    if (onLost) onLost();
  });

  const computeModule = device.createShaderModule({ code: COMPUTE_WGSL });
  const renderModule = device.createShaderModule({ code: RENDER_WGSL });

  const decayPipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: computeModule, entryPoint: 'decayPass' },
  });
  const stepPipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: computeModule, entryPoint: 'stepPass' },
  });
  const renderPipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: renderModule, entryPoint: 'vsMain' },
    fragment: { module: renderModule, entryPoint: 'fsMain', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  });

  const paramsBuf = device.createBuffer({
    size: 32,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const antsBuf = device.createBuffer({
    size: MAX_ANTS * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });

  let w = 1, h = 1, mode = 'square', steps = 0;
  let ants = [];
  let gridBuf = null, phosphorBuf = null;
  let computeBind = null, renderBind = null;

  function alloc(newW, newH) {
    w = Math.max(8, newW);
    h = Math.max(8, newH);
    const total = w * h;
    if (gridBuf) gridBuf.destroy();
    if (phosphorBuf) phosphorBuf.destroy();
    gridBuf = device.createBuffer({ size: total * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    phosphorBuf = device.createBuffer({ size: total * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    computeBind = device.createBindGroup({
      layout: decayPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: paramsBuf } },
        { binding: 1, resource: { buffer: gridBuf } },
        { binding: 2, resource: { buffer: phosphorBuf } },
        { binding: 3, resource: { buffer: antsBuf } },
      ],
    });
    renderBind = device.createBindGroup({
      layout: renderPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: paramsBuf } },
        { binding: 1, resource: { buffer: gridBuf } },
        { binding: 2, resource: { buffer: phosphorBuf } },
        { binding: 3, resource: { buffer: antsBuf } },
      ],
    });
  }

  function uploadAnts() {
    const data = new Uint32Array(MAX_ANTS * 4);
    for (let i = 0; i < Math.min(ants.length, MAX_ANTS); i++) {
      const a = ants[i];
      data[i * 4 + 0] = a.x;
      data[i * 4 + 1] = a.y;
      data[i * 4 + 2] = a.dir;
      data[i * 4 + 3] = 1;
    }
    device.queue.writeBuffer(antsBuf, 0, data);
  }

  function writeParams(substeps, decay = 0.94) {
    const buf = new ArrayBuffer(32);
    const u32 = new Uint32Array(buf);
    const f32 = new Float32Array(buf);
    u32[0] = w;
    u32[1] = h;
    u32[2] = ants.length;
    u32[3] = mode === 'hex' ? 1 : 0;
    u32[4] = substeps;
    f32[5] = decay;
    device.queue.writeBuffer(paramsBuf, 0, buf);
  }

  function reset(newW, newH, nextMode = mode) {
    if (lost) return;
    mode = nextMode;
    alloc(newW, newH);
    ants = [{ x: w >> 1, y: h >> 1, dir: 0 }];
    steps = 0;
    uploadAnts();
    writeParams(0, 0.94);
  }

  function spawnAt(cx, cy) {
    if (lost) return ants.length;
    const x = ((Math.floor(cx) % w) + w) % w;
    const y = ((Math.floor(cy) % h) + h) % h;
    const dirs = mode === 'hex' ? 6 : 4;
    if (ants.length >= MAX_ANTS) ants.shift();
    ants.push({ x, y, dir: ants.length % dirs });
    uploadAnts();
    return ants.length;
  }

  function burst(count = 12) {
    const dirs = mode === 'hex' ? 6 : 4;
    const rad = Math.max(4, Math.min(w, h) >> 3);
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count;
      const x = Math.floor((w >> 1) + Math.cos(ang) * rad);
      const y = Math.floor((h >> 1) + Math.sin(ang) * rad);
      if (ants.length >= MAX_ANTS) ants.shift();
      ants.push({ x: (x + w) % w, y: (y + h) % h, dir: i % dirs });
    }
    uploadAnts();
    return ants.length;
  }

  function nudge(dirIdx) {
    if (lost || !ants.length) return;
    const a = ants[ants.length - 1];
    a.dir = dirIdx % (mode === 'hex' ? 6 : 4);
    uploadAnts();
  }

  function renderFrame(substeps = 8) {
    if (lost || !computeBind || !renderBind) return;
    writeParams(substeps, 0.93);
    const enc = device.createCommandEncoder();

    const cp = enc.beginComputePass();
    cp.setBindGroup(0, computeBind);
    cp.setPipeline(decayPipeline);
    cp.dispatchWorkgroups(Math.ceil((w * h) / 64));
    if (substeps > 0) {
      cp.setPipeline(stepPipeline);
      cp.dispatchWorkgroups(1);
    }
    cp.end();

    const rp = enc.beginRenderPass({
      colorAttachments: [{
        view: ctx.getCurrentTexture().createView(),
        loadOp: 'clear',
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        storeOp: 'store',
      }],
    });
    rp.setPipeline(renderPipeline);
    rp.setBindGroup(0, renderBind);
    rp.draw(3);
    rp.end();

    device.queue.submit([enc.finish()]);
    steps += substeps * ants.length;
  }

  return {
    backend: 'webgpu',
    maxAnts: MAX_ANTS,
    reset,
    spawnAt,
    burst,
    nudge,
    renderFrame,
    getStats: () => ({ steps, ants: ants.length, mode, w, h }),
    destroy() {
      if (gridBuf) gridBuf.destroy();
      if (phosphorBuf) phosphorBuf.destroy();
      paramsBuf.destroy();
      antsBuf.destroy();
    },
  };
}
