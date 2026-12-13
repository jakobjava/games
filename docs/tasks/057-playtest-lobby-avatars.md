# 057: Playtest fixes: player colors, avatar customization, lobby

## Playtest feedback (first session with 4+ friends, online)

1. Add a dark green player color. Keep all player colors clearly distinct from each
   other and from props colors (see `src/gfx/palette.js`, `docs/props.md`).
2. Full character customization: players pick hats (one must be a white pointy hat,
   wizard style; plus about 6-8 others), eyes/face and one accessory, in the lobby,
   with a live preview. The choice is shared with all peers, saved locally, and drawn
   by the shared avatar (`r.avatar`) in every 2D game and by the 3D avatar in every 3D
   game. Keep the avatar readable at 48 px and keep the silhouette style of the style
   guide. Bots get random fitting looks.
3. Weird color smudges: trails or ghost copies behind moving players. Find the cause
   (e.g. canvas not cleared, motion trails, alpha fill without clear, interpolation
   leaving copies) in every game, fix it at the source.
4. Skipping a screen with Space is broken. Find which screens (results, Olympiad
   standings, intro, finale) should be skippable, make Space work on all of them
   consistently (host decides in online games, others see a "host skipped" style
   result or vote, as the docs say), and make sure Space in a game is never
   swallowed or doubles as a skip.
5. "Fill with bots" adds an unintuitive number of bots. Make it obvious: it fills the
   free slots up to the selected player count (show the number on the button, e.g.
   "Fill with bots (5)"), and the player count control is right next to it. Each bot
   can be removed individually.

Read first: `AGENTS.md`, `docs/architecture.md`, `docs/style-guide.md`,
`docs/olympiad.md`, `src/lobby/*.js`, `src/scenes/*.js`, `src/gfx/avatar*`,
`src/gfx3d/` avatar code.

## Files

Change: `src/gfx/palette.js`, avatar code in `src/gfx/` and `src/gfx3d/`, `src/lobby/**`,
`src/scenes/**`, `src/styles/base.css`, net player-info messages in `src/net/` if the
look must travel there, tests. Game folders only for the smudge fix; list each.

## Requirements

1. `node --test tests/` passes; check-game passes for every game.
2. Screenshots: lobby with customization panel, 8 different avatars in one 2D game and
   one 3D game, lobby after Fill with bots.
3. Report what caused the smudges and the Space skip bug.
