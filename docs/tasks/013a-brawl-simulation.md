# 013a: Brawl Ring, simulation

Goal: the complete game logic of Brawl Ring, passing the checker. The real graphics
come in 013b. For now `render` is a simple placeholder.

Read first: `AGENTS.md`, `docs/games/brawl.md` (the design; follow it exactly),
`docs/game-contract.md` (including `predictSelf`), `src/engine/*.js` (use them, do not
duplicate them), `games/dummy/game.js`.

## Files

Create under `games/brawl/`: `game.js`, `movement.js` (shared by `step` and
`predictSelf`), `combat.js`, `island.js`, `bot.js`, `render.js` (placeholder) and
`README.md`. Also create `tests/brawl.test.mjs`.
Change: `games/registry.js` (add the brawl entry). If it already has a golf entry from
another branch, keep both.

## Requirements

1. Everything in the design's Controls, Rules and Bots sections, with the numbers as
   given. If a number truly does not work in play, change it and list the change in
   your report.
2. `movement.js`: pure acceleration, friction, dash and stun handling, used by both
   `step` and `predictSelf`, so prediction matches the host.
3. `island.js`: hex grid helpers (axial coordinates, tile centers, "is this point
   over an intact tile", edge-tile detection). The tile states in the view are a
   compact string (one character per tile).
4. The view stays under 2 KB with 8 players, with rounded values. It includes per
   player: id, x, y, vx, vy, facing, damage, state flags (charging and charge,
   blocking and block meter, stunned, dashing, falling, out) and the glove animation
   phase.
5. Events: `jab`, `smash`, `block`, `blockBreak`, `dash`, `crack`, `tileFall`, `fall`,
   `ko`, and `feed` lines in the design's tone.
6. Tests: knockback scaling with damage; block in front versus from behind; the block
   meter breaking; a dash cooldown; falling when the tile under you is gone; the center
   tile never falls; a KO credited to the last hitter within 3 s; teams with no
   friendly damage but a push; `predictSelf` matching `step` movement for the same
   inputs (no other players).
7. Balance check (in a temporary script, not committed): run 20 rounds with 8 bots
   (mixed difficulties). Report the average round length and how often hard, normal
   and easy bots win. Hard should win most, and rounds should mostly end by knockouts
   before 120 s.

## Checks

1. `node tools/check-game.mjs brawl` prints `PASS brawl`.
2. `node --test tests/` passes.
3. The color, `Math.random` and `console.log` greps print nothing.
