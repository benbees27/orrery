// Newtonian gravity for a handful of bodies in a plane, with G = 1.
// Integration is velocity Verlet (kick, drift, kick): it is symplectic and time-reversible, so
// with a fixed step the energy error stays bounded instead of growing, and angular momentum is
// kept to rounding error, because every force is central.

export const G = 1;

export function createSim({ bodies, soft = 0, radius = 0.02, merge = true }) {
  const sim = { bodies: bodies.map((b) => ({ vx: 0, vy: 0, ...b, ax: 0, ay: 0 })), t: 0, soft, radius, merge };
  accelerate(sim);
  return sim;
}

export const radiusOf = (sim, b) => sim.radius * Math.cbrt(b.m);

export function accelerate(sim) {
  const bs = sim.bodies, e2 = sim.soft * sim.soft;
  for (const b of bs) { b.ax = 0; b.ay = 0; }
  for (let i = 0; i < bs.length; i++) {
    const a = bs[i];
    for (let j = i + 1; j < bs.length; j++) {
      const b = bs[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const r2 = dx * dx + dy * dy + e2;
      const inv = G / (r2 * Math.sqrt(r2));
      a.ax += dx * inv * b.m; a.ay += dy * inv * b.m;
      b.ax -= dx * inv * a.m; b.ay -= dy * inv * a.m;
    }
  }
}

// One velocity Verlet step. Accelerations from the end of the last step are reused.
export function step(sim, dt) {
  const h = dt / 2;
  for (const b of sim.bodies) { b.vx += b.ax * h; b.vy += b.ay * h; b.x += b.vx * dt; b.y += b.vy * dt; }
  accelerate(sim);
  for (const b of sim.bodies) { b.vx += b.ax * h; b.vy += b.ay * h; }
  sim.t += dt;
  return sim.merge ? mergeTouching(sim) : [];
}

// Bodies that touch become one, keeping mass, momentum and centre of mass (but not energy).
export function mergeTouching(sim) {
  const merged = [];
  let again = true;
  while (again) {
    again = false;
    const bs = sim.bodies;
    outer: for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j];
        if (Math.hypot(b.x - a.x, b.y - a.y) >= radiusOf(sim, a) + radiusOf(sim, b)) continue;
        const m = a.m + b.m, big = a.m >= b.m ? a : b;
        Object.assign(big, { x: (a.x * a.m + b.x * b.m) / m, y: (a.y * a.m + b.y * b.m) / m, vx: (a.vx * a.m + b.vx * b.m) / m, vy: (a.vy * a.m + b.vy * b.m) / m, m });
        bs.splice(big === a ? j : i, 1);
        merged.push(big);
        again = true;
        break outer;
      }
    }
  }
  if (merged.length) accelerate(sim);
  return merged;
}

// The shortest time scale among all pairs: how fast anything is changing right now.
export function pairTime(sim) {
  let best = Infinity;
  const bs = sim.bodies, e2 = sim.soft * sim.soft;
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const dx = bs[j].x - bs[i].x, dy = bs[j].y - bs[i].y, dvx = bs[j].vx - bs[i].vx, dvy = bs[j].vy - bs[i].vy;
    const r2 = dx * dx + dy * dy + e2, m = G * (bs[i].m + bs[j].m);
    // free-fall time, and the time to cross the gap at the current speed
    best = Math.min(best, Math.sqrt(r2 * Math.sqrt(r2) / m), Math.sqrt(r2 / (dvx * dvx + dvy * dvy + 1e-300)));
  }
  return best;
}

// Move the simulation forward by `span`, with steps no longer than maxDt and short enough for
// the closest pair (eta of its time scale). Returns any merges.
// shortcut: varying the step gives up exact symplecticity; fine for a sandbox, the tests use fixed steps.
export function advance(sim, span, { maxDt, eta = 0.02, maxSteps = 20000 }) {
  const end = sim.t + span, merged = [];
  let n = 0;
  while (sim.t < end - 1e-12 && n++ < maxSteps) {
    const dt = Math.min(maxDt, eta * pairTime(sim), end - sim.t);
    merged.push(...step(sim, dt));
  }
  return { merged, steps: n, done: sim.t >= end - 1e-12 };
}

// ---------- conserved quantities ----------
export function energy(sim) {
  const bs = sim.bodies, e2 = sim.soft * sim.soft;
  let k = 0, u = 0;
  for (let i = 0; i < bs.length; i++) {
    k += 0.5 * bs[i].m * (bs[i].vx ** 2 + bs[i].vy ** 2);
    for (let j = i + 1; j < bs.length; j++) u -= G * bs[i].m * bs[j].m / Math.sqrt((bs[j].x - bs[i].x) ** 2 + (bs[j].y - bs[i].y) ** 2 + e2);
  }
  return k + u;
}
export const angularMomentum = (sim) => sim.bodies.reduce((s, b) => s + b.m * (b.x * b.vy - b.y * b.vx), 0);
export const momentum = (sim) => sim.bodies.reduce((p, b) => [p[0] + b.m * b.vx, p[1] + b.m * b.vy], [0, 0]);
export function centreOfMass(sim) {
  let m = 0, x = 0, y = 0, vx = 0, vy = 0;
  for (const b of sim.bodies) { m += b.m; x += b.m * b.x; y += b.m * b.y; vx += b.m * b.vx; vy += b.m * b.vy; }
  return { m, x: x / m, y: y / m, vx: vx / m, vy: vy / m };
}
// Shift everything so the centre of mass sits still at the origin.
export function centre(bodies) {
  const c = centreOfMass({ bodies: bodies.map((b) => ({ vx: 0, vy: 0, ...b })) });
  for (const b of bodies) { b.x -= c.x; b.y -= c.y; b.vx = (b.vx ?? 0) - c.vx; b.vy = (b.vy ?? 0) - c.vy; }
  return bodies;
}

// ---------- presets ----------
// view: half the visible width in world units; rate: simulated time per real second;
// throw: velocity given per world unit dragged; radius: body radius per cube root of mass;
// eta: step length as a fraction of the closest pair's time scale (default 0.02)
const circular = (M, r) => Math.sqrt(G * M / r);
export const FIGURE_EIGHT_PERIOD = 6.32591398;

export const PRESETS = {
  eight: {
    name: 'Figure eight',
    about: 'Three equal masses chasing each other round one figure-eight path, found by Moore in 1993 and proved by Chenciner and Montgomery in 2000. It is stable: nudge it and it keeps its shape.',
    rate: 1.5, view: 1.6, maxDt: 0.002, throw: 1, radius: 0.03, merge: true,
    bodies: () => {
      const x = 0.97000436, y = -0.24308753, vx = -0.93240737, vy = -0.86473146;
      return [
        { name: 'A', m: 1, x, y, vx: -vx / 2, vy: -vy / 2 },
        { name: 'B', m: 1, x: -x, y: -y, vx: -vx / 2, vy: -vy / 2 },
        { name: 'C', m: 1, x: 0, y: 0, vx, vy },
      ];
    },
  },
  solar: {
    name: 'Sun and planets',
    about: 'A heavy sun and four planets on circular orbits. The inner ones go round much faster, as Kepler\'s third law says: the period grows as the distance to the power 1.5.',
    rate: 0.25, view: 6, maxDt: 0.0005, throw: 8, radius: 0.012, merge: true,
    bodies: () => centre([
      { name: 'Sun', m: 1000, x: 0, y: 0 },
      ...[[1.2, 0.02], [2, 0.3], [3, 0.4], [4.8, 8]].map(([r, m], i) => ({ name: ['Ember', 'Moss', 'Tide', 'Bulk'][i], m, x: r, y: 0, vx: 0, vy: circular(1000, r) })),
    ]),
  },
  binary: {
    name: 'Binary star',
    about: 'Two equal stars orbit each other while a planet circles both from far enough out to stay. Throw a planet in closer than about twice the stars\' separation and it is soon flung away.',
    rate: 0.6, view: 6, maxDt: 0.001, throw: 3, radius: 0.04, merge: true,
    bodies: () => centre([
      { name: 'Castor', m: 50, x: -0.5, y: 0, vx: 0, vy: -Math.sqrt(G * 50 / 2) },
      { name: 'Pollux', m: 50, x: 0.5, y: 0, vx: 0, vy: Math.sqrt(G * 50 / 2) },
      { name: 'Far', m: 0.01, x: 4, y: 0, vx: 0, vy: circular(100, 4) },
    ]),
  },
  trojans: {
    name: 'Trojans',
    about: 'A sun, a Jupiter a thousandth its mass, and small asteroids sixty degrees ahead of it and behind it, at the Lagrange points L4 and L5. They drift around those points but stay, as Jupiter\'s real Trojans do.',
    rate: 0.4, view: 6.5, maxDt: 0.001, throw: 8, radius: 0.012, merge: true,
    bodies: () => {
      const M = 1000, m = 1, a = 5, w = Math.sqrt(G * (M + m) / a ** 3);
      const sun = { name: 'Sun', m: M, x: -a * m / (M + m), y: 0 }, jup = { name: 'Jupiter', m, x: a * M / (M + m), y: 0 };
      const out = [sun, jup];
      let k = 0;
      for (const side of [1, -1]) for (const [dr, dth] of [[0, 0], [0.04, 0.06], [-0.03, -0.1], [0.02, 0.15]]) {
        const th = side * Math.PI / 3 + dth, r = a + dr;
        out.push({ name: `${side > 0 ? 'L4' : 'L5'} ${++k}`, m: 1e-6, x: sun.x + r * Math.cos(th), y: r * Math.sin(th) });
      }
      for (const b of out) { b.vx = -w * b.y; b.vy = w * b.x; } // rigid rotation about the centre of mass
      return centre(out);
    },
  },
  pythagorean: {
    name: 'Pythagorean',
    about: 'Masses 3, 4 and 5 let go at rest on the corners of a 3-4-5 triangle (Burrau, 1913). Exact calculations show 4 and 5 leaving as a pair near t = 60 while 3 is thrown the other way. The close passes are so close that a simple method like this one cannot follow them exactly, and tiny differences change the ending: that is chaos.',
    rate: 3, view: 5, maxDt: 0.001, eta: 0.005, throw: 1, radius: 0, merge: false,
    bodies: () => [
      { name: '3', m: 3, x: 1, y: 3 },
      { name: '4', m: 4, x: -2, y: -1 },
      { name: '5', m: 5, x: 1, y: -1 },
    ],
  },
  empty: {
    name: 'Your own',
    about: 'One sun and nothing else. Drag anywhere to throw a body; the dotted line shows where it will go.',
    rate: 0.25, view: 6, maxDt: 0.0005, throw: 8, radius: 0.012, merge: true,
    bodies: () => [{ name: 'Sun', m: 1000, x: 0, y: 0 }],
  },
};

export function loadPreset(key) {
  const p = PRESETS[key];
  return createSim({ bodies: p.bodies(), radius: p.radius, merge: p.merge });
}
