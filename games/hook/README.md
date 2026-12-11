# Hook Rush

A side-scrolling swing race. Hold to shoot a hook at the nearest lit
ring and swing on a fixed rope, pump at the bottom of the arc, and
release at the front of the swing to fly. Momentum is everything.
Falling into the void or the water sends you back to your last
checkpoint after a second. First across the finish line wins.

## Goal

Finish the course first. When the leader finishes, everyone else has
20 seconds to make it; after that, unfinished racers rank by how far
they got. The race also ends at the 150 second time limit, followed
by a short photo-finish settle and reveal.

## Rules

- Rope physics: a pendulum around the hooked ring with the rope
  length fixed at the moment of the hook (no shorter than 210 px),
  gravity 1900 px/s^2 and very light air drag. Releasing keeps the
  velocity, so a well-timed release at the front of the swing sends
  you far and high.
- The hook target is automatic: the nearest ring ahead within 820 px
  lights up, and holding primary (mouse) or Space hooks it at once.
  A ring far below you does not light up.
- Pumping: holding move up or down while swinging adds energy along
  the direction of travel, strongest at the bottom of the arc.
- You can land on island platforms and run along them (move left and
  right); checkpoint islands carry a jump pad that bounces you back
  into the next swing. Rest islands bounce you too but are not
  respawn points.
- Falling below the course (void, or water at the bottom) respawns
  you at your last checkpoint after 1 second, flying forward.
- Racers bump in the air. Two racers cannot hang on the same ring:
  the later hook bumps the first racer off with a shove. They cannot
  re-hook for 0.45 seconds after being bumped off.
- Courses are long point-to-point lines (about 40,000 px, 60 to 90
  seconds for a good run) with checkpoints every few thousand pixels,
  jump pads, boost strips, bumpers and (on Clocktower) spinners and
  moving rings. A higher line of rings runs over each course: fewer
  rings, longer flights, faster if you land them, and a fall back to
  the main line below if you do not.
- The race ends when everyone finishes, 20 seconds after the first
  finisher, or at 150 seconds. A 2.5 second photo-finish settle
  follows (inputs ignored, late crossings still count), then a short
  reveal. Unfinished racers rank by their furthest progress.
- Bonus: +3 for setting the fastest time in a course section
  (between checkpoints), capped at +20.

## Courses

- **Jungle Vines**: friendly wide spacing, a long waterfall gap with
  a boost strip, two short top lines.
- **Clocktower**: tighter rhythm changes, moving rings that drift on
  sine paths, spinners sweeping the high flight line, three top pairs.
- **Neon Skyline**: narrow gaps, big boosted top-line triples, a
  rest island under the final long jump.

## Modes

- `ffa`: every racer for themselves.
- `teams`: team score is the sum of its members' placement points
  (last place gets 1 point, first gets as many as there are racers).

## Controls

| Input | Action |
|---|---|
| primary or Space (hold) | Hook the lit ring ahead and swing |
| release primary / Space | Let go and fly with your swing velocity |
| move up / down (while swinging) | Pump the swing, adding energy at the bottom of the arc |
| move left / right (on an island) | Run along the island |

## Scoring

Placement decides the ranking: finishers by finish time, then
unfinished racers by progress. In teams, placement points are summed
per team. The Olympiad bonus is +3 per fastest section, capped at
+20 (see Rules).

## Bots

When a bot hooks a ring, it simulates its own pendulum ahead, tries
candidate release ticks in the forward part of the arc, flies each
one out in a short simulation and keeps the release that catches the
next ring furthest on and soonest. Easy and normal bots only aim for
the main line; hard bots plan for the high shortcut line and take a
bonus when a flight catches it. Difficulty sets the reaction delay,
the release timing noise, how far away the bot hooks, how reliably
it pumps, and how often it takes shortcuts.

| Difficulty | Reaction | Release noise | Hook distance | Pumping | Shortcuts |
|---|---|---|---|---|---|
| easy | 0.40 s | +/-10 ticks | up to 685 px | sometimes | no |
| normal | 0.28 s | +/-13 ticks | up to 675 px | often | no |
| hard | 0.10 s | +/-2 ticks | up to 720 px | often | yes |

Bots aim for free rings: a bot will not hook a ring another racer is
hanging from (a human still can, and steals work both ways), and if
a bot makes no progress for six seconds it drops its ring and waits
before trying it again, so bad loops break instead of lasting. The
planner scores each candidate release by its worst simulated flight
across its whole timing-noise window (plus boost strips and the
finish line), so releases are chosen to survive imperfect timing
on the wide gaps; a bot falling short of its planned ring grabs the
long rope instead of the void. Balance-checked solo (10 seeds x
3 difficulties x 3 courses: every run finishes) and in mixed
18-race fields (hard wins most).

## Look, sound and finale

- Bright layered backdrops per theme with parallax: Jungle Vines has
  a sun, canopy hills, hanging vines and its waterfall at the long
  gap; Clocktower has a dusk skyline with lit windows, clock faces
  and a moon; Neon Skyline has a starry sky, neon-lit towers and a
  dark void. Islands float with tapered undersides; checkpoints fly
  a waving flag.
- Anchor rings hang from support lines and fill with the sky colour
  inside. Your target ring lights up accent with a pulsing halo;
  rings other racers are hanging from take the occupant's colour.
  Moving rings show their travel path. The rope is one clean ink
  line from ring to the racer's hook hand.
- Racers stretch at speed and on release, squash on landing, tilt
  into the swing, and trail speed lines when flying fast. The local
  racer keeps the shared "you" marker; there are no name tags.
- HUD: progress bar with every racer and the gate ticks, race clock,
  your place with the gap to the leader, and a short status pill
  (respawn wait, plus a controls reminder in the first seconds).
- Sound follows the shared policy: your own hooks, releases, bumps
  and pickups play full (release whooshes pitch up with speed);
  other racers' routine sounds play only near you, quieter, panned,
  and throttled in total. Prop moments use the props library sounds
  under the same policy. Finishes and steals involving you are
  shared moments.
- Finale: the photo finish. The camera blends from your racer to
  the finish ribbon for the settle (spotlight lane on the ribbon as
  late crossers come through), then places reveal last-to-first
  with rank badges, finishing on the winner banner with confetti
  and the drumroll/tick/reveal-hit/win-lose cues.

## Implementation notes

- `courses.js`: the three course definitions (anchors, islands,
  checkpoints, props), built from swing runs, plus the moving-ring
  position function shared by simulation, bots and renderer.
- `physics.js`: pendulum and flight integration, the hook target
  rule, island running and landing, and the one movement step shared
  by the host simulation and client prediction.
- `race.js`: setup and the race tick (steals, air bumps, props,
  checkpoints, falls, places, lead feed, finish window).
- `finale.js`: section records and the photo-finish phases (settle,
  then reveal). `rank.js`: live places by progress. `view.js`: the
  compact snapshot. Static prop layout is rebuilt by clients from
  the course definition; only spinner rows ride in snapshots.
- `bot.js`: the release-point planner described above.
- `results.js`: ranking, team scores, fastest-section bonus and
  highlights.
- `render/draw.js`: frame assembly (follow camera with velocity
  look-ahead, blending to the finish line in the finale), themed
  islands, rings and ropes. `render/backdrop.js`: the layered
  themed backdrops and finish ribbon. `render/racers.js`: avatar
  poses, speed lines, hook hands and shadows. `render/hud.js`: the
  progress bar and status pills. `render/finale.js`: the
  photo-finish overlay on the shared finale kit. `render/effects.js`:
  event particles and the sound policy. `render/state.js`: pose
  timestamps and the last rendered view shared by racers, effects
  and the finale.
