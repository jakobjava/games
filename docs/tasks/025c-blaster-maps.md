# 025c: Blaster Arena, map detail and layout pass

Goal: the three maps work, but they look plain (big empty floors, flat boxes) and
their themes barely show. Make them look and play like real arena maps, while staying
clean and readable.

Read first: `AGENTS.md`, `docs/games/blaster.md` ("Maps"), `docs/style-guide.md`
("Readability first", "Look"), all of `games/blaster/` (maps, render, bots),
`src/engine/world3d.js`, `src/engine/nav3d.js`.

## Files

Change: `games/blaster/maps/*.js`, `games/blaster/render/*.js` (theme props and
detail), `tests/blaster.test.mjs` if map tests need updates. Rules and weapons stay
unchanged.

## Requirements

1. **Layout**: each map gets real structure: three readable lanes, cover at sensible
   distances (no open field longer than about 25 m without cover), high ground with
   ramps and a cost, flank routes, and sightlines for the Longshot that can be
   contested. Remove big empty floor areas.
2. **Theme props** (solid blocks in the map data where they are cover, decoration-only
   meshes where they are not): Rooftops: vents, water tanks on legs, AC units, a
   skybridge, roof edges with railings, a city skyline backdrop. Toy Factory: conveyor
   belts, giant toy blocks, crates, a central press, pipes. Frost Yard: ice walls, a
   frozen fountain in the middle, snowdrifts, a frosty hedge maze corner, a pine
   backdrop.
3. Keep the bold cartoon style: toon materials, ink outlines on props, the palette.
   Decoration must never hide players or make it hard to see who is where.
4. The bots still navigate well: rebuild and check the nav graphs, and rerun the
   balance script (rounds end by the score limit most of the time).
5. Performance stays at 60 fps with 8 players: merged geometry, instancing for
   repeated props.

## Checks

1. `node --test tests/` passes; blaster passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Spectator and first-person screenshots of each map (before and after), named in the
   report. Look critically: would you want to play on this map?
