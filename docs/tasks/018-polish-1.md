# 018: Polish pass 1

Goal: fix the visual issues collected in `docs/backlog.md` from reviews.

Read first: `AGENTS.md`, `docs/style-guide.md`, `docs/backlog.md`, and the files named
below.

## Files

Change only: `src/scenes/home.js` (and its CSS section in `src/styles/base.css`),
`src/gfx/avatar.js`, `games/brawl/render/*.js`, `games/golf/render/*.js`,
`games/golf/holes/*.js` (layout only; no physics or rule changes), and new files
`src/scenes/home-backdrop.js` if needed.

## Requirements

1. **Home screen life**: behind the home panel, a calm animated backdrop on the game
   canvas, with the 8 avatars idling, bouncing or blinking at different places, soft
   shadows, and an occasional happy hop. It must not distract from the panel (dimmed,
   slower motion) and must cost little performance.
2. **Avatar alpha**: at `alpha < 1`, draw the avatar to a cached offscreen layer
   first and composite it with alpha, so overlapping parts no longer show through.
   Keep the fast path for alpha 1.
3. **Brawl name tags**: when tags overlap, stack them (offset upward) or shrink
   the farther ones, so every name stays readable at 8 players in a cluster.
4. **Golf HUD**: the strokes panel must not cover the course. Move or shrink it, or
   adjust the hole layouts so the top-left HUD area stays clear.
5. **Golf holes**: review all 9 holes at 1920x1080. Where a hole feels big and empty
   (meadow-1 for sure), make it tighter and more interesting with the existing
   elements, keeping par sensible. Bots must still finish (run the checker and the
   bot tuning script from 012a again; report the new averages).

## Checks

1. `node --test tests/` passes; golf and brawl pass `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Before and after screenshots for every item, named in the report.
