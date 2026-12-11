# 007: Simulation core and headless game checker

Goal: one module that runs any game per the contract (used by the host in the
browser and by tests in Node), plus `tools/check-game.mjs`, which plays a game with
bots and fails on contract violations.

Read first: `AGENTS.md`, `docs/game-contract.md` (all of it), `docs/architecture.md`
("Testing"), `src/engine/rng.js`, `src/engine/input-state.js`.

## Files

Create: `src/engine/sim.js`, `tools/check-game.mjs`, `games/dummy/game.js`,
`games/dummy/README.md`, `tests/sim.test.mjs`.
Do not register the dummy game in `games/registry.js`.

## Requirements

1. **`src/engine/sim.js`** (pure, Node-safe):
   `createSimulation(game, { players, teams = [], mode, seed, settings = {} })` returns:
   - `state` (getter), `tick`, `time`
   - `step(humanInputs)`: `humanInputs` is `{ [playerId]: Input }` for humans.
     Bots get their input from `game.bot(state, id, ctx)`, with a per-bot `memory`
     object and a per-bot `rng.fork(id)`. Every input goes through `sanitizeInput`.
     Players with no input get `emptyInput()`. Then it calls
     `game.step(state, inputs, ctx)` and advances `tick` (`time = tick * dt`,
     `dt = 1/60`).
   - `isOver()`, `results()`, `view()` (`game.view` or the state itself)
   - `drainEvents()`: the events emitted via `ctx.emit` since the last drain, as
     `[{ type, data, tick }]`
   - The ctx passed to the game matches the contract exactly (`mode`, `players`,
     `teams`, `rng`, `dt`, `tick`, `time`, `emit`, `settings`, plus `memory` for
     `bot()`). `emit` throws outside `step`. The game rng is
     `createRng(seed).fork('game')`.
2. **`tools/check-game.mjs <id> [--seed n]`**: loads `games/<id>/game.js` and runs
   rounds for every supported mode, with 1, 2, 4 and 8 participants (raised to
   `players.min`, capped at `players.max`). All participants are bots with mixed
   difficulties; teams are split evenly between 2 teams. It fails, with a clear
   message per problem, when:
   - the metadata is missing or invalid (every contract field, types, `id` equal to
     the folder name)
   - anything throws
   - a round does not end within `roundSeconds * 1.5` simulated seconds
   - the ranking does not contain every participant exactly once, or `teamRanking`
     is wrong in teams mode, or `bonus` is outside 0-20, or there are more than 3
     highlights
   - the state is not JSON-safe (a round trip through JSON must equal the state;
     checked every 60 ticks)
   - the view JSON is over 4096 bytes at any check, or averages over 2048 bytes
   - two runs with the same seed end in a different final state (determinism)
   - the game's folder source contains `Math.random`, `Date.now`,
     `performance.now`, `document.`, `window.` or `console.log`
   - `games/<id>/README.md` is missing

   On success it prints one line per run (mode, count, seconds simulated, average
   and max view bytes, average step ms) and `PASS <id>`. Exit code 0 means pass, 1
   means fail.
3. **`games/dummy/`**: a tiny game used to prove the pipeline. Players are circles
   that move with `move`. Coins spawn randomly, and touching one scores a point.
   The round ends after 20 s; ranking by score, with ties grouped. It supports `ffa`
   and `teams` (team score = sum), and players 1-8. The bot walks to the nearest coin,
   with reaction delay and aim noise by difficulty. `render` draws simple circles with
   `r.shape`, using palette colors. It must pass the checker.
4. **`tests/sim.test.mjs`**: the sim calls bot/step in the right order; bots get
   separate memory; `emit` outside step throws; events drain; same seed gives the
   same state.

## Checks

1. `node tools/check-game.mjs dummy` prints `PASS dummy`, exit 0.
2. A broken copy of the dummy game (one that uses `Math.random`, made in a temp
   folder under `games/` and deleted afterwards) makes the checker exit 1.
3. `node --test tests/` passes.
4. `grep -rn 'Math.random\|console.log' src games tools` prints nothing (the checker's
   own source may contain these words only inside its list of forbidden patterns).
