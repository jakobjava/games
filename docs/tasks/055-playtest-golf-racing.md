# 055: Playtest fixes: golf and racing

## Playtest feedback (first session with 4+ friends, online)

Golf:
- Shots are too short; full power should comfortably reach far parts of the hole.
- The hole (cup) looks and behaves oddly: make it clearly readable (dark cup with a
  rim, flag) and make the ball drop in when it rolls over it at a sensible speed, with
  a lip-out only when clearly too fast.
- Moving things (obstacles, props) only move for the host: on clients they stand still
  or jump. Every moving element must be driven from the snapshot (or from shared time)
  so all players see the same motion, smoothly.
- A bit more variation between holes (layouts, obstacles, props from `src/props/`).

Racing:
- Controls feel weird. Make steering and throttle predictable and responsive
  (no long ramp-ups, no oversteer surprises), drifting still rewarding.
- The camera is weird: it does not move with the player. The camera must be behind
  the player's own car, following it smoothly (a chase camera, as in typical kart
  games), on host and on clients, in 2D draw space as fitting for this game. If the
  game is top-down, rotate the view so the player's car points up and the camera sits
  behind it; say in the report which you chose and why.

Read first: `AGENTS.md`, `docs/game-contract.md`, `docs/style-guide.md` ("Fun and game
feel", "Sound"), `games/golf/README.md`, `games/racing/README.md`, `docs/props.md`.

## Files

Change: `games/golf/**`, `games/racing/**`, tests for these games. Shared files only if
a bug lives there; then list them and say why.

## Requirements

1. Test as a client too: run a host and a client (see existing networked tests or
   `dev/preview.js`) and confirm moving golf elements match on both.
2. Update both READMEs.
3. `node --test tests/` passes; `node tools/check-game.mjs golf` and `racing` pass.
4. Screenshots: golf hole close-up with cup and flag, golf full power shot result,
   racing chase camera on a curve. Report as usual, with a fun-and-feel paragraph per
   game (what a player feels in the first 30 seconds).
