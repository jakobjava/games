# 019b: Golf fixes from the first playtest

Goal: fix what felt unfair or confusing in the first real playtest. The real-time
style stays: everyone plays at once, and balls still bump each other.

Read first: `AGENTS.md`, `docs/games/golf.md`, `docs/style-guide.md` (especially
"Readability first"), all of `games/golf/`, `tests/golf.test.mjs`.

## Playtest feedback (from the players)

1. Players who start in the middle of the tee get hit by other balls almost
   immediately and are then stuck waiting. That feels unfair and makes no sense.
2. A cup with the flag seemed to be enterable from one side only, and that was hard
   to see.
3. Some holes do not make sense: you simply go around the interesting parts.
4. In general: easy to read, no clutter unless it helps.

## Files

Change: `games/golf/*.js`, `games/golf/holes/*.js`, `games/golf/render/*.js`,
`games/golf/README.md`, `tests/golf.test.mjs`. You may update `docs/games/golf.md`'s
"Rules" and "Holes" sections ONLY through your report (put the proposed text there).

## Requirements

1. **Tee**: the balls start spread out on the tee (a row or a small arc with at least
   3 ball diameters between them, never overlapping), not in a cluster. A ball that has
   not been shot yet on this hole is a "ghost": it does not collide with other balls,
   and other balls pass through it. It becomes solid after its owner's first shot. Draw
   ghost balls slightly transparent, so this is readable.
2. **Cup**: find out why a cup seemed enterable from one side only. Check whether the
   physics is asymmetric (the flag pole or the cup edge acting as a collider, or lip-out
   depending on direction) and fix any asymmetry so a slow ball can drop in from every
   direction. If the cause is a hole layout (a cup tucked behind walls with one
   opening), keep the layout only if the opening is obvious at a glance: draw the cup
   with a clear rim, and make walls around it unmistakable. Report what the cause was.
3. **Holes**: redesign the 9 holes so that the interesting elements (windmills,
   movers, teleporters, slopes, conveyors, bumpers, sand, water) sit on the way to the
   cup or offer a real shortcut with real risk. There should never be an easy, boring
   route around them. Holes may be smaller and denser. Each course still has a clear
   difficulty curve. Keep every hole fair and readable.
4. **Readability**: review the whole golf screen with "Readability first" in mind
   (HUD, effects, aim lines of others). Remove or tone down clutter, and list what you
   changed.
5. Bots must handle the new holes: rerun the tuning script from 012a and report the
   averages (hard near par, normal about +1, easy about +2).

## Checks

1. `node --test tests/` passes (add tests for ghost balls and for sinking from all four
   directions); golf passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots of every hole (mid-play with 8 bots), named in the report. Look at each
   one critically: is the intended route clear, and is the interesting part
   unavoidable or a tempting risk?
