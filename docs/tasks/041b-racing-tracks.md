# 041b: Drift Derby: creative tracks

## Playtest feedback

"All tracks are still very bad, boring and too short; they should be creative."
Also: "the games have to feel really engaging and fun."

Read first: `AGENTS.md`, `docs/style-guide.md` ("Fun and game feel"), `docs/props.md`,
`src/props/README.md`, `docs/games/racing.md`, all of `games/racing/` (including the
optimizer from 041a).

## Files

Change: `games/racing/**`, tests. Use the props library; do not change it.

## Requirements

1. Replace all tracks with at least 6 new ones. A lap takes 35 to 60 seconds for a
   good driver; a race is 3 laps. Every track has a strong theme and at least two
   signature moments that friends will talk about. Concepts (adapt freely):
   - **Backyard Rally** (the friendly first track): wide sweepers for learning drifts,
     one jump pad over a garden pond, a sprinkler-wet ice patch.
   - **Construction Site**: jump pads over gaps, conveyor belts that help or hurt,
     mud, a swinging wrecking ball (a moving block) to time.
   - **Neon City**: a figure-eight with an overpass, a teleporter shortcut through a
     subway, crossing traffic (moving blocks) at an intersection.
   - **Glacier Pass**: ice sections that demand careful drifting, a narrow bridge,
     a split path where the short way is icy and the long way is grippy.
   - **Lava Foundry**: boost strips over lava bridges, explosive barrels at a risky
     shortcut, a spinner gate.
   - **Pinball Park**: bumpers, spinners and boost strips: chaos that still rewards
     the clean line.
2. Track shapes with real variety: hairpins, chicanes, fast sweepers, S-bends,
   crossings, split paths, and risky shortcuts with a real trade-off. Never one long
   oval-like loop. Width varies (wide sections for overtaking, narrow ones for tension).
3. Props interact with karts (jump pads give a short airtime with a shadow and a
   landing squash; karts in the air pass over others).
4. Run the 041a optimizer on every new track and commit its data; report lap times
   by difficulty.
5. **Crossings read as 3D**: a bridge is clearly above the ground road: a lighter deck,
   side walls with railings, a soft drop shadow on the road below, darker supports,
   and a darker underpass. No hairline seams anywhere (041a left a thin diagonal line
   near the Magma Canyon crossing).
6. **Hard bots must be hard**: the 041a optimizer improved hard bots by only 3 to 17
   percent, from 122 candidates per track. Make the search much stronger (more
   candidates, a local refinement around the best, and searching drift start and
   release points per corner), and report how far the result is from a theoretical
   bound (for example, the lap time at top speed along the shortest line).
7. Report against the "Fun and game feel" checklist.

## Checks

1. `node --test tests/` passes; racing passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. A screenshot of every track (overview or minimap plus a signature moment),
   looked at critically: is this track fun and memorable? Delete profiles.
