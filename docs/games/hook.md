# Hook Rush

A side-scrolling swing race. Hold to shoot a hook at the nearest anchor and swing;
release to fly. Momentum is everything. Kind: **skill**. Dimension: **2d**.

- id `hook`; modes `ffa`, `teams` (sum of placement points); players 1-8;
  `roundSeconds: 150`; `entities: ['racers']`; `predictSelf`; `onLeave: 'bot'`

## Controls

| Input | Action |
|---|---|
| primary or Space (hold) | hook onto the highlighted anchor (the nearest one ahead in range) and swing |
| release | let go and fly |
| move up/down | pump the swing a little (adds energy at the bottom of the arc) |

## Rules

1. Rope physics: a pendulum around the anchor with a fixed rope length, gravity, low
   air drag. Releasing keeps the velocity; good timing at the front of the swing
   sends you far and high.
2. Courses are long side-scrolling levels (60 to 90 s for a good player) made of
   anchors, bouncy pads (props: jump pads, bumpers), boost strips, spinners, moving
   anchors, narrow gaps, and risky shortcuts (a higher anchor line that is faster
   but has fewer anchors).
3. Falling into the bottom (the void or water) respawns you at the last checkpoint
   after 1 s. Racers bump in the air; two players cannot hang on the same anchor: the
   later hook bumps the first one off (a fun steal).
4. The camera follows your own racer; a progress bar at the top shows everyone.
5. The race ends 20 s after the first finisher or at the time limit; unfinished
   racers rank by progress. Bonus: +3 for the fastest section, capped at 20.

## Courses

Three courses: Jungle Vines (friendly, wide spacing, a waterfall), Clocktower
(moving anchors and spinners), Neon Skyline (narrow gaps, big shortcuts, a final
long jump).

## Look and readability

Bright layered backdrops per theme; anchors as round rings that light up when they
are the target; the rope as a clean ink line; racers are the shared avatars with a
small hook hand, squash and stretch on release and landing, speed lines at high speed.

**Finale**: the photo finish; racers cross a finish ribbon in slow motion.

## Bots

Bots compute the best release point per anchor with a short simulation, hook the
next anchor in reach, and take shortcuts on hard. Difficulty sets timing noise.
