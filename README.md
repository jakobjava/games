# Game Night

Small multiplayer browser games for playing with friends. They are hosted on GitHub Pages,
and players connect **peer-to-peer**: no downloads and no game server.

## How it works

- GitHub Pages serves plain static files (HTML/JS/CSS) with no build step.
- [Trystero](https://github.com/dmotz/trystero) lets browsers find each other in a room.
  The short connection handshake goes through public Nostr relays. After that, all game
  traffic goes directly between browsers over WebRTC.
- The player who **creates** a room is its **host**. The host runs the game, and everyone
  else follows. If the host leaves, the longest-connected player takes over automatically.
- Rooms have 4-letter codes. The invite link is the game URL plus `#CODE`.

## Layout

```
index.html        home page listing all games
shared/
  net.js          networking (rooms, players, host, messages)
  lobby.js        join screen, room badge, toasts: what games import
  style.css       shared look
template/         starting point for new games (also works as a connection test)
new-game.sh       copies the template into a new game and adds it to the home page
```

## Run locally

ES modules need a web server (opening the file directly won't work):

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. To play against yourself, open the game in two tabs. Every tab
counts as a separate player.

## Make a new game

```sh
./new-game.sh drawing-game "Doodle Disaster"
```

Then edit `drawing-game/game.js`.

## API cheat sheet

```js
import { joinGame, toast, el } from '../shared/lobby.js';

const room = await joinGame();          // join screen → connected room

room.players                            // [{ id, name, isHost, isMe }] oldest first
room.me / room.isHost / room.hostId
room.onPlayersChange(players => ...)    // runs now + on every join/leave/host change

room.on('type', (data, fromPlayer) => ...)  // listen (register early!)
room.send('type', data)                 // to everyone else
room.send('type', data, playerId)       // to one player (or an array of ids)
room.broadcast('type', data)            // to everyone, including yourself
room.sendToHost('type', data)           // to the host (delivered locally if you are the host)

const board = room.sharedState('board', initial)  // synced state, also for late joiners
board.set(value); board.get(); board.onChange(v => ...)

await room.ping(playerId)               // round-trip ms
room.raw                                // the Trystero room, for voice/video/files
```

A typical pattern: players send their inputs with `sendToHost`, and the host updates
the game and sends the result to everyone with `broadcast` (or `sharedState`).

## Deploy

Push to `main`. GitHub Pages publishes the repo root automatically within about a minute.

## Troubleshooting

- **A player can't connect:** some networks (mobile carriers, work or university Wi-Fi)
  block direct connections. That needs a TURN relay server. Free tiers exist (for example
  Metered or Cloudflare), and their servers go into `turnConfig` in `shared/net.js`.
- **Nobody finds each other:** make sure both are in the same game with the same code, and
  look at the browser console for relay errors.
