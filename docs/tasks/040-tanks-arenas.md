# 040: Ricochet Tanks: arenas that are fun

## Playtest feedback

"The tank game is fun, but the map is horrible: the maze is super boring, the maps
need more interactive elements." Also: "the games have to feel really engaging and
fun."

Read first: `AGENTS.md`, `docs/style-guide.md` ("Fun and game feel"), `docs/props.md`,
`src/props/README.md`, `docs/games/tanks.md`, all of `games/tanks/`.

## Files

Change: `games/tanks/**`, `tests/tanks*.test.mjs`. Use the props library; do not
change it (report anything it is missing under Questions).

## Requirements

1. **Replace the random grid maze with designed arenas**: at least 6 hand-made arena
   layouts (symmetric, readable, with a center to fight over, lanes, bank-shot angles
   and cover of different sizes, open areas and tight spots), plus variations by
   mirroring and by the rng choosing among prop variants. Walls get shape variety
   (L-blocks, pillars, diagonal walls at 45 degrees for interesting bounces, low
   walls that block tanks but not shells, if the design is clear).
2. **Interactive elements** from the library where they make fights better:
   teleporters (shots go through too), crates (cover that breaks), explosive barrels
   (chain reactions), switches and gates (open a lane), mirror walls and bumpers
   (trick shots), conveyors and mud (movement choices), pickup pedestals with tank
   power-ups (choose 3 to 4 that are fun and fair, for example triple shot, shield,
   speed, a homing missile with a visible lock warning).
3. **Rounds stay tense**: if a round runs long, the arena shrinks or sudden death
   starts (with a clear warning), so nobody waits long.
4. Bots understand the props (teleport shots, avoiding barrels when near, shooting
   barrels next to enemies, using switches, grabbing power-ups) at difficulty-fitting
   levels.
5. The ranking, rounds and teams rules stay as designed. Report against the "Fun and
   game feel" checklist.

## Checks

1. `node --test tests/` passes; tanks passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. A screenshot of every arena mid-round with 8 bots, looked at critically: would
   friends want to play this map again? Delete profiles.
