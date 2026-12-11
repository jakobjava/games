# 045: Junk Tower: snappy physics, short rounds, a fair and epic finale

## Playtest feedback

"There needs to be a cool measuring animation for every individual player. There has
to be some time at the end, because otherwise the game is cut off and the scores are
shown before the tower is properly measured; that is unfair if you just had a big
collapse right before it ended. The rounds are way too long. The physics needs some
work: it almost seems a bit unresponsive. This should all be fun but competitive."

Read first: `AGENTS.md`, `docs/game-contract.md` ("Ending: settle and finale"),
`docs/style-guide.md` ("Fun and game feel"), `docs/games/tower.md`, all of
`games/tower/`, `src/gfx/finale.js` (the shared finale kit).

## Files

Change: `games/tower/**`, tests. Use the finale kit; do not change it.

## Requirements

1. **Snappy physics and controls**: find out why it feels unresponsive (a delay
   between the press and the release, a slow claw animation, floaty gravity or high
   damping, slow rotation, a snapshot or interpolation delay for the local player)
   and measure it: press-to-fall-start time, fall time from the crane to the tower,
   rotation response. Target: the object falls on the same frame as the press, falls
   briskly (stronger gravity, low damping), rotation snaps in 0.08 s steps with a tiny
   overshoot, and objects settle quickly instead of wobbling forever (but towers can
   still topple dramatically). Keep it deterministic and keep the planck setup rules.
2. **Short rounds**: 60 s by default (a lobby setting: 45, 60, 90). The crane speeds
   up in the last 15 s and the music-like tick gets faster: a tense finish.
3. **Fair finale** (contract "Ending"): at time up, "Time!", the cranes stop and
   take their objects back (nothing new is dropped), the world settles (up to 3 s,
   ending early when everything rests), then the height is measured. A collapse just
   before the end therefore counts honestly, and so does an object still falling
   onto the tower.
4. **Epic measuring**: a measuring tape runs up each tower, one lane at a time from
   the lowest to the highest (the camera of each lane follows the tape), the number
   counts up with ticks, the rank badge drops in, the avatar in the cab reacts; the
   tallest tower gets the spotlight, confetti and the winner banner. In teams, sum
   the heights per team with a combined bar. Keep the whole finale within 8 s (faster
   lanes for 8 players: measure several lanes at once in the last steps).
5. **Fun but competitive**: report against the "Fun and game feel" checklist, and keep
   bots ordered hard > normal > easy with the new physics.

## Checks

1. `node --test tests/` passes (add tests: no input is accepted in the finale; the
   measured height is taken after the settle; the finale ends within 8 s);
   tower passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots during play and at three moments of the finale (8 players). Delete
   profiles.
