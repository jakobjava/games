# 022: First-person input

Goal: mouse look for first-person games, with pointer lock and a sensitivity setting,
without changing anything for 2D games.

Read first: `AGENTS.md`, `docs/game-contract.md` ("Input"), `src/engine/input.js`,
`src/engine/input-state.js`, `tests/input.test.mjs`.

## Files

Change: `src/engine/input.js`, `src/engine/input-state.js`, `tests/input.test.mjs`,
`docs/game-contract.md` is NOT yours to change: put the exact contract text you
propose in your report instead.
Create: `dev/look.html`, `dev/look.js`.

## Requirements

1. `createInput({ ..., pointerLock: false })`. With `pointerLock: true`, a click on the
   pointer target requests pointer lock, and `mousemove` deltas (`movementX/Y`) update
   `look.yaw` and `look.pitch` in radians, scaled by the sensitivity. Pitch is clamped
   to ±(PI/2 − 0.01), and yaw wraps with `wrapAngle`.
2. Sensitivity: `setSensitivity(v)` (default 1.0, which means 0.0022 rad per pixel),
   stored in localStorage under `games.sensitivity`. Also add an `invertY` option.
3. The raw input gains `look: { yaw, pitch }`. The tick input gains `look` too.
   `emptyInput`, `emptyRaw`, `rawToTickInput` and `sanitizeInput` handle it (default
   0, 0; non-finite becomes 0; pitch clamped). The existing 2D fields stay exactly as
   they are, so 2D games are unaffected.
4. Extra keys for first-person games: `crouch` on `ControlLeft`/`KeyC`, and
   `reload` on `KeyR`. Add them to `BUTTONS` (with press counters) and to the
   architecture controls in your report's proposed doc text.
5. `get locked`; `onLockChange(fn)`; Esc releases the lock (the browser does this),
   and the match menu keeps working.
6. **Dev page**: click to lock; shows the live yaw, pitch, the buttons, and a simple
   crosshair; a sensitivity slider.
7. Tests: look accumulation, clamping, wrap, sensitivity and invert; sanitizing; the
   2D behavior is unchanged (the existing tests still pass).

## Checks

1. `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
