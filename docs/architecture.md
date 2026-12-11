# Architecture

A single-page browser app with many multiplayer minigames for 1 to 8 players. It is
served as static files from GitHub Pages. Players connect peer-to-peer over WebRTC.
One player's browser is the host and runs the authoritative simulation. Empty slots
are filled by bots that run on the host. PC only: keyboard and mouse.

## Why one page

Games are not separate pages. Navigating between pages would drop the WebRTC
connection, and the Olympiad must move from game to game without reconnecting. So
the app is one page. Games are modules that are loaded on demand, and they share one
room connection.

## File layout

```
index.html                 the app (only HTML file)
src/
  main.js                  entry point: boots the app, owns the scene switcher
  net/
    net.js                 rooms, players, host election, messages (Trystero)
    clock.js               host clock sync for clients
    sync.js                input upload, snapshot broadcast, interpolation, prediction
  engine/
    loop.js                fixed 60 Hz simulation step + render loop
    input.js               keyboard/mouse -> Input objects (see game contract)
    rng.js                 seeded random number generator
    math.js                vectors, clamp, lerp, angles, easing
    collide.js             circle/rect/segment collision helpers
  gfx/
    palette.js             every color token + shade/tint/mix/alpha
    renderer.js            canvas scaling (1920x1080 logical), the `r` object
    avatar.js              the shared player character
    text.js                fonts and text drawing
    particles.js           particle effects
    camera.js              fixed and follow cameras, screen shake
    ui.js                  DOM UI building blocks (buttons, panels, keycaps)
  audio/
    sfx.js                 synthesized sound effects (WebAudio), volume
  scenes/
    home.js                name entry, create/join room, solo play
    lobby.js               player list, teams, bots, game or Olympiad setup
    match.js               intro card -> countdown -> play -> results for one game
    standings.js           Olympiad standings between rounds, podium at the end
  olympiad/
    olympiad.js            round order, scoring, final showdown (see olympiad.md)
  bots/
    names.js               bot names
games/
  registry.js              list of all games (id -> lazy import)
  <id>/
    game.js                the game module (see game-contract.md)
    README.md              the game's design
    *.js                   further files of the game, if needed
assets/
  fonts/                   self-hosted fonts
tools/
  check-game.mjs           headless test of a game in Node (bots only)
docs/                      specs (orchestrator only)
```

## Roles: host and clients

The host is the player who created the room. If the host leaves, the player who has
been in the room longest takes over (already implemented in `net.js`).

The **host** runs the lobby and the scene state. During a match it also:
- runs `step()` 60 times per second with the latest input of every player
- runs the bots on the host
- sends a snapshot (`view(state)`) to all clients 20 times per second
- renders like everyone else, from its own state

**Clients** send their input and render the snapshots they receive. They never run
`step()`.

**Solo play** uses the same code with no network: the local player is the host, and
the room has no other peers.

## Shared app state

Room-wide state is kept in `room.sharedState('app')`, which only the host writes.
That way late joiners and a newly elected host see the current situation:

```js
{
  scene: 'lobby' | 'match' | 'standings',
  match: null | { gameId, mode, seed, startAt, participants, teams, settings },
  olympiad: null | { ...see olympiad.md },
  lobby: { botCount, difficulty, mode, ... }
}
```

The clients' scenes follow this state. A player who joins during a match watches
until the next round starts.

## Netcode

All messages go through `net.js` (Trystero data channels, reliable and ordered).

**Clock.** Each client estimates the host clock with repeated pings, using the lowest
round-trip time, and refreshes it every few seconds. `clock.hostNow()` is used for
synchronized countdowns and timestamps.

**Input upload (client to host).** The client samples its input every frame. It
sends an input message when the input changes, and at least every 50 ms:

```js
{ seq, move: {x, y}, aim: {x, y}, buttons: {primary: bool, ...},
  presses: {primary: n, ...} }   // presses: running count of button-down events
```

The `presses` counters guarantee that the host never misses a quick tap between two
messages: the host turns the counter differences into `pressed` flags on its next tick.

**Snapshots (host to clients).** Every 3rd tick (20 Hz) the host sends:

```js
{ tick, time, ack: {playerId: lastInputSeq}, view, events: [...] }
```

`events` are one-shot effects emitted by `ctx.emit()` since the last snapshot (hits,
knockouts, pickups). Clients play them through the game's `onEvent()` (particles,
sound, shake). Events must never carry game-critical state.

**Interpolation.** Clients render 100 ms in the past, interpolating between the two
snapshots around that time. The game's `render()` receives one interpolated view.
Numbers are interpolated per field, and the game declares which arrays hold entities
with ids (see the contract).

**Prediction (optional, per game).** Games with direct movement control (WASD)
provide `predictSelf()`. The client keeps the inputs the host has not yet
acknowledged. It takes its own entity from the latest snapshot, re-applies those
inputs with `predictSelf()`, and draws the result. Corrections ease in over about
100 ms instead of snapping.

**Budget.** Snapshots stay at 2 KB or less. With 8 players at 20 Hz, the host uploads
about 300 KB/s, which is fine on home connections.

## Play modes

The lobby offers two ways to play. They share the same match runner:

- **Quick play:** the host picks any single game, its mode (ffa or teams) and its
  settings. After the results everyone returns to the lobby, where the host can start
  it again or pick another game. There is no scoring across games.
- **Olympiad:** a series of games with running points (see `olympiad.md`). The host
  can pick the games, or let them be drawn at random.

Solo play (no other humans) offers both modes, with bots.

## Match lifecycle

1. The host picks a game, a mode and settings in the lobby, or the Olympiad picks
   them.
2. The host writes `match` into the shared state, with `startAt` about 6 s ahead.
3. Every player shows the intro card: title, tagline and the controls drawn as
   keycaps. Countdown 3, 2, 1, then play.
4. The host runs the simulation until `isOver()`, then shows `results()` for 6 s on
   everyone's screen.
5. Back to the lobby, or on to the Olympiad standings.

**Host leaves during a match:** the new host aborts the round and returns everyone
to the lobby or standings. An Olympiad continues with the next round, and already
earned points are kept.

**Player leaves during a match:** their avatar is removed or handed to a bot,
depending on the game's `onLeave` setting (see contract). They are ranked last in
that round.

## Controls

Every game uses the same fixed control scheme. Players learn it once.

| Input | Keys | Typical use |
|---|---|---|
| `move` | WASD or arrow keys | movement, as a vector |
| `aim` | mouse position when not locked (world coordinates) | aiming, looking |
| `look` | mouse while pointer locked | first-person yaw/pitch |
| `primary` | left mouse button | attack, shoot, act |
| `secondary` | right mouse button | block, alternate fire |
| `jump` | Space | jump, the one-button action |
| `dash` | Shift | dash, sprint |
| `ability` | E | special ability, interact |
| `alt` | Q | second ability |
| `crouch` | Ctrl (left) or C | crouch, slide |
| `reload` | R | reload |

Tab shows the scoreboard, Esc opens the menu. Games never use other keys.

## Testing

- `node tools/check-game.mjs <id>` runs a game headless in Node. It plays rounds
  with 1, 2, 4 and 8 bots in each supported mode and fails on exceptions, on rounds
  that never end, on invalid rankings, on oversized snapshots, on `Math.random` use
  and on non-JSON state.
- Browser testing: `python3 -m http.server 8000`, then open several tabs. Each tab is
  a separate player.
