# 004: Palette, renderer and text

Goal: the drawing foundation. A palette module that matches the CSS, a renderer that
maps the 1920x1080 logical canvas onto any window (letterboxed, sharp on high-DPI
screens), basic shapes, text with the two fonts, and a dev page that shows all of it.

Read first: `AGENTS.md`, `docs/style-guide.md` (all of it), `docs/game-contract.md`
(section "Rendering"), `src/styles/base.css`, `src/main.js`.

## Files to create/change

Create:
- `src/gfx/palette.js`
- `src/gfx/renderer.js`
- `src/gfx/shapes.js`
- `src/gfx/text.js`
- `dev/gfx.html`, `dev/gfx.js`: the dev page
- `tests/palette.test.mjs`

Change:
- `src/styles/base.css`: add the two `@font-face` rules (see below). Change nothing
  else in it.

The fonts are already in `assets/fonts/` (`Fredoka.ttf`, `Nunito.ttf`, both variable
weight). Do not add or change any asset.

## Requirements

### Fonts (`base.css`)

`@font-face` for `'Fredoka'` (file `../../assets/fonts/Fredoka.ttf`, weight range
`300 700`) and `'Nunito'` (file `../../assets/fonts/Nunito.ttf`, weight range
`200 1000`). Both use `font-display: block`.

### `src/gfx/palette.js` (pure, no DOM)

1. `export const palette`: an object with every token from the style guide, as
   lowercase `#rrggbb` strings. Names: `ink`, `night`, `surface`, `surface2`, `text`,
   `textMuted`, `accent`, `danger`, `success`, `grass`, `sand`, `stone`, `water`,
   `wood`, `lava`, `ice`, `void`, `p0` to `p7`, `team0` to `team3`.
2. `shade(color, amount)` mixes toward black, and `tint(color, amount)` mixes toward
   white. `amount` is in [0, 1]. `mix(a, b, t)` blends two colors. All three return
   `#rrggbb`.
3. `alpha(color, a)` returns an `rgba(r, g, b, a)` string.
4. Results of the four helpers are cached (a `Map` keyed by the arguments), because
   games call them every frame.
5. `export const SLOT_SYMBOLS = ['circle', 'triangle', 'square', 'diamond', 'star', 'cross', 'hexagon', 'ring'];`
6. `playerColor(slot)` returns `palette['p' + slot]`. `teamColor(index)` returns
   `palette['team' + index]`.
7. `colorFor(player, mode)`: the team color in `'teams'` mode, otherwise the slot
   color. `player` has `slot` and `team`, where team ids are `t0` to `t3`; the number in
   the id is the team index.

### `src/gfx/renderer.js`

1. `export function createRenderer(canvas)` returns `r`, with:
   - `r.ctx`: the 2D context
   - `r.width = 1920`, `r.height = 1080`: the logical size
   - `r.palette` (from `palette.js`), plus `r.shade`, `r.tint`, `r.mix`, `r.alpha`
   - `r.toLogical(clientX, clientY)`: window coordinates to logical coordinates.
     This is what the input module uses.
   - `r.begin()`: clears the whole canvas with `palette.void` (the letterbox bars),
     then sets the transform so that drawing uses logical coordinates. It also clips to
     the logical 1920x1080 area and fills that area with `palette.night`.
   - `r.end()`: restores the context state.
   - `r.shape` (from `shapes.js`) and `r.text` (from `text.js`), already bound to
     this renderer's context.
2. The canvas backing store size is `client size * devicePixelRatio`, so drawing is
   sharp. It updates on window `resize` and on `devicePixelRatio` changes.
3. Letterboxing: the logical area is scaled uniformly to the largest size that fits
   the window, centered.
4. `r.destroy()` removes its listeners.

### `src/gfx/shapes.js`

`createShapes(ctx)` returns `{ circle, rect, roundRect, polygon, line }`:
- `circle(x, y, radius, opts)`, `rect(x, y, w, h, opts)`,
  `roundRect(x, y, w, h, radius, opts)`, `polygon(points, opts)` (an array of
  `{x, y}`, closed), `line(points, opts)` (open polyline).
- `opts`: `{ fill, outline, width, alpha }`.
  - `fill`: a color, or null for no fill.
  - `outline`: a color, or `null` for none. The default is `palette.ink`.
  - `width`: the outline width. The default is 5. For `line` it is the stroke width
    (default 5), and the stroke color comes from `outline`.
  - `alpha`: global alpha for this shape (default 1).
- Outlines are drawn with round joins and caps, after the fill, centered on the edge.
- Each function saves and restores the context state it changes.

### `src/gfx/text.js`

1. `createText(ctx)` returns `text(str, x, y, opts)`. `opts` holds:
   - `size` (default 32)
   - `font`: `'body'` (Nunito, default) or `'display'` (Fredoka)
   - `weight`: default 700 for display, 600 for body
   - `align`: `'left'` | `'center'` | `'right'`, default `'left'`
   - `baseline`: `'top'` | `'middle'` | `'alphabetic'`, default `'alphabetic'`
   - `color`: default `palette.text`
   - `outline`: `null` or `{ color, width }`. It is drawn as a stroke behind the fill,
     with round joins.
   - `maxWidth`: optional; the text is scaled down horizontally to fit
   - `alpha`: default 1
2. `text.measure(str, opts)` returns the width in logical pixels.
3. `export function loadFonts()` returns a promise that resolves once both fonts are
   loaded (`document.fonts.load`). It resolves anyway after 3 seconds, so a missing
   font never blocks the app.

### Dev page `dev/gfx.html` + `dev/gfx.js`

A standalone page (not linked from the app) for visual checks. It uses `base.css`, a
full-window canvas and the renderer, calls `loadFonts()`, and then draws a single
static frame. It also redraws on resize.

1. Top: the title "Graphics check" (display font, size 56).
2. A grid of swatches for every palette token, each a `roundRect` with its token name
   underneath (size 20).
3. A row with the 8 player slots: a circle in the slot color with an outline, and the
   slot symbol name underneath.
4. Text samples: display at 96, 56 and 72 ("Chaos Golf", "Round 3 of 8", "1st"), body
   at 32 and 24 (a sentence of normal UI text), and one outlined text sample.
5. Shapes: one of each shape type, with and without outline, plus `shade`/`tint`
   ramps of `grass` (5 steps each).
6. Everything sits inside the 1920x1080 logical area, with consistent spacing (use a
   48 px margin and 32 px gaps).

### Tests (`tests/palette.test.mjs`)

- Every palette token exists, and is a lowercase `#rrggbb` string.
- **Every token matches the CSS variable of the same name in `src/styles/base.css`**
  (compare case-insensitively: the CSS uses uppercase hex).
  Read the file with `node:fs`, and map camelCase to kebab-case (`textMuted` to
  `--text-muted`, `surface2` to `--surface2`).
- `shade`, `tint` and `mix` at 0 and 1 return the expected colors; `alpha` formats
  correctly.
- `colorFor` in both modes.

## Out of scope

Avatar, particles, camera, shadow and name tags (later tasks). No game code.

## Checks

1. `node --test tests/` passes (including earlier tests).
2. `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' src dev --include=*.js --include=*.html | grep -v 'src/gfx/palette.js'`
   prints nothing.
3. `grep -rn 'Math.random\|console.log' src dev` prints nothing.
4. Serve with `python3 -m http.server 8765` and check that `/dev/gfx.html`,
   `/dev/gfx.js`, `/src/gfx/renderer.js` and `/assets/fonts/Fredoka.ttf` return 200.
