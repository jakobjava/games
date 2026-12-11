# 013b: Brawl Ring, graphics and feel

Goal: replace brawl's placeholder render with the real look from the design, with
effects and sounds.

Read first: `AGENTS.md`, `docs/games/brawl.md` (especially "Feel"),
`docs/style-guide.md` (all of it), `docs/game-contract.md` ("Rendering"), all of
`games/brawl/`, `src/gfx/*.js`, `src/audio/sfx.js`.

## Files

Create: `games/brawl/render/*.js` (split sensibly: island, players, gloves, HUD,
effects).
Change: `games/brawl/game.js` (wire up `render` and `onEvent`), and delete
`games/brawl/render.js` (the placeholder). Do not change the simulation.
If `dev/preview.html` and `dev/preview.js` do not exist yet in your branch, create
them exactly as specified in `docs/tasks/012b-golf-graphics.md`, requirement 1.

## Requirements

1. Everything in the design's "Feel" section: the island tiles with a top face and a
   darker side edge (draw back to front for correct overlap); grass tufts; cracking
   tiles with ink cracks that shake; falling tiles that shrink and darken; the void
   backdrop with slow cloud blobs; the gloves (jab swing, smash wind-up and glow); the
   block shown as a translucent arc shield in front of the avatar, plus a block meter
   under the avatar while blocking; dash trails; damage % on the name tags (`danger`
   above 100%); expressions (`hurt`, `dizzy` while stunned at high damage,
   `determined` while charging, `ko` when falling); falling avatars shrinking into the
   void.
2. **Events**: `jab` makes a hit sound, a squash and a small burst, with a 0.15 shake;
   `smash` a big hit sound, a bigger burst and a 0.4 shake (stars if the target was
   over 100%); `block` a soft bounce sound and sparks on the shield; `blockBreak` a
   distinct crack sound and a dizzy burst; `dash` a whoosh; `crack` and `tileFall`
   quiet rumbles and dust; `ko` the knockout sound and a burst at the edge. `feed` lines
   go to the HUD (already handled by the framework).
3. **HUD**: top left shows the players still standing (slot symbol, name, damage %),
   with knocked-out players greyed out. Top center shows the timer and "Sudden death"
   when active.
4. 60 fps with 8 players; cache static tile drawing where possible.

## Checks

1. `node tools/check-game.mjs brawl` passes; `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots via `dev/preview.html?game=brawl&bots=8&seed=N&t=T` (with timeouts)
   at about 5 s, 40 s and 75 s. Look at each one critically against the style guide
   and fix what looks off. Name the screenshots in the report.
