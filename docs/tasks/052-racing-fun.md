# 052: Drift Derby: make it fun

## Playtest feedback (the third time racing was criticized; this must land)

"The racing game is still very bad: the drifting does not really do anything (maybe
add a speed bonus); the game is boring (incredibly boring tracks, no interesting
mechanics); you get stuck sometimes at the edges of tracks (walls); you still hear
this annoying clicking sound all the time when a player hits a booster."

Read first: `AGENTS.md`, `docs/style-guide.md` (all, especially "Sound" and "Fun and
game feel"), `docs/games/racing.md`, `docs/props.md`, all of `games/racing/`,
`src/props/events.js`, `src/audio/sfx.js`.

## Files

Change: `games/racing/**`, `tools/optimize-racing.mjs`, tests. Kart physics may change
now (it has to).

## Requirements

1. **Sound, for good**: audit every sound racing plays, including sounds triggered by
   props library events (boost strips, jump pads, bumpers: the library suggests
   names like `propLaunch` that the game plays). Other karts' routine sounds (boost
   pads, boost strips, drift starts, bumps) play only when that kart is near you and
   on screen, at low volume, through one shared limiter (at most 2 such sounds per
   second in total). Add a test that simulates 8 bots for 60 s and counts the sounds
   the local player would hear from other karts: at most about 2 per second.
2. **Drifting matters**: while drifting, the kart turns much tighter and keeps more
   speed through corners than braking; the drift charges a boost (level 1, 2, 3 by
   time, with sparks changing color); releasing gives a clearly noticeable speed
   bonus (level 1 +15% for 0.6 s, level 2 +25% for 0.9 s, level 3 +40% for 1.3 s, as
   a starting point), with a burst, a camera kick and a sound. A good driver drifts
   through every corner; a lap with good drifts is much faster than one without.
3. **Interesting mechanics** (all readable, fair, skill-based):
   - **Slipstream**: driving close behind another kart for 1 s charges a short
     speed boost (shown with wind lines).
   - **Jumps with tricks**: ramps and jump pads give airtime; pressing a key in the
     air does a little trick that gives a boost on landing (fail if you land while
     tricking).
   - **Item boxes**: rows of item boxes on each track; items (choose 4 to 5 that are
     fun and fair, for example a speed boost, a bouncing shell that follows the
     track, an oil slick, a shield, a magnet that pulls you toward the kart ahead).
     Better items for karts further behind (mild catch-up), never decisive alone.
   - **Track features** from the props library where they make racing more
     interesting: moving hazards, split paths, shortcuts that need a boost to clear.
4. **No sticking on walls**: walls deflect and slide the kart along them with a small
   speed loss, never stop it dead or trap it; corners of walls are rounded. A test
   drives into every wall segment at many angles and asserts the kart keeps moving.
5. **Tracks less boring**: every track needs a rhythm of fast sections, drift corners,
   a jump, an item box row and a shortcut; widen boring straights into sweepers or
   add features to them. Report for each track what makes it fun.
6. Rerun the optimizer and rebalance bots for the new mechanics (they drift, draft,
   use items and do tricks).

## Checks

`node --test tests/` passes (including the sound and wall tests); racing passes
`check-game.mjs`; the color, `Math.random` and `console.log` greps print nothing;
screenshots of drifting with sparks, a boost, an item in use and a jump (delete
profiles). Report against the "Fun and game feel" checklist honestly.
