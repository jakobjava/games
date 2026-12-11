# 035: Drift Derby: much better bots, more and harder tracks

Goal: racing is fun, but too easy to win, and needs more and longer, more complicated
tracks.

## Playtest feedback

"The racing game is quite fun but needs a lot better bots (it is way too easy to
win); there also have to be more tracks, with longer and more complicated ones."

Read first: `AGENTS.md`, `docs/games/racing.md`, all of `games/racing/`.

## Files

Change: `games/racing/bot.js` (and helpers), `games/racing/tracks/*.js`,
`games/racing/render/*` only where new tracks need theme support (the track drawing
must work for the new tracks), tests. Do not change the kart physics.
Note: another agent is changing the background and HUD code of every game's render at
the same time (full-window rendering); keep your render changes minimal.

## Requirements

1. **Bots**: a proper racing line per track (precomputed, optimizing the curve
   through each corner using the track width), speed planning that brakes before
   corners based on curvature, drifting through suitable corners with the right timing
   for boost level 2 or 3, boost pad use, recovery after bumps, and overtaking
   (taking a different line when blocked). Hard bots must be genuinely hard to beat for
   a good human (near-optimal lap times); normal clearly slower; easy beatable.
2. **Tracks**: add at least 3 new tracks, longer (about 1.5-2x the current ones) and
   more complicated: chicanes, hairpins, S-bends, crossovers (bridges or tunnels
   drawn as layered roads), elevation hints, and shortcuts with real risk. Keep the
   3 old tracks (they are good warm-ups). Themes may repeat with new layouts, or add a
   new theme from the palette (for example a city night or a lava canyon).
3. Report lap times per difficulty on every track and compare them to the best lap
   time of a scripted "perfect line" driver (the bot at hard with zero noise).

## Checks

1. `node --test tests/` passes; racing passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. A screenshot of each new track (overview or minimap plus play), named in the
   report; delete profiles.
