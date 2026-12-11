# 034: Blaster Arena freezes on start

Goal: find and fix why Blaster Arena freezes when a player starts it in a real
browser.

## Playtest feedback

"The 3D shooter does not work: when I start the game it just freezes." (Live site,
Firefox on a desktop PC, solo quick play from the lobby, presumably with bots.)

Read first: `AGENTS.md`, all of `games/blaster/`, `src/scenes/match*.js`,
`src/gfx3d/*.js`, `src/engine/nav3d.js`, `src/engine/world3d.js`, `src/engine/sim.js`.

## Files

Change whatever is needed in `games/blaster/`, `src/engine/nav3d.js`,
`src/engine/world3d.js`, `src/gfx3d/`, `src/scenes/match*.js`; add tests.

## Requirements

1. Reproduce through the real path: `index.html` → Play solo → Blaster Arena →
   Start (3 or 7 bots), in Firefox (BiDi-driven, with console messages collected).
   Measure how long setup takes (world build, nav graph, `setup3d` geometry), how long
   each frame takes, and whether an exception occurs.
2. Fix the cause. If setup is heavy, make it fast (cache per map, precompute what can
   be precomputed, avoid O(n²) work), or spread it out so the page never blocks for
   more than about 100 ms at a time; show the intro card while loading. If it is an
   exception, fix it and add a test.
3. After the fix, solo play reaches the intro, the countdown and play within a few
   seconds, at a steady frame rate. Pointer lock works after the click.

## Checks

1. `node --test tests/` passes; blaster passes `check-game.mjs`.
2. In the report: the cause, the before and after timings, and the console output of
   the fixed run.
3. A screenshot of first-person play reached through the lobby (delete profiles).
