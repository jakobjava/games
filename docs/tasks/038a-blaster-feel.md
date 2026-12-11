# 038a: Blaster Arena: sound, weapons, bots, surface detail

## Playtest feedback

"The 3D shooter still needs quite some work: the sounds are super annoying (loud,
high-pitched shooting sounds), the graphics look very bland (no detail, the surfaces
are very monochrome), the game feels a bit random (the weapons need improving, it
needs to feel more competitive), the bots move through solid objects sometimes, the
map is a bit boring." Also: "the games have to feel really engaging and fun."

The map layouts are a later task (038b, with the shared props library). This task is
everything else.

Read first: `AGENTS.md`, `docs/style-guide.md` (all, especially "Sound" and "Fun and
game feel"), `docs/games/blaster.md`, all of `games/blaster/`, `src/audio/sfx.js`,
`src/engine/mover3d.js`, `src/engine/nav3d.js`, `src/engine/world3d.js`,
`src/gfx3d/*.js`.

## Files

Change: `games/blaster/**`, `src/audio/sfx.js` (add or retune sounds; keep the
existing ones working for other games), `src/gfx3d/` (shared material helpers only),
`docs`-free. Do not change map layouts (038b does that). Tests as needed.

## Requirements

1. **Sound**: follow the new "Sound" rules. Every weapon gets its own soft, punchy,
   low-to-mid sound with slight pitch variation; nothing high-pitched or harsh; shots
   clearly quieter than now (play 2 minutes of 8-bot combat in your head: is it
   tiring?). Distant shots are quieter and duller than near ones. Add: a satisfying
   hit-confirm tick for your own hits (a distinct one for headshots), a knockout
   confirm, low-health heartbeat (subtle), reload and empty-click, footsteps for nearby
   enemies (quiet, useful for awareness).
2. **Weapons, competitive and fair**:
   - Remove random spread from aimed shots. The first shot of every weapon goes
     exactly where the crosshair points; sustained fire uses a fixed, learnable recoil
     pattern that recovers quickly. Shotgun pellets use a fixed pattern (not random).
   - Clear roles and time-to-kill targets (state them in the report): a reliable
     all-rounder, a close-range burst, a long-range precision weapon that rewards
     headshots, and the sidearm as a real fallback. Headshots matter.
   - Clear feedback: hit markers (white for body, accent for head, a bigger one for
     the knockout), small damage numbers, a damage direction indicator, a kill feed
     line, and a short "eliminated by" card with the killer's weapon and remaining
     health.
   - Movement skill: a small slide or strafe advantage is fine; no random elements in
     duels.
3. **Bots never pass through solids**: find the cause (nav edges through blocks,
   mover not used for bots, step-up too large, teleport on stuck…), fix it, and add a
   test that runs bots on every map for a long time and asserts that no bot capsule
   ever overlaps a solid block. Bots still move fluidly, strafe in fights, use cover,
   and aim with human-like reaction and tracking (no instant snaps on hard).
4. **Surface detail**: no large monochrome surfaces. Use the toon look with detail:
   per-face tint variation, edge trims and bevel lines, simple procedural patterns
   drawn into small canvas textures (tiles, planks, panel lines, roof gravel, snow
   speckle, painted floor markings, hazard stripes), decals (arrows, numbers, signs
   with short funny text), and ambient occlusion-like darker bases where blocks meet
   the floor. Keep the outlines, the palette and readability (players must pop out
   against everything). Keep 60 fps (shared textures, merged geometry, instancing).
5. **Fun checklist**: go through "Fun and game feel" and report what you improved.

## Checks

1. `node --test tests/` passes (including the new no-overlap bot test); blaster
   passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. First-person and spectator screenshots of each map before and after; look at them
   critically. Delete Firefox profiles after use.
