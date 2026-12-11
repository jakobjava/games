# 037: Game selection screen: thumbnails, 2D/3D sections, more fun

## Playtest feedback

"Improve the game selection screen: I can't see the tanks game; it is probably cut off
since all games are in a single line. Add thumbnails for every game, make the screen
look a bit more fun, and add sections for 2D and 3D."

Read first: `AGENTS.md`, `docs/style-guide.md` (all), `docs/architecture.md`
(lobby), `docs/olympiad.md` (pick mode), `games/registry.js`, `src/lobby/*.js`,
`src/scenes/lobby.js`, `src/scenes/vote.js`, `src/match/cards.js`,
`src/styles/base.css`, `src/gfx/*.js`.

## Files

Change: `src/lobby/*.js`, `src/scenes/lobby.js`, `src/scenes/vote.js` (only to reuse
the thumbnails), `src/styles/base.css` (lobby rules only), `games/registry.js` (a
`thumb` loader per entry). Create: `games/<id>/thumb.js` for every game (golf, brawl,
blaster, racing, tower, fuse, tanks, marble if present, dummy games may get a plain
one), `src/lobby/thumbs.js`, tests. Another agent changes `src/gfx/renderer.js` and
the match scenes at the same time: do not touch them.

## Requirements

1. **Layout**: a grid that wraps onto as many rows as needed, so every game is always
   visible at 1280x720 and larger windows (scroll inside the games panel if it really
   does not fit, never cut off). Two sections with a heading each: "2D games" and
   "3D games" (by `dimension`). Hidden games show only with `?dev=1`, as now. The same
   layout is used wherever games are listed (quick play choice and the Olympiad pick
   list).
2. **Thumbnails**: every game gets a small illustration drawn in code, a moment that
   says what the game is (golf balls racing to a cup, beans punching on a ring edge,
   karts drifting with a skid mark, a wobbly junk tower under a crane, a bean with a lit
   bomb, tanks with a bouncing shell trail, a first-person blaster view or arena, marbles
   on a sky track). `games/<id>/thumb.js` exports `drawThumb(r)`, which draws into a
   480x270 logical area with the shared kit (`src/gfx/` shapes, avatar, palette, ink
   outlines; 2D style even for 3D games, no three.js). The registry entry gets
   `thumb: () => import('./<id>/thumb.js')` so thumbnails load lazily without loading
   the game. Render each once into a cached canvas or image (no animation loop needed;
   an optional subtle hover motion is fine if cheap). Thumbnails must be deterministic
   (no randomness, or a fixed seed).
3. **Cards**: the thumbnail on top, then the title, the tagline, and small chips for
   kind (simple or skill), modes (ffa, teams) and player count. The selected card gets
   a clear accent ring and a little lift; hover gives a slight lift. Keyboard focus
   visible.
4. **More fun**: livelier section headings and a playful backdrop behind the panel in
   the style guide's look (for example the home screen's decor). Readability first:
   no clutter, no tiny text, nothing that competes with the cards.
5. The Olympiad vote screen uses the same thumbnails for its choices.
6. All existing lobby behavior is unchanged (host picks, guests see the choice,
   version check, settings, teams).

## Checks

1. `node --test tests/` passes (add tests: every registry entry has a working `thumb`
   loader that draws without errors on a stub renderer; sections split by dimension).
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots of the lobby at 1280x720 and 1920x1080, with and without `?dev=1`, and
   of the Olympiad pick list and the vote screen. Every game fully visible. Delete
   Firefox profiles after use; name the screenshots in the report.
