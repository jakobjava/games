# 009: Netcode

Goal: the same match runner, played by several browsers over `net.js`. The host
simulates; clients send input and render interpolated snapshots. Optional
prediction for games that provide `predictSelf`.

Read first: `AGENTS.md`, `docs/architecture.md` (all of "Roles", "Shared app state",
"Netcode", "Match lifecycle"), `docs/game-contract.md`, `src/net/net.js`,
`src/scenes/match.js`, `src/engine/sim.js`, `src/engine/input-state.js`.

## Files

Create: `src/net/clock.js`, `src/net/sync.js`, `src/net/interp.js` (pure),
`tests/clock.test.mjs`, `tests/interp.test.mjs`, `tests/sync.test.mjs`,
`dev/net.html` (canvas `id="game"` plus `div id="ui"`), `dev/net.js`.
Change: `src/scenes/match.js` (accept a `net` param and use sync when it is given) and
`games/dummy/game.js` (add `predictSelf`, sharing the movement code with `step`).

## Requirements

1. **clock.js**: the host answers clock pings with its `performance.now()`. A client
   pings 5 times quickly, then every 2 s. It keeps the last 10 samples and uses the one
   with the lowest RTT: `offset = hostTime + rtt / 2 - localTime`. `hostNow()`,
   `rtt`, `ready` (a promise that resolves after the first sample), `destroy()`. The
   estimation math is a pure function, tested with fake samples.
2. **sync.js**
   - **Host**: receives `in` messages (raw input with `seq`), keeps the latest per
     player, and turns them into tick inputs with `rawToTickInput` (tracking presses).
     Every 3rd tick it sends `snap`
     `{ tick, sentAt: hostNow, ack: {id: seq}, view, events }`, where `events` are those
     drained since the last snapshot. A human with no input for 3 s counts as idle
     (empty input) but is not removed.
   - **Client**: sends its raw input when it changes, and at least every 50 ms, with an
     increasing `seq`. It buffers snapshots (the last 1 s) and provides `getView()`
     for the render time `hostNow() - 100 ms`.
     - Entities in the arrays named by `game.entities` are matched by `id` and their
       numeric fields interpolated. Other fields come from the newer snapshot. Angles
       (fields named `angle`, `facing`, or ending in `Angle`) use `lerpAngle`.
     - Events are delivered once, when their snapshot's time is reached.
     - Before 2 snapshots exist, the latest one is used. If snapshots stop, it holds
       the last view (no extrapolation).
   - **Prediction** (only if `game.predictSelf` exists): the client keeps its own tick
     inputs since the last acked `seq`. It takes its entity from the newest snapshot
     (the player array is the first name in `game.entities`, and `entity.id === myId`),
     re-applies the pending inputs with `predictSelf`, and draws that entity instead of
     the interpolated one. The difference between the predicted and the drawn position
     eases out over about 100 ms.
3. **match.js with `net`**: `net = { room, isHost, hostId, clock, startAt }`.
   - The intro and countdown are timed by `startAt` on the host clock, so everyone
     starts together.
   - The host runs the sim and host sync; clients run only client sync.
   - The results come from the host in a `results` message.
   - If the host leaves (`room.hostId` changes), clients show "The host left. Back to
     the lobby." for 2 s, then call `onDone(null)`.
   - Offline (`net` null) behavior stays exactly as it is.
4. **dev/net.html**: `?room=CODE` (if missing, create a random code and put it in the
   URL), plus `&game=dummy&bots=N`. It shows the player list. The host has a "Start"
   button that writes `match` into `room.sharedState('app')` with `startAt =
   hostNow() + 6000`, and everyone enters the match scene. After the results, everyone
   returns to the list.
5. **Tests** (pure, no network): clock estimation; interpolation (positions,
   angles across ±PI, entities appearing and disappearing, holding the last view);
   events delivered exactly once; input seq and acks; prediction replay with a fake
   game.

## Checks

1. `node --test tests/` passes; `node tools/check-game.mjs dummy` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Manual test (describe what you did in the report): two Firefox windows on
   `dev/net.html?room=TEST1&game=dummy&bots=2`. If you cannot drive two windows
   headless, say so, and describe exactly what the orchestrator should test by hand.
