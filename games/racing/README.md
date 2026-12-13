# Drift Derby

Top-down kart racing. Each player's camera chases their own kart from
behind: the view rotates smoothly so the kart's nose always points
up-screen, with the kart just below centre and the road ahead opening
up. Drifting charges a real boost, tucking behind a rival
drafts you a slipstream, jump pads launch you over hazards (and over other
karts) where a mid-air trick earns more boost, item boxes hand out shells,
oil slicks, shields, magnets and boosts, and props from the shared library
(boost strips, conveyors, teleporters, ice, mud, bumpers, spinners, moving
blocks, barrels) change how each corner plays. First to finish the laps wins.

## Goal

Finish the laps first. Karts that do not finish after the leader get 20
seconds, then are ranked by how far they got around the track.

## Rules

- The race is 3 laps (2 or 5 in the lobby). A good driver's lap takes
  35 to 60 seconds, so a race runs about two to three minutes. Checkpoints
  must be passed in order: crossing the start line early, backwards, or
  without the gates does not count a lap.
- Chase camera: the world rotates so your kart points up-screen and
  the camera sits behind it, following smoothly on the host and on
  clients. The heading eases toward your kart's (and holds still while
  you spin out, so the view never whirls with the kart), and teleports
  snap it instead of swinging. The HUD and minimap stay fixed to the
  screen. Handling matches the view: full throttle reaches near top
  speed in about a second and holds it there, steering answers on the
  first frame and eases off gently at top speed so a tap does not whip
  the nose around, and braking is firm and linear.
- Drifting matters: holding Shift through a corner turns much tighter
  and keeps speed instead of bleeding it (a drifted corner exits far
  faster than a braked one). The drift charges by time with sparks that
  change color (0.6 s / 1.2 s / 1.8 s), and releasing pays a boost:
  level 1 is +15% top speed for 0.6 s, level 2 +25% for 0.9 s, level 3
  +40% for 1.3 s, with a flame burst, a camera kick and a whoosh. A lap
  driven on drifts is much faster than a lap driven flat or braked.
- Slipstream: sitting close behind another kart for 1 s charges a
  short boost (wind lines trail your kart while it charges). Draft,
  then pull out and pass.
- Tricks: jump pads and your own hop give airtime. Pressing Space in
  the air starts a trick (the kart spins); complete it before landing
  to earn a boost on touchdown (level 2 off a jump pad), but land
  while the trick is still running and it fails outright.
- Item boxes: rows of boxes across the road on every track (respawn
  6 s). Driving over one with empty hands draws an item by place:
  the back of the field draws boosts, shells and magnets, the leader
  draws shields, oil and boosts (mild catch-up, never decisive
  alone). Press E to use it: Boost (level 2, level 3 from 7th), a
  bouncing Shell that races along the track and spins out the first
  kart it meets, an Oil slick that spins out whoever drives over it,
  a Shield bubble that absorbs one shell or oil hit, and a Magnet
  that pulls you toward the kart ahead for 5 s.
- Karts collide with each other (bumps, no damage). Track walls
  slide: hitting one only removes the into-wall part of your speed,
  so scraping along a wall (corners are rounded) keeps you rolling
  instead of sticking dead. The strip between the road edge and the
  wall is runoff: grass, sand or snow that slows you down and limits
  grip.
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
  slower or slipperier surface, but much shorter, and every shortcut
  is boost-gated: a striped gate partway along the cut lets only
  boosted (or airborne) karts through, and the level 2 boost pad just
  before the gate (narrower than the shortcut, so you have to thread
  it) is the intended key. Arrive unboosted and you bounce off and
  can retry over the pad. Neon City's subway teleporter is the big
  one: enter the portal on the west loop, exit just before the
  flyover crossing. The exit portal sits off the racing line, so
  main-road drivers never slip through it backwards.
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
demand commitment. No track is a plain oval. Every track carries the
same rhythm kit: at least one jump pad, four rows of item boxes, at
least three boost pads, and one boost-gated shortcut, so every lap has
a fast section, drift corners, a jump, an item decision and a shortcut
gamble.

- **Backyard Rally** (the friendly first track): wide sweepers for
  learning drifts, a jump pad over the garden pond on the east leg, and a
  sprinkler-soaked ice patch where the south-east sweeper loads the
  tyres. Rhythm: fast south straight into the pond jump, then the
  west S-bends are a drift-and-boost rhythm section. Signature
  shortcut: the garden cut across the west S-bends (boost-gated).
- **Construction Site**: jump pads over trench gaps, a conveyor that
  helps down the bottom straight and one that fights you on the top
  straight (steer around its end), mud in the corners, and a swinging
  wrecking ball (moving block) on the east S-bend to time your run.
  Rhythm: trench jumps punctuate the fast bottom straight, then the
  muddy north chicane rewards a late drift release. Shortcut cuts the
  northern chicane through the mud (boost-gated).
- **Neon City**: a figure-eight with an elevated flyover where the loops
  cross, a subway teleporter shortcut, a traffic block crossing the east
  avenue, boost strips on both avenues and a jump pad on the flyover
  itself. Rhythm: the two avenues are slipstream-and-item straights
  joined by tight loop corners, so fights build down the avenue and
  break at the hairpins. Shortcut: the alley cut across the north-west
  corner (boost-gated).
- **Glacier Pass**: plowed road with big ice patches on the hairpins and
  S-bends, a crevasse jump on the bottom straight, a narrow raised
  bridge at the north-east corner, and a split path at the west hairpin:
  the short way is narrow ice, the long way is grippy and safe.
  Rhythm: the bottom crevasse jump lands into the west hairpin complex,
  where drifting on ice charges boosts almost for free. Shortcut: the
  ice cut (boost-gated).
- **Lava Foundry**: boost strips over the lava bridge on the east leg, a
  jump over the lava trench on the bottom straight, a spinner gate at
  the hairpin entry, and a sand shortcut past the west excursion lined
  with explosive barrels: clipping one at speed sets off a chain that
  can launch you (or the kart behind you) into the wall. Rhythm: the
  lava bridge is a flat-out boost section, the bottom jump feeds the
  spinner hairpin, and the barrel shortcut is the gamble lap. Shortcut:
  the barrel cut (boost-gated).
- **Pinball Park**: bumpers on the apexes, two spinners, boost strips
  between the chaos and a jump over the gap on the west leg. The clean
  line still wins; the shortcut through the east chicane has a bumper in
  the middle of it for anyone who fancies the lottery. Rhythm: short
  bursts between pinball obstacles keep every straight contested.
  Shortcut: the east chicane cut (boost-gated).

## Controls

| Input | Action |
|---|---|
| move | W / S throttle and brake (reverse when stopped), A / D steer |
| dash (Shift, hold) | Drift: much tighter turn that keeps speed. Releasing after 0.6 s / 1.2 s / 1.8 s of drifting gives a +15% / +25% / +40% boost |
| jump (Space) | A small hop (cancels a drift; a drift can start mid-air). Pressing Space again in the air does a trick: complete it before landing for a boost, land mid-trick and it fails. Jump pads give a longer flight |
| ability (E) | Use the held item (boost, shell, oil slick, shield, magnet) |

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
seeds. The winners (388 to 554 candidates per track) are stored as data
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
Bots race each other: they draft behind a rival for a second to bank
the slipstream boost before overtaking on the side with room (biased
to the inside of the next bend), cover the inside when a rival closes
from behind, aim for boost pads, boost strips and (with empty hands)
item boxes near the line, take shortcuts (and the subway teleporter)
whose estimated time beats the main road, thread the boost pad before
boost gates, use items with judgement (boosts on straights and at
gates, oil and shields against chasers, shells and magnets at the
kart ahead, with easy bots hesitating), do air tricks off jumps when
there is time to finish them, steer around solid hazards (wrecking
balls and traffic blocks are predicted half a second ahead, opposing
conveyor belts are steered around, exit portals are dodged, and oil
slicks and shells are given room), and recover after bumps and wall
hits by slowing briefly for the line and rejoining it (hard bots
barely slow); stuck bots reverse out of walls. Drifts are planned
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
| Backyard Rally | 48.83 s | 45.17 s | 48.35 s (-6.6%) | 58.1 s | 49.8 s | 46.0 s |
| Construction Site | 40.15 s | 36.83 s | 35.31 s (+4.3%) | 53.3 s | 42.6 s | 36.6 s |
| Neon City | 50.42 s | 50.30 s | 54.19 s (-7.2%) | 58.7 s | 54.2 s | 50.5 s |
| Glacier Pass | 47.95 s | 46.97 s | 48.98 s (-4.1%) | 60.5 s | 51.1 s | 47.6 s |
| Lava Foundry | 50.40 s | 46.50 s | 45.53 s (+2.1%) | 61.3 s | 51.0 s | 47.3 s |
| Pinball Park | 48.95 s | 45.07 s | 40.90 s (+10.2%) | 57.9 s | 50.0 s | 46.2 s |

In game, hard sits within a few percent of that optimum (seed variance
occasionally puts it ahead), normal is clearly slower but competent, and
easy stays beatable. The Easy/Normal/Hard columns were refreshed for the
current handling (a brisker launch and calmer top-speed steering); the
Baseline/Optimized/Bound columns are the optimizer's stored runs.

## Fun and game feel checklist

Against the style guide's "Fun and game feel" list:

1. **Clear goal, instant start**: three laps, follow the road, drift for
   boost. The grid launches with controls live on the first frame, the
   chase camera keeps your nose up-screen with the road ahead of you,
   and the minimap orients you instantly.
2. **Feedback for everything**: drift sparks coloured by boost level,
   boost flames with a camera kick, slipstream wind lines, trick spins
   with a landing burst, item badges and a HUD item slot, shield
   bubbles, landing squash after jump pads, bumper boings, spinner
   clunks, barrel explosions with shake, teleporter flashes and sounds,
   plus the engine hum that follows your speed.
3. **Skill matters, luck is small**: lap time comes from line, braking
   and drift timing; item draws are place-weighted and capped so no
   single item decides a race. Pinball bumpers add chaos, but the
   clean line is still fastest there by design.
4. **Moments**: clearing the pond or lava trench on a jump pad with a
   trick, drafting a rival down the avenue and slingshotting past,
   threading the gate pad to open a boost-gated shortcut, dropping
   oil for a chaser, threading past the wrecking ball, taking the
   subway portal while a rival drives the long way round, setting off
   the foundry barrel chain on the final lap.
5. **Close until the end**: three long laps with overtaking room on the
   wide sections, slipstreams and mild catch-up items, and a 20 s
   finish window keep late position changes live; the hard limit only
   caps runaway races.
6. **Variety and choices**: every few seconds a decision: drift now or
   later, draft or dive past, trick or play safe, shortcut gate or
   main road, spend the item now or hold it, jump the gap or roll
   through the pond, commit to the narrow bridge or back off.
7. **Rounds stay short**: about 2 to 3 minutes for three laps; nobody
   waits long while knocked out (there are no knockouts, only spins).
8. **Bots are good company**: they brake for hairpins, plan drifts per
   corner, draft, use items, do tricks, dodge hazards, oils and
   portals, recover from bumps and never wedge themselves
   permanently; easy bots wander, guess and hesitate over items,
   hard bots drive the optimized line.

## Sound

Your own boosts (pitched up by level, with a chime on level 3),
drifts, slipstream payouts, trick landings, item pickups and uses,
bumps and wall hits play at full voice, plus a quiet engine hum that
follows your speed. Everything else racing plays goes through one
policy (`decideOtherSound` in render/effects.js): other karts'
routine sounds (boost pads, boost strips, drift starts, bumps, wall
hits, slipstreams, item pickups and uses, and every props-library
event routed by `propSoundForEvent`, jump-pad launches included)
play only when that kart is near (950 px) and on your screen, much
quieter (0.18 cap), panned toward it, and through one shared limiter
that allows at most about two such sounds per second in total across
all rivals and sound names. Boost strips are continuous pushes with
no entry event, so they stay silent by design. A test simulates
eight hard bots for 60 s and counts what the local player would
hear from rivals: about 31 sounds (0.5/s), against about 117 raw
routine events. Gaining a place, the final lap and finishes have
their own short sounds.

## Implementation notes

- `kart.js`: arcade kart physics (a brisk launch that holds at top
  speed, speed-sensitive steering that eases off at racing speed, grip
  versus drift slip with drift speed keeping, surface factors, drift
  boost levels (+15%/+25%/+40%), hops, air tricks, spins, shield and
  magnet timers), shared by `step` and `predictSelf` so prediction
  matches the host.
- `track.js`: spline sampling, centerline and racing line, surfaces
  (including props mud/water and lava pits), and the nearest-point and
  distance-along helpers.
- `track-query.js`: surfaces (including props surface zones and pits),
  sliding walls (with corner-cut shortcut corridors), checkpoint
  gates, shortcut arc helpers and spawn points over the built track.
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
  slipstream drafting and magnet pull, item boxes and item effects
  (boost, travelling shell, oil slick, shield, magnet), boost gates,
  checkpoints, laps, the 20 s rule) and the compact view. The view
  carries `trackId`, laps, time left, live positions in `scores`, one
  compact kart entry per player (mechanics fields ride along only
  while active), item box ready flags, oil and shell rows, and
  compact dynamic prop rows (moving blocks, spinners, barrels,
  bumpers, teleporters and crates); static prop layout is rebuilt by
  clients from the track definition, keeping snapshots small.
- `mechanics.js`: slipstream drafting and magnet pull, item boxes
  and item effects, and boost-gate enforcement (split out of
  `rules.js`).
- `results.js`: final ranking, team scores, bonus and highlights.
- `bot.js`: racing-line following with the speed profile, per-corner
  drift planning (with per-corner tuning from the optimum), pad,
  boost-strip and item-box aim, teleporter and shortcut use (with
  boost-gate pad threading), hazard avoidance (moving blocks
  predicted ahead, opposing conveyors and exit portals steered
  around, oil and shell awareness), drafting before overtaking and
  defence, item-use judgement, air tricks off jumps, and bump/stuck
  recovery. `botInputWith` takes settings overrides for the offline
  optimizer.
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
  karts so they occlude properly), pads, skid marks, the chase camera
  (`chase.js`: the world is rotated around the screen centre so the
  focus kart points up-screen, frozen while it spins, with culling
  against the rotated viewport's bounding box and particle effects
  drawn in the same rotated world), position and lap-time HUD, boost
  meter, minimap (raised sections and karts marked), and the sound
  policy (own kart full voice, rivals near only, quieter, panned and
  globally throttled; soft engine hum).
