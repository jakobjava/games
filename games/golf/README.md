# Chaos Golf

Mini golf where everyone plays the same hole at the same time. Balls bump
into each other, so knocking a rival's ball away from the cup is a legal,
if rarely polite, strategy. Fewest total strokes wins.

## Goal

Sink your ball in the cup on each hole in as few strokes as possible.
A round is 3, 6 or 9 holes on the Meadow, Desert or Glacier courses
(or a random mix).

## Rules

- All balls start spread out on the tee and do not collide for 1 second.
- Shoot only while your ball is resting. Pull back like a slingshot and
  release; right-click while pulling cancels the shot. A pull under
  15 px counts as a cancel, not a shot.
- A ball drops into the cup when it reaches the cup slowly enough.
  Faster balls lip out and are deflected by the cup edge.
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
  and ice lets it slide.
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
