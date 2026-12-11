# 026b: Junk Tower, graphics, feel and bot balance

Goal: the real look of Junk Tower (lanes, cranes, recognizable objects, height
lines), with effects and sounds, plus a bot balance fix. Replace the placeholder
render.

Read first: `AGENTS.md`, `docs/games/tower.md` ("Look"), `docs/style-guide.md`
(all, especially "Readability first" and the you-marker), `docs/game-contract.md`
("Rendering"), all of `games/tower/`, `src/gfx/*.js`, `src/audio/sfx.js`.

## Files

Create: `games/tower/render/*.js`. Change: `games/tower/game.js` (wire up `render`
and `onEvent`), `games/tower/bot.js` (balance only), and delete the placeholder. Do
not change the physics or rules.

## Requirements

1. **Lanes**: side by side, each with a platform, a crane rail and a crane with a claw
   holding the current object, plus a small preview of the next one. Each lane scrolls
   vertically to keep its tower top in view (smooth). Subtle separators, no heavy
   frames. With fewer players, lanes are wider.
2. **Objects**: every catalog object drawn as a bold cartoon object that matches its
   physics shape exactly (crate with planks, book with pages, pancake, fish, rubber
   duck, teapot, traffic cone, anvil, cactus pot, watermelon, and any others in the
   catalog), with ink outlines and palette colors; a tiny squash on landing.
3. **Height**: a dashed line at each tower's current height with the number; the
   leader's line in `accent`; a "new best" flash on `newRecord`.
4. **You**: the local player's lane gets an accent frame on its platform and crane,
   plus the avatar highlight on the operator avatar (a small avatar sitting in the
   crane cab).
5. **Events and sounds**: `drop` (whoosh), `land` (a soft thud scaled by impact,
   `bounce`), `topple` (a wobble and a short rumble), `lost` (a plop and a little splash
   of dust below), `newRecord` (`pickup`). Feed lines handled by the framework.
6. **HUD**: the timer, and the final ranking moment at the end with the tallest tower
   highlighted. Readability first: nothing else.
7. **Bot balance**: hard bots must build clearly higher than normal, and normal higher
   than easy (the current averages are easy 5.2 m, normal 7.2 m, hard 6.8 m). Rerun the
   balance script and report the new averages.

## Checks

1. `node --test tests/` passes; tower passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots at about 20 s and 80 s with 8 bots and `&me=<slot>`, and one with 2
   players (wider lanes). Look critically for readability, and name them in the report.
