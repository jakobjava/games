# Chaos Golf (working title)

Mini golf where everyone plays the same hole **at the same time**. Balls bump into
each other, so knocking a rival's ball away from the cup is a legitimate strategy. A
round is a short course of several holes, and the fewest total strokes wins.

- id: `golf`
- modes: `ffa`, `teams`
- players: min 1, max 8
- camera: fixed (every hole fits on one screen)
- showdown: false
- roundSeconds: about 50 per hole (3 holes is about 150 s)

## Controls

| Input | Action |
|---|---|
| `aim` + `primary` | Press the left mouse button anywhere, pull back like a slingshot, release to shoot. Power = distance from your ball to the cursor (capped). Direction = from the cursor through the ball. |
| `secondary` | While pulling back: cancel the shot |

You can only shoot when your ball is resting. The aim line and power bar are drawn
locally from the local mouse, so aiming feels instant even though the host decides
the shot.

## Rules

1. All balls start in a row on the tee, spaced apart. Until its owner's first shot a
   ball is a ghost: drawn slightly transparent, other balls pass through it, and it
   can't be knocked. It becomes solid after its first shot.
2. A ball drops into the cup when it is inside the cup's radius and slower than the
   sink speed, from every direction. Faster balls lip out once; a ball that slows
   down while over the cup drops in. No wall comes within 140 px of a cup.
3. Water or out of bounds: the ball goes back to where the shot started, +1 stroke.
4. At most 8 strokes per hole. Reaching the limit without sinking scores 10 for that
   hole.
5. A hole ends when every ball is in, or when the hole timer (60 s) runs out. When
   half of the players have sunk, the timer drops to 15 s if more was left ("hurry
   up"). Unfinished balls score 10.
6. A ball that has sunk is gone from the hole. Its owner watches the others.
7. Between holes there is a 4 s scorecard, then the next hole.

## Scoring and ranking

- **FFA:** the lowest total strokes ranks best. Ties go to the lower total time to sink
  (summed over all holes). If that is still equal, the players share the place.
- **Teams:** the team score is the average of its members' totals. Lowest is best.
- **Bonus (Olympiad):** +5 for each hole in one, +2 for being first in on a hole. Capped
  at 20.
- **Highlights:** for example hole-in-ones, the most strokes on one hole, and the most
  "bumps" (shots that knocked other balls away).

## Physics (host, pure simulation)

- The ball is a circle with radius 12. The cup radius is 18. Fixed 60 Hz step, with
  sub-steps so fast balls cannot pass through walls.
- Surfaces set the friction: grass (normal), sand (very high), ice (very low).
  Slopes push the ball in a direction.
- Walls are line segments and arcs. The ball bounces off them with restitution 0.75.
- Ball-ball collisions are elastic, and the knocked ball gets a small extra kick for fun.
- Same inputs give the same result: all randomness comes from `ctx.rng`.

## Hole elements

| Element | Behavior |
|---|---|
| wall | static segment or arc |
| bumper | round, bounces the ball off harder (restitution 1.3) |
| water | penalty area |
| sand | high friction |
| ice | low friction |
| slope | a constant force in one direction, shown with drifting arrows |
| windmill | rotating bars that knock the ball away |
| mover | a block sliding back and forth on a path |
| teleporter | pair: entering one exits the other, keeping speed and turning direction |
| conveyor | a strip that pushes the ball along it |

## Holes

Since the first playtest, each hole is a chain of rooms joined by gates, so the way
to the cup runs through every room, and each room's feature sits on that way. The
current holes are listed in `games/golf/README.md`; the table below is the original
plan.

Holes are data in `games/golf/holes/*.js`: name, par, tee, cup, outline polygon and
a list of elements. Everything is in logical 1920x1080 coordinates, with room left
for the HUD. Each hole fits on one screen.

There are three courses of 3 holes each. Difficulty rises within each course.

| Course | Theme | Holes |
|---|---|---|
| Meadow | grass, wood walls | 1: straight warm-up with one bend. 2: bumpers in the middle and a bank shot. 3: windmill in front of the cup |
| Desert | sand, stone walls | 1: sand traps around a narrow fairway. 2: slopes toward a pit (water = oasis). 3: teleporter shortcut over a sand field |
| Glacier | ice, snowy walls | 1: ice lane with walls on both sides. 2: conveyors and an ice island. 3: movers and a long ice slide to the cup |

Settings: the course (Meadow, Desert, Glacier, random) and the number of holes (3, 6
or 9, mixing courses for more than 3). The Olympiad plays a random course of 3 holes.

## Bots

A bot plans each shot by simulating candidate shots with the same physics code. It
ignores other balls that are moving. It scores each candidate by the remaining path
distance to the cup, using a precomputed grid distance map per hole so that walls are
respected. Water and out of bounds are heavily penalized.

| Difficulty | Candidates | Aim error | Thinking time |
|---|---|---|---|
| easy | 12 | large | 1.5-2.5 s |
| normal | 40 | medium | 1-2 s |
| hard | 120 | small | 0.6-1.2 s |

Hard bots sometimes go for a bump on a ball near the cup when that scores better.

## Look

- Bold cartoon: bright striped grass, chunky outlined walls, soft shadows under balls
  and obstacles.
- A ball is a small sphere in the player color, with a highlight, an ink outline and
  the slot symbol.
- While your ball rests, your avatar stands next to it at half size, holding a putter
  and looking toward the aim. Expression: `determined` while aiming, `happy` on a sink,
  `hurt` on water, `dizzy` after being bumped.
- The aim line is a dotted line in the player color with a power bar. Other players
  see each other's aim lines only faintly.
- Effects: a small particle puff on wall hits, a splash in water, confetti stars in
  the player color on a sink, and a big moment with a light shake for a hole in one.
- HUD: top center has the hole name, par and timer. Top left has the strokes per
  player this hole. The scorecard between holes shows all holes.
