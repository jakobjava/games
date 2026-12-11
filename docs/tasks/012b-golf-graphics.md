# 012b: Chaos Golf, graphics and feel

Goal: replace golf's placeholder render with the real look from the design, with
effects and sounds. Also build a reusable bots-only preview page.

Read first: `AGENTS.md`, `docs/games/golf.md` (especially "Look" and "Hole
elements"), `docs/style-guide.md` (all of it), `docs/game-contract.md` ("Rendering",
including `ctx.input`), all of `games/golf/`, `src/gfx/*.js`, `src/audio/sfx.js`,
`src/engine/sim.js`, `src/engine/loop.js`.

## Files

Create: `games/golf/render/*.js` (split the drawing sensibly: course, elements,
balls, HUD, effects), `dev/preview.html` (canvas `id="game"`), `dev/preview.js`.
Change: `games/golf/game.js` (wire up `render` and `onEvent`), and delete
`games/golf/render.js` (the placeholder). Do not change the simulation.

## Requirements

1. **dev/preview** (reused by other games): `?game=<id>&bots=8&mode=ffa&seed=1&t=0`.
   All participants are bots with mixed difficulties. It runs `createSimulation`
   with `createLoop` (60 Hz) and renders each frame (`r.begin`, `game.render`,
   `r.drawEffects`, `r.end`, `r.update`), passing drained events to `game.onEvent`.
   `t=SECONDS` fast-forwards the simulation (without rendering) before the first frame,
   so screenshots can show later moments. `ctx.input` is null.
2. **Golf look**, per the design and the style guide:
   - Fairways with mowing stripes; chunky outlined walls with a darker side edge for
     depth; sand, water (subtle animated ripples), ice (soft glints), slope arrows
     drifting, windmills, movers, teleporters (pulsing rings) and conveyors (moving
     chevrons), all in the bold cartoon style.
   - Each course has its own feel: meadow (grass, wood), desert (sand, stone),
     glacier (ice, snow-white walls). Draw the area outside the course as a calm
     backdrop per course (for example darker grass with a few tufts), never as empty
     space.
   - The cup has a dark hole, a flag in `accent`, and a shadow. The tee is a small
     mat.
   - Balls are spheres in the player colors with a highlight, an outline, the slot
     symbol and a shadow, interpolation-friendly (drawn only from the view).
   - While a player's ball rests, their avatar stands next to it at half size,
     holding a putter, with the expressions from the design.
   - Aim lines: for `ctx.input` (the local player) a dotted line plus a power bar;
     other players' pulls drawn faintly from the view.
3. **Events**: `shot` makes a putt sound and a small puff; `wallHit` a bounce sound
   (pitch by speed) and sparks; `bump` a bounce and a little star burst; `splash` a
   splash sound and water droplets; `sink` the cup sound and confetti in the player
   color; `holeInOne` the cheer sound, a big confetti burst and a 0.35 shake. Use `pan`
   from the x position.
4. **HUD** (in `r.screenSpace`): top center shows the hole name, "Par N" and the
   timer (a "Hurry up" state in `danger`). Top left shows strokes per player for this
   hole (slot symbol, name, strokes, a check mark shape when sunk). The scorecard phase
   shows a centered panel with all holes so far, per player, with totals and the leader
   highlighted.
5. 60 fps with 8 players: no per-frame allocations in hot loops; cache static course
   drawing in an offscreen canvas per hole (allowed here for performance).

## Checks

1. `node tools/check-game.mjs golf` passes; `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots via `dev/preview.html?game=golf&bots=8&seed=N&t=T` (with timeouts,
   per AGENTS.md section 7): at least one hole of each course, mid-play and at a
   scorecard. Look at each one critically against the style guide and fix what looks
   off. Name the screenshots you took in the report.
