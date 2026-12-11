# 020: 3D foundation

Goal: a 3D rendering layer that matches the bold cartoon look of the 2D games, so 3D
games feel like the same series. The 2D canvas stays on top for HUD, name tags and
cards.

Read first: `AGENTS.md`, `docs/style-guide.md` (all of it), `docs/roadmap.md`
(Phase 5), `docs/game-contract.md` ("Rendering"), `src/gfx/renderer.js`,
`src/gfx/palette.js`, `index.html`, `src/styles/base.css`.
three.js 0.187.0 is in `assets/vendor/three/` (import from `three.module.js`).

## Files

Create: `src/gfx3d/*.js` (split sensibly: renderer3d, toon materials, outlines,
lights, helpers), `dev/3d.html` (a WebGL canvas plus the 2D canvas `id="game"` on
top) and `dev/3d.js`.
Change: `src/styles/base.css` (only a `#game3d` rule below `#game`).

## Requirements

1. `createRenderer3d(canvas)` creates a `WebGLRenderer` (antialias, sRGB output) that
   is sized like the 2D renderer (full window, devicePixelRatio capped at 2). It
   returns `{ three, scene, camera, render(), resize(), destroy() }`, where `three`
   re-exports the three.js module so game code never imports it directly.
2. **Toon look**: `toonMaterial(colorToken, opts)` uses `MeshToonMaterial` with a
   3-step gradient map (hard bands, no smooth falloff), with colors only from
   `palette.js` (converted to linear space correctly). Every solid object gets an ink
   outline via the inverted-hull method (`outline(mesh, width)`: a back-face mesh in
   `ink`, scaled along normals in the vertex shader so the thickness stays constant
   in screen space as far as practical).
3. **Lighting preset**: one warm key light from upper left plus a soft hemisphere fill,
   tuned so the 3 bands read clearly; no realistic shadows. Optional blob shadows
   (`blobShadow(size)`, a soft dark disc on the ground, like `r.shadow` in 2D).
4. **Sky and fog**: the background uses the palette (for example a `night` to
   `surface2` vertical gradient), with fog that fades distant geometry toward it.
5. **Dev page**: a small block arena (floor, ramps, boxes, a pillar) in the palette's
   environment colors, a few toon spheres and capsules in the player colors with
   outlines, and an orbiting camera; the 2D canvas draws a title "3D check" with the
   existing text renderer, to prove the layers stack correctly.
6. 60 fps on a mid-range PC: share materials and geometries, with no per-frame
   allocations.

## Checks

1. `node --test tests/` still passes.
2. The color, `Math.random` and `console.log` greps over `src dev games` print nothing.
3. Screenshots of `dev/3d.html` with timeouts (wait for the first rendered frame; use a
   BiDi capture if the plain screenshot is blank). Look critically: does it read as
   the same bold cartoon style as `dev/avatar.html`? Fix what does not.
