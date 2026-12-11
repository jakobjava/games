# 026a: Junk Tower, simulation

Goal: the complete game logic of Junk Tower (cranes, objects, planck physics, height
measurement, rules, bots, results), passing the checker. The graphics come in 026b;
`render` is a simple placeholder.

Read first: `AGENTS.md`, `docs/games/tower.md` (follow it exactly),
`docs/game-contract.md` (all of it, especially "Physics games (planck.js)"),
`assets/vendor/planck/planck.mjs` (its API: World, Box, Polygon, Circle, bodies,
fixtures; read only what you need), `src/engine/*.js`, `games/golf/` (an example of a
full game).

## Files

Create under `games/tower/`: `game.js`, `physics.js` (planck world per player lane,
created and stepped from the simulation; a module-level Map keyed by
`state.physicsId`), `objects.js` (the object catalog: shape as convex polygons or
circles, density, friction, restitution, display name), `rules.js`, `bot.js`,
`render.js` (placeholder) and `README.md`. Also `tests/tower.test.mjs`. Change
`games/registry.js` (an entry with all metadata, `kind: 'simple'`, `dimension: '2d'`).

## Requirements

1. Everything in the design's Controls, Rules and Bots sections. Each player's lane
   has its own planck world (or one world with lanes far apart, whichever is simpler
   and deterministic).
2. Physics must be stable: objects resting on each other do not jitter or creep.
   Use sensible sub-steps and sleeping. Awkward objects should topple when placed
   badly, not randomly.
3. Height measurement per the design (resting for 1 s), live in the view.
4. The view stays under 2.5 KB with 8 players: per lane only the visible objects near
   the top need full precision; a tall tower may cap how many objects it sends (send
   the top 20, plus the count and the height).
5. Events: `drop`, `land` (impact strength), `topple`, `lost` (fell off), `newRecord`
   (when a player's height is the best so far), and `feed` lines.
6. **Tests**: a crate placed on a crate stays; an object dropped off-center on a round
   object topples; a lost object is removed; the height only counts resting objects;
   the same object order for all players; the same seed gives the same result twice;
   the world is cleaned up when the round ends.
7. **Balance** (temporary script, not committed): 10 rounds with 8 bots. Report the
   final heights by difficulty; hard should build clearly higher than easy.

## Checks

1. `node tools/check-game.mjs tower` prints `PASS tower`.
2. `node --test tests/` passes.
3. The color, `Math.random` and `console.log` greps print nothing.
