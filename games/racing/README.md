# Drift Derby

Top-down kart racing. Each player's camera follows their own kart around a
long creative track. Drifting charges a boost, bumps are allowed, jump pads
launch you over hazards (and over other karts), and props from the shared
library (boost strips, conveyors, teleporters, ice, mud, bumpers, spinners,
moving blocks, barrels) change how each corner plays. First to finish the
laps wins.

## Goal

Finish the laps first. Karts that do not finish after the leader get 20
seconds, then are ranked by how far they got around the track.

## Rules

- The race is 3 laps (2 or 5 in the lobby). A good driver's lap takes
  35 to 60 seconds, so a race runs about two to three minutes. Checkpoints
  must be passed in order: crossing the start line early, backwards, or
  without the gates does not count a lap.
- Karts collide with each other (bumps, no damage) and with the track
  walls (bounce and lose speed). The strip between the road edge and the
  wall is runoff: grass, sand or snow that slows you down and limits grip.
- Jump pads launch a longer flight than the driver's own hop (Space):
  while airborne you sail over other karts and over ground props, your
  shadow shrinks, and landing squashes the kart. Ponds, lava trenches and
  crevasses placed after jump pads punish karts that stay grounded.
- Props library elements on the tracks, same look and behaviour in every
  game (see `src/props`): boost strips push along their chevrons,
  conveyors drag along the belt (one on Construction Site deliberately
  runs against the racing direction: steer around its end), ice and mud
  patches change grip, teleporters keep your speed through the subway,
  bumpers bounce you, spinners sweep the road, moving blocks are traffic
  and a swinging wrecking ball to time, and explosive barrels punish a
  greedy shortcut line.
- Tracks can cross on two levels (a bridge over the ground road).
  Crossings read as 3D: a lighter deck, parapet side walls with railings
  and posts, darker support pillars, a soft drop shadow and a darker
  underpass strip on the road below. Karts on different levels never
  collide or trigger each other's pads and gates, and a kart passing
  under a bridge is hidden by it; your own kart shows as a faint
  silhouette so you can still follow it through the crossing.
- Every track has a shortcut that skips a bend: it is narrower and on a
  slower or slipperier surface, but much shorter. Neon City's subway
  teleporter is the big one: enter the portal on the west loop, exit
  just before the flyover crossing. The exit portal sits off the racing
  line, so main-road drivers never slip through it backwards.
- The HUD shows your current lap time and best lap, and the results
  carry every racer's best lap, so you can compare pace with the bots.
- After the leader finishes, the others have 20 seconds to finish.
  Unfinished karts rank by progress (laps plus distance along the track).
- The race also ends at a hard limit (240 s for 3 laps, more for 5).
- Teams: the team score is the sum of its members' placement points
  (last place gets 1 point, first gets as many as there are karts).
- Bonus (Olympiad): +3 every time a lap beats the outright fastest lap so
  far, capped at +20.

## Tracks

Six long tracks (23k to 36k px of centerline), each built from a closed
centerline spline with a width per point, hairpins, chicanes, fast
sweepers, S-bends and split paths. Width varies: wide sections invite
overtakes, narrow ones (the glacier bridge, the foundry spinner gate)
demand commitment. No track is a plain oval.

- **Backyard Rally** (the friendly first track): wide sweepers for
  learning drifts, a jump pad over the garden pond on the east leg, and a
  sprinkler-soaked ice patch where the south-east sweeper loads the
  tyres. Signature shortcut: the garden cut across the west S-bends.
- **Construction Site**: jump pads over trench gaps, a conveyor that
  helps down the bottom straight and one that fights you on the top
  straight (steer around its end), mud in the corners, and a swinging
  wrecking ball (moving block) on the east S-bend to time your run.
  Shortcut cuts the northern chicane through the mud.
- **Neon City**: a figure-eight with an elevated flyover where the loops
  cross, a subway teleporter shortcut, a traffic block crossing the east
  avenue, boost strips on both avenues and a jump pad on the flyover
  itself. Shortcut: the alley cut across the north-west corner.
- **Glacier Pass**: plowed road with big ice patches on the hairpins and
  S-bends, a crevasse jump on the bottom straight, a narrow raised
  bridge at the north-east corner, and a split path at the west hairpin:
  the short way is narrow ice, the long way is grippy and safe.
- **Lava Foundry**: boost strips over the lava bridge on the east leg, a
  jump over the lava trench on the bottom straight, a spinner gate at
  the hairpin entry, and a sand shortcut past the west excursion lined
  with explosive barrels: clipping one at speed sets off a chain that
  can launch you (or the kart behind you) into the wall.
- **Pinball Park**: bumpers on the apexes, two spinners, boost strips
  between the chaos and a jump over the gap on the west leg. The clean
  line still wins; the shortcut through the east chicane has a bumper in
  the middle of it for anyone who fancies the lottery.

## Controls

| Input | Action |
|---|---|
| move | W / S throttle and brake (reverse when stopped), A / D steer |
| dash (Shift, hold) | Drift: tighter turn with a slide. Releasing after 0.6 s / 1.2 s / 1.8 s of drifting gives a small / medium / big boost |
| jump (Space) | A small hop: cancels a drift, and while airborne a drift can start. Jump pads give a longer flight |

## Scoring

Placement decides the ranking: finishers by finish time, then unfinished
karts by progress. In teams, placement points are summed per team. The
Olympiad bonus is +3 per fastest-lap record lap, capped at 20 (see Rules).

## Bots

Hard bots follow an offline-optimized driving per track, not just a
hand-tuned line. `tools/optimize-racing.mjs` (run by hand, not in the
game) searches the racing line width, corner-speed shape, braking and
acceleration profile, drift start and release timing (globally and per
corner), boost-pad aim, shortcut and teleporter use, and hazard handling
with real simulated two-lap runs of the actual kart physics: coordinate
descent with shrinking steps, seeded random probes, a local refinement
around the incumbent, and a per-corner drift pass, validated on three
seeds. The winners (375 to 522 candidates per track) are stored as data
in `bot-optimum.js`, one entry per track, together with the theoretical
top-speed bound for the track (the racing line driven flat out at top
speed) and the percentage gap to it. Negative gaps mean boost strips,
pads, shortcuts or the teleporter beat the flat-out bound; the big
positive gap on Construction Site is the price of its conveyors, mud and
wrecking ball, which the bound ignores.

Normal bots follow the same optimum clearly scaled back (slower corners,
braking and top speed, level 2 drifts at most) but still use drifts and
good shortcuts competently; easy bots keep cautious hand settings with
human-like wander, late level 1 drifts, no shortcuts and slow recovery.
Bots race each other: they overtake a slower kart on the side with room
(biased to the inside of the next bend), cover the inside when a rival
closes from behind, aim for boost pads and boost strips near the line,
take shortcuts (and the subway teleporter) whose estimated time beats
the main road, steer around solid hazards (wrecking balls and traffic
blocks are predicted half a second ahead, opposing conveyor belts are
steered around, and exit portals are dodged), and recover after bumps
and wall hits by slowing briefly for the line and rejoining it (hard
bots barely slow); stuck bots reverse out of walls. Drifts are planned
per corner from its length and profile speed so level 3 boosts are
started and released on purpose, with per-corner start and release
multipliers from the optimum where the search found gains.

| Difficulty | Think interval | Top speed use | Line wander | Drift |
|---|---|---|---|---|
| easy | 0.43 s | 82% | +/-64 px | Level 1 only, late and often skipped, no shortcuts |
| normal | 0.23 s | 90% | +/-38 px | Up to level 2, good shortcuts only |
| hard | 0.07 s | 100% | +/-8 px | Up to level 3, timed per corner, takes shortcuts |

Solo best laps (2-lap bench, seed 42). "Baseline" is the hand-tuned
perfect-line driver before optimization; "Optimized" is the optimizer's
zero-noise driver validated over three seeds, and the in-game
difficulties now sit behind it:

| Track | Baseline | Optimized | Bound (gap) | Easy | Normal | Hard |
|---|---|---|---|---|---|---|
| Backyard Rally | 50.20 s | 46.73 s | 48.35 s (-3.3%) | 60.22 s | 52.13 s | 46.90 s |
| Construction Site | 40.75 s | 38.22 s | 35.26 s (+8.4%) | 53.08 s | 45.38 s | 38.57 s |
| Neon City | 50.68 s | 50.18 s | 54.19 s (-7.4%) | 60.40 s | 53.88 s | 50.23 s |
| Glacier Pass | 49.57 s | 48.40 s | 48.90 s (-1.0%) | 60.48 s | 52.28 s | 48.60 s |
| Lava Foundry | 50.60 s | 47.27 s | 45.53 s (+3.8%) | 58.42 s | 52.70 s | 51.10 s |
| Pinball Park | 51.10 s | 45.75 s | 40.90 s (+11.9%) | 55.72 s | 52.47 s | 45.90 s |

In game, hard sits within a few percent of that optimum (seed variance
occasionally puts it ahead), normal is clearly slower but competent, and
easy stays beatable.

## Fun and game feel checklist

Against the style guide's "Fun and game feel" list:

1. **Clear goal, instant start**: three laps, follow the road, drift for
   boost. The grid launches with controls live on the first frame, and
   the minimap orients you instantly.
2. **Feedback for everything**: drift sparks coloured by boost level,
   boost flames, landing squash after jump pads, bumper boings, spinner
   clunks, barrel explosions with shake, teleporter flashes and sounds,
   plus the engine hum that follows your speed.
3. **Skill matters, luck is small**: lap time comes from line, braking
   and drift timing. Pinball bumpers add chaos, but the clean line is
   still fastest there by design.
4. **Moments**: clearing the pond or lava trench on a jump pad,
   threading past the wrecking ball, taking the subway portal while a
   rival drives the long way round, setting off the foundry barrel
   chain on the final lap.
5. **Close until the end**: three long laps with overtaking room on the
   wide sections and a 20 s finish window keep late position changes
   live; the hard limit only caps runaway races.
6. **Variety and choices**: every few seconds a decision: drift now or
   later, shortcut or main road, jump the gap or roll through the pond,
   commit to the narrow bridge or back off, thread the bumper or take
   the safe outside.
7. **Rounds stay short**: about 2 to 3 minutes for three laps; nobody
   waits long while knocked out (there are no knockouts).
8. **Bots are good company**: they brake for hairpins, plan drifts per
   corner, dodge hazards and portals, recover from bumps and never
   wedge themselves permanently; easy bots wander and guess, hard bots
   drive the optimized line.

## Sound

Your own boosts (pitched up by level, with a chime on level 3),
drifts, bumps and wall hits play at full voice, plus a quiet engine
hum that follows your speed. Prop moments (teleport, explosion, fuse,
bumper, spinner) use the shared props sounds at the same policy: own
kart full voice, rivals near only, much quieter, panned toward them,
and never more than about three per second in total. Gaining a place,
the final lap and finishes have their own short sounds.

## Implementation notes

- `kart.js`: arcade kart physics (acceleration, top speed, grip versus
  drift slip, surface factors, drift boost levels, hops), shared by
  `step` and `predictSelf` so prediction matches the host.
- `track.js`: spline sampling, centerline and racing line, surfaces
  (including props mud/water and lava pits), and the nearest-point and
  distance-along helpers.
- `track-query.js`: surfaces (including props surface zones and pits),
  walls (with shortcut corridors), checkpoint gates and spawn points
  over the built track.
- `tracks/`: the six track definitions and the id lookup. Checkpoint
  gates are placed outside shortcut and teleporter spans so shortcut
  takers cross them. Definitions declare raised sections as
  `elevated: [{at, span}]` (center fraction and pixel span along the
  loop; `start`/`end` fractions work too) and interactive map elements
  as `props: [{type, x, y, ...}]` in the props library's format.
  `buildTrack` normalizes raised sections into level bands
  (`track.elevatedBands`): karts, pads, jump pads, gates and props carry
  a level (0 ground, 1 raised), karts on different levels (or airborne
  over grounded karts) never collide or trigger each other's pads and
  gates, and the renderer draws the raised road between the levels.
- `rules.js`: setup (props are created from the track definition with
  the props library), the tick (physics, walls, kart collisions, props
  stepping for grounded karts, teleporter re-anchoring, pads, jumps,
  gates, laps, the 20 s rule) and the compact view. The view carries
  `trackId`, laps, time left, live positions in `scores`, one compact
  kart entry per player, and compact dynamic prop rows (moving blocks,
  spinners, barrels, bumpers, teleporters and crates); static prop
  layout is rebuilt by clients from the track definition, keeping
  snapshots small.
- `results.js`: final ranking, team scores, bonus and highlights.
- `bot.js`: racing-line following with the speed profile, per-corner
  drift planning (with per-corner tuning from the optimum), pad and
  boost-strip aim, teleporter and shortcut use, hazard avoidance
  (moving blocks predicted ahead, opposing conveyors and exit portals
  steered around), overtaking and defence, and bump/stuck recovery.
  `botInputWith` takes settings overrides for the offline optimizer.
- `bot-line.js`: the racing line (width from the optimum data), pad,
  boost-strip, shortcut and teleporter plans, cached per track and
  parameters outside the state.
- `bot-optimum.js`: generated per-track driving data (see Bots).
- `bot-plan.js`: per-difficulty speed profiles and next-corner
  detection for drift planning.
- `tools/optimize-racing.mjs`: the offline optimizer that writes
  `bot-optimum.js` from simulated laps.
- `render/`: the full look: cached static track tiles (world-cell
  decor and road texture plus bleed-painted tile edges, so patterns
  follow world coordinates and arc length with no seams at section
  or tile boundaries), layered raised decks drawn as overlapping
  segment strokes with parapet walls, railings and posts, support
  pillars, a soft drop shadow and a darker underpass (no ribbon-polygon
  end caps, so no diagonal hairline seams at crossings), props drawn
  from the shared 2D library in level order (solids after the ground
  karts so they occlude properly), pads, skid marks, follow camera,
  position and lap-time HUD, boost meter, minimap (raised sections and
  karts marked), and the sound policy (own kart full voice, rivals near
  only, quieter, panned and globally throttled; soft engine hum).
