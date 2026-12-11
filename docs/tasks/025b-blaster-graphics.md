# 025b: Blaster Arena, graphics and feel

Goal: the real look and feel of Blaster Arena in first person: maps, blasters,
avatars, effects, sounds and a clean HUD. Replace the placeholder render.

Read first: `AGENTS.md`, `docs/games/blaster.md` ("Feel", "Maps"),
`docs/style-guide.md` (all, especially "Readability first"), `docs/game-contract.md`
("3D games"), all of `games/blaster/`, `src/gfx3d/*.js` (toon materials, outlines,
`createAvatar3d`), `src/gfx/*.js` (2D HUD), `src/audio/sfx.js`, `games/dummy3d/` (a
working 3D render example).

## Files

Create: `games/blaster/render/*.js` (split sensibly: map meshes, avatars, first-person
viewmodel, tracers and effects, HUD, respawn screen). Change: `games/blaster/game.js`
(wire up `render`, `setup3d`, `dispose3d` and `onEvent`), and delete the placeholder.
Do not change the simulation.

## Requirements

1. **Maps**: build meshes from the map's blocks once in `setup3d` (merged geometry per
   material), with toon materials in each theme's palette colors, ink outlines on edges
   that matter (not on every floor tile), jump pads and health packs clearly marked and
   animated, the sky and fog per theme.
2. **Players**: the other players use `createAvatar3d` with a chunky blaster in the
   hand slot, facing their yaw, squashing on jump and land, `hurt` on hit, and a "poof"
   of stars on knockout. No name tags (readability rule). Teammates get a small team
   color chevron above them in team mode; enemies get no marker.
3. **First person**: the local player's own blaster as a viewmodel in the player's
   color, with bob while moving, recoil kick and a muzzle flash, a charge glow for the
   Longshot, the zoom (FOV) on right mouse, and a reload animation.
4. **Shots**: short bright tracers from the muzzle to the hit point in the shooter's
   color; small impact puffs on walls; a hit marker and a "pop" sound on hits; a
   distinct sound on headshots.
5. **HUD** (2D layer, minimal): crosshair (changes per blaster), health, ammo,
   ability cooldown, a top score race (top 3 or team scores), a damage direction
   indicator at the screen edge, and the feed (framework).
6. **Respawn screen**: a countdown plus three blaster cards (A/D to change, the
   selected one highlighted), each with a one-line description.
7. 60 fps with 8 players: shared geometry and materials, no per-frame allocations.

## Checks

1. `node --test tests/` passes; blaster passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots of each map from a spectator or first-person camera with 8 bots playing
   (use `dev/match.html?game=blaster&bots=7&skipIntro=1`, or add a
   `dev/preview.html` camera option for 3D games). Look critically against the style
   guide and "Readability first", and fix what looks off. Name the screenshots in the
   report.
