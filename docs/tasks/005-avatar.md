# 005: Avatar

Goal: the one player character used in every game. It must look good, be readable
at small sizes (golf uses it at half size), and express emotion. This is the visual
identity of the whole project, so quality matters more than speed here.

Read first: `AGENTS.md`, `docs/style-guide.md` (especially "The avatar", "Look",
"Player slots", "Motion and effects"), `src/gfx/palette.js`, `src/gfx/shapes.js`,
`src/gfx/renderer.js`, `dev/gfx.js`.

## Files to create/change

Create:
- `src/gfx/avatar.js`
- `dev/avatar.html`, `dev/avatar.js`: the dev page

Change:
- `src/gfx/renderer.js`: add `r.avatar(x, y, opts)` (bound to the renderer). Change
  nothing else there.

## Requirements

### Shape and proportions (at `scale = 1`)

- **Body:** a bean, meaning a slightly taller-than-wide rounded shape about 64 px wide
  and 76 px tall, flatter at the bottom. Build it from bezier curves, not a plain
  ellipse. Fill it with the player color, with a 5 px `ink` outline.
- **Highlight:** a soft lighter area (`tint(color, 0.35)`) on the upper left of the
  body, clipped to the body. No gradient.
- **Belly mark:** the slot symbol, about 18 px, in `shade(color, 0.25)`, centered on
  the lower half of the body. No outline. The 8 symbols are `circle`, `triangle`,
  `square`, `diamond`, `star` (5 points), `cross` (plus sign), `hexagon` and `ring`
  (a circle outline). They must be clearly distinct from each other at 50% scale.
- **Eyes:** two white (`text` token) ellipses about 16x20 px, close together on the
  upper half, with 3 px ink outlines. Ink pupils about 8 px. The pupils move inside
  the eyes toward `facing` (an angle in radians, or `null` to look straight ahead),
  by at most 4 px.
- **Feet:** two small dark ovals (`shade(color, 0.35)`, ink outline 3 px) at the
  bottom, slightly in front of the body.
- **Shadow:** none. Shadows come from `r.shadow` (later task), drawn by the caller.

### Expressions (`opts.expression`)

| Expression | Eyes | Mouth / extras |
|---|---|---|
| `normal` | as above | small calm line |
| `happy` | closed upward arcs (^ ^) | open smile |
| `hurt` | squeezed (> <) | small wavy mouth |
| `dizzy` | spirals instead of pupils | wobbly mouth; the spirals rotate with `opts.time` |
| `ko` | X X | flat line, body tinted toward `stone` by 40% |
| `determined` | normal eyes with angled brows (ink, 4 px) | flat, firm mouth |

Mouths and brows are ink strokes (3 to 4 px, round caps). Keep the face simple and
consistent. These are cartoon marks, not detailed drawings.

### Options

`avatar(ctx, x, y, opts)` and `r.avatar(x, y, opts)`. (x, y) is the point between
the feet (ground contact). `opts` holds:

- `player`: `{ slot, team }` (required)
- `mode`: `'ffa'` | `'teams'`; the color comes from `colorFor(player, mode)`
- `facing`: an angle or `null`
- `expression`: default `'normal'`
- `scale`: default 1
- `squash`: a number in [-1, 1]. Positive squashes (wider and shorter), negative
  stretches (narrower and taller), keeping the area roughly constant. Up to ±35%.
  The anchor stays at the feet.
- `tilt`: a lean angle in radians, rotating around the feet (default 0)
- `alpha`: default 1
- `time`: seconds, for animated bits (dizzy spirals and blinking)
- `blink`: default true. The eyes close briefly every 3 to 5 seconds, using a
  deterministic pattern from `slot` and `time`, so that not every avatar blinks at
  once. Never blink in `ko`, `happy` or `hurt`.

The function saves and restores the context. The outline width scales with `scale`,
but never goes below 2 px.

Performance: drawing 8 avatars per frame must take well under 1 ms. Build paths
directly, with no offscreen canvases and no per-call allocations beyond small
locals.

### Dev page `dev/avatar.html` + `dev/avatar.js`

An animated page (requestAnimationFrame) using the renderer:

1. Title "Avatar check" (display, 56).
2. Row 1: all 8 slots, `normal`, scale 1, each looking at the mouse position. Name
   the slot under each (body, 20).
3. Row 2: one avatar (slot 0) per expression, with the expression name under each.
4. Row 3: slot 1 at scales 1.5, 1, 0.75 and 0.5, plus 4 avatars in `teams` mode
   (teams t0 and t1, slots 2 to 5), showing that team members share a color but keep
   their symbols.
5. Row 4: one avatar bouncing (squash cycling between -1 and 1 with `ease`d timing),
   one tilting back and forth, and one with `alpha` 0.5.
6. Everything fits inside 1920x1080 with a 48 px margin.

## Out of scope

Held items, hats, cosmetics, shadows and name tags.

## Checks

1. `node --check src/gfx/avatar.js && node --check dev/avatar.js` succeeds.
2. `node --test tests/` still passes.
3. `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' src dev --include=*.js | grep -v 'src/gfx/palette.js'` prints nothing.
4. `grep -rn 'Math.random\|console.log' src dev` prints nothing.
5. `/dev/avatar.html` and `/dev/avatar.js` return 200 from `python3 -m http.server 8765`.
