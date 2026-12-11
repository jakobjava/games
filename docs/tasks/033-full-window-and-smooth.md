# 033: Full-window rendering, smooth motion, intro card fit

Goal: three framework fixes from the playtest that affect every game.

Read first: `AGENTS.md`, `docs/style-guide.md`, `docs/game-contract.md`
("Rendering"), `src/gfx/renderer.js`, `src/gfx/camera.js`, `src/scenes/match*.js`,
`src/match/*.js`, `src/net/interp.js`, `src/engine/loop.js`, `src/gfx/ui.js`, and the
render code of every game under `games/*/render*`.

## Playtest feedback

1. "The website does not fill the entire Firefox window (the aspect ratio seems
   fixed); I have to go full screen." The 1920x1080 logical area is letterboxed, which
   leaves bars on any window that is not exactly 16:9.
2. "The cars jitter when moving, which looks bad." (Drift Derby, played solo or as
   host.) Likely cause: the host and offline paths render the raw simulation state at
   60 Hz while the screen refreshes at a different rate (for example 144 Hz), with no
   interpolation between simulation steps. This would affect every game.
3. "For the shooter, the keybinds on the start screen are too many; the box extends
   and gets cut off." (The intro card's controls row.)

## Files

Change: `src/gfx/renderer.js`, `src/gfx/camera.js`, `src/scenes/match*.js`,
`src/match/*.js`, `src/gfx/ui.js`, `dev/preview.js`, and the background drawing in
`games/*/render*` (only what is needed for requirement 1). Update
`docs/game-contract.md` text ONLY through your report (proposed text).

## Requirements

1. **Full window**: the canvas fills the whole window with no bars. The 1920x1080
   logical area stays the "safe area": it is scaled to fit (contain) and centered, so
   nothing a game draws inside it is ever cut off. Expose `r.view = { x, y, w, h }`,
   the visible logical rectangle (it extends beyond 0..1920 or 0..1080 on wider or
   taller windows). `r.begin()` fills `r.view` instead of only the safe area.
   - Fixed-camera games draw their backdrop over the whole `r.view` (grass, void
     space, sand, …), so the extra space looks like part of the scene, while gameplay
     stays inside the safe area. Update every game's background drawing for this.
   - Follow-camera games (racing) show more of the world on wider windows.
   - 3D games set the camera aspect to the real window aspect.
   - The HUD (framework and game HUDs drawn in `r.screenSpace`) anchors to the edges
     of `r.view`, not the safe area, so it sits in the corners of the actual window.
     Give `screenSpace` callers `r.view` to anchor with.
   - Mouse aim (`toLogical`, `camera.toWorld`) stays exact everywhere in the window.
2. **Smooth motion**: on the host and offline, render with interpolation between the
   previous and the current simulation view using the loop's `alpha` (reuse
   `src/net/interp.js` and the game's `entities`). Clients are already interpolated.
   The local player's own predicted entity also renders smoothly. Verify with a
   headless check that positions drawn on consecutive frames at a non-multiple
   refresh rate change smoothly (no repeated or doubled steps).
3. **Intro card controls**: the controls lay out in as many rows as needed (or two
   columns), and the card grows to fit. Nothing is ever cut off, for any game
   (Blaster Arena has the most controls).
4. No behavior change otherwise; all games still pass.

## Checks

1. `node --test tests/` passes; every game passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots at 1600x900 (16:9), 1600x1000 (taller) and 2000x900 (wider) of a fixed
   game (golf or brawl), racing and the blaster intro card: no bars, HUD in the
   corners, nothing cut off. Delete Firefox profiles after use.
