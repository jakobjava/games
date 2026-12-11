# 038b: Blaster Arena: maps that are fun

## Playtest feedback

"The map is a bit boring." Also: "the games have to feel really engaging and fun."

Read first: `AGENTS.md`, `docs/style-guide.md` ("Fun and game feel"), `docs/props.md`,
`src/props/README.md`, `docs/games/blaster.md`, all of `games/blaster/`.

## Files

Change: `games/blaster/**`, tests. Use the props library; do not change it (report
missing parts under Questions).

## Requirements

1. Rework the three maps (and add a fourth, compact one for 2 to 4 players) around
   strong fun ideas: verticality with jump pads to high ground, teleporters for fast
   rotations, explosive barrels at choke points, gates with switches that open a
   flank, a moving platform or two, pickup pedestals for health and an "overcharge"
   power-up in contested spots. Each map has a memorable landmark and a clear center.
2. Classic arena design: three lanes, loops (no dead ends), cover every few meters,
   sightlines for the long-range weapon that can be contested, spawn areas that are
   safe for a moment but not campable.
3. Bots use the props (jump pads and teleporters in their nav graph, shooting barrels
   near enemies, contesting power-ups).
4. Report against the "Fun and game feel" checklist.

## Checks

1. `node --test tests/` passes (including the bots-never-overlap-solids test from
   038a); blaster passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Overview and first-person screenshots of every map; look at them critically.
   Delete profiles.
