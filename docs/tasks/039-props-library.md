# 039: The shared props library

Build the library described in `docs/props.md`: interactive map elements that every
game can use, with one look and behavior across games.

Read first: `AGENTS.md`, `docs/props.md` (follow it exactly), `docs/style-guide.md`
(all, especially "Fun and game feel"), `docs/game-contract.md`, `src/engine/*.js`,
`src/gfx/*.js`, `src/gfx3d/*.js`, and for reference how golf does conveyors, boost
and water (`games/golf/`) and how tanks does shells and walls (`games/tanks/`).

## Files

Create: `src/props/**`, `src/gfx/props/**`, `src/gfx3d/props/**`, `dev/props.html`
and its script, `tests/props*.test.mjs`. Change: `src/gfx/palette.js` (add the
`props` token group), `src/audio/sfx.js` (prop sounds). Do not change any game.

## Requirements

1. Every prop in the catalog, in 2D (simulation, queries, drawing) and in 3D where the
   catalog says so (simulation with the 3D engine helpers, a three.js builder with
   per-frame updates).
2. A small, consistent API (document it in `src/props/README.md` with examples):
   create props from map data, `stepProps(props, ctx, bodies)` with generic bodies
   (position, velocity, radius, and an id), trigger and collision queries, hit and
   explosion calls (`damageProp`, `explodeAt`), events for effects and sound (`propHit`,
   `teleport`, `explode`, `switch`…), a compact `propsView`, and bot helpers
   (passable, danger, travel links for path graphs).
3. Each prop looks great and reads instantly: the color code, a distinct pattern
   (chevrons, swirl, stripes), a small idle animation (a pulsing teleporter, a
   turning conveyor, a blinking barrel fuse when it is about to blow), and a juicy
   reaction (squash, sparks, a short sound).
4. `dev/props.html`: a showcase with every prop, animated, in 2D and 3D, with a test
   body you can drive with the keyboard to try each prop.
5. Tests for each prop's behavior (teleport keeps speed, a crate breaks after N hits
   and respawns, a barrel chain reaction, a switch opens a gate and resets, moving
   blocks are pure functions of time, determinism and JSON safety of state).

## Checks

1. `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing (hex only in the
   palette).
3. Screenshots of the showcase page, 2D and 3D, looked at critically; delete profiles.
