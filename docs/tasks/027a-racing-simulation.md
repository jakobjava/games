# 027a: Drift Derby, simulation

Goal: the complete game logic of Drift Derby (kart physics, drift boosts, tracks,
laps, bots, results), passing the checker. The graphics come in 027b; `render` is a
simple placeholder that uses the follow camera.

Read first: `AGENTS.md`, `docs/games/racing.md` (follow it exactly),
`docs/game-contract.md` (all of it, including `predictSelf`), `src/engine/*.js`
(math, collide, rng, sim), `games/brawl/` (an example of a full game with prediction).

## Files

Create under `games/racing/`: `game.js`, `kart.js` (kart physics shared by `step` and
`predictSelf`), `track.js` (spline track helpers: centerline, width, walls, surfaces,
checkpoints, progress), `tracks/index.js`, `tracks/meadow-loop.js`,
`tracks/dune-run.js`, `tracks/ice-rink.js`, `rules.js`, `bot.js`, `render.js`
(placeholder) and `README.md`. Also `tests/racing.test.mjs`. Change
`games/registry.js` (an entry with all metadata, including `kind: 'skill'` and
`dimension: '2d'`).

## Requirements

1. Everything in the design's Controls, Rules, Tracks and Bots sections.
2. Kart physics: arcade-style (no tire simulation), with acceleration, top speed,
   grip versus drift slip, surface friction, wall bounce with speed loss, and
   kart-to-kart collisions. It must feel responsive at 60 Hz and stay identical between
   `step` and `predictSelf`.
3. Progress along the track (lap, checkpoint, distance along the centerline) gives
   live positions; `view.scores` holds the race positions.
4. The view stays under 2 KB with 8 karts.
5. Events: `boost` (level), `bump`, `wallHit`, `lap`, `finish`, `driftStart`, and
   `feed` lines ("P3 took the shortcut. Bold.").
6. **Tests**: acceleration and top speed, drift boost levels, wall bounce, surface
   slowdown, checkpoints in order (no lap by cutting backwards), finishing order and
   the 20 s rule, `predictSelf` matching `step`.
7. **Balance** (temporary script, not committed): 10 races with 8 bots on each track.
   Report lap times by difficulty and the finish spread; hard should win most races,
   easy should still finish.

## Checks

1. `node tools/check-game.mjs racing` prints `PASS racing`.
2. `node --test tests/` passes.
3. The color, `Math.random` and `console.log` greps print nothing.
