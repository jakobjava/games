# 017: Game kind and dimension, Olympiad filters

Goal: every game declares `kind` and `dimension`; the Olympiad can filter by them and
its random draw alternates kinds and dimensions.

Read first: `AGENTS.md`, `docs/game-contract.md` (`kind`, `dimension`),
`docs/olympiad.md` ("Setup", the alternation rule), `src/olympiad/olympiad.js`,
`src/lobby/*.js`, `src/scenes/lobby.js`, `games/registry.js`, `tools/check-game.mjs`.

## Files

Change: `games/golf/game.js` (`kind: 'simple'`, `dimension: '2d'`),
`games/brawl/game.js` (`kind: 'skill'`, `dimension: '2d'`), `games/dummy/game.js`
(`simple`, `2d`), `games/registry.js`, `src/olympiad/olympiad.js`, `src/lobby/*.js`,
`src/scenes/lobby.js`, `tools/check-game.mjs` (validate the two fields), and tests.

## Requirements

1. The checker requires `kind` in `['simple', 'skill']` and `dimension` in
   `['2d', '3d']`.
2. Olympiad setup gains `filters: { dimension: 'both' | '2d' | '3d', kind: 'both' |
   'simple' | 'skill' }`. `eligibleGames` applies them. The random draw follows the
   alternation rule in `olympiad.md`. Votes offer a mix where possible.
3. Lobby, Olympiad tab: two segmented controls ("2D / 3D / Both" and "Simple /
   Skill / Both"), shown for Random and Vote. The start validation explains when the
   filters leave no eligible game. The game cards (quick play and pick) show small
   "2D"/"3D" and "Simple"/"Skill" badges.
4. Tests for filtering, alternation (including when only one kind is available), and
   the validation message.

## Checks

1. `node --test tests/` passes; all games pass `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. A screenshot of the solo lobby's Olympiad tab.
