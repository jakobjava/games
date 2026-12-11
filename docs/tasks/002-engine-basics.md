# 002: Engine basics

Goal: the small, dependency-free building blocks every game and the framework use:
seeded randomness, vector math and easing, collision tests, and the fixed-step game
loop. Everything is covered by Node unit tests.

Read first: `AGENTS.md`, `docs/architecture.md` (Netcode, Testing),
`docs/game-contract.md` (the `rng` in the simulation context).

## Files to create/change

Create:
- `src/engine/rng.js`
- `src/engine/math.js`
- `src/engine/collide.js`
- `src/engine/loop.js`
- `tests/rng.test.mjs`
- `tests/math.test.mjs`
- `tests/collide.test.mjs`
- `tests/loop.test.mjs`

Nothing else. The engine files must not import anything outside `src/engine/`.

## Requirements

### `src/engine/rng.js`

1. `export function createRng(seed)`: `seed` is a number or a string. Strings are
   hashed to a 32-bit number (for example with cyrb53 or xmur3). Use a small,
   well-known 32-bit generator (sfc32 or mulberry32).
2. It returns an object with:
   - `next()`: a float in [0, 1)
   - `int(min, max)`: an integer in [min, max], both inclusive
   - `range(min, max)`: a float in [min, max)
   - `pick(array)`: a random element (undefined for an empty array)
   - `shuffle(array)`: a new shuffled array (Fisher-Yates); the input stays unchanged
   - `chance(p)`: true with probability p
   - `fork(label)`: a new independent rng derived from this one's seed and the label
     string, so that sub-systems (for example each bot) get their own stream
3. The same seed always gives the same sequence. No `Math.random` anywhere.

### `src/engine/math.js`

Vectors are plain objects `{ x, y }`. Functions never mutate their inputs and always
return new objects, except those whose names end in `Mut`, which write into their
first argument and return it.

1. Vector functions: `vec(x = 0, y = 0)`, `add(a, b)`, `sub(a, b)`, `scale(a, s)`,
   `dot(a, b)`, `cross(a, b)` (the scalar z of the 2D cross product), `length(a)`,
   `lengthSq(a)`, `distance(a, b)`, `normalize(a)` (returns `{0, 0}` for a zero vector),
   `rotate(a, angle)`, `fromAngle(angle, len = 1)`, `angleOf(a)`, `perp(a)` (rotated
   90 degrees counter-clockwise: `{-y, x}`), `addMut(a, b)`, `scaleMut(a, s)`.
2. Scalars: `clamp(v, min, max)`, `lerp(a, b, t)`, `invLerp(a, b, v)`,
   `approach(value, target, maxStep)`, `wrapAngle(a)` (to (-PI, PI]),
   `lerpAngle(a, b, t)` (takes the shortest way round), `round1(v)`, `round2(v)`
   (round to 1 or 2 decimal places, returning a number).
3. `export const ease` holds functions of t in [0, 1]: `linear`, `inQuad`, `outQuad`,
   `inOutQuad`, `outCubic`, `inOutSine`, `outBack`, `outElastic`. Each returns 0 at t=0
   and 1 at t=1.

### `src/engine/collide.js`

Normals always point **from the other shape toward the first shape**, so resolving
means moving the first shape by `normal * depth`.

1. `closestPointOnSegment(p, a, b)` returns `{ x, y, t }`, with t in [0, 1].
2. `circleCircle(c1, r1, c2, r2)` returns `null` or `{ nx, ny, depth }`. For identical
   centers, it uses the normal `{1, 0}`.
3. `circleSegment(c, r, a, b)` returns `null` or `{ nx, ny, depth, px, py }`, where
   (px, py) is the contact point on the segment.
4. `circleRect(c, r, rect)` with `rect = { x, y, w, h }` (axis-aligned, x/y = top
   left) returns `null` or `{ nx, ny, depth }`. It also handles a center inside the rect
   (push out along the shortest axis).
5. `pointInPolygon(p, points)` for a simple polygon given as an array of `{x, y}`
   (even-odd rule).
6. `segmentIntersect(p1, p2, p3, p4)` returns `null` or `{ x, y, t, u }`, where t and u
   are the parameters along each segment. Parallel segments return null.
7. `sweepCircleSegment(c, velocity, r, a, b)` returns the earliest time of impact
   `t` in [0, 1] when a circle moving from c to c + velocity touches the segment (with
   its end caps), or `null`. This is used later for fast balls and projectiles.

### `src/engine/loop.js`

1. `export function createLoop({ step, render, stepRate = 60, maxStepsPerFrame = 5, now, requestFrame, cancelFrame })`.
   - `now`, `requestFrame` and `cancelFrame` default to `performance.now`,
     `requestAnimationFrame` and `cancelAnimationFrame`. They are injectable for tests.
   - It calls `step(dt)` with the fixed `dt = 1 / stepRate` as often as needed to
     catch up with real time (accumulator). If more than `maxStepsPerFrame` steps are
     due, it runs that many and drops the rest of the backlog (no spiral of death).
   - Then it calls `render(alpha, frameSeconds)`, where `alpha` in [0, 1) is the
     leftover fraction of a step (for interpolation) and `frameSeconds` is the real
     time since the last frame, clamped to at most 0.25.
2. It returns `{ start(), stop(), get running() }`. `start` while running and `stop`
   while stopped are no-ops. After a pause (for example a background tab), there is
   no burst of catch-up steps beyond `maxStepsPerFrame`.

### Tests (`tests/*.test.mjs`)

Use only Node's built-in `node:test` and `node:assert/strict`. Minimum coverage:

- rng: same seed gives the same sequence (number and string seeds); different seeds
  differ; `int` stays within bounds and hits both ends over 10,000 draws; `shuffle`
  is a permutation and does not mutate its input; `fork` streams are deterministic and
  differ from the parent; `pick([])` returns undefined.
- math: every vector function on simple cases; `normalize` of zero; `wrapAngle`
  edges; `lerpAngle` across the PI boundary; every easing function at 0 and 1;
  `round1` and `round2`.
- collide: hits and misses for every function, including the normal direction and
  depth for at least one case each; a segment end-cap hit; a center inside a rect;
  a sweep that hits mid-way (t about 0.5) and a sweep that misses.
- loop: driven by a fake clock and fake `requestFrame`. 1 second of 16.67 ms frames
  gives 60 steps (plus or minus 1); a 2 s frame gap runs at most `maxStepsPerFrame`
  steps; `alpha` is always in [0, 1); `stop` stops further frames.

## Out of scope

No rendering, input, networking or game code.

## Checks

1. `node --test tests/` passes with no failures.
2. `grep -rn 'Math.random\|console.log' src/engine tests` prints nothing.
3. `grep -rn "from '\.\./" src/engine` prints nothing (no imports from outside the
   engine).
