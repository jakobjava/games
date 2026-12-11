# 036: Junk Tower crane fixes

## Playtest feedback

"The crane has to go back and forth more quickly. The height of the crane and the
blocks it holds has to be reworked: I think it currently uses the official height of
the tower (only resting, solid blocks count), but this makes the crane move up and
down all the time, and most importantly it moves blocks through other blocks that do
not officially count toward the height."

Read first: `AGENTS.md`, `docs/games/tower.md`, all of `games/tower/`.

## Files

Change: `games/tower/*.js`, `games/tower/render/*`, tests. Another agent changes the
background drawing of every game at the same time: keep render changes to the crane,
the held object and the scrolling.

## Requirements

1. **Crane speed**: clearly faster swings (start at about 1.6x the current speed,
   still rising slowly over the round), tuned so that dropping well is a real timing
   skill but not frustrating. Bots must adapt (rerun the balance; keep hard > normal >
   easy).
2. **Crane height**: the crane and its held object stay above the highest point of
   ANY object in that lane (resting or not, counted or not) plus a clear margin. The
   held object must never overlap or pass through any object. The crane only moves
   up, smoothly (it never bobs down when objects topple; at most it eases down slowly
   while nothing is near).
3. **Scrolling**: the lane view follows the crane smoothly, so it does not jump
   around.
4. The official height for scoring stays as it is (resting objects only), shown as
   the dashed line.
5. Tests: the held object never overlaps a body after any step in a stress scenario
   (objects bouncing high); the crane height never decreases abruptly.

## Checks

1. `node --test tests/` passes; tower passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots mid-round with toppling towers (delete profiles).
