# 019a: Brawl readability, and the shared "you" marker

Goal: brawl must be easy to read in 8-player chaos. Remove the name tags, and make
your own character easy to find. The "you" marker becomes a shared helper that every
game can use.

Read first: `AGENTS.md`, `docs/style-guide.md` (especially the new "Readability
first" section), `games/brawl/render/*.js`, `src/gfx/decor.js`, `src/gfx/renderer.js`.

## Files

Change: `games/brawl/render/*.js`, `src/gfx/decor.js`, `src/gfx/renderer.js`
(wire up `r.youMarker`), `dev/effects.js` (show the marker).

## Requirements

1. **`r.youMarker(x, y, opts)`** in `decor.js`: an `accent` ring on the ground around
   the feet (an ellipse about 1.5x the avatar width, 4 px, with a soft slow pulse of
   the ring's alpha between 0.6 and 1), plus a small `accent` chevron pointing down,
   floating above the head with a gentle bob. `opts`: `{ scale, alpha, time }`. Draw
   the ring under the avatar (before it) and the chevron after it: provide
   `youMarker.ground(...)` and `youMarker.top(...)`, or two functions, whichever is
   clearer.
2. **Brawl**: remove the name tags completely. Show damage % only as a small number
   under the local player's avatar, and on others only while they are above 100% (in
   `danger`, small). The top-left HUD list stays as it is.
3. **Brawl**: draw the "you" marker for the local player (`ctx.myId`). Draw the local
   player's avatar last among the avatars, so it is never hidden behind others.
4. Look at the whole brawl screen with "Readability first" in mind and remove or tone
   down anything that adds clutter without helping (list what you changed).

## Checks

1. `node --test tests/` passes; brawl passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Before and after screenshots at about 12 s with 8 bots. In `dev/preview.html`, add
   a `&me=<slot>` option that treats that participant as the local player, so the
   marker shows.
