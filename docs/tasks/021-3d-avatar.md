# 021: 3D avatar

Goal: the bean avatar as a 3D model that is clearly the same character as the 2D
avatar. This is the most important piece for keeping 2D and 3D games consistent.

Read first: `AGENTS.md`, `docs/style-guide.md` ("The avatar", "Player slots"),
`src/gfx/avatar.js` (the 2D original: proportions, eyes, expressions, symbols),
`dev/avatar.html`, the files in `src/gfx3d/`, `dev/3d.html`.

## Files

Create: `src/gfx3d/avatar3d.js` (plus helpers in `src/gfx3d/` if needed),
`dev/avatar3d.html`, `dev/avatar3d.js`.

## Requirements

1. `createAvatar3d({ player, mode })` returns `{ object, update(opts), dispose() }`.
   The object is a `Group` with its origin at the feet; the height is about 1.6 world
   units.
2. **Body**: a smooth bean built with a `LatheGeometry` profile matching the 2D
   silhouette (slightly taller than wide, flatter bottom). It uses the toon material
   in the player color (`colorFor`) with the ink outline from `src/gfx3d/`.
3. **Face**: two white eyes with ink pupils and thin ink outlines, on the front,
   matching the 2D layout. The pupils move toward a look direction. Expressions
   `normal`, `happy`, `hurt`, `dizzy`, `ko` and `determined` match the 2D designs.
   Draw the face (eyes, pupils, brows, mouth) onto a small `CanvasTexture` decal on
   the front of the body, reusing the 2D drawing code from `src/gfx/avatar.js`, so 2D
   and 3D faces are identical. Redraw it only when the expression or look target
   changes.
4. **Belly symbol**: the slot symbol, also as a decal, in `shade(color, 0.25)`.
5. **Feet**: two small dark ovals with outlines.
6. `update({ expression, look: {x, y}, squash, tilt, time, blink })`: squash and
   stretch about the feet as in 2D; blinking as in 2D.
7. **Held item slot**: `object.userData.hand` is an empty `Group` at the right side,
   where games attach items (a blaster, a putter).
8. **Dev page**: all 8 slots in a row, turning slowly; one row with every expression;
   the 2D avatar drawn on the 2D canvas next to its 3D twin for comparison; teams
   mode colors.

## Checks

1. `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots of `dev/avatar3d.html` (wait for the first frame). Compare 2D and 3D
   side by side, critically: same character, same colors, same face. Fix the
   differences.
