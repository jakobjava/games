# 032: Marble Run: the complete game

Goal: build the complete game from its design in two parts, in this order. Part A in
the first run, part B when the orchestrator asks for it.

Read first: `AGENTS.md`, `docs/games/marble.md` (follow it), `docs/game-contract.md`
(all of it), `docs/style-guide.md` (all, especially "Readability first" and the
you-marker), `src/engine/*.js`, `src/gfx/*.js`, `src/gfx3d/*.js`, `games/blaster/` and `games/dummy3d/` (3D examples).

## Part A: simulation

Create `games/marble/` with `game.js`, the simulation split into sensible files, `bot.js`,
a placeholder `render.js` and `README.md`; `tests/marble.test.mjs`; and a registry entry with
all metadata and `hidden: true`.
1. Everything in the design's controls, rules, courses and bots sections.
2. The view stays within the contract's budget with 8 players.
3. Events for every effect the design implies, and `feed` lines in the style guide's tone.
4. Tests for the core rules, and `predictSelf` matching `step`.
5. A temporary balance script (not committed): bot rounds by difficulty; report the
   results; hard should win most.
Checks: `node tools/check-game.mjs marble` passes; `node --test tests/` passes; the color,
`Math.random` and `console.log` greps print nothing.

## Part B: graphics and feel

Replace the placeholder with the real look per the design ("Look and readability"),
with effects from the events, sounds from `src/audio/sfx.js`, and the HUD. Split the
render into `games/marble/render/*.js`. Do not change the simulation. 60 fps with 8
players.
Checks: as in part A, plus screenshots (with `dev/preview.html?game=marble&bots=8&me=<slot>` and `camera=first` if useful, deleting Firefox profiles per AGENTS.md section 7) looked at critically, named in the report.
