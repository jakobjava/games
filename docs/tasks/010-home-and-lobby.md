# 010: Home and lobby

Goal: the real start of the app. A home screen (name, create, join, play solo), and
a lobby where the host sets up a quick-play game or an Olympiad, with players,
teams and bots. The match itself and the Olympiad flow are wired in a later
integration task: this task ends at clean hand-off functions.

Read first: `AGENTS.md`, `docs/architecture.md` ("Play modes", "Shared app state",
"Roles"), `docs/olympiad.md` ("Setup", "Game choice"), `docs/game-contract.md`
(metadata, including `settings`), `docs/style-guide.md` (UI, Typography, Tone of
voice), `src/main.js`, `src/net/net.js`, `src/styles/base.css`, `src/gfx/avatar.js`,
`src/gfx/palette.js`, `games/registry.js`.

## Files

Create: `src/scenes/lobby.js`, `src/lobby/state.js` (pure: lobby state and
assignment logic), `src/lobby/view.js` (DOM building), `src/app/flow.js`,
`src/bots/names.js`, `tests/lobby.test.mjs`.
Change: `src/scenes/home.js` (replace the placeholder), `src/main.js` (register the
lobby scene), `src/styles/base.css` (add only lobby and home sections at the end, using
CSS variables), `games/registry.js` (entries may carry metadata; see 3).

## Requirements

1. **Home**: the title "Game Night" (display), a name field (remembered in
   localStorage; empty means a generated "Player N"), and three actions: "Create room"
   (primary), "Join" with a 4-letter code field, and "Play solo". An invite link
   (`#CODE` in the URL) pre-fills the code and makes Join the primary action. Create
   and join use `connect()` from `net.js` with game id `'app'`, then go to the lobby.
   Solo goes to the lobby with no room. Connection errors show a calm inline message.
2. **Lobby state** (`state.js`, pure, tested): the host owns `app.lobby` in
   `room.sharedState('app')`:
   `{ view: 'quick' | 'olympiad', quick: { gameId, mode, teamCount, settings },
   olympiad: { type, gameChoice, rounds, pickedGames, showdown, teamCount },
   bots: { fillTo, difficulty }, assignments: { [playerId]: { slot, team } }, ready: { [playerId]: bool } }`.
   - New players get the lowest free slot. Teams are auto-balanced on join.
   - Bots fill up to `fillTo` (0-8, never fewer than the game's `players.min`), with
     names from `names.js`, the free slots, and balanced teams.
   - Non-hosts request changes (their color slot, team, ready) with `room.send` to the
     host. The host validates them (a slot must be free) and updates the shared state.
   - In solo, the same logic runs locally with no room.
3. **Registry metadata**: the lobby needs title, tagline, modes, players and settings
   without loading every game. Each registry entry becomes
   `{ id, title, tagline, modes, players, roundSeconds, settings, load }`. Keep golf
   and brawl entries if present, and add their metadata by importing each game's
   metadata only if it is cheap. Otherwise duplicate the fields in the registry, with a
   test that checks they match the game modules.
4. **Lobby view**: a calm two-column layout.
   - **Left: players.** A row each with a small canvas avatar (the real avatar, in its
     slot color, `happy` when ready), the name, a team badge in teams mode, and a "bot"
     tag plus difficulty for bots. Your own row lets you pick a free color (8
     swatches) and toggle Ready. The host can click a player's team badge to move them.
     Room code and "Copy invite link" sit at the top (not in solo).
   - **Right: setup (host editable, others read-only and live).** Tabs "Quick play"
     and "Olympiad".
     - Quick play: a grid of game cards (title, tagline, mode badges, players range,
       about N min), mode toggle, team count, and the game's settings as segmented
       buttons.
     - Olympiad: type (Solo / Teams), game choice (Pick / Random / Vote), length
       (hidden for Pick), showdown on or off, and for Pick an ordered list with
       add, remove, move up/down and shuffle.
     - Bots: "Fill with bots up to" 0-8 and the difficulty.
     - A big "Start" button (host only), disabled with a short reason when the setup is
       invalid (for example "Brawl Ring needs at least 2 players. Add a bot?").
   - Everything uses base.css classes and CSS variables, the two fonts, no emojis, and
     the style guide's tone.
5. **Hand-off** (`flow.js`):
   - `startQuickPlay(ctx)`: builds the match params from the 008/009 task specs
     (`participants` with `{ id, name, slot, team, isBot, difficulty }`, `teams`, `seed`,
     `settings`, `mode`, `gameId`) and calls `goto('match', ...)`. If the match scene
     is not registered, it shows "Match scene not available yet" instead of crashing.
   - `startOlympiad(ctx)` is a stub that shows "Olympiad coming soon".
6. **Tests**: slot assignment and conflicts, team balancing, the bot fill rules
   (including `players.min`), request validation, start validation messages, and the
   match params builder.

## Checks

1. `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Headless screenshots of the home screen and of the solo lobby
   (`index.html#solo`; support that hash to open the solo lobby directly, for
   testing) look clean and on-style. Fix anything that looks off before reporting.
