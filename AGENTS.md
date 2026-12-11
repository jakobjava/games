# Rules for coding agents

You are implementing tasks in a browser party-game project. An orchestrator writes the
specs and reviews your work. These rules are strict. If you break one, the task is
rejected and you redo it.

Read these before every task:

- `docs/architecture.md`: how the app is built
- `docs/game-contract.md`: the exact interface every game implements
- `docs/style-guide.md`: visuals, UI and text
- `docs/olympiad.md`: the multi-game mode (only when the task touches it)
- the task file you were given (`docs/tasks/NNN-*.md`)

## 1. Scope

1. Do exactly what the task file asks. Nothing more.
2. Only create or change the files the task lists. If another file must change, stop and
   say so under "Questions" in your report. Do not change it.
3. Do not refactor, rename, reformat or "clean up" code the task does not mention.
4. Never edit `AGENTS.md` or anything in `docs/`. Those belong to the orchestrator.
5. Never run `git commit`, `git push` or any other git command that changes history.
   The orchestrator handles git.
6. If the task is ambiguous, pick the simplest reading that follows these rules, and
   list the assumption in your report.

## 2. Technology

1. Plain JavaScript ES modules, run directly by the browser. No build step, no bundler,
   no TypeScript, no npm packages, no frameworks.
2. No new external code. The only third-party imports are Trystero (only inside
   `src/net/`) and three.js from `assets/vendor/three/` (only inside `src/gfx3d/` and
   the render code of 3D games), and planck.js from `assets/vendor/planck/` (only in
   the simulation code of physics games, see the contract). Never edit vendored
   files. No CDN links, no web fonts from the internet, no analytics.
3. Target: desktop Chrome and Firefox, current versions. PC only, keyboard and mouse.
   Do not add touch or mobile code.
4. Assets (fonts, sounds) live in `assets/` and are only added when a task says so.
   Graphics are drawn in code, with no image files unless a task says otherwise.

## 3. Code style

1. 2-space indent, single quotes, semicolons, `const` by default, `let` when needed,
   never `var`.
2. Files stay under about 400 lines. Split by responsibility when they grow. If the
   task's file list leaves no room to split, you may add helper files in the same
   folder as the file that grew. List them in your report.
3. Exported functions get a short JSDoc comment (what it does, params, return value).
   Comments explain why, not what. No commented-out code.
4. Descriptive names. No abbreviations except the common ones (`x`, `y`, `dt`, `id`,
   `ctx`, `rng`).
5. No `console.log` left behind. `console.warn`/`console.error` only for real problems.
6. Handle errors where they can happen (network, missing player). Do not wrap
   everything in try/catch.

## 4. Simulation rules (game logic)

These apply to the `setup`, `step`, `bot`, `isOver`, `results` and `view` functions of
every game (see `docs/game-contract.md`):

1. No DOM, no `window`, no `document`, no canvas. They must run in Node for testing.
2. No `Math.random()`. Use `ctx.rng`.
3. No `Date.now()`, `performance.now()` or timers. Use `ctx.time` and `ctx.tick`.
4. Game state is plain JSON-compatible data: objects, arrays, numbers, strings,
   booleans and null. No classes, Maps, Sets or functions in state.
5. Snapshots (the output of `view`) stay under 2 KB of JSON for 8 players in normal
   play, and never exceed 4 KB. Round coordinates to 1 decimal place and angles to
   2 decimals.
6. Bots only see what a human player could see. They react with a delay that fits
   their difficulty, and they do not read hidden state.

## 5. Visual and text rules

1. No emojis anywhere: UI, game text, code, comments, file names.
2. Colors only come from `src/gfx/palette.js` (and its `shade`/`tint`/`mix`/`alpha`
   helpers) in JavaScript, and from the CSS variables in `src/styles/base.css` in CSS.
   Those two files are the only places where hex color values may appear.
3. Draw players with the shared avatar (`r.avatar`). Never invent another player
   look.
4. Follow `docs/style-guide.md`: outlines, shadows, motion, typography, layout and
   tone of voice.
5. The logical canvas is 1920x1080. Use logical coordinates. The framework handles
   scaling.
6. Text is English, short and in sentence case. Humor is welcome when it fits the
   style guide's tone.

## 6. Every game must

1. Support 1 to 8 humans. Bots fill the free slots (see `players.min` in the contract).
2. Have a bot that plays the game properly at three difficulties (easy, normal, hard).
3. Declare its modes (`ffa`, `teams` or both) and its controls.
4. End by itself (time limit or win condition) and produce a complete ranking.
5. Include `games/<id>/README.md` with the game's design: goal, rules, controls,
   scoring, bot behavior.
6. Pass `node tools/check-game.mjs <id>` once that tool exists.

## 7. Tools and screenshots

1. Always run long-running or possibly hanging commands with a timeout, for example
   `timeout 60 firefox ...` and `timeout 120 node ...`. Never wait on a background
   process without a time limit.
2. Screenshots: start the server in the background, then run
   `timeout 45 firefox --headless --no-remote --profile "$(mktemp -d)" --window-size=1600,900 --screenshot out.png <url>`.
   If it times out, try once more, then continue and mention it in the report. Do not
   get stuck on screenshots.
3. Every Firefox profile directory you create must be deleted right after its
   screenshot (`p=$(mktemp -d); timeout 45 firefox ... --profile "$p" ...; rm -rf "$p"`).
   Reuse one profile for a series of BiDi captures instead of creating one per shot.
   `/tmp` is small and lives in RAM: never leave screenshots or profiles behind there;
   keep only the screenshots you name in your report, in `/tmp/opencode/`.
4. Stop every server or browser you started before you finish, by its own process id
   (save `$!` when you start it, then `kill <pid>`). Several agents run on the same
   machine at once: never use `pkill`, `killall`, `fuser -k` or `kill` with a name or
   pattern, since that can stop another agent's work.

## 8. Before you finish

1. Run every check the task lists and fix every failure.
2. Search the files you changed for emojis, `Math.random`, `console.log` and color
   literals, and remove them.
3. End with a report in exactly this format:

```
## Report
Files changed:
- path: one line on what changed
Done:
- what was implemented
Not done:
- anything from the task you did not finish (or "nothing")
Checks run:
- command: result
Assumptions:
- decisions you made where the task was unclear (or "none")
Questions:
- things the orchestrator must decide (or "none")
```
