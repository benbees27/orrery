import { PRESETS, loadPreset, advance, accelerate, energy, angularMomentum, centreOfMass, radiusOf, createSim } from './src/nbody.js';

const $ = (id) => document.getElementById(id);
const canvas = $('sky'), ctx = canvas.getContext('2d');
const COLORS = ['#8fb8de', '#d98c6a', '#9bc49a', '#c7a0d9', '#e6d48a', '#7fc7c0', '#e3a0a8'];
const TRAIL = 500;

let key = PRESETS[location.hash.slice(1)] ? location.hash.slice(1) : 'eight';
let preset, sim, zoom = 1, playing = true, base = { e: 0, l: 0 }, colorIndex = 0, maxMass = 1, minMass = 1;
const trails = new Map(); // body -> [x, y, x, y, ...] relative to the centre of mass

for (const [k, p] of Object.entries(PRESETS)) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = p.name; b.dataset.key = k;
  b.onclick = () => load(k);
  $('presets').append(b);
}

function rebase() { base = { e: energy(sim), l: angularMomentum(sim) }; }
function colour(b) {
  // star-coloured only when it outweighs the light bodies by far, so equal masses get their own colours
  if (!b.color) b.color = b.m >= 0.3 * maxMass && maxMass >= 20 * minMass ? '#f2c26b' : COLORS[colorIndex++ % COLORS.length];
  return b.color;
}
function load(k) {
  key = k; preset = PRESETS[k]; sim = loadPreset(k); zoom = 1; colorIndex = 0;
  maxMass = Math.max(...sim.bodies.map((b) => b.m));
  minMass = sim.bodies.length > 1 ? Math.min(...sim.bodies.map((b) => b.m)) : 0;
  sim.bodies.forEach(colour);
  trails.clear();
  rebase();
  $('merge').checked = sim.merge;
  history.replaceState(null, '', `#${k}`);
  for (const b of $('presets').children) b.setAttribute('aria-pressed', String(b.dataset.key === k));
  $('about-name').textContent = preset.name;
  $('about-text').textContent = preset.about;
}

// ---------- view ----------
let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
}
new ResizeObserver(resize).observe(canvas);
const scale = () => Math.min(W, H) / 2 / (preset.view * zoom);
const toScreen = (x, y, c) => [W / 2 + (x - c.x) * scale(), H / 2 - (y - c.y) * scale()];
const toWorld = (sx, sy, c) => ({ x: c.x + (sx - W / 2) / scale(), y: c.y - (sy - H / 2) / scale() });
const drawRadius = (b) => Math.max(radiusOf(sim, b) * scale(), 2 + 9.6 * Math.cbrt(b.m / maxMass));

// ---------- throwing ----------
let drag = null; // {start: world, end: world, path: [...]}
function thrownBody() {
  const m = +$('mass').value * maxMass;
  return { m, x: drag.start.x, y: drag.start.y, vx: (drag.end.x - drag.start.x) * preset.throw, vy: (drag.end.y - drag.start.y) * preset.throw, name: '' };
}
function predict() {
  // run a copy of the system forward with the new body in it
  const copy = createSim({ bodies: [...sim.bodies.map((b) => ({ ...b })), thrownBody()], radius: sim.radius, merge: false });
  const path = [], span = preset.rate * 3, n = 240, probe = copy.bodies.at(-1);
  for (let i = 0; i < n; i++) {
    advance(copy, span / n, { maxDt: preset.maxDt * 4, eta: 0.05, maxSteps: 400 });
    const c = centreOfMass(sim); // drawn in today's frame
    path.push(probe.x - (centreOfMass(copy).x - c.x), probe.y - (centreOfMass(copy).y - c.y));
  }
  drag.path = path;
}
const pointer = (e) => { const r = canvas.getBoundingClientRect(); return toWorld(e.clientX - r.left, e.clientY - r.top, centreOfMass(sim)); };
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  const p = pointer(e);
  drag = { start: p, end: p, path: [] };
});
canvas.addEventListener('pointermove', (e) => { if (drag) { drag.end = pointer(e); predict(); } });
canvas.addEventListener('pointerup', () => {
  if (!drag) return;
  const b = thrownBody();
  b.name = '';
  sim.bodies.push({ ...b, ax: 0, ay: 0 });
  colour(sim.bodies.at(-1));
  accelerate(sim);
  rebase();
  drag = null;
});
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.min(50, Math.max(0.05, zoom * Math.exp(e.deltaY * 0.0012))); }, { passive: false });

// ---------- controls ----------
const speeds = { '-2': 0.25, '-1': 0.5, 0: 1, 1: 2, 2: 4, 3: 8 };
function setPlaying(p) { playing = p; $('play').textContent = p ? 'Pause' : 'Play'; $('play').setAttribute('aria-label', p ? 'Pause' : 'Play'); }
$('play').onclick = () => setPlaying(!playing);
$('reset').onclick = () => load(key);
$('speed').oninput = () => { $('speed-out').textContent = `${speeds[$('speed').value]}×`; };
$('merge').onchange = () => { sim.merge = $('merge').checked; };
addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, button') && e.key !== ' ') return;
  if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
  else if (e.key === 'r' || e.key === 'R') load(key);
  else if (e.key === 't' || e.key === 'T') $('trails').checked = !$('trails').checked;
});

// ---------- loop ----------
const fmtDrift = (d) => (Math.abs(d) < 1e-15 ? '0' : `${d > 0 ? '+' : '−'}${Math.abs(d).toExponential(1)}`);
let last = performance.now();
function frame(now) {
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (playing && !drag) {
    const r = advance(sim, real * preset.rate * speeds[$('speed').value], { maxDt: preset.maxDt, eta: preset.eta ?? 0.02, maxSteps: 6000 });
    if (r.merged.length) { maxMass = Math.max(maxMass, ...sim.bodies.map((b) => b.m)); rebase(); }
    const c = centreOfMass(sim);
    for (const b of sim.bodies) {
      let t = trails.get(b);
      if (!t) trails.set(b, (t = []));
      t.push(b.x - c.x, b.y - c.y);
      if (t.length > TRAIL * 2) t.splice(0, t.length - TRAIL * 2);
    }
    for (const b of trails.keys()) if (!sim.bodies.includes(b)) trails.delete(b);
  }
  draw();
  requestAnimationFrame(frame);
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const c = centreOfMass(sim), origin = { x: 0, y: 0 };

  if ($('trails').checked) {
    for (const [b, t] of trails) {
      const n = t.length / 2;
      ctx.strokeStyle = b.color; ctx.lineWidth = 1.25;
      // fade the tail in four bands
      for (let band = 0; band < 4; band++) {
        const from = Math.floor((n * band) / 4), to = Math.min(n - 1, Math.floor((n * (band + 1)) / 4));
        if (to <= from) continue;
        ctx.globalAlpha = 0.12 + 0.16 * band;
        ctx.beginPath();
        for (let i = from; i <= to; i++) { const [x, y] = toScreen(t[2 * i], t[2 * i + 1], origin); i === from ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  const names = $('names').checked;
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  for (const b of sim.bodies) {
    const [x, y] = toScreen(b.x, b.y, c), r = drawRadius(b);
    if (x < -50 || y < -50 || x > W + 50 || y > H + 50) continue;
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    if (names && b.name && b.m >= 1e-4 * maxMass) { ctx.fillStyle = 'rgba(236, 228, 210, 0.7)'; ctx.fillText(b.name, x + r + 5, y - r - 2); }
  }

  if (drag) {
    const [sx, sy] = toScreen(drag.start.x, drag.start.y, c), [ex, ey] = toScreen(drag.end.x, drag.end.y, c);
    ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(201, 164, 92, 0.8)';
    ctx.beginPath();
    drag.path.forEach((v, i) => { if (i % 2) return; const [x, y] = toScreen(drag.path[i], drag.path[i + 1], c); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#c9a45c'; ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
  }

  $('r-time').textContent = sim.t.toFixed(2);
  $('r-bodies').textContent = sim.bodies.length;
  $('r-energy').textContent = fmtDrift((energy(sim) - base.e) / Math.abs(base.e || 1));
  $('r-ang').textContent = fmtDrift((angularMomentum(sim) - base.l) / Math.abs(base.l || 1));
}

load(key);
resize();
requestAnimationFrame(frame);
