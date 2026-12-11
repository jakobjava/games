# 024: 3D game support in the framework

Goal: the match runner and netcode support 3D and first-person games as described
in the contract's "3D games" section: a 3D layer, pointer lock, `look` and `viewTick`
over the network, 30 Hz snapshots, and lag-compensation history in the simulation.

Read first: `AGENTS.md`, `docs/game-contract.md` (all of it, especially "3D games"),
`src/scenes/match.js` and its helpers, `src/net/*.js`, `src/engine/sim.js`,
`src/engine/input*.js`, `src/gfx3d/*.js`, `tools/check-game.mjs`.

## Files

Change: `src/scenes/match*.js`, `src/net/*.js`, `src/engine/sim.js`,
`tools/check-game.mjs`, tests. Create: `games/dummy3d/` (a tiny 3D first-person test
game: players walk around a block arena using `mover3d` and tag each other with a
hitscan ray that uses `ctx.historyAt(input.viewTick)`; bots wander and tag), and
`tests/sim-history.test.mjs`.

## Requirements

1. **Match scene**: for `dimension: '3d'`, create the 3D renderer layer, pass
   `r.r3d`, call `setup3d` and `dispose3d`, and render 3D before 2D. For
   `firstPerson: true`, use input with `pointerLock: true`, show "Click to play"
   until locked, and open the match menu when unlocked.
2. **Net**: the client sends `look` and `viewTick` (from its interpolation render
   time) with its raw input; the host sanitizes and clamps them; `netRate` is honored
   (snapshots every 2 ticks at 30, every 3 at 20).
3. **sim.js**: when `game.lagCompensation`, record `game.history(state)` each tick in
   a 60-entry ring buffer outside the state, and provide `ctx.historyAt(tick)`. Bots and
   host-local inputs get `viewTick = tick`.
4. **check-game.mjs**: validates the new metadata fields (`firstPerson`, `netRate`
   in [20, 30], `lagCompensation` with `history`) and runs 3D games like the others.
5. **games/dummy3d** passes the checker and runs in `dev/match.html?game=dummy3d`,
   with a visible block arena and toon avatars.
6. 2D games behave exactly as before.

## Checks

1. `node --test tests/` passes; every game passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. A browser test: dummy3d solo (screenshot of play after clicking to lock, or
   explain why pointer lock can't be tested headlessly and what you verified
   instead), and an online two-instance run of dummy3d reaching play on both.
