# 011: Sound effects

Goal: soft, synthesized sound effects (no audio files) through WebAudio, with one
shared volume.

Read first: `AGENTS.md`, `docs/style-guide.md` ("Sound", "Tone of voice").

## Files

Create: `src/audio/sfx.js`, `dev/sound.html`, `dev/sound.js`, `tests/sfx.test.mjs`.
Nothing else.

## Requirements

1. `src/audio/sfx.js` exports `sfx`:
   - `play(name, opts)`: `opts` is `{ volume = 1, pitch = 1, pan = 0 }`. `pan` goes from
     -1 to 1 and is used for positional hints, for example the x position on screen.
   - `setVolume(v)` and `volume` (0..1, stored in `localStorage` under
     `games.volume`, default 0.6); `mute(bool)`.
   - The `AudioContext` is created lazily on the first `play`, and resumed on the
     first user gesture (a pointerdown or keydown listener registered once).
   - Everything goes through one master gain, followed by a gentle compressor.
2. The sound set, each synthesized from oscillators, noise buffers and envelopes,
   soft and short (under 0.6 s, except `win`):
   `click`, `hover` (very quiet), `tick` (countdown), `go`, `hit`, `bigHit`,
   `knockout`, `pickup`, `whoosh` (dash), `bounce` (wall or rubber), `splash` (water),
   `putt` (a club on a ball), `cup` (a ball dropping into the cup: a little rattle,
   then a hollow plop), `cheer` (short and bright, for a hole in one or a goal), `win`
   (a 1.2 s rising arpeggio) and `lose` (a short falling pair).
3. Small random detune (±3%) via a seeded rng from `src/engine/rng.js` (never
   `Math.random`), so repeated sounds don't feel robotic. `pitch` scales on top.
4. A limit of 24 sounds at once, and the same sound at most 4 times in 50 ms, so a
   burst of bumps does not explode in volume.
5. In Node (no `AudioContext`), `play` is a silent no-op. Test that and the rate
   limit, using a fake clock.
6. **dev/sound.html**: a button grid, one per sound (DOM `.btn` from base.css), plus a
   volume slider. It is styled with the CSS variables, and the canvas is not needed.

## Checks

1. `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Describe in your report how each sound was designed (one line each), so the
   orchestrator can judge it without listening.
