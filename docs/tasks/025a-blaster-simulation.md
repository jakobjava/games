# 025a: Blaster Arena, simulation

Goal: the complete game logic of Blaster Arena (movement, blasters, health,
respawns, maps, bots, results), passing the checker. The graphics come in 025b.
`render` is a minimal placeholder (flat boxes and capsules via `r.r3d`, or nothing
but a text line if `r.r3d` is missing).

Read first: `AGENTS.md`, `docs/games/blaster.md` (follow it exactly),
`docs/game-contract.md` (all of it, especially "3D games" and lag compensation),
`src/engine/vec3.js`, `world3d.js`, `mover3d.js`, `ray3d.js`, `nav3d.js`,
`src/engine/sim.js`, `tools/check-game.mjs`, `games/brawl/` (as an example of a full
game).

## Files

Create under `games/blaster/`: `game.js`, `movement.js` (shared by `step` and
`predictSelf`, built on `mover3d`), `weapons.js`, `combat.js` (hitscan with
`ctx.historyAt`), `rules.js`, `maps/index.js`, `maps/rooftops.js`,
`maps/toy-factory.js`, `maps/frost-yard.js`, `bot.js`, `render.js` (placeholder) and
`README.md`. Also `tests/blaster.test.mjs`. Change `games/registry.js` (add the entry
with metadata).

Note: another agent is adding `ctx.historyAt` and `viewTick` to `src/engine/sim.js`
in parallel (task 024). If they are missing in your branch, use
`ctx.historyAt?.(tick) ?? game.history(state)` and `input.viewTick ?? ctx.tick`, so
the game works either way. Do not change `src/engine/sim.js`.

## Requirements

1. Everything in the design's Movement, Health, Blasters, Maps, Bots and Results
   sections, with the numbers as given. If a number truly does not work, change it and
   list the change in your report.
2. Loadout selection while dead (A/D through `move.x`, locked in on respawn).
3. The view stays under 4 KB (aim for 2.5 KB) with 8 players at `netRate: 30`:
   positions to 2 decimals, angles to 3 decimals.
4. Events: `shot` (from, to, weapon, playerId), `hit`, `headshot`, `ko`, `respawn`,
   `pickup`, `padLaunch`, `reload`, `swap`, and `feed` lines in the style guide's
   tone.
5. **Tests**: movement speeds, slide and slide-jump, damage falloff, a headshot versus
   a body shot, a Longshot full charge, a reload and the magazine, regeneration
   timing, a health pack respawn, spawn protection, lag compensation (a shot that hits
   at the past position but would miss at the current one), and `predictSelf` matching
   `step` movement.
6. **Balance** (temporary script, not committed): 10 rounds with 8 bots of mixed
   difficulty on each map. Report the average round length, the KOs per minute and
   the win share by difficulty. Rounds should end by the score limit most of the time.

## Checks

1. `node tools/check-game.mjs blaster` prints `PASS blaster`.
2. `node --test tests/` passes.
3. The color, `Math.random` and `console.log` greps print nothing.
