# 027b: Drift Derby, graphics and feel

Goal: replace the placeholder render with the real look: tracks, karts, drift
effects, follow camera, minimap and a clean HUD.

Read first: `AGENTS.md`, `docs/games/racing.md` ("Look"), `docs/style-guide.md`
(all, especially "Readability first" and the you-marker), `docs/game-contract.md`
("Rendering"), all of `games/racing/`, `src/gfx/*.js` (camera follow mode,
particles, decor), `src/audio/sfx.js`, `games/golf/render/` (course drawing with an
offscreen cache).

## Files

Create: `games/racing/render/*.js` (split sensibly: track, karts, effects, minimap,
HUD). Change: `games/racing/game.js` (wire up `render` and `onEvent`), and delete the
placeholder. Do not change the simulation.

## Requirements

1. **Tracks**: the road from the centerline and widths, with a curb edge pattern in
   the theme's colors; off-track surfaces (grass, sand, snow) with sparse decoration;
   walls and barriers chunky with outlines; boost pads with animated chevrons; the start
   line checkered; shortcuts visible but clearly riskier. Cache the static track in
   offscreen canvases (tiled if large).
2. **Karts**: small chunky karts in the player color with the driver avatar (about
   0.5 scale) on top, wheels that turn with steering, body roll in drifts, squash on
   bumps; drift sparks colored by boost level (level 1 `accent`, 2 `p6` cyan, 3 `p5`
   purple); short boost flames; fading skid marks.
3. **Camera**: follow mode on the local kart with slight look-ahead in the driving
   direction; in a bots-only preview, follow the leader.
4. **You-marker** on the local kart (ring scaled to the kart, and the avatar
   highlight).
5. **HUD**: position ("2nd" big), lap counter, a minimap (top right) with the track
   outline and karts as colored dots (yours larger with the accent ring), a small boost
   meter, and the countdown and finish banners. No name tags.
6. **Sounds**: engine hum is NOT needed (too noisy with 8 karts); use `whoosh` for
   boosts, `bounce` for bumps and walls, `tick`/`go` from the framework, and `cheer` on
   finishing.
7. 60 fps with 8 karts.

## Checks

1. `node --test tests/` passes; racing passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots of each track mid-race (preview with `&me=<slot>` and the follow
   camera) and one with the minimap and the HUD clearly visible. Look critically for
   readability, and name the screenshots in the report.
