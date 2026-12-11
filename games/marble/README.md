# Marble Run

A 3D race of glossy marbles down long downhill obstacle courses in the
sky, built for speed: most of every course is a rounded channel (a
half-pipe trough with raised, guarded sides) that holds the marble on
the track at 60-90 km/h, so a run feels like a bobsleigh or roller
coaster instead of a balancing act. Courses start high and finish far
below, through banked curves and hairpins you ride up the walls, over
gaps with big channel landings and jump pads, across seesaw bridges and
moving platforms, and down spiral finales. Falling off is rare: only
the marked risky lines (the shortcut beams, ferry gaps, a badly timed
jump) can throw you. You roll your marble with a chase camera, steer
and brake, bump rivals, and respawn at the last checkpoint when you do
fall.

## Goal

Reach the finish arch before everyone else:

- The race ends 25 seconds after the first finisher, or at the 150 second
  time limit.
- Finished marbles rank by finish time; unfinished marbles rank by
  progress along the course.
- In teams, a team's score is the sum of its members' placement points
  (12 for first down to 3 for eighth; tied marbles share their place).

## Rules and physics

- A marble is a sphere of radius 0.5 m rolling on a continuous ribbon
  track (see `track.js`). While grounded, gravity is projected onto the
  surface, so slopes drive the marble; the player's roll force is a
  strong push (7 m/s^2) with low rolling drag, so flat ground tops out
  around 20 m/s (72 km/h) and long downhill channels run at 22-27 m/s
  (80-97 km/h) with boost strips launching you to 23-25 m/s. Rolling
  off a lip keeps the slope velocity, so ramp ends launch you. Air
  control is 25% of the ground force. The chase camera sells the speed:
  its field of view widens from 62 to 80 with speed, it pulls back,
  speed streaks and a soft wind rush grow, and a fine tremble appears
  near top speed.
- The main line is a channel: a U-shaped cross-section (flat-ish floor,
  steep raised sides) with a guarded lip. In curves the marble rides
  up the outside wall; the lip clamps it back inside with a soft thump
  instead of letting it fly off. Braking (S) still matters for the
  racing line, discs, spinners and landings — speed is carried, not
  survived. You can only leave the channel by hopping or dashing over
  the lip, taking a shortcut beam, or mistiming a ferry/jump.
- Curves are banked (the outside edge raised further) on top of the
  channel profile; hairpins turn at a near-constant rate (trapezoidal
  turn profile in `courses/build.js`) so their curvature does not spike
  in the middle.
- The hop (Space) works only while touching the ground and launches
  along the surface normal. The dash (Shift) adds an 8 m/s burst along
  the roll direction (up to about 26 m/s) with a 3 second cooldown.
- Marbles bounce off each other elastically with equal mass.
- Checkpoints stand before every hard section. Falling off costs about
  a second: the marble drops, the view fades, and it respawns still at
  the last checkpoint, facing down the course.
- Course elements come from the shared props library where the library
  has them: jump pads launch, boost strips accelerate along their
  chevrons, conveyors drift you (sideways wind sections included),
  bumpers bounce you out at speed, spinners sweep you aside, ice
  patches cut your grip, and moving blocks ferry you across gaps.
  Rotating discs and seesaw bridges are Marble-specific platforms
  (not in the props catalog) built on the same pure-time model. Every
  gap lands in a wide guarded channel mouth.
- Split routes: every course has a raised beam shortcut beside the main
  line (a conveyor or bumper field usually guards the long way). Beams
  exist only as these optional shortcuts — never as the main route.
- Olympiad bonus: the fastest time in each section earns +3 points,
  capped at 20 per player. Tied fastest times share the bonus.

## Controls

| Input | Action |
|---|---|
| move (WASD) | Roll relative to the camera; backward (S) brakes |
| look (mouse, pointer lock) | Turn the chase camera behind your marble |
| jump (Space) | Small hop, only while touching the ground |
| dash (Shift) | Burst forward, 3 second cooldown |

## Courses

Four ribbon courses, each roughly 560-630 m long, dropping 83-95 m, wound
down a mountain/tower in switchbacks: 5-7 banked 150-degree hairpins and
a spiral or funnel finale per course, at least three jump gaps (each
landing in a wide channel) and a beam split route (safe long way versus
risky shortcut) each, seven checkpoint sections, difficulty rising to a
hard final third, and a 50-70 second run for a good player. Measured
with the bots below: hard bots finish in 52-62 s with no falls, peaking
at 86-92 km/h and holding over 60 km/h for the fastest tenth of every
course; a careful driver at a capped 15 m/s also never falls.

- Candy Cliffs (candy stripes): wide and friendly first, tight and hard
  last. Plunge, S-bend, bumper boost run, half-pipe and seesaw, then
  hairpin traverses with a disc, a spinner/ice split route with a beam
  shortcut, a conveyor ferry traverse, and a tight hairpin, jump-pad
  leap and spiral finale.
- Clockwork Tower (metal plates): spinners guard the lanes, gear discs
  turn under you, a piston ferry crosses the gap, a beam interlude
  leads to a fast spinner, and the finish spirals down a guarded tower
  wall after a funnel.
- Sky Rails (wood planks): channel ribbon high above the clouds. A
  sidewind conveyor, a seesaw bridge, a ferry, an icy drop and a
  narrower spiral finale; its beam is the shortcut, not the road.
- Pinball Plunge (diamonds): bumper fields, twin flipper spinners of
  opposite sense, a spinning disc, a funnel dip, a conveyor lane, and a
  funnel finale spiralled into the finish.

Course definitions live in `games/marble/courses/`; `build.js` samples
each authored centreline (straights, curves, climbs, gaps) into ribbon
samples carrying heading, width, banking and cross-section, and
`finalizeCourse` resolves checkpoints, gaps, shortcuts and props.

## Bots

Bots follow the channel with a velocity controller: they chase a
speed-scaled pure-pursuit point (on the shortcut beam when on one),
brake downhill through the controller, cap speed for the tightest curve
ahead (channel sections allow much more, since the wall holds them),
aim beside spinner hubs and hold when a bar will sweep their lane, hop
gaps at the edge, wait for and ride moving blocks, and recover by
reversing along the track if they wedge against a wall. Hard bots dash
on straights and take the shortcut beams; easy bots are slower and
vaguer on line. All three difficulties finish every course without
falling in the measured runs; what changes is pace, not survival.

| Difficulty | Cruise | Think delay | Line error | Shortcuts and dash |
|---|---|---|---|---|
| easy | 11 m/s | 0.6 s | up to 1.4 m | neither |
| normal | 16 m/s | 0.3 s | up to 0.7 m | dash sometimes |
| hard | 21 m/s | 0.15 s | up to 0.22 m | dash and shortcuts |

## Camera and netcode notes

The chase camera is a pure damped system (`render/camera.js`): it rides
higher than before and pitches down the slope (look target follows the
fall of the track ahead), so plunges read in the chase view. The mouse
yaw is followed with a first-order damp (no overshoot at any refresh
rate), position, look target, distance and FOV are damped from a smoothed
speed, and a gentle auto-align toward the velocity heading engages only
while the mouse is still. It never shakes on flat ground; shake comes
from impact events and a fine tremble near top speed. The camera faces
down the course from the first frame and after every respawn: the
marble's yaw is anchored to the course heading at spawn/respawn and the
mouse only adds deltas from there (`movement.js`), so a stale absolute
mouse yaw from the lobby or a previous game cannot leave the camera
facing across the track; the render layer additionally snaps to the
course heading at the subject on teleports and respawns. Diagnosed
jitter sources, all fixed and tested:
snapshot position quantization steps (now 0.01 m in the view), the client
prediction correction easing only x/y and snapping z (the travel axis)
every snapshot (fixed in `src/net/client-sync.js`), and physics contact
steps at block seams (gone with the continuous ribbon).

## Implementation notes

- `track.js`: the ribbon surface model — profile heights, surface frames
  (point, normal, tangents) and support queries across the main track,
  shortcut tracks and platforms. One definition shared by physics, the
  renderer, bots and shadows, so there are no seams to bump over.
- `movement.js`: sphere rolling on that surface (slope-projected
  gravity, modest roll force, braking, sub-stepped integration), shared
  by the host step and client `predictSelf`.
- `elements.js`: pure-time platform surfaces (discs, seesaw planks,
  moving blocks via the props library's `movingBlockPosition`).
- `interactions.js`: props-library elements stepped per prop with a
  height gate (the library triggers in the XZ plane; spirals pass over
  their own lower loops), plus elastic marble collisions.
- `race.js`: progress (shortcut samples report the main progress they
  run beside), checkpoint splits, finishes and falls.
- `bot.js`: the spline bot described above.
- `render/`: closed-solid ribbon meshes (channel top, outer walls,
  underside and end caps at every run end, outward winding, ink
  outline) with per-theme canvas patterns (candy stripes and sprinkles,
  metal plates, wood planks, pinball checkerboard), edge trim, pillars
  and flags, arches, the props library's 3D kits, disc and seesaw
  meshes, glossy marbles with avatar passengers, pooled bursts and
  rings, speed streaks at high speed, a quiet rolling tick and wind
  rush, and the respawn fade. Moving elements are posed from the view time and the
  compact snapshot prop rows. The finale (`finale: true`) freezes the
  race state, coasts the marbles for a 2 second settle while the camera
  glides to the winner, then reveals ranks last-to-first with badges,
  a winner banner, spotlight and confetti (src/gfx/finale.js) before
  `isOver` after 6 seconds.
- Events: `jump`, `jumpLaunch`, `land`, `dash`, `bounce`, `bump`,
  `spinnerHit`, `bumperHit`, `boost`, `checkpoint`, `fall`, `respawn`
  and `finish`, plus `feed` lines.
- The view stays small with 8 marbles (about 1.6 KB worst case):
  rounded positions and velocities, yaw, grounded flag, progress,
  checkpoint, finish place, track hints for prediction, sparse timers,
  and compact props rows.
