# Chaos Golf

Mini golf where everyone plays the same hole at the same time. Balls bump
into each other, so knocking a rival's ball away from the cup is a legal,
if rarely polite, strategy. Fewest total strokes wins.

## Goal

Sink your ball in the cup on each hole in as few strokes as possible.
A round is 3, 6 or 9 holes on the Meadow, Desert or Glacier courses
(or a random mix). Each course has four holes and a 3-hole round draws
three of them, so the same course plays differently from round to round.

## Rules

- Balls start on the tee 96 px apart (three ball diameters of clear
  gap). Up to four balls stand in one centred row; with 5 or more
  players the tee widens into two columns 96 px apart, each column
  centred on the tee, so 8 balls span 288 px along the row instead of
  672 and the end balls are no longer against the bay walls. A ball
  that has not been shot yet on the hole is a ghost: it is drawn
  slightly transparent, other balls pass straight through it, and it
  becomes solid after its owner's first shot.
- Shoot only while your ball is resting. Pull back like a slingshot and
  release; right-click while pulling cancels the shot. A pull under
  15 px counts as a cancel, not a shot. A full-power pull rolls about
  2,600 px on grass before stopping, comfortably across a whole hole,
  so power shots reach the far rooms instead of dying short.
- The cup is a dark hole with a pale rim and an accent flag. A ball
  drops in when it is over the cup at 260 px/s or slower, from any
  direction. A brisk ball (up to 360 px/s) rattles over the top and
  keeps rolling; only clearly too fast does it lip out, deflecting
  around the rim and out. If a ball slows to sink speed while it is
  still over the hole, it drops in.
- Water or out of bounds sends the ball back to where the shot started,
  plus one penalty stroke.
- At most 8 strokes per hole. Reaching the limit without sinking scores
  10 for that hole.
- A hole ends when every ball is in or capped, or when the 60 second hole
  timer runs out. When half the players have sunk, the timer drops to
  15 seconds. Unfinished balls score 10.
- Balls bounce off walls, bumpers (harder), windmills and sliding blocks.
  Teleporters exit at the paired portal, keeping speed. Conveyors push
  the ball along the belt, slopes roll it downhill, sand stops it fast
  and ice lets it slide. Windmills and sliding blocks are sent in every
  snapshot and interpolated by clients, so every machine draws the same
  motion, smoothly, instead of a block that only moves for the host.
- A 4 second scorecard separates holes.

## Controls

- Mouse: aim the pull-back point.
- Left mouse button: pull back and release to shoot.
- Right mouse button: cancel while pulling back.

## Scoring

- Free-for-all: lowest total strokes ranks best. Ties go to the lower
  total time to sink, summed over all holes.
- Teams: the team score is the average of its members' totals. Lowest wins.
- Olympiad bonus: +5 for each hole in one, +2 for being first in on a
  hole, capped at 20.

## Holes

Each hole is a chain of rooms joined by gates in full-length walls, so
the only way to the cup runs through every gate. Each room's feature
sits on the line between its entry gate and its exit (or the cup):

- Meadow: a warm-up bend with bumpers and a sand approach (par 3), a
  bumper bank between two gates with a small windmill late in the
  bottom corridor (par 4), a windmill sweeping the only corridor east
  (par 3), and a two-arm spinner bar sweeping the bottom corridor
  under a sliding block by the cup (par 4).
- Desert: sand fields filling the bottom corridor and the cup approach,
  with a block sweeping the approach (par 4), an oasis pond and slope
  in the north corridor and a pond by the cup (par 3), a portal
  shortcut beside a long sand crawl (par 2 by portal, keeping your
  speed is the risk), and an eastbound conveyor under a slope and a
  sweeping block by the cup (par 4).
- Glacier: conveyor belts carrying the ball east then north (par 3),
  an ice lane bend around the far wall with a block sweeping the lane
  (par 3), two movers to time over ice (par 4), and a portal shortcut
  beside the ice slide, with a block sweeping the cup approach (par 4).

No wall comes within 140 px of a cup, so every cup is open to a slow
ball from all sides.

Measured for crowding: every hole's course area is about 1.53M px²
(192k per player at 8), the narrowest gate opening (wall tip to the
outline) is 210 px — nearly nine ball diameters (balls are 24 px) —
and cup clearance is at least 140 px from any wall. Gates, corridors
and cups are therefore not crowded at 8 balls and are unchanged; the
only tight spot was the eight-ball tee row, which is the part widened
above. All-bot rounds on the Meadow (3 holes, mixed difficulties,
seed 12345) take about 60-77 s with similar average strokes at 2, 4
and 8 players (12.5, 13.0 and 13.0 total strokes per player), because
holes played one ball at a time do not slow down as balls are added.

## Bots

A bot plans each shot by simulating candidate shots with the same physics
code the game uses. Candidates are scored by their remaining path distance
to the cup on a precomputed grid (20 px cells, searched from the cup
around walls and water, with teleporter shortcuts). Water and out of
bounds are heavily penalised.

| Difficulty | Candidates | Aim error | Thinking time |
|---|---|---|---|
| Easy | 12 | large | 1.5-2.5 s |
| Normal | 40 | medium | 1-2 s |
| Hard | 120 | small | 0.6-1.2 s |

Hard bots sometimes aim at a rival ball sitting near the cup instead.
