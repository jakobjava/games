# 016: Integration: lobby → match → lobby (offline and solo)

Goal: the app plays a full quick-play game end to end in solo: home → lobby → match
→ results → back to the lobby, with golf and brawl. The network comes in 009 part 2.

Read first: `AGENTS.md`, `docs/game-contract.md` (`ctx.input`, `ownTimer`),
`docs/architecture.md` ("Play modes", "Match lifecycle"), `src/app/flow.js`,
`src/scenes/lobby.js`, `src/scenes/match.js`, `src/match/hud.js`, `games/registry.js`,
`games/golf/game.js`, `games/brawl/game.js`.

## Files

Change only: `src/app/flow.js`, `src/scenes/match.js`, `src/match/hud.js`,
`src/main.js`, `games/golf/game.js` and `games/brawl/game.js` (metadata only:
`ownTimer: true`), `games/registry.js` (`ownTimer` for both), and
`tests/lobby.test.mjs` if the registry test needs the new field.

## Requirements

1. `startQuickPlay` loads the game through `registry.load()`, then goes to the match
   scene with the params from the lobby (participants with humans and bots, teams,
   seed, settings, mode, `myId`). On `onDone`, it goes back to the lobby with the
   same room and setup kept. Solo (no room) works.
2. The match scene passes `ctx.input` (the local player's current tick input, with aim
   in world coordinates) to `game.render`. It is null if the local player is not a
   participant.
3. The HUD skips its timer when `game.ownTimer` is true. Set `ownTimer: true` for golf
   and brawl.
4. The match scene loads fonts before the first frame (already done), and plays the
   `tick`/`go` sounds on the countdown and `win`/`lose` on results (the local player's
   place: top group means `win`, otherwise `lose`; no sound when not playing).
5. A lobby Start in multiplayer (a room with other humans) still shows a calm "Online
   matches arrive with the next update" message: the network part is 009 part 2.

## Checks

1. `node --test tests/` passes; the three games pass `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Headless screenshots, with timeouts: the solo lobby (`index.html#solo`); and using
   a dev-only `#solo-start=golf` or `#solo-start=brawl` hash that starts quick play
   immediately with 3 bots (add this to `flow.js` or `main.js`, clearly marked as a dev
   shortcut): the intro card, and play with no duplicated timer.
