# 003: Input

Goal: turn the keyboard and mouse into the `Input` shape from the game contract,
including press counters for the network. The pure parts must be testable in Node.

Read first: `AGENTS.md`, `docs/game-contract.md` (section "Input"),
`docs/architecture.md` (sections "Controls" and "Netcode", input upload).

## Files to create/change

Create:
- `src/engine/input-state.js`: pure helpers (no DOM)
- `src/engine/input.js`: DOM listeners
- `tests/input.test.mjs`

Nothing else.

## Requirements

### `src/engine/input-state.js` (pure, no DOM)

1. `export const BUTTONS = ['primary', 'secondary', 'jump', 'dash', 'ability', 'alt'];`
2. `emptyInput()` returns a complete Input: `move {0,0}`, `aim {0,0}`, and `down` and
   `pressed` with every button set to false.
3. `moveFromKeys({ up, down, left, right })` returns a move vector. Opposite keys
   cancel out, and diagonals are normalized to length 1 (components ±0.7071...).
   Up is negative y (screen coordinates).
4. `emptyRaw()` returns `{ move: {0,0}, aim: {0,0}, buttons: {all false}, presses: {all 0} }`.
   This is the "raw" state a client sends over the network (see architecture).
5. `rawToTickInput(raw, lastPresses)` returns `{ input, presses }`:
   - `input.move`, `input.aim` and `input.down` copy the raw state.
   - `input.pressed[b]` is true if `raw.presses[b] > lastPresses[b]`.
   - `presses` is a copy of `raw.presses`, to pass as `lastPresses` next tick.
   - A missing `lastPresses` means all zeros. Missing or invalid fields in `raw` (it
     comes over the network) fall back to the `emptyRaw` values. Move length is
     clamped to 1, and non-finite numbers become 0.
6. `sanitizeInput(input)` returns a complete, valid Input from a possibly partial one,
   for example from a bot. Missing keys become false or 0, and move is clamped to
   length 1.

### `src/engine/input.js` (DOM)

1. `export function createInput({ keyTarget = window, pointerTarget, toLogical = (x, y) => ({ x, y }) })`.
   - `pointerTarget` is the canvas, which receives the mouse events.
   - `toLogical(clientX, clientY)` maps window coordinates to logical 1920x1080
     coordinates. The renderer provides it in a later task.
2. Key mapping uses `event.code`, not `event.key`, so it works on every keyboard
   layout:
   - Move: `KeyW`/`ArrowUp`, `KeyS`/`ArrowDown`, `KeyA`/`ArrowLeft`, `KeyD`/`ArrowRight`
   - `jump`: `Space`; `dash`: `ShiftLeft`/`ShiftRight`; `ability`: `KeyE`; `alt`: `KeyQ`
   - `primary`: mouse button 0; `secondary`: mouse button 2
3. Each button-down event increments that button's press counter exactly once. Key
   repeat (`event.repeat`) is ignored.
4. `preventDefault()` for Space, the arrow keys and Tab (no page scrolling or focus
   jumps), and for `contextmenu` on the pointer target (so right-click works).
5. Keys are ignored while the focused element is an `input`, `textarea`, `select` or
   a contenteditable element (typing a name must not move anyone).
6. On window `blur`, every key and button is released. Press counters stay as they
   are.
7. `mouseup` is also listened to on `keyTarget`, so releasing outside the canvas still
   counts.
8. The returned object has:
   - `read()`: the current raw state (see `emptyRaw`), as a fresh copy
   - `get scoreboard()`: true while Tab is held
   - `onMenu(fn)`: calls fn when Escape is pressed; returns an unsubscribe function
   - `destroy()`: removes every listener
9. The listeners are passive where possible, and none allocate more than needed per
   event.

### Tests (`tests/input.test.mjs`)

Use `node:test`. Test `input-state.js` fully. Test `input.js` with plain Node
`EventTarget` objects as `keyTarget` and `pointerTarget`, dispatching events made with
`Object.assign(new Event('keydown'), { code: 'KeyW' })` (and similar for
`mousedown`/`mouseup` with `button`, `clientX` and `clientY`). In Node there is no
`window`, so always pass `keyTarget` explicitly. If `input.js` touches `window` or
`document` for the focus check, guard it with `typeof document !== 'undefined'`.

Minimum cases:
- WASD and diagonals; opposing keys cancel
- a key repeat does not add a press
- a quick down and up between two reads still shows up through `rawToTickInput` as
  `pressed`, exactly once
- blur releases the held keys
- `aim` follows `toLogical` (test with a scaling function)
- `rawToTickInput` survives garbage (null, strings, NaN, huge move vectors)
- `destroy` stops all updates

## Out of scope

No rebinding, no gamepad, no touch.

## Checks

1. `node --test tests/` passes (including the earlier tests).
2. `grep -rn 'Math.random\|console.log' src/engine tests` prints nothing.
