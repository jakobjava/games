# 023: 3D engine helpers

Goal: pure, Node-tested 3D simulation helpers for first-person and 3D games:
vectors, a block world with collision, character movement, raycasts and bot
navigation.

Read first: `AGENTS.md`, `docs/game-contract.md`, `src/engine/math.js`,
`src/engine/collide.js`.

## Files

Create: `src/engine/vec3.js`, `src/engine/world3d.js`, `src/engine/mover3d.js`,
`src/engine/ray3d.js`, `src/engine/nav3d.js`, and `tests/*3d*.test.mjs`. Nothing
else. No DOM, no three.js: plain data and math only (all of this runs on the host in
the simulation).

## Requirements

1. **vec3.js**: the same style as `math.js` (plain `{x, y, z}` objects, non-mutating
   by default, `*Mut` variants), plus `fromYawPitch(yaw, pitch)`. Y is up. Yaw 0 looks
   down −Z, and positive yaw turns left (counter-clockwise from above).
2. **world3d.js**: a static world made of axis-aligned boxes (`{min, max}`) plus
   ramps (wedge boxes with a slope direction). `createWorld(blocks)` builds a uniform
   grid broadphase. `queryBox(aabb)` returns the nearby solids.
3. **mover3d.js**: capsule-style player movement against the world (an AABB of
   0.8 × 1.8 × 0.8 is fine), with gravity, jumping, walking up steps ≤ 0.4, walking on
   ramps, sliding along walls, a `grounded` flag, and no tunneling at 30 m/s (sweep or
   sub-steps). `moveCharacter(state, wishDir, opts, dt)` is a pure function used by both
   `step` and `predictSelf`.
4. **ray3d.js**: a ray against the world (the first hit with distance and normal) and
   against capsules or spheres (for player hits, with a head sphere and a body capsule
   separately). It returns the closest hit overall.
5. **nav3d.js**: `buildNavGraph(world, opts)` auto-places waypoints on walkable top
   surfaces (grid sampling) and connects those that can walk to each other or drop
   down to each other. `findPath(graph, from, to)` uses A*. `lineOfSight(world, a, b)`.
6. Everything is deterministic and JSON-safe where it becomes part of state. Graphs
   are cached outside the state, as in golf's distance grid.
7. Tests: movement on flat ground, stepping, ramps, wall slide, ceiling bump, a fast
   fall onto a thin floor, ray hits (world, head versus body), the nav graph on a small
   two-level test world with a path found and no path through walls.

## Checks

1. `node --test tests/` passes.
2. The `Math.random` and `console.log` greps print nothing.
