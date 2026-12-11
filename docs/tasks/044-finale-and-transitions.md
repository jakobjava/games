# 044: Epic endings (shared finale kit) and short transitions

## Playtest feedback

"The ends of the games have to feel a bit more epic (in the stacking game, for
example, there needs to be a cool measuring animation for every individual player).
This should all be fun but competitive. Do not make the transition times between the
games in the Olympiad too long."

Read first: `AGENTS.md`, `docs/game-contract.md` (the new "Ending: settle and finale"
section), `docs/olympiad.md` (the new timings), `docs/style-guide.md`,
`src/match/*.js`, `src/scenes/match*.js`, `src/scenes/standings*.js`,
`src/scenes/vote.js`, `src/olympiad/*.js`, `src/gfx/*.js`, `src/audio/sfx.js`.

## Files

Create: `src/gfx/finale.js` (and a helper file if it grows), tests. Change:
`src/match/*.js`, `src/scenes/match*.js`, `src/scenes/standings*.js`,
`src/scenes/vote.js`, `src/olympiad/*.js`, `src/audio/sfx.js`, `dev/` (a finale
preview page). Do not change any game (each game gets its finale in its own task).

## Requirements

1. **Finale kit** (`src/gfx/finale.js`), documented with JSDoc and a usage example at
   the top: a big "Time!" banner (and "Finish!"/"Knockout!" variants), a spotlight on
   a point or a lane, a drumroll that builds and a reveal hit (in `sfx.js`), a number
   count-up with a satisfying tick, a rank badge that drops in (1st, 2nd...), a winner
   banner with the player's avatar and color, confetti in player colors, and avatar
   reactions. Everything eases in, readable, no clutter, nothing flashes faster than 3
   per second. All pure drawing from time values (deterministic for every machine).
2. **Framework results card**: shortened to about 4 s (or until every human presses
   continue); in the Olympiad it is skipped, and the match goes straight to the
   standings.
3. **Olympiad transitions**: standings about 6 s or until every human (or the host)
   continues; vote 8 s, ending early once everyone has voted; from a game's finale
   end to the next intro card at most about 10 s plus the vote. A small "Continue"
   hint with the key (Space or click) on these screens, and a visible countdown bar.
   Measure the transition times in a headless test and report them.
4. **Fallback**: games that do not have a finale yet get a simple generic one from the
   framework (a "Time!" banner and the ranking reveal from last to first with the kit,
   about 4 s), so every game ends better right away.
5. `dev/finale.html`: a preview of every kit element and the generic finale with 8
   bots.

## Checks

1. `node --test tests/` passes; every game passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots of the finale preview at a few moments, a standings screen, and the
   vote screen. Delete profiles.
