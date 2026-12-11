# 008: Match runner (offline)

Goal: play one game from start to finish on one machine, the local human plus bots:
intro card, countdown, play, results. The network comes in 009, so keep the runner's
"get human inputs" and "get the view to draw" behind small functions that 009 can
swap out.

Read first: `AGENTS.md`, `docs/architecture.md` ("Match lifecycle", "Controls"),
`docs/game-contract.md` (all of it), `docs/style-guide.md` ("UI", "HUD layout",
"Typography", "Tone of voice"), and `src/main.js`, `src/engine/sim.js`,
`src/engine/loop.js`, `src/engine/input.js`, the files in `src/gfx/`,
`games/dummy/game.js`.

## Files

Create: `src/scenes/match.js`, `src/match/hud.js`, `src/match/cards.js` (intro,
countdown and results drawing), `src/gfx/ui.js` (keycap drawing), `dev/match.html`
(canvas `id="game"` plus `div id="ui"`), `dev/match.js`.
Change: `src/main.js` (register the `match` scene only).

## Requirements

1. **Scene `match`**: `enter(params, app)`, where `params` is `{ game, mode,
   participants, teams, seed, settings, myId, onDone }`. `game` is the loaded game
   module; each participant is `{ id, name, slot, team, isBot, difficulty }`.
   - It creates the renderer, the input (with `toLogical`, then `camera.toWorld`), the
     simulation and a loop. `exit()` destroys all of them.
   - Phases:
     - **Intro (5 s)**: a canvas card over the dimmed arena (render the initial view
       behind it) with the title (display 96), the tagline (body 32, `textMuted`), the
       controls as keycaps with labels, the mode, and the participant avatars in a row.
       Space or a click skips the intro.
     - **Countdown (3 s)**: big "3", "2", "1" numbers, then "Go" for 0.4 s, each with a
       scale-ease. No simulation steps happen during the countdown.
     - **Play**: the simulation steps at 60 Hz with the local human's tick input; the
       game renders; `drainEvents()` goes to `game.onEvent` (and `feed` events to the
       HUD).
     - **Results (6 s, or Space to continue)**: places with avatars (`happy` for the
       winner group, `normal` otherwise), the names, and the highlights. Teams mode shows
       the team order first. Then it calls `onDone(results)`.
   - Rendering order per frame: `r.begin()`, `game.render`, `r.drawEffects()`, HUD and
     cards in `r.screenSpace`, `r.end()`. Call `r.update(dt)` every frame.
   - Esc opens a small DOM menu panel ("Resume", "Leave match"). Leaving calls
     `onDone(null)`. The simulation keeps running while the menu is open.
2. **`src/match/hud.js`**: the timer from `view.timeLeft` (top center, display 56, mm:ss
   or s), the event feed (top right, at most 4 lines, each fading out after 4 s), and
   a Tab scoreboard (a centered panel of players with slot symbol, name and
   `view.scores[id]`, sorted by score).
3. **`src/gfx/ui.js`**: `keycap(ctx, label, x, y, opts)` draws a rounded key (surface2
   fill, 3 px ink outline, a 4 px darker bottom edge for depth) with the key label in
   body 22 weight 800. It also draws the mouse buttons as a small mouse icon with the
   left or right half highlighted. `controlsRow(...)` lays out the controls from the
   contract's `controls` array, mapping inputs to keys per the architecture's table.
4. **Dev entry** `dev/match.html?game=dummy&bots=7&mode=ffa&seed=1`: the local human
   (slot 0) plus N bots (normal difficulty, alternating teams in teams mode), loaded
   from `../games/<game>/game.js`. When the match is done, it shows the result JSON in
   a panel, with a "Play again" button.
5. The scene never touches `Math.random`; seeds come from params.

## Checks

1. `node --test tests/` passes, and `node tools/check-game.mjs dummy` still passes.
2. The color, `Math.random` and `console.log` greps from earlier tasks print nothing.
3. Headless screenshots of `dev/match.html?game=dummy&bots=7` at about 1 s (intro),
   and with `&skipIntro=1` at about 8 s (play), look right. Support a `skipIntro=1`
   URL flag that skips intro and countdown, for testing.
