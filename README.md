# Game Night

Multiplayer browser minigames for 1 to 8 players (PC, keyboard and mouse), with bots
for empty slots and an Olympiad mode that strings games together. It is hosted on
GitHub Pages, and players connect peer-to-peer: no downloads and no game server.

Live: https://jakobjava.github.io/games/

## Docs

- [AGENTS.md](AGENTS.md): rules for coding agents
- [docs/architecture.md](docs/architecture.md): how the app works
- [docs/game-contract.md](docs/game-contract.md): the interface every game implements
- [docs/style-guide.md](docs/style-guide.md): visuals, UI and tone
- [docs/olympiad.md](docs/olympiad.md): the Olympiad mode
- [docs/roadmap.md](docs/roadmap.md): planned work
- [docs/ideas.md](docs/ideas.md): pool of game ideas

## Run locally

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. Every browser tab is a separate player.

## Status

The foundation is being restructured into a single-page app (roadmap phase 1). The
current `shared/` and `template/` code is the first networking prototype and will be
replaced.
