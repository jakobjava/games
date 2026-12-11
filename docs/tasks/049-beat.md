# 049: Beat Battle: the complete game

Build the complete game from `docs/games/beat.md` in two parts: part A (music engine,
charts, local judgment, simulation, bots, tests, placeholder render) and then part B
(graphics, effects, stage with dancing avatars, finale) when the orchestrator asks
for it.

Read first: `AGENTS.md`, `docs/games/beat.md` (follow it), `docs/game-contract.md`
(all, especially "Local judgment (rhythm games)" and "Ending: settle and finale"),
`docs/architecture.md` (inputs, clock sync), `docs/style-guide.md` (all), `src/net/*.js`
(clock sync and input), `src/match/*.js`, `src/scenes/match*.js`, `src/engine/input*.js`,
`src/audio/sfx.js`, `src/gfx/finale.js`.

## Files

Create: `games/beat/**`, `src/audio/music.js` (and helper files), `tests/beat*.test.mjs`,
a registry entry (with `hidden: true` and a `thumb` loader). Change only as needed for
local judgment, and report each change: `src/match/*.js`, `src/scenes/match*.js`,
`src/net/*.js`, `src/engine/input*.js`, `docs`-free. Other games must keep working.

## Part A

1. **Music engine** (`src/audio/music.js`): a small Web Audio synthesizer and step
   sequencer: drums (kick, snare, hat, clap), bass, chords and a lead with simple
   envelopes and filters; a song format (tempo, sections, patterns); playback that
   starts exactly at a given clock time. At least 4 original songs in different styles
   and tempos (see the design), each 90 to 120 s, that sound good and clearly
   different. Quiet and pleasant by default (the shared volume setting).
2. **Charts**: generated deterministically from each song's patterns (notes on drum
   hits and melody notes), at three difficulties, with long notes; playable and fun
   (no impossible patterns, density by difficulty).
3. **Local judgment** per the contract: shared song start, judging on the player's
   own machine with the synced clock and the saved audio offset, judgments sent in the
   input and validated in `step`, bots judged in `step`. An offset calibration screen
   (tap along to a click, about 8 taps) reachable from the game's intro card, saved
   in localStorage.
4. Tests: chart determinism, validation (no double judging, windows), scoring and
   combos, ranking, and that a client's judgments reach the host unchanged.
5. A placeholder render with a working highway, so it can be played.

## Part B

The look from the design: your big highway with chunky gem notes and juicy hit
effects, the stage with the other players' dancing avatars, the beat-synced
background (no flashing over 3 per second), the HUD, the thumbnail, and the finale
(the final chord, count-up, the winner's solo dance).

## Checks (both parts)

`node --test tests/` passes; beat passes `check-game.mjs`; every other game still
passes; the color, `Math.random` and `console.log` greps print nothing; in part B,
screenshots during play and of the finale (delete profiles), and a short recording
note on how each song sounds (style, tempo, what makes it fun).
