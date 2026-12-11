# Marble Run

A 3D race of glossy marbles down a long obstacle course in the sky. You
roll your marble with a chase camera, hop gaps, ride ferries and boost
strips, and bump rivals off the track. Fall off and you respawn at the
last checkpoint.

The simulation covers rolling physics, three courses, bots, checkpoints
and results. Glossy patterned marbles roll with a tiny shared-avatar passenger
visible inside the shell, over bright two-tone blocks with ink-outlined
patterned tops and coloured edge trims, under a soft sky with floating
islands, seen from a smoothed chase camera with the HUD (position,
progress bar with every marble's dot, dash status) on top.

## Goal

Reach the finish arch before everyone else:

- The race ends 25 seconds after the first finisher, or at the 150 second
  time limit.
- Finished marbles rank by finish time; unfinished marbles rank by
  progress along the course.
- In teams, a team's score is the sum of its members' placement points
  (12 for first down to 3 for eighth; tied marbles share their place).

## Rules

- A marble is a sphere of radius 0.5 m with rolling physics: gravity
  20 m/s^2, a ground rolling force of 14 m/s^2 with rolling resistance,
  air control at 25% of the ground force, and bouncy walls (restitution
  0.55). Movement is swept in sub-steps of at most 0.2 m so fast marbles
  do not tunnel through blocks and ramps.
- The hop (Space) works only while touching the ground and launches at
  5.8 m/s. The dash (Shift) adds a 7 m/s burst along the roll direction,
  capped, with a 3 second cooldown.
- Marbles bounce off each other elastically with equal mass: the
  velocity along the line of centres swaps, so a faster marble shoves a
  slower one.
- Checkpoints stand at the head of every section. Falling more than
  7 m below the course surface counts as a fall: the marble keeps
  dropping for 1 second, then respawns still at its last checkpoint.
- Course elements: downhill and uphill ramps, a half-pipe of slanted
  side blocks with guard walls, gaps to hop, spinning bars (pure
  functions of time that knock marbles aside), bumper poles, a ferry
  platform that carries marbles across a gap while the track shifts
  sideways, narrow beams, raised beam shortcuts and boost strips that
  add about 9 m/s along the course.
- Olympiad bonus: the fastest time in each section earns +3 points,
  capped at 20 per player. Tied fastest times share the bonus.

## Controls

| Input | Action |
|---|---|
| move (WASD) | Roll relative to the camera direction |
| look (mouse, pointer lock) | Turn the chase camera behind your marble |
| jump (Space) | Small hop, only while touching the ground |
| dash (Shift) | Burst forward, 3 second cooldown |

## Courses

Three courses, each a 60-90 second run for a good player over seven
sections separated by checkpoint arches:

- Candy Cliffs: wide (10-12 m) and friendly. Gentle ramps, small hops, a
  half-pipe, a bumper slalom and a raised beam shortcut into a boost run.
- Clockwork: medium track (9 m) with two spinning bars, a ferry, bumper
  slaloms and tighter hop-and-drop sections.
- Sky Rails: narrow track (7 m), beams as the main route in places, a
  long raised shortcut, big drops and a ferry.

Course definitions live in `games/marble/courses/`; each builds its
blocks, spline path, checkpoints and moving elements with the shared
builder in `build.js`. Segment lengths are stretched per course so the
total run fits the time above; gaps keep their hop-sized lengths.

## Bots

Bots follow the course spline with a velocity controller: they chase a
lookahead point ahead of their progress, turn the camera at a limited
rate, and shift their line sideways by a difficulty amount. They slow
down before risky spline points (spinner lanes, beams), hop when no
ground shows ahead, brake to a hold point and ride the ferry when it
docks, and recover sideways when wedged. Hard bots also dash on
straights and take the raised beam shortcuts.

| Difficulty | Speed | Think delay | Line error | Shortcuts and dash |
|---|---|---|---|---|
| easy | 6.5 m/s | 0.6 s | up to 1.5 m | neither |
| normal | 8 m/s | 0.3 s | up to 0.8 m | dash sometimes |
| hard | 10.5 m/s | 0.15 s | up to 0.25 m | dash and shortcuts |

## Implementation notes

- `movement.js`: the sphere mover (sub-stepped sweeps over world3d
  blocks, ramps and dynamic ferry blocks), rolling force and friction,
  slope gravity, the hop and the dash. `applyMarbleInput` is shared by
  the host step and client `predictSelf`.
- `elements.js`: pure functions of time for ferries and spinners, plus
  segment push-out for bars and bumper poles and boost strip checks.
- `race.js`: progress along the spline, checkpoint splits, finish order
  and falls, with short feed lines.
- `results.js`: ranking, team placement points, fastest-section bonus
  and highlights.
- `bot.js`: the spline-following bot described above.
- `render/`: the 3D look split by responsibility. `course.js` builds
  two-tone platforms with patterned ink-outlined top slabs, per-section
  coloured edge trims, wedges, arches, boost chevrons, bumper poles,
  spinner bars and ferries; `decor.js` adds finish bunting and flags,
  tiered floating islands and clouds above and below the track;
  `marbles.js` rolls the glossy patterned spheres (swirl bands and
  symbol stamps turn with the ball) with a passenger avatar visible
  inside the shell facing the chase camera, squash/expression
  reactions, blob shadows and the you-marker; `effects.js` pools
  world-space burst particles and rings; `events.js` turns simulation
  events into effects, camera shake, HUD flashes and distance-scaled
  sounds; `hud.js` draws the position chip, progress bar, dash pill
  and speed anchored to the full-window view; `index.js` owns the rig
  lifecycle and the chase camera. Moving elements are posed from the
  view time. Course meshes build once when the snapshot names the
  course and marble passengers are created a few per frame during the
  countdown, so match start never stalls on scene setup.
- Events: `jump`, `land`, `dash`, `bounce`, `bump`, `spinnerHit`,
  `bumperHit`, `boost`, `checkpoint`, `fall`, `respawn` and `finish`,
  each with the marble position (and strength or place where useful),
  plus `feed` lines for checkpoints, falls and finishes.
- The view stays small with 8 marbles: rounded centre positions and
  velocities, yaw, grounded flag, progress, checkpoint, finish place,
  and sparse timers only while active.
