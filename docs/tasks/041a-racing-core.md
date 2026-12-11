# 041a: Drift Derby: hard bots, sound, seams, layering, lap times

## Playtest feedback

"The racing still needs a lot of work: the bots are still way too easy; the sounds are
super annoying because you hear every time somebody else gets a booster (clack, clack,
clack all the time); there are many texture problems (the textures from different
sections do not mesh and you end up with straight lines or cuts in the textures); on
the figure-eight track the car does not disappear in the tunnel (it is rendered
above)." Also: "the games have to feel really engaging and fun."

The tracks themselves are redesigned in 041b; build everything here so it works for
any track.

Read first: `AGENTS.md`, `docs/style-guide.md` (all, especially "Sound" and "Fun and
game feel"), `docs/games/racing.md`, all of `games/racing/`, `src/audio/sfx.js`.

## Files

Change: `games/racing/**`, tests. Do not change the kart physics constants, except
where a bug makes driving worse (report it).

## Requirements

1. **Hard bots that beat good players**. The last bot pass compared hard bots with
   your own "perfect line" bot, which is not a real benchmark: a good human still won
   easily. Now:
   - Build an offline optimizer script (committed in `tools/`, run by hand, not in the
     game) that searches the best driving per track: the racing line, braking points,
     where to start and release drifts for level-3 boosts, boost pad use, and
     shortcuts. Use real simulation runs of the actual kart physics (for example a
     search over per-segment parameters with many simulated laps). Store the result as
     data per track (a generated file) that the bot follows.
   - Hard bots drive that optimum with tiny noise; normal is clearly slower but
     still competent and uses drifts; easy makes human-like mistakes.
   - Bots race each other: they block, take inside lines, and recover quickly from
     bumps.
   - Report the optimized lap times per track, and the old ones, for comparison.
2. **Lap times on screen**: the HUD shows your current lap time and best lap; the
   results show every racer's best lap. This lets the player compare themselves to
   the bots.
3. **Sound** (new "Sound" rules in the style guide): your own boosts, drifts and
   bumps are audible; other karts' boosts and drift sparks only when they are near
   you, much quieter, and with a global limit so they never machine-gun. Keep a soft
   engine hum for your own kart that follows speed (quiet), and short, satisfying
   sounds for a level-3 boost, an overtake, and the final lap.
4. **No texture seams**: road, curbs, off-track surfaces and decorations are
   continuous across section boundaries and cached tiles. Patterns follow the track's
   arc length or world coordinates, never restart per section. Check at different
   zoom levels and window sizes (the full-window mode shows more of the world).
5. **Layering for crossings**: tracks can have a bridge level and a ground level.
   A kart on the lower level is drawn below the bridge (hidden by it, with a faint
   silhouette so the player can still follow their own kart), and karts on different
   levels never collide. The minimap shows both levels clearly. Make this generic, so
   041b can use it for any crossing.

## Checks

1. `node --test tests/` passes; racing passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots: a crossing with a kart under the bridge, a section boundary close up
   (no seams), and the HUD with lap times. Delete profiles. Report against the "Fun
   and game feel" checklist.
