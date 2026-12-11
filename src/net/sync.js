// Match networking: input upload, snapshot broadcast, interpolation and
// optional prediction, on top of the `net.js` room messages.
//
// This is the API the match scene uses (all times are in milliseconds on
// the host clock, i.e. `clock.hostNow()`):
//
// Host side:
//   const sync = createHostSync({ room, sim, clock, game });
//   // once per simulation step, before stepping:
//   sim.step(sync.getInputs());
//   sync.tick();            // after the step; sends a `snap` every 3rd tick
//   // ... or let the helper do both:
//   sync.step();            // getInputs + sim.step + tick
//   sync.sendResults(sim.results());
//   sync.destroy();
// `getInputs()` returns tick inputs `{ [playerId]: Input }` for every human
// in the room, built from the latest `in` message per player with
// `rawToTickInput` (press counters tracked across ticks, so a quick tap is
// never missed, and look angles sanitized). Each tick input also carries
// `viewTick`: the tick the player was looking at, clamped to the last 60
// ticks; host-local inputs without one get the current tick. A human with
// no input for 3 s gets an empty input; bots are left to the sim. `tick()`
// sends `{ tick, sentAt, ack: { playerId: seq }, view, events }` on `snap`
// to everyone else, where `events` are those drained from the sim since
// the last snapshot. Snapshots go out every 3rd tick (20 Hz), or every
// 2nd tick when the game declares `netRate: 30` (also accepted directly
// as a `netRate` option). The host's own raw input can be fed with
// `receiveInput(playerId, rawWithSeq)` instead of a round trip.
//
// Client side:
//   const sync = createClientSync({ room, clock, game, myId, hostId });
//   sync.sendInput(raw);                 // every frame, with input.read()
//   const view = sync.getView();         // interpolated, or null yet
//   for (const event of sync.drainEvents()) game.onEvent?.(r, event, ctx);
//   sync.onResults((results) => { ... }); // the host's `results` message
//   sync.destroy();
// `sendInput` sends `in` `{ seq, move, aim, look, buttons, presses,
// viewTick }` to the host when the raw input changes and at least every
// 50 ms, with increasing `seq`. `viewTick` is the simulation tick at the
// interpolation render time (also exposed as `getViewTick()`), or null
// before the first snapshot. `getView()` renders at `hostNow() - 100 ms`,
// interpolating the buffered snapshots (last 1 s); before 2 snapshots
// exist it uses the
// latest one, and if snapshots stop it holds the last view. Events are
// delivered once, when their snapshot's time is reached. If the game
// provides `predictSelf`, the local entity is predicted (see below).
//
// Prediction: the client keeps the tick inputs it sampled since the last
// acked `seq`. In `getView()` it takes its own entity from the newest
// snapshot (the first array in `game.entities`, matched by `myId`),
// re-applies the pending inputs with `game.predictSelf(me, input, dt, view)`,
// and draws that entity instead of the interpolated one. When a new
// snapshot corrects the prediction, the difference eases out over 100 ms.
//
// Message types: `in` (client to host), `snap` and `results` (host to all).

export { createHostSync } from './host-sync.js';
export { createClientSync } from './client-sync.js';
