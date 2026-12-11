# 053: Marble Run: speed and fun

## Playtest feedback

"The marble game is still very bad: the camera is sometimes wrong at the start; some
of the blocks (the ramps, I think) have textures missing on some sides; in general the
game is not fun at all: there is no speed fun involved, and you keep flying off the
track."

Read first: `AGENTS.md`, `docs/style-guide.md` ("Fun and game feel"), `docs/games/marble.md`,
all of `games/marble/`.

## Files

Change: `games/marble/**`, tests.

## Requirements

1. **Speed fun**: the core feeling is a fast, flowing run down a course, like a
   bobsleigh or a roller coaster. Most of the course is a rounded channel (a
   half-pipe or tube-like trough with raised sides) that holds the marble on the
   track at high speed, so you can lean into curves and ride up the walls. Give a
   strong sense of speed: the field of view widens with speed, speed lines and wind
   sound grow, the camera gets a slight shake at top speed, boost strips launch you.
   Top speeds of 60 to 90 km/h on long flowing sections.
2. **Flying off is rare and fair**: only a few marked risky sections (a shortcut beam,
   a jump with a clear landing) can throw you off. Everywhere else the channel keeps
   you in unless you really misplay (for example dashing over a lip). Jumps have big
   landing zones. Falling should happen to a careful player rarely (measure: hard
   bots and a "careful" scripted driver fall less than once per course).
3. **Skill without frustration**: the skill is the racing line (riding high on the
   banked walls in curves, taking risky shortcuts, timing dashes and boosts, bumping
   rivals), not staying on a narrow strip.
4. **Camera at the start**: the camera faces down the course from the first frame (no
   wrong angle or swing at the start or after a respawn). Add a test.
5. **Missing textures**: every face of every course piece (ramps, slopes, sides,
   undersides, ends) has a material and ink outline; no missing or invisible faces
   from any angle. Add a test that checks every generated mesh has materials on all
   groups and no back-face holes where the camera can see.
6. Keep the switchback shape, splits and drops from the last round, but rebuild the
   pieces as channels and tune the physics for speed and grip.

## Checks

`node --test tests/` passes; marble passes `check-game.mjs`; the color, `Math.random`
and `console.log` greps print nothing; chase screenshots at top speed on each course
and an overview (delete profiles). Report honestly against the "Fun and game feel"
checklist: what is the fun now, second by second?
