# 012a: Chaos Golf, simulation

Goal: the complete game logic of Chaos Golf (physics, rules, holes, bots, results),
passing the checker. The real graphics come in 012b. For now `render` is a simple
placeholder.

Read first: `AGENTS.md`, `docs/games/golf.md` (the design; follow it exactly),
`docs/game-contract.md`, `src/engine/*.js` (use math.js, collide.js and rng.js; do not
duplicate them), `games/dummy/game.js` (an example of the contract).

## Files

Create everything under `games/golf/`: `game.js` (contract wiring and metadata),
`physics.js`, `rules.js`, `bot.js`, `holes/index.js`, `holes/meadow.js`,
`holes/desert.js`, `holes/glacier.js`, `render.js` (placeholder) and `README.md`. Also
create `tests/golf.test.mjs`.
Change: `games/registry.js` (add the golf entry).

## Requirements

1. **Metadata**: `id: 'golf'`, title `'Chaos Golf'`, a tagline in the style guide's
   tone, modes `['ffa', 'teams']`, players 1-8, teams 2-4, `roundSeconds: 150`, camera
   `fixed`, `showdown: false`, `onLeave: 'remove'`, and controls aim, primary ("Pull
   back and release") and secondary ("Cancel"). Settings: `course` (`meadow` |
   `desert` | `glacier` | `random`, default `random`) and `holes` (3 | 6 | 9, default
   3). With the default settings, a round with 8 bots must end well within 225 s.
2. **Shooting**: on the tick `primary` goes down while the ball rests, aiming starts.
   While held: direction = from `aim` to the ball, power = min(distance, 300) mapped to
   speed 0..1400 px/s. Releasing shoots, and `secondary` while held cancels. A pull of
   under 15 px is a cancel, not a shot. The state stores `aiming` and the current pull
   per player, so other players can see aim lines.
3. **Physics** (`physics.js`, pure functions shared by the game and the bot):
   everything from the design's "Physics" and "Hole elements" sections. Use sub-steps
   and `sweepCircleSegment` so that a 1400 px/s ball never passes through a 20 px wall.
   A ball rests below 6 px/s. Windmill and mover positions are a pure function of
   time, so bot simulations and clients can compute them.
4. **Holes**: 9 holes (3 courses × 3), each fitting 1920x1080 with the top 110 px left
   free for the HUD. They must be fun and varied as the design describes, and solvable
   in about par. The data format is documented at the top of `holes/index.js`.
   `holes/index.js` exports the holes and `getHole(id)`. Static geometry never goes into
   the state or the view; only the hole id does.
5. **Rules** (`rules.js`): tee spread (no collisions for 1 s), sinking and lipping out,
   water reset +1, the 8-stroke cap scoring 10, the 60 s hole timer and the 15 s hurry
   up, a 4 s scorecard between holes, results (ffa and teams), the bonus (hole in one
   +5, first in +2, capped at 20) and up to 3 highlights in the style guide's tone.
   Emit events for effects: `shot`, `wallHit`, `bump`, `splash`, `sink`, `holeInOne`,
   and `feed` lines (for example when someone sinks).
6. **View**: only dynamic data, rounded per the rules: the balls (position, velocity
   for interpolation, state), aiming pulls, strokes for this hole, the hole index and
   id, `timeLeft`, the phase (`play` | `scorecard`), the scorecard totals, and `scores`
   (total strokes, lower is better). It stays under 2 KB for 8 players.
7. **Bots** (`bot.js`): as in the design, at three difficulties. They use a distance
   grid per hole (20 px cells, BFS from the cup around walls and water), computed once
   and cached in a module-level `Map` by hole id, never stored in the state. Bots
   produce real inputs: press with the aim at the pull-back point, hold for a few ticks,
   release. Their thinking time follows the design.
8. **Placeholder render**: holes drawn with `r.shape` and palette colors (fairway, walls,
   hazards, cup, tee), balls as small circles in player colors. Plain but correct. 012b
   replaces it.
9. **Tests** (`tests/golf.test.mjs`): a straight shot rolls and stops; a fast ball
   cannot tunnel through a wall; sinking versus lipping out; water reset with a penalty;
   teleporter exit; the stroke cap; every hole's tee and cup are inside the outline and
   not in a hazard; a normal bot finishes each hole in at most par + 3 on average over
   several seeds.

## Checks

1. `node tools/check-game.mjs golf` prints `PASS golf`.
2. `node --test tests/` passes.
3. Report, for each hole, the average strokes of hard, normal and easy bots over 5
   seeds (write a small temporary script for this, and do not commit it). Tune holes or
   bots until hard is at or near par, normal is about par + 1, and easy is about par + 2.
4. The color, `Math.random` and `console.log` greps print nothing.
