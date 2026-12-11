# 042: Lobby fits the window: every game and the Start button always visible

## Playtest feedback

"I can't see Marble Run yet (it is live and not hidden, so it is probably below the
fold in the 3D section). Also, the Start button should always be visible on the
screen; currently I sometimes have to scroll down."

Read first: `AGENTS.md`, `docs/style-guide.md` ("Readability first", "UI"),
`src/lobby/*.js`, `src/scenes/lobby.js`, `src/styles/base.css`.

## Files

Change: `src/lobby/*.js`, `src/scenes/lobby.js`, `src/styles/base.css` (lobby rules
only), tests.

## Requirements

1. The page never scrolls. The lobby fills the window: the header, the players panel,
   the games panel and a footer bar with the Start button (and the ready state) that
   is always visible at the bottom right, at every window size from 1280x650 up
   (test typical browser inner sizes: 1280x650, 1366x660, 1536x730, 1920x950,
   2560x1300).
2. Every game card is visible without scrolling at 1920x950 and up, with 8 games (and
   10 with `?dev=1` to leave room for future games). At smaller sizes the cards get
   smaller (thumbnail, title and chips stay readable) before anything scrolls; if
   something must scroll, only the game list scrolls inside its panel, with a visible
   scrollbar and a fade hint at the edge, never the Start button or the settings.
3. Settings (mode, course, bots, difficulty) sit beside or below the game list in a
   compact layout that does not push the Start button away; long settings lists scroll
   inside their own panel.
4. The same rules hold for the Olympiad setup (pick list and its Start).

## Checks

1. `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots at all five sizes, without and with `?dev=1`, in quick play and
   Olympiad setup: Start visible, all games visible (or the list scrolls inside its
   panel at the two smallest sizes only). Delete profiles.
