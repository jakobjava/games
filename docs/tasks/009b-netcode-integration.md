# 009b: Netcode integration (009 part 2)

Goal: quick-play matches online. The host starts in the lobby, everyone in the room
plays the same match, and everyone returns to the lobby together.

Read first: `AGENTS.md`, `docs/tasks/009-netcode.md` (requirements 3 and 4 are this
task), `docs/architecture.md`, the API comment at the top of `src/net/sync.js`,
`src/net/clock.js`, `src/scenes/match.js`, `src/app/flow.js`, `src/scenes/lobby.js`,
`src/lobby/*.js`, `docs/backlog.md` (the version mismatch item).

## Files

Change: `src/scenes/match.js` (and its helper files), `src/app/flow.js`,
`src/scenes/lobby.js`, `src/lobby/*.js`, `src/net/*.js` if needed.
Create: `src/version.js` (`export const VERSION = '<date>-<short id>'`; one constant,
which the orchestrator bumps on each deploy), tests as needed.

## Requirements

1. Everything in 009 requirement 3 (match.js with `net`). The host creates the clock
   and host sync; clients create the clock and client sync. Prediction is used when
   the game has `predictSelf`.
2. **Online start**: replace the "Online matches arrive with the next update"
   message. The host writes `app.scene = 'match'` and `app.match = { gameId, mode,
   participants, teams, seed, settings, startAt }` (startAt is host clock + 6000 ms)
   into `room.sharedState('app')`. Every client in the lobby watches `app` and enters
   the match scene when `scene` becomes `'match'`. After the results, the host sets
   `scene = 'lobby'`, and everyone returns.
3. **Late joiners** during a match stay in the lobby with "A match is in progress.
   You join the next one."
4. **Version check**: each player's lobby profile includes `VERSION`. If anyone in the
   room has a different version, everyone sees a calm banner: "Someone is on a
   different version. Everyone please reload the page." The host's Start button is
   disabled while that is the case.
5. Leaving the match (Esc menu) as a client returns you to the lobby and the match
   goes on without you (your avatar follows the game's `onLeave`). The host leaving
   is handled per 009.
6. Offline and solo behavior stays as it is.

## Checks

1. `node --test tests/` passes; the games pass `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Browser test: two headless Firefox instances (or one headless instance driven
   over BiDi with two tabs) on the same room code: the host starts golf; both reach
   the play phase; both return to the lobby. Report exactly what you could verify, and
   give the orchestrator a short manual test script for what you could not.
