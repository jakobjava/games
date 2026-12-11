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

Built from closed centerline splines with a width per point. The road
edge is followed by a runoff strip inside the walls. The three
warm-up tracks are about 8 to 9k px long; the three newer tracks are
about 1.5 to 2 times longer and add crossovers (bridges and a flyover
drawn as layered roads), chicanes, hairpins, S-bends and risky
shortcuts.

- Meadow Loop: grass runoff, a warm-up oval with a tight hairpin and
  boost pads on the straights. Shortcut cuts the hairpin on dirt.
- Dune Run: packed dirt road, deep sand off the line, jump pads on the
  climbs that launch you airborne, and a risky sand shortcut across the
  S-bend dip.
- Ice Rink: a stadium loop where the road itself is ice. Grip is low
  everywhere, so corners slide wide. Snow runoff and a snow shortcut.
- Magma Canyon: a figure-eight in a lava canyon. The loops cross on a
  stone bridge, with a chicane on the east side, a hairpin in the west
  loop and a narrow sand shortcut across that hairpin.
- City Night GP: a street-circuit figure-eight under lights. Tight
  street corners, two chicanes, a flyover where the avenues cross, a
  jump ramp on the east avenue and an alley shortcut across the
  north-west corner.
- Frozen Summit: a long ice loop with a hairpin in the east, S-bends
  on the middle and west legs, a raised crest with a jump on the
  bottom straight, and a snow shortcut across the hairpin.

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

Bots follow a precomputed racing line per track (`bot-line.js`): the
offset into each corner is derived from the corner curvature and the
road width, saturated at the inside edge, spread wide on entry and
exit by smoothing, then refined once against the line's own curvature.
A speed profile per difficulty adds braking before corners (backward
pass from each corner speed) and acceleration out of them, so bots
brake late but in time. Drifts are planned per corner: the bot times
the corner from its length and profile speed and picks the boost
level (1, 2 or 3) that fits, starts at the corner entry and holds the
drift with pursuit steering (countersteering as the slide develops)
until the planned release. Bots aim for boost pads near the line,
overtake a slower kart ahead on the side with room (biased to the
inside of the next bend), take shortcuts whose estimated time actually
beats the main road, and recover after bumps and wall hits by slowing
for the line and rejoining it; stuck bots reverse out of walls.
Difficulty sets top speed use, corner speed scale, braking, line
wander, reaction delay and drift ambition.

| Difficulty | Reaction | Top speed use | Line wander | Drift |
|---|---|---|---|---|
| easy | 0.43 s | 90% | +/-64 px | Level 1 only, late and often skipped, no shortcuts |
| normal | 0.23 s | 94% | +/-38 px | Up to level 2, good shortcuts only |
| hard | 0.12 s | 100% | +/-13 px | Up to level 3, timed per corner, takes shortcuts |

Solo best laps (2-lap bench, seed 7) against the scripted perfect line
(hard settings with zero wander and minimal delay):

| Track | Easy | Normal | Hard | Perfect |
|---|---|---|---|---|
| Meadow Loop | 13.62 s | 12.52 s | 11.08 s | 11.08 s |
| Dune Run | 18.90 s | 15.65 s | 14.10 s | 14.00 s |
| Ice Rink | 18.78 s | 15.83 s | 13.90 s | 14.28 s |
| Magma Canyon | 26.38 s | 23.35 s | 21.13 s | 21.37 s |
| City Night GP | 26.80 s | 23.70 s | 22.57 s | 22.45 s |
| Frozen Summit | 30.40 s | 24.83 s | 22.68 s | 22.82 s |

Hard is within about 1% of the perfect line on every track (seed
variance occasionally puts it ahead), normal is roughly 6 to 13%
slower, and easy is 23 to 35% slower, so easy stays beatable.

## Implementation notes

- `kart.js`: arcade kart physics (acceleration, top speed, grip versus
  drift slip, surface factors, drift boost levels, hops), shared by
  `step` and `predictSelf` so prediction matches the host.
- `track.js`: spline sampling, centerline and racing line, and the
  nearest-point and distance-along helpers.
- `track-query.js`: surfaces, walls (with shortcut corridors),
  checkpoint gates and spawn points over the built track.
- `tracks/`: the six track definitions and the id lookup. Checkpoint
  gates are placed outside shortcut spans so shortcut takers cross them.
  Definitions may declare `elevated` sections (bridge, flyover and
  crest fractions) that the renderer draws as layered road; the
  simulation ignores them.
- `rules.js`: setup, the tick (physics, wall and kart collisions, pads,
  jumps, gates, laps, the 20 s rule) and the compact view.
- `results.js`: final ranking, team scores, bonus and highlights.
- `bot.js`: racing-line following with the speed profile, per-corner
  drift planning, pad aim, overtaking, shortcut use and bump/stuck
  recovery.
- `bot-line.js`: the optimized racing line, pad and shortcut plans,
  cached per track outside the state.
- `bot-plan.js`: per-difficulty speed profiles and next-corner
  detection for drift planning.
- `render.js`: placeholder drawing (track ribbon, karts, follow camera,
  position and lap HUD, boost meter, minimap) until the full look lands.
- The view carries `trackId`, laps, time left, live positions in
  `scores`, and one compact kart entry per player (rounded position and
  velocity, heading, drift/boost/hop state, surface, lap, next gate,
  race position, progress, finished flag).
