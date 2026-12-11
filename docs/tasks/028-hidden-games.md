# 028: Hide unfinished games

Goal: registry entries with `hidden: true` do not appear anywhere in the app (quick
play cards, Olympiad pick list, random draws, votes), but stay loadable for dev pages
(`dev/match.html`, `dev/preview.html`, `check-game.mjs`). Unhidden with `?dev=1` in
the URL, so the orchestrator can test them in the real lobby.

## Files

Change: `games/registry.js` (add `hidden: true` to blaster for now),
`src/lobby/*.js`, `src/scenes/lobby.js`, `src/app/flow.js` and `src/olympiad/*.js` as
needed, tests.

## Requirements

1. One helper (for example `visibleGames(registry, { dev })`) is used everywhere the
   app lists or draws games. Hidden games never reach the Olympiad catalog.
2. `?dev=1` (or `#...&dev=1`) shows hidden games with a small "dev" badge on the card.
3. Tests: hidden games are not listed, not drawn, not offered in votes, and are listed
   with dev on.

## Checks

1. `node --test tests/` passes; all games pass `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
