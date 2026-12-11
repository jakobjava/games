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
- Tracks can cross on two levels (a bridge over the ground road).
  Karts on different levels never collide, and a kart passing under a
  bridge is hidden by it; your own kart shows as a faint silhouette so
  you can still follow it through the crossing.
- The HUD shows your current lap time and best lap, and the results
  carry every racer's best lap, so you can compare pace with the bots.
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

The hard bots follow an offline-optimized driving per track, not just
a hand-tuned line. `tools/optimize-racing.mjs` (run by hand, not in
the game) searches the racing line width, corner-speed shape,
braking and acceleration profile, drift start and release timing,
boost-pad aim and shortcut use with real simulated two-lap runs of
the actual kart physics (coordinate descent plus seeded random
probes, validated on three seeds). The winners are stored as data in
`bot-optimum.js`, one entry per track.

Hard bots drive that optimum with tiny noise; normal bots follow the
same optimum clearly scaled back (slower corners, braking and top
speed, level 2 drifts at most) but still use drifts and good
shortcuts competently; easy bots keep cautious hand settings with
human-like wander, late level 1 drifts, no shortcuts and slow
recovery. Bots race each other: they overtake a slower kart on the
side with room (biased to the inside of the next bend), cover the
inside when a rival closes from behind, aim for boost pads near the
line, take shortcuts whose estimated time beats the main road, and
recover after bumps and wall hits by slowing briefly for the line and
rejoining it (hard bots barely slow); stuck bots reverse out of
walls. Drifts are planned per corner from its length and profile
speed so level 3 boosts are started and released on purpose.

| Difficulty | Think interval | Top speed use | Line wander | Drift |
|---|---|---|---|---|
| easy | 0.43 s | 90% | +/-64 px | Level 1 only, late and often skipped, no shortcuts |
| normal | 0.23 s | 90% | +/-38 px | Up to level 2, good shortcuts only |
| hard | 0.07 s | 100% | +/-8 px | Up to level 3, timed per corner, takes shortcuts |

Solo best laps (2-lap bench, seed 7). "Old perfect" is the previous
hand-tuned perfect-line driver; "Optimized" is the optimizer's
zero-noise driver, and the in-game difficulties now sit behind it:

| Track | Old perfect | Optimized | Easy | Normal | Hard |
|---|---|---|---|---|---|
| Meadow Loop | 11.08 s | 10.35 s | 13.57 s | 12.15 s | 10.30 s |
| Dune Run | 14.00 s | 13.27 s | 17.55 s | 15.33 s | 13.53 s |
| Ice Rink | 14.28 s | 11.83 s | 18.70 s | 13.50 s | 11.87 s |
| Magma Canyon | 21.37 s | 20.18 s | 26.17 s | 23.57 s | 20.88 s |
| City Night GP | 22.45 s | 21.92 s | 24.97 s | 23.67 s | 21.97 s |
| Frozen Summit | 22.73 s | 21.25 s | 31.02 s | 23.82 s | 21.50 s |

The optimizer found 2 to 17% per lap over the old perfect line
(biggest on the slippery ice, where the hand settings were leaving
time everywhere). In game, hard sits within a few percent of that
optimum (seed variance occasionally puts it ahead), normal is
clearly slower but competent, and easy stays beatable.

## Sound

Your own boosts (pitched up by level, with a chime on level 3),
drifts, bumps and wall hits play at full voice, plus a quiet engine
hum that follows your speed. Other karts' boosts, drift starts,
bumps and wall hits play only within earshot, much quieter, panned
toward them, and never more than about three per second in total, so
eight karts boosting around the track never machine-gun your ears.
Gaining a place, the final lap and finishes have their own short
sounds.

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
  Definitions declare raised sections as `elevated: [{at, span}]`
  (center fraction and pixel span along the loop; `start`/`end`
  fractions work too). `buildTrack` normalizes them into level bands
  (`track.elevatedBands`): karts, pads, jump pads and gates carry a
  level (0 ground, 1 raised), karts on different levels never collide
  or trigger each other's pads and gates, and the renderer draws the
  raised road between the levels. Any track with any crossing uses
  the same contract; there is nothing track-specific to add.
- `rules.js`: setup, the tick (physics, wall and kart collisions, pads,
  jumps, gates, laps, the 20 s rule) and the compact view.
- `results.js`: final ranking, team scores, bonus and highlights.
- `bot.js`: racing-line following with the speed profile, per-corner
  drift planning, pad aim, overtaking and defence, shortcut use and
  bump/stuck recovery. `botInputWith` takes settings overrides for
  the offline optimizer.
- `bot-line.js`: the racing line (width from the optimum data), pad
  and shortcut plans, cached per track and parameters outside the
  state.
- `bot-optimum.js`: generated per-track driving data (see Bots).
- `bot-plan.js`: per-difficulty speed profiles and next-corner
  detection for drift planning.
- `tools/optimize-racing.mjs`: the offline optimizer that writes
  `bot-optimum.js` from simulated laps.
- `render/`: the full look: cached static track tiles (world-cell
  decor and road texture plus bleed-painted tile edges, so patterns
  follow world coordinates and arc length with no seams at section
  or tile boundaries), layered raised roads drawn between ground
  and raised karts, pads, skid marks, follow camera, position and
  lap-time HUD, boost meter, minimap (raised sections and karts
  marked), and the sound policy (own kart full voice, rivals near
  only, quieter, panned and globally throttled; soft engine hum).
- The view carries `trackId`, laps, time left, live positions in
  `scores`, and one compact kart entry per player (rounded position and
  velocity, heading, drift/boost/hop state, surface, driving level,
  current and best lap times, lap, next gate, race position,
  progress, finished flag).
