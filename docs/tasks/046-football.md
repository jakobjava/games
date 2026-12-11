# 046: Bean Football: the complete game

Build the complete game from `docs/games/football.md` in two parts: part A
(simulation, bots, tests, placeholder render) and then part B (graphics, effects,
sounds, HUD, goal celebration, finale) when the orchestrator asks for it.

Read first: `AGENTS.md`, `docs/games/football.md` (follow it), `docs/game-contract.md`
(all, including "Ending: settle and finale"), `docs/style-guide.md` (all, especially
"Readability first", "Sound" and "Fun and game feel"), `docs/props.md` and
`src/props/README.md` (pitches use props), `src/gfx/finale.js`, `games/brawl/` and
`games/tanks/` (complete 2D examples).

## Part A: simulation

Create `games/football/` (game, simulation files, `bot.js`, placeholder render,
`README.md`), `tests/football.test.mjs`, and a registry entry with all metadata, a
`thumb` loader (part B draws the thumbnail; a simple placeholder thumb is fine in A),
and `hidden: true`.
1. Everything in the design's controls, rules, pitches and bots sections, including
   the settle rule at the whistle and golden goal.
2. The ball physics feel great: weighty, with spin-free bounces off walls and posts,
   a clear difference between a touch, a pass and a full shot.
3. The view within budget with 8 players; events for every effect; feed lines.
4. Tests for the core rules (dribble, tackle stun rules, goals, the whistle settle,
   golden goal, ranking).
5. A temporary balance script: bot matches by difficulty; hard teams should win most
   against easy, and matches end with a reasonable number of goals (2 to 8 total).

## Part B: graphics and feel

The look, the goal celebration and the finale from the design; the thumbnail; sounds
per the "Sound" rules; 60 fps with 8 players. Do not change the simulation.

## Checks (both parts)

`node --test tests/` passes; football passes `check-game.mjs`; the color,
`Math.random` and `console.log` greps print nothing; in part B, screenshots during
play, a goal celebration and the finale (delete profiles), looked at critically
against the "Fun and game feel" checklist.
