# 054: Lobby for many games

## Playtest feedback

"I can't see the rhythm game." There are now 12 games (10 in 2D, 2 in 3D), and the
lobby was laid out for at most 10, so the list scrolls inside its panel and the last
cards are out of view. More games will come.

Read first: `AGENTS.md`, `docs/style-guide.md` ("Readability first", "UI"),
`src/lobby/*.js`, `src/scenes/lobby.js`, `src/styles/base.css`, `tests/thumbs.test.mjs`.

## Files

Change: `src/lobby/*.js`, `src/scenes/lobby.js`, `src/styles/base.css` (lobby rules
only), tests.

## Requirements

1. Every game card is visible without scrolling at 1920x950 and larger with 12 games,
   and with up to 16 (test with fake entries). At 1366x660 and 1280x650 at least 12
   fit; beyond that the list may scroll inside its panel with the visible scroll hint.
2. Make the cards compact but still attractive: a smaller thumbnail (keep the aspect
   ratio, never crop the subject), the title, and one line of chips; the tagline moves
   into a detail strip for the selected game (next to the settings), so cards stay
   small. The selected card keeps its accent ring.
3. Sections: "2D games" and "3D games" stay, side by side or stacked, whichever fits
   better; add a small filter row (All, Simple, Skill, Teams) that never hides the
   selected game.
4. The Start button stays visible at all sizes; the Olympiad pick list uses the same
   compact cards.

## Checks

`node --test tests/` passes; the color, `Math.random` and `console.log` greps print
nothing; screenshots at 1280x650, 1366x660, 1920x950 and 2560x1300 with the real 12
games, and at 1920x950 with 16 (delete profiles).
