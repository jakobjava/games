# 047: Thruster Rush: the complete game

Build the complete game from `docs/games/thruster.md` in two parts: part A
(simulation, bots, tests, placeholder render) and then part B (graphics, effects,
sounds, HUD, goal celebration, finale) when the orchestrator asks for it.

Read first: `AGENTS.md`, `docs/games/thruster.md` (follow it), `docs/game-contract.md`
(all, including "Ending: settle and finale"), `docs/style-guide.md` (all, especially
"Readability first", "Sound" and "Fun and game feel"), `docs/props.md` and
`src/props/README.md` (the course uses props), `src/gfx/finale.js`, `games/brawl/` and
`games/tanks/` (complete 2D examples).

## Part A: simulation

Create `games/thruster/` (game, simulation files, `bot.js`, placeholder render,
`README.md`), `tests/thruster.test.mjs`, and a registry entry with all metadata, a
`thumb` loader (part B draws the thumbnail; a simple placeholder thumb is fine in A),
and `hidden: true`.
1. Everything in the design's controls, rules, course generation and bots sections.
2. The flight feels great: a crisp, readable burst on every tap, a satisfying arc,
   bumps that hurt your speed but never feel random, and a camera that scrolls
   smoothly (no jitter at any refresh rate).
3. The view within budget with 8 players; events for every effect; feed lines.
4. Tests for the core rules (thrust, the off-screen elimination, bumps, pickups,
   ranking, the time-out ranking by distance).
5. A temporary balance script: rounds by difficulty; hard should survive longest
   most of the time, and rounds last 60 to 150 s.

## Part B: graphics and feel

The look, the effects and the finale from the design; the thumbnail; sounds
per the "Sound" rules; 60 fps with 8 players. Do not change the simulation.

## Checks (both parts)

`node --test tests/` passes; thruster passes `check-game.mjs`; the color,
`Math.random` and `console.log` greps print nothing; in part B, screenshots during
play, an elimination and the finale (delete profiles), looked at critically
against the "Fun and game feel" checklist.
