import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, step, advance, energy, angularMomentum, momentum, centreOfMass, loadPreset, PRESETS, FIGURE_EIGHT_PERIOD, mergeTouching } from '../src/nbody.js';

const run = (sim, dt, n) => { for (let i = 0; i < n; i++) step(sim, dt); };
const rel = (a, b) => Math.abs((a - b) / b);
const snapshot = (sim) => sim.bodies.map((b) => [b.x, b.y, b.vx, b.vy]);
const maxDiff = (a, b) => Math.max(...a.flat().map((v, i) => Math.abs(v - b.flat()[i])));

test('figure eight comes back to where it started after one period', () => {
  const sim = loadPreset('eight');
  const start = snapshot(sim);
  const n = 20000;
  run(sim, FIGURE_EIGHT_PERIOD / n, n);
  const d = maxDiff(snapshot(sim), start);
  console.log(`figure eight: back to within ${d.toExponential(1)} after one period`);
  assert.ok(d < 1e-4, `off by ${d}`);
});

test('energy stays bounded and angular momentum stays put over many orbits', () => {
  const sim = loadPreset('eight');
  const e0 = energy(sim), l0 = angularMomentum(sim), dt = 0.001;
  let worst = 0;
  for (let k = 0; k < 50; k++) { run(sim, dt, 1000); worst = Math.max(worst, rel(energy(sim), e0)); }
  assert.ok(worst < 1e-6, `energy error ${worst}`);
  assert.ok(Math.abs(angularMomentum(sim) - l0) < 1e-12, `angular momentum moved ${angularMomentum(sim) - l0}`);
  const [px, py] = momentum(sim);
  assert.ok(Math.hypot(px, py) < 1e-12);
  console.log(`figure eight over 8 periods: worst energy error ${worst.toExponential(1)}`);
});

test('a Kepler ellipse has the period Kepler\'s third law gives', () => {
  // a = 1, e = 0.6: start at perihelion r = a(1 - e) with speed sqrt(GM(1 + e)/(a(1 - e)))
  const M = 1, a = 1, e = 0.6;
  const sim = createSim({ bodies: [{ m: M, x: 0, y: 0 }, { m: 1e-9, x: a * (1 - e), y: 0, vx: 0, vy: Math.sqrt(M * (1 + e) / (a * (1 - e))) }], merge: false });
  const T = 2 * Math.PI * Math.sqrt(a ** 3 / (M + 1e-9)), n = 100000;
  const e0 = energy(sim);
  run(sim, T / n, n);
  const p = sim.bodies[1];
  assert.ok(Math.hypot(p.x - a * (1 - e), p.y) < 1e-3, `ended at ${p.x}, ${p.y}`);
  assert.ok(rel(energy(sim), e0) < 1e-6);
});

test('fixed-step Verlet runs backwards exactly', () => {
  const sim = loadPreset('pythagorean');
  const start = snapshot(sim);
  run(sim, 1e-4, 3000);
  for (const b of sim.bodies) { b.vx = -b.vx; b.vy = -b.vy; }
  run(sim, 1e-4, 3000);
  for (const b of sim.bodies) { b.vx = -b.vx; b.vy = -b.vy; }
  assert.ok(maxDiff(snapshot(sim), start) < 1e-10);
});

test('merging keeps mass, momentum and the centre of mass', () => {
  const sim = createSim({ bodies: [{ m: 2, x: 0, y: 0, vx: 1, vy: 0 }, { m: 1, x: 0.01, y: 0, vx: -1, vy: 3 }, { m: 5, x: 10, y: 0 }], radius: 0.1 });
  const c0 = centreOfMass(sim), p0 = momentum(sim);
  const merged = mergeTouching(sim);
  assert.equal(merged.length, 1);
  assert.equal(sim.bodies.length, 2);
  const c1 = centreOfMass(sim), p1 = momentum(sim);
  assert.equal(c1.m, c0.m);
  assert.ok(Math.abs(c1.x - c0.x) < 1e-12 && Math.abs(c1.y - c0.y) < 1e-12);
  assert.ok(Math.abs(p1[0] - p0[0]) < 1e-12 && Math.abs(p1[1] - p0[1]) < 1e-12);
});

test('adaptive advance lands on the time asked for and shortens steps in close passes', () => {
  const sim = loadPreset('pythagorean');
  const e0 = energy(sim);
  const r = advance(sim, 10, { maxDt: 0.001, eta: 0.01, maxSteps: 1e6 });
  assert.ok(r.done);
  assert.ok(Math.abs(sim.t - 10) < 1e-9);
  assert.ok(r.steps > 10000, `only ${r.steps} steps`); // close passes forced shorter steps
  assert.ok(rel(energy(sim), e0) < 1e-3, `energy error ${rel(energy(sim), e0)}`);
});

test('presets: still centre of mass, and Trojans stay near L4 and L5', () => {
  for (const key of Object.keys(PRESETS)) {
    const [px, py] = momentum(loadPreset(key));
    assert.ok(Math.hypot(px, py) < 1e-9, `${key} drifts`);
  }
  const sim = loadPreset('trojans');
  const angle = (b) => {
    const [sun, jup] = sim.bodies;
    const a1 = Math.atan2(jup.y - sun.y, jup.x - sun.x), a2 = Math.atan2(b.y - sun.y, b.x - sun.x);
    return ((a2 - a1) * 180 / Math.PI + 540) % 360 - 180;
  };
  const T = 2 * Math.PI * Math.sqrt(125 / 1001);
  const sides = sim.bodies.slice(2).map((b) => Math.sign(angle(b)));
  let closest = 180, exact = 0;
  for (let k = 0; k < 20; k++) {
    run(sim, 0.001, Math.round(T / 0.001));
    sim.bodies.slice(2).forEach((b, i) => {
      const a = angle(b);
      assert.equal(Math.sign(a), sides[i], `${b.name} crossed over to the other side of Jupiter`);
      closest = Math.min(closest, Math.abs(a));
      if (b.name === 'L4 1' || b.name === 'L5 5') exact = Math.max(exact, Math.abs(Math.abs(a) - 60));
    });
  }
  assert.equal(sim.bodies.length, 10);
  console.log(`trojans over 20 orbits: closest to Jupiter ${closest.toFixed(1)} degrees; the two placed exactly on L4 and L5 moved ${exact.toFixed(2)} degrees`);
  assert.ok(closest > 20, `a Trojan came within ${closest} degrees of Jupiter`);
  assert.ok(exact < 1, `L4/L5 not stable: moved ${exact} degrees`);
});
