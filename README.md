# orrery

A gravity sandbox in the browser. Pick a system, or drag to throw your own planets and stars into it, and watch Newton's law play out. A dotted line shows where a body will go before you let it go.

**Live:** https://benbees27.github.io/orrery/

No build step, no dependencies.

## Systems

- **Figure eight**: three equal masses sharing one figure-eight path (Moore 1993; Chenciner and Montgomery 2000).
- **Sun and planets**: four planets on circular orbits; the inner ones lap the outer ones, as Kepler's third law says.
- **Binary star**: two stars orbiting each other with a planet circling both.
- **Trojans**: a sun, a Jupiter, and asteroids at the Lagrange points 60° ahead and behind it. They drift around those points but stay.
- **Pythagorean**: masses 3, 4 and 5 let go at rest on a 3-4-5 triangle (Burrau, 1913). Exact calculations (Szebehely and Peters, 1967) show a long chaotic dance ending near t = 60, with 4 and 5 leaving as a pair and 3 thrown the other way. Its closest passes are too close for a second-order method like orrery's to follow exactly: orrery's setting for this system happens to reach that ending, but finer or coarser steps can end differently. That sensitivity is the chaos.
- **Your own**: a single sun to throw things at.

## Controls

- **Drag** on the sky to throw a body. Where you press is where it starts, and the drag sets its speed and direction. Choose an asteroid, a planet or a star in **Throw**.
- **Scroll** to zoom. The view follows the centre of mass.
- **Space** pauses, **R** resets the system, **T** turns trails on and off.
- **Merge on contact** joins bodies that touch into one, keeping their mass and momentum.

The top-right corner shows how far the total energy and angular momentum have drifted since the last time a body was added or merged. They should stay close to zero: about 10⁻⁷ or less for the calm systems. The Pythagorean system's close passes are where the energy moves most, ending around 10⁻⁴.

## How it works

`src/nbody.js` is the physics: Newtonian gravity in a plane with G = 1, every pair of bodies pulling on each other.

It steps with **velocity Verlet** (half a kick, a drift, half a kick). That method is *symplectic* and *time-reversible*. In practice:
- with a fixed step, the energy error wobbles but doesn't grow, so orbits don't slowly spiral in or out the way they do with simpler methods;
- angular momentum is kept to rounding error, because gravity pulls along the line between bodies.

On screen, steps also get shorter when two bodies come close. The step is a fraction of the closest pair's orbital time, so close passes are followed accurately without slowing everything else down.

Presets are set up with the centre of mass at rest, so nothing drifts off the screen.

## Running it locally

```
npm start
```

serves it on http://127.0.0.1:8814 (needs Python 3; any static server works).

## Tests

```
npm test
```

- The figure eight comes back to its starting positions and velocities after one period, to within 4 × 10⁻⁷.
- Over 8 periods of the figure eight, the energy error never exceeds 6 × 10⁻⁷, and angular momentum and momentum stay put to 10⁻¹².
- An ellipse with eccentricity 0.6 returns to perihelion after the period Kepler's third law gives.
- Run the Pythagorean problem forward 3,000 steps, reverse every velocity and run 3,000 more, and it lands back on its start to 10⁻¹⁰.
- Merging keeps mass, momentum and the centre of mass.
- Adaptive stepping lands exactly on the time asked for and takes shorter steps through close passes.
- In the Trojans system over 20 of Jupiter's orbits:
  - every asteroid stays on its own side of Jupiter and never comes closer than 20°;
  - the two placed exactly on L4 and L5 move less than 1°.

## Limits

- Two dimensions, point masses, no relativity, no tides.
- Every pair is computed directly, so it is meant for tens of bodies, not thousands.
- Varying the step size gives up exact symplecticity; on screen that is a fair trade, and the tests use fixed steps.
- The bodies are drawn larger than their collision size so you can see them. Two bodies can look as if they touch without merging.

## Licence

MIT
