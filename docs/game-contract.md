# Game contract

Every game is a folder `games/<id>/` with a `game.js` whose default export follows
this contract exactly. The framework handles everything else: lobby, networking,
bots running, intro card, countdown, results screen and Olympiad scoring.

## Shape

```js
export default {
  // ---------------------------------------------------------------- metadata
  id: 'brawl',                       // same as the folder name: lowercase, dashes
  title: 'Brawl Ring',               // display name
  tagline: 'Punch your friends off a shrinking platform.', // one line, intro card
  modes: ['ffa', 'teams'],           // at least one of 'ffa', 'teams'
  players: { min: 2, max: 8 },       // counts bots; the lobby fills up to min with bots
  teams: { min: 2, max: 4 },         // only if modes includes 'teams'
  roundSeconds: 90,                  // expected length, shown in the lobby
  kind: 'skill',                     // 'simple' (quick, chaotic) or 'skill' (rewards mastery)
  dimension: '2d',                   // '2d' or '3d'
  camera: 'fixed',                   // 'fixed' (whole arena visible) or 'follow'
  controls: [                        // shown as keycaps on the intro card
    { input: 'move', label: 'Move' },
    { input: 'aim', label: 'Aim' },
    { input: 'primary', label: 'Punch' },
    { input: 'dash', label: 'Dash' },
  ],
  showdown: false,                   // true if it works as a 1v1 duel for the Olympiad final
  settings: [                        // optional lobby options, passed as ctx.settings
    { key: 'course', label: 'Course', default: 'random',
      options: [{ value: 'random', label: 'Random' }, { value: 'meadow', label: 'Meadow' }] },
  ],
  onLeave: 'bot',                    // 'bot' (a bot takes over) or 'remove'
  entities: ['players', 'projectiles'], // view arrays of {id, ...} that get interpolated

  // -------------------------------------------- simulation (pure, host only)
  setup(ctx) { return state; },
  step(state, inputs, ctx) { /* mutate state */ },
  bot(state, playerId, ctx) { return input; },
  isOver(state, ctx) { return false; },
  results(state, ctx) { return results; },
  view(state) { return snapshot; },              // optional, default: the state itself

  // --------------------------------------------------- client side (browser)
  render(r, view, ctx) { },
  onEvent(r, event, ctx) { },                     // optional
  predictSelf(me, input, dt, view) { },           // optional
};
```

## Simulation context `ctx` (setup, step, bot, isOver, results)

```js
{
  mode: 'ffa' | 'teams',
  players: [                              // every participant, bots included
    { id, name, slot, team, isBot, difficulty }
    // slot: 0-7, fixed color and symbol (see style guide)
    // team: team id or null in ffa
    // difficulty: 'easy' | 'normal' | 'hard' for bots, null for humans
  ],
  teams: [ { id, name, colorIndex, members: [playerId, ...] } ], // [] in ffa
  rng,                // seeded: rng.next() in [0,1), rng.int(a, b), rng.pick(arr), rng.range(a, b)
  dt,                 // always 1/60
  tick,               // integer, starts at 0
  time,               // seconds since play started (tick * dt)
  emit(type, data),   // one-shot event for effects on all clients (step only)
  memory,             // bot(): a private object per bot that persists between calls
  settings,           // game-specific options from the lobby, may be {}
}
```

## Input

Both humans and bots produce exactly this shape. `inputs` in `step()` is an object
`{ [playerId]: Input }` that contains every participant.

```js
{
  move: { x, y },       // each -1..1, length at most 1 (WASD gives 8 directions)
  aim: { x, y },        // world position of the mouse (logical 1920x1080 space);
                        // while the pointer is locked it keeps its last unlocked value
  look: { yaw, pitch }, // first-person angles in radians; { yaw: 0, pitch: 0 } in 2D games
  down: { primary, secondary, jump, dash, ability, alt, crouch, reload },    // held now
  pressed: { primary, secondary, jump, dash, ability, alt, crouch, reload }, // went down this tick
}
```

`look` uses the 3D convention: yaw 0 looks down -Z and positive yaw turns left (counter-clockwise from above), pitch positive looks up and is clamped to ±(PI/2 - 0.01), and yaw wraps to (-PI, PI]. For a first-person `dimension: '3d'` game the framework creates input with `pointerLock: true`: clicking the canvas requests pointer lock, mouse movement then updates yaw and pitch at 0.0022 radians per pixel times the sensitivity (moving right decreases yaw; moving up increases pitch unless `invertY` is on), and Esc releases the lock in the browser. The input reader exposes `locked`, `onLockChange(fn)` (called with the new boolean; returns an unsubscribe function), `sensitivity` and `setSensitivity(v)` (default 1, stored in localStorage under `games.sensitivity`, invalid values ignored) and `invertY` and `setInvertY(v)`. `emptyInput`, `emptyRaw`, `rawToTickInput` and `sanitizeInput` complete and clamp `look` the same way, so bots and 2D games can ignore it.

The `bot()` function returns the same shape. Keys it leaves out count as not pressed
and zero movement.

## Results

```js
{
  ranking: [['p1'], ['p3', 'p2'], ['p4']],  // groups best first; a group is a tie
                                            // every participant appears exactly once
  teamRanking: [['t1'], ['t2']],            // teams mode only, same format
  bonus: { p1: 10, p2: 5 },                 // optional, 0-20 per player (Olympiad)
  highlights: [                             // optional, at most 3 short lines
    'Player 3 knocked out four people.',
  ],
}
```

## Space per player

Arenas grow with the number of participants, so 2 players never feel lost and 8 never
feel cramped. A game picks its arena size (or layout variant) in `setup` from the
participant count: roughly constant area per player, with a sensible minimum for 2
players. Fixed-camera games zoom the camera to fit the arena (the safe area still
shows everything; avatars and text never shrink below readable sizes: when an arena
would get too large to fit, the game uses a follow camera or a larger layout with a
minimap instead of shrinking players). Bots, props and spawns scale with it.

## Local judgment (rhythm games)

Timing games where a few milliseconds matter cannot be judged by the host, because
network latency would decide the result. A game may declare `localJudge: true`:

1. The simulation sets a shared start time for the song (`state.songStart`, in the
   shared clock's time) and generates the chart deterministically from the seed.
2. Each machine judges its own player's key presses against the chart, using the
   synced clock and the player's saved audio offset, in the client code (not in
   `step`).
3. The judgments are sent as part of the input (`input.hits`: an array of
   `[noteIndex, offsetMs]`, only new ones), and `step` validates them (the note exists,
   is not judged twice, and the offset is inside the window) and scores them.
4. Bots are judged in `step` from the chart, as usual.

## Ending: settle and finale

Every game ends with a short, epic finale inside the game, before the framework's
results card. It is part of the simulation, so every machine sees the same thing:

1. **Time up or win**: when the game's end condition is met, the game enters its own
   `finale` phase: inputs are ignored from now on, a big "Time!" or the winning moment
   is shown, and the world keeps running so it can **settle** (falling objects land,
   a ball rolls into the cup, a last explosion finishes). Nothing a player did before
   the end is cut off; the final result is measured after the settle.
2. **Reveal**: the game reveals the result in its own way, one player or team at a
   time from last to first, with rising tension: a measuring tape running up each
   tower, karts crossing the line in a replay of the final meters, the last tank
   spinning out, scores counting up. The winner gets a spotlight, confetti, a sound,
   and their avatar's `happy` expression; the others react (`sad`, `determined`).
3. **Budget**: settle at most 3 s, reveal 3 to 6 s; the whole finale at most 8 s.
   `isOver` returns true only when the finale is done. `results` is then final.

The shared kit in `src/gfx/finale.js` gives every game the same building blocks
(the "Time!" banner, a spotlight, a drumroll and reveal sound, number count-up, a
winner banner, confetti), so finales feel like one family. Games use the kit and add
their own signature moment.

The framework results card after the finale stays at least 8 s (skippable after 3 s,
or ended once every human pressed continue), so everyone can read the scores. In the Olympiad, the framework skips that card and goes straight to
the standings, which already show the round's points.

## Rendering `render(r, view, ctx)`

This runs every frame on every machine, the host included. `view` is the interpolated
snapshot. `ctx` holds `{ time, dt, myId, mode, players, teams, input }`, where `players`
is the same list as in the simulation context, and `input` is the local player's
current Input (aim in world coordinates), or null for spectators and bots-only
previews. Use `input` only for local feedback such as aim lines, never for game
decisions.

`r` is the drawing kit from `src/gfx/renderer.js`:

- `r.ctx`: the raw `CanvasRenderingContext2D`, already scaled to 1920x1080 logical
  pixels. You may draw with it directly, using palette colors only.
- `r.palette`: color tokens, plus `shade`, `tint`, `mix` and `alpha`
- `r.avatar(x, y, opts)`: the shared player character. `opts` is
  `{ player, facing, expression, scale, squash, alpha }`.
- `r.shadow(x, y, radius)`: soft ground shadow
- `r.shape`: `circle`, `rect`, `roundRect`, `polygon`, `line`. Each takes
  `{ fill, outline, width }`, and the outline defaults to the style-guide ink.
- `r.text(str, x, y, opts)`: `{ size, weight, align, color, outline }`
- `r.nameTag(x, y, player)`: name above an avatar, marks the local player
- `r.particles`: `burst(x, y, opts)`, `trail(...)`; updated and drawn by the
  framework
- `r.camera`: `shake(amount)`, `follow(x, y)` (follow-camera games only)
- `r.ease`: easing functions

The framework draws the HUD frame from these view conventions:
- `view.timeLeft` (seconds, a number): shown top center. Leave it out to show no timer.
  Games that draw their own timer (for example with a hole name or "Sudden death")
  set `ownTimer: true` in their metadata, and the framework then skips its timer.
- `view.scores` (`{ [playerId]: number }`): shown in the Tab scoreboard, next to
  each player.
- `ctx.emit('feed', { text })`: a line in the event feed, top right. Text only, short.

A game draws only its arena and its own HUD elements (score counters, health),
following the style guide's HUD layout.

## Prediction `predictSelf(me, input, dt, view)`

Optional. `me` is a copy of the local player's entity from the view. Apply one tick of
movement to it, by mutating it. Use the same movement rules as `step()`, preferably
by sharing a function. Leave out combat and collisions with other players.

## Rules recap

- `setup`, `step`, `bot`, `isOver`, `results` and `view` are pure simulation code: no
  DOM, no `Math.random`, no clock, plain-data state (see AGENTS.md section 4).
- Every participant in `ctx.players` must be handled, including ones whose input is
  empty.
- The game must end by itself, at the latest after `roundSeconds * 1.5`.
- Bots must be beatable on easy and a real challenge on hard.

## 3D games (`dimension: '3d'`)

- **Rendering**: the framework creates a 3D layer (`src/gfx3d/`) under the 2D canvas.
  `render(r, view, ctx)` gets the same 2D `r` (for the HUD, name tags and cards) plus
  `r.r3d`, which is `{ three, scene, camera, ... }` from `createRenderer3d`. The game
  builds and updates its 3D scene in `render`. The framework calls `r.r3d.render()`
  after the game's `render`, then draws the 2D layer on top. Optional
  `setup3d(r3d, ctx)` and `dispose3d()` let the game build and clean up its scene once
  per match.
- **First-person games** declare `firstPerson: true`. The framework enables pointer
  lock, shows "Click to play" until the pointer is locked, and opens the match menu
  when the lock is released (Esc).
- **Snapshot rate**: `netRate: 30` asks for 30 snapshots per second instead of 20.
  The view budget stays 4 KB maximum.
- **Lag compensation**: every Input carries `viewTick`, the simulation tick the
  player was looking at when the input was made. It is the client's interpolated
  render time; on the host and for bots it equals the current tick. The framework
  clamps it to the last 60 ticks. Games with `lagCompensation: true` provide
  `history(state)`, which returns a small JSON object (for example
  `{ [playerId]: { x, y, z, crouch } }`) that the simulation records every tick, for
  the last 60 ticks. In `step`, `ctx.historyAt(tick)` returns the recorded object for
  that tick (or the oldest one available). A hitscan shot uses
  `ctx.historyAt(input.viewTick)` to test against where the targets were on the
  shooter's screen. The history is kept outside the game state.

## Physics games (planck.js)

Games may use planck.js (`assets/vendor/planck/planck.mjs`) for rigid-body physics in
the simulation. A planck `World` is not plain data, so it lives outside the state: the
game keeps a module-level `Map` from `state.physicsId` (made with `ctx.rng` in
`setup`) to its world, creates the world in `setup`, and deletes it once `isOver`
returns true. The state mirrors what clients need (body ids, shapes, positions,
angles) as plain data, updated every step. Same inputs and seed must still give the
same result (planck is deterministic within one runtime; never use wall-clock time).

