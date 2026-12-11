# 043: Marble Run overhaul: real courses, no jitter, a richer look

## Playtest feedback

"Marble Run is jittery (side to side), the graphics are bland too, and most
importantly the game is completely boring: the map is a single straight line, with no
gaps into the void, no corners, no difficult sections; you just press W." Also: "the
games have to feel really engaging and fun."

Read first: `AGENTS.md`, `docs/style-guide.md` (all, especially "Fun and game feel"
and "Sound"), `docs/props.md`, `src/props/README.md`, `docs/games/marble.md`, all of
`games/marble/`, `src/scenes/match*.js` (host/offline interpolation),
`src/net/interp.js`, `src/gfx3d/*.js`.

## Files

Change: `games/marble/**`, tests. Use the props library (3D); do not change it
(report missing parts under Questions). Shared engine fixes only if the jitter cause
is there (report them).

## Requirements

1. **Jitter**: find the cause of the side-to-side jitter (camera yaw following a noisy
   velocity, prediction corrections, interpolation of the marble or the camera at a
   refresh rate other than 60 Hz, physics contact flicker on block seams...), measure
   it (marble and camera screen positions per frame at 60 and 144 Hz, solo and as a
   client), fix it, and add a test. The camera is smooth, turns only with the mouse
   (plus a gentle auto-align that never wobbles), and never shakes on flat ground.
2. **Downhill, driven by gravity**: this is a marble run. Every course starts high and
   ends far below; gravity provides the speed, and the slopes vary (steep drops, gentle
   runs, short uphill ramps that need momentum, jumps off ledges, spirals down).
   The player's input steers, brakes and gives only a small push (the "roll" force is
   modest, so on flat ground you are slow and on slopes you are fast). Controlling
   speed on the way down is the skill: too fast and you fly off a curve, too slow and
   you miss a jump. The marble's physics needs real slopes and ramps (not only flat
   blocks): sloped and banked surfaces, curved half-pipe sections, with continuous
   contact (no bumps at seams) and correct rolling.
3. **Courses that demand skill**: replace all courses with at least 4 new ones, 60 to
   90 seconds for a good player. Rolling must need control: braking (S) and steering
   matter, speed is a risk, and the course punishes careless pressing of W. Every
   course mixes:
   - curves and hairpins without walls on the outside (fall off if too fast), banked
     turns that help if you take the right line, funnels and half-pipes;
   - gaps into the void to hop or to jump with a jump pad; drops to lower levels;
   - narrow beams and see-saws; rotating discs; spinners and moving platforms
     (props) that push you off; bumpers; boost strips; conveyors; ice patches;
   - split routes: a safe long way and a risky shortcut;
   - a final section that is tense (a narrow spiral down to the finish, for example).
   Course ideas (adapt freely): **Candy Cliffs** (friendly: wide, gentle curves, a few
   gaps, teaches hops), **Clockwork Tower** (spinners, rotating gears as platforms,
   moving pistons), **Sky Rails** (narrow beams high above clouds, see-saws, wind-like
   conveyors), **Pinball Plunge** (bumpers, flippers as spinners, a funnel finale).
4. **Falling has a cost but is not frustrating**: respawn at the last checkpoint after
   about 1 second, with a short fade; checkpoints before each hard section.
5. **A rich, colorful look**: each course has its own theme with textured surfaces
   (stripes, tiles, candy swirls, metal plates, wood planks), side decorations,
   distant scenery at several depths, colored edge trims, and props in the library's
   look. Surfaces are never flat single colors. Players' marbles always pop out.
6. **Bots** follow each course well at three difficulties (hard uses shortcuts and
   rarely falls; easy falls sometimes), and never get stuck.
7. **Feel**: rolling and landing sounds (quiet, per the "Sound" rules), a squash on
   landing, speed lines at high speed, and confetti at the finish. Report against
   the "Fun and game feel" checklist.

## Checks

1. `node --test tests/` passes (including the jitter test); marble passes
   `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. Screenshots of each course: an overview from above and chase views at its
   signature sections. Look at them critically: would friends find this exciting?
   Delete profiles.
