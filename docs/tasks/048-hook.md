# 048: Hook Rush: the complete game

Build the complete game from `docs/games/hook.md` in two parts: part A
(simulation, bots, tests, placeholder render) and then part B (graphics, effects,
sounds, HUD, finale) when the orchestrator asks for it.

Read first: `AGENTS.md`, `docs/games/hook.md` (follow it), `docs/game-contract.md`
(all, including "Ending: settle and finale"), `docs/style-guide.md` (all, especially
"Readability first", "Sound" and "Fun and game feel"), `docs/props.md` and
`src/props/README.md` (the course uses props), `src/gfx/finale.js`, `games/brawl/` and
`games/tanks/` (complete 2D examples).

## Part A: simulation

Create `games/hook/` (game, simulation files, `bot.js`, placeholder render,
`README.md`), `tests/hook.test.mjs`, and a registry entry with all metadata, a
`thumb` loader (part B draws the thumbnail; a simple placeholder thumb is fine in A),
and `hidden: true`.
1. Everything in the design's controls, rules, courses and bots sections.
2. The swing feels great: an instant hook on press, a clear highlight on the target
   anchor, a satisfying pendulum with real momentum, a long flight on a well-timed
   release, and a camera that follows smoothly (no jitter at any refresh rate).
   Courses are hand-designed with care: a rhythm of swings, a few tricky gaps,
   shortcuts with a real trade-off.
3. The view within budget with 8 players; events for every effect; feed lines.
4. Tests for the core rules (rope physics, the anchor choice, the anchor steal,
   respawn at checkpoints, finish and ranking by progress).
5. A temporary balance script: races by difficulty; hard should win most, and every
   difficulty finishes each course.

## Part B: graphics and feel

The look, the effects and the finale from the design; the thumbnail; sounds
per the "Sound" rules; 60 fps with 8 players. Do not change the simulation.

## Checks (both parts)

`node --test tests/` passes; hook passes `check-game.mjs`; the color,
`Math.random` and `console.log` greps print nothing; in part B, screenshots during
play (a swing and a flight) and the finale (delete profiles), looked at critically
against the "Fun and game feel" checklist.
