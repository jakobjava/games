# Roadmap

The work is split into small tasks. The orchestrator writes each task as
`docs/tasks/NNN-name.md` and hands it to the coding agent. Then it reviews and tests
the result and commits it. A task is accepted only if it follows `AGENTS.md`.

## Task file format

```
# NNN: Title
Goal: one or two sentences.
Read first: the docs and existing files that matter.
Files to create/change: exact list. Nothing else may change.
Requirements: numbered, testable.
Out of scope: what not to do.
Checks: commands to run and what they must show.
```

## Game mix

We want a mix of quick, simple games that anyone can play at once (one or two
buttons, short rounds, chaos), and games that reward real skill (aim, movement,
tactics, mastery over many rounds). Every new game is labeled **simple** or
**skill** in its design doc. We also want a good mix of **2D** and **3D** games.
The Olympiad's random draw alternates kinds and dimensions where it can, and the
host can filter by both (see `olympiad.md`).

## Phase 1: Foundation

| # | Task | Result |
|---|---|---|
| 001 | Restructure into a single-page app | `index.html` + `src/main.js` with a scene switcher. Move `shared/net.js` to `src/net/`. Remove the old `template/`, `shared/` and `new-game.sh`, and all emojis. |
| 002 | Engine basics | `engine/rng.js`, `math.js`, `collide.js`, `loop.js` (fixed 60 Hz step, render with alpha) |
| 003 | Input | `engine/input.js`: keyboard and mouse to the Input shape, press counters, pointer in logical coordinates |
| 004 | Palette, renderer, text, fonts | `gfx/palette.js`, `renderer.js` (1920x1080 scaling, letterbox), `text.js`, self-hosted Fredoka and Nunito |
| 005 | Avatar | `gfx/avatar.js` with expressions, squash and stretch, slot symbols; a dev page that shows all 8 slots and every expression |
| 006 | Effects | `gfx/particles.js`, `camera.js` (shake, follow), `r.shadow`, `r.shape`, `r.nameTag` |
| 007 | Headless game checker | `tools/check-game.mjs`, plus a tiny `games/dummy/` that passes it |
| 008 | Match runner, solo | `scenes/match.js`: intro card, countdown, play, results. Runs a game offline with bots. |
| 009 | Netcode | `net/clock.js`, `net/sync.js`: input upload, snapshots, interpolation, prediction. A match with 2+ tabs works. |
| 010 | Home and lobby | `scenes/home.js`, `scenes/lobby.js`: names, slots, teams, bots, difficulty, ready state; Quick play (pick one game) and Olympiad setup (pick games or random) |
| 011 | Sound | `audio/sfx.js` with the style guide's sound set, volume setting |

## Phase 2: First games

| # | Game | Why first |
|---|---|---|
| 012 | **Chaos Golf** (ffa + teams), design in `docs/games/golf.md` | Light on netcode (no prediction needed). Tests the whole pipeline end to end. |
| 013 | **Brawl Ring** (WASD + mouse, ffa + teams, showdown) | Real-time arena that proves the netcode and prediction |

## Phase 3: Olympiad

| # | Task |
|---|---|
| 014 | `olympiad/olympiad.js`: rounds, scoring, multipliers, showdown (with Node tests) |
| 015 | Voting and the standings screen with podium |
| 017 | Game filters: `kind` and `dimension` metadata, Olympiad filters and alternation, lobby UI |

## Phase 4: More games

Each game gets its own design spec in `docs/games/<id>.md`, written by the orchestrator first.
The balance of ffa and team games is decided per game.

Ideas pool (ffa / teams):
- Twin-stick shooter rounds: ffa + teams
- Capture zones: teams
- Top-down racing: ffa
- Floor breaker (break the floor under others): ffa + teams
- Prop hunt (hide as objects, seekers search): teams
- Platformer race: ffa
- Co-op wave survival with individual scores: teams (everyone vs waves)
- Dodgeball: teams
- Ricochet tanks: ffa + teams, showdown
- Sheep herding: teams
- Hot fuse (bomb tag): ffa
- Quick one-button breathers: quickdraw, pump, hop

## Phase 5: 3D

| # | Task | Result |
|---|---|---|
| 020 | 3D foundation | three.js vendored in `assets/vendor/` (MIT, pinned version), a WebGL layer under the 2D canvas (HUD, name tags and cards stay 2D), toon materials (3-step shading) with ink outlines, the palette in 3D, and a dev page |
| 021 | 3D avatar | the bean avatar as a 3D model with the same eyes, expressions, slot symbols and squash, matching the 2D avatar side by side |
| 022 | First-person input | pointer lock, `look: {yaw, pitch}` in the input (client-owned angles), a sensitivity setting, a contract update |
| 023 | 3D engine helpers | AABB world collision, capsule movement with jumping and stepping, raycasts against the world and players, a waypoint graph for bots |
| 024 | Lag compensation | the host keeps 1 s of player position history and checks hitscan shots against the shooter's view time; 30 Hz snapshots for games that ask for it |
| 025+ | Blaster Arena | the FPS: design in `docs/games/blaster.md` |

3D game ideas after that: marble race, kart racing, 3D platformer race, 3D sumo.
