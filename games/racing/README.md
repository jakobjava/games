# Drift Derby

Top-down kart racing. Each player's camera follows their own kart around a
track much bigger than the screen. Drifting charges a boost, bumps are
allowed, and the first to finish the laps wins.

## Goal

Finish the laps first. Karts that do not finish after the leader get 20
seconds, then are ranked by how far they got around the track.

## Rules

- The race is 3 laps (2 or 5 in the lobby). Checkpoints must be passed in
  order: crossing the start line early, backwards, or without the gates
  does not count a lap.
- Karts collide with each other (bumps, no damage) and with the track
  walls (bounce and lose speed). The strip between the road edge and the
  wall is runoff: grass, sand or snow that slows you down and limits grip.
- Boost pads on the road give a level 2 boost. Each track has a shortcut
  that skips a bend: it is narrower and on a slower, slipperier surface,
  but much shorter.
- After the leader finishes, the others have 20 seconds to finish.
  Unfinished karts rank by progress (laps plus distance along the track).
- The race also ends at the hard limit of 210 seconds.
- Teams: the team score is the sum of its members' placement points
  (last place gets 1 point, first gets as many as there are karts).
- Bonus (Olympiad): +3 every time a lap beats the outright fastest lap so
  far, capped at +20.

## Tracks

Built from closed centerline splines with a width per point, each about
4 to 6 screens large. The road edge is followed by a runoff strip inside
the walls.

- Meadow Loop: grass runoff, a warm-up oval with a tight hairpin and
  boost pads on the straights. Shortcut cuts the hairpin on dirt.
- Dune Run: packed dirt road, deep sand off the line, jump pads on the
  climbs that launch you airborne, and a risky sand shortcut across the
  S-bend dip.
- Ice Rink: a stadium loop where the road itself is ice. Grip is low
  everywhere, so corners slide wide. Snow runoff and a snow shortcut.

## Controls

| Input | Action |
|---|---|
| move | W / S throttle and brake (reverse when stopped), A / D steer |
| dash (Shift, hold) | Drift: tighter turn with a slide. Releasing after 0.6 s / 1.2 s / 1.8 s of drifting gives a small / medium / big boost |
| jump (Space) | A small hop: cancels a drift, and while airborne a new drift can start |

## Scoring

Placement decides the ranking: finishers by finish time, then unfinished
karts by progress. In teams, placement points are summed per team. The
Olympiad bonus is +3 per fastest-lap record lap, capped at 20 (see Rules).

## Bots

Bots follow a precomputed racing line (the centerline leaning into the
inside of corners) with a lookahead target. They brake for hairpins by
their corner speed, drift in corners whose bend is large enough and
release the drift after a difficulty-based time, and hard bots take the
shortcut. Difficulty sets top speed use, line accuracy (lateral noise),
corner speed, drift angle and duration, and reaction delay. Stuck bots
reverse out of walls.

| Difficulty | Reaction | Top speed use | Line noise | Drift |
|---|---|---|---|---|
| easy | 0.45 s | 88% | +/-70 px | Late, short drifts in big bends only |
| normal | 0.27 s | 95% | +/-34 px | Medium bends, medium boost |
| hard | 0.15 s | 100% | +/-14 px | Early, long drifts for the big boost, takes shortcuts |

## Implementation notes

- `kart.js`: arcade kart physics (acceleration, top speed, grip versus
  drift slip, surface factors, drift boost levels, hops), shared by
  `step` and `predictSelf` so prediction matches the host.
- `track.js`: spline sampling, centerline and racing line, and the
  nearest-point and distance-along helpers.
- `track-query.js`: surfaces, walls (with shortcut corridors),
  checkpoint gates and spawn points over the built track.
- `tracks/`: the three track definitions and the id lookup. Checkpoint
  gates are placed outside shortcut spans so shortcut takers cross them.
- `rules.js`: setup, the tick (physics, wall and kart collisions, pads,
  jumps, gates, laps, the 20 s rule) and the compact view.
- `results.js`: final ranking, team scores, bonus and highlights.
- `bot.js`: racing-line following, corner braking, drift timing,
  shortcut use and stuck recovery.
- `render.js`: placeholder drawing (track ribbon, karts, follow camera,
  position and lap HUD, boost meter, minimap) until the full look lands.
- The view carries `trackId`, laps, time left, live positions in
  `scores`, and one compact kart entry per player (rounded position and
  velocity, heading, drift/boost/hop state, surface, lap, next gate,
  race position, progress, finished flag).
