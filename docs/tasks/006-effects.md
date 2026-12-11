# 006: Effects: shadows, name tags, particles and camera

Goal: the shared effects every game uses.

Read first: `AGENTS.md`, `docs/style-guide.md` ("Motion and effects", "HUD layout"),
`docs/game-contract.md` ("Rendering"), and the existing files in `src/gfx/`,
`src/engine/rng.js` and `src/engine/math.js`.

## Files

Create: `src/gfx/particles.js`, `src/gfx/camera.js`, `src/gfx/decor.js`,
`dev/effects.html` (canvas `id="game"`), `dev/effects.js`,
`tests/particles.test.mjs`, `tests/camera.test.mjs`.
Change: `src/gfx/renderer.js` (wire-up only). In `src/gfx/avatar.js`, the only allowed
change is exporting the symbol drawing as `drawSymbol(ctx, symbol, x, y, size, color)`,
if it is not exported yet.

## Requirements

1. **decor.js**
   - `shadow(ctx, x, y, radius, opts)`: an ellipse `2r` wide and `0.8r` tall, filled
     with `alpha(ink, opts.alpha ?? 0.22)`, no outline.
   - `nameTag(ctx, x, y, { name, slot, team, mode, isMe, alpha })`: a pill (fill
     `alpha(ink, 0.65)`, no outline), centered on x with its bottom at y. It holds a
     12 px slot symbol in the player's color, then the name (body 22, weight 800,
     `text` color, or `accent` if `isMe`). For `isMe`, a small accent triangle points
     down below the pill. Names over 16 characters are cut with an ellipsis.
2. **particles.js**: `createParticles({ max = 1500, seed = 1 })`.
   - A fixed pool with no per-particle allocation. Randomness comes from `createRng`.
   - `burst(x, y, opts)`: `count` (12), `color` or `colors`, `shape`
     (`circle` | `star` | `spark` | `square`), `speed [120, 320]`, `direction` (0),
     `spread` (2π), `size [4, 9]`, `life [0.35, 0.7]`, `gravity` (0), `drag` (2),
     `spin` (0).
   - Particles shrink and fade over the last 40% of their life. When the pool is full,
     the oldest particles are replaced.
   - `update(dt)`, `draw(ctx)`, `clear()`, `count`.
3. **camera.js**: `createCamera({ seed = 2 })`.
   - `shake(amount 0..1)` adds trauma (capped at 1). Trauma decays by 2.5 per second.
   - The offset is 22 px × trauma² along smooth sine-sum noise (rng phases), plus a
     rotation of up to 0.025 rad × trauma².
   - `setMode('fixed' | 'follow')`, `follow(x, y)` (exponential smoothing, about 90%
     of the way in 0.25 s), `setBounds(w, h)` (default 1920x1080; the camera never
     shows outside them).
   - `update(dt)`, `apply(ctx)`, `toWorld(x, y)`, `reset()`.
4. **renderer.js**: add `r.particles`, `r.camera`, `r.shadow(x, y, radius, opts)`,
   `r.nameTag(x, y, opts)`, `r.ease` (from math.js), `r.update(dt)` (particles and
   camera), `r.drawEffects()` (particles, in camera space) and `r.screenSpace(fn)`
   (runs fn without the camera transform). `r.begin()` applies the camera after its
   current behavior.
5. **Dev page** (animated): title "Effects check"; four avatars with shadows and name
   tags (one `isMe`, one with a long name). A click gives a star burst plus shake
   0.25. Keys: `1` and `2` shake 0.3 and 0.7, `3` confetti (squares, gravity 600,
   upward), `4` sparks, `5` toggles follow mode over a 3840x2160 world with a
   `surface2` grid. A screen-space HUD line shows the keys and the particle count.
6. **Tests** (pure, no DOM): the particle count after a burst and after it expires;
   the pool cap; same seed gives the same result. Camera trauma decays to 0; follow
   respects the bounds; `toWorld` inverts the offset (without shake).

## Checks

1. `node --test tests/` passes.
2. `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' src dev --include='*.js' --include='*.html' | grep -v src/gfx/palette.js` prints nothing.
3. `grep -rn 'Math.random\|console.log' src dev` prints nothing.
4. Take a headless screenshot of `/dev/effects.html` and check that it looks right.
