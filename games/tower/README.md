# Junk Tower

Everyone builds their own tower at the same time by dropping odd
objects from a moving crane. The physics is real: badly placed
objects wobble, slide and topple. The tallest tower when time runs
out wins, measured properly at the end.

## Goal

Build the tallest tower you can before the clock runs out. Each
player has a private lane and platform, so towers never touch each
other.

## Rules

- A crane sweeps left and right above each lane on its own. Its
  sine motion eases up over the round (0.20 to 0.30 swings a second)
  and speeds up again through the last 15 seconds (to 0.48), with a
  soft tick that quickens with it. It holds the next object, and the
  object after that is shown as a preview.
- Pressing drop releases the object on the same frame. Gravity is
  brisk (-18 m/s squared) with almost no air damping, so junk falls
  fast; rotating the held object snaps through a quick 45-degree
  turn with a tiny overshoot.
- After a drop, the next object appears after 0.35 seconds.
- Everyone builds from the same object order, drawn from the round
  seed in setup: easy shapes (crate, book, pancake, plank, brick)
  come up more often than awkward ones (fish, rubber duck, teapot,
  traffic cone, anvil, cactus pot, watermelon).
- An object that falls off the platform is gone.
- Height is the highest point of all objects resting on your tower
  (not moving for 1 second). It is shown live as a dashed line with
  the number. Falling or wobbling objects do not count.
- The round length is a lobby setting: 45, 60 (default) or 90
  seconds. At time up the cranes stop and take their held objects
  back, and nothing new is dropped. The world then settles for up to
  3 seconds (ending early once everything has rested calm for
  0.3 seconds), so a collapse at the buzzer counts honestly and so
  does an object that was still falling at the buzzer but lands and
  settles. The measured height is then frozen for the reveal.
- Measuring: every lane zooms out to one common scale that fits
  the tallest tower with its platform visible, then a tape runs up
  each tower one lane at a time from the lowest to the highest,
  the height counting up as it climbs, then the rank badge drops
  in. Later lanes are measured in pairs so the whole finale
  (settle plus reveal) stays within 8 seconds. The
  tallest tower gets the spotlight, confetti and the winner banner.
  The tallest tower wins; ties go to the player who used fewer
  objects.
- Teams: the team score is the sum of its members' heights, shown
  as a combined bar that fills as each member is measured. Ties go
  to the team that used fewer objects in total.

## Controls

- Space or left mouse button: drop the current object.
- Right mouse button, E or Q: rotate the held object by 45 degrees
  (before dropping).

## Scoring

- Free-for-all: tallest measured tower ranks best. Ties go to fewer
  objects used.
- Teams: the team score is the sum of its members' measured heights.
- Olympiad bonus: +1 for every 10 percent of the winner's height,
  capped at 20.

## Bots

A bot times its drop so the crane crosses the centre of its
tower's top surface, with aim noise and a reaction delay by
difficulty. No bot is perfect: each aims with an assumed delay its
real (varying) reaction time only approximates, and normal and
hard bots sometimes settle for one rotation step off the flattest
side (15% and 12% of drops). Easy bots also rotate at random
instead of finding a flat side and ignore a wobbling tower.
Normal bots rotate easy shapes to their flattest side and aim at
the highest surface wide enough to build on. Hard bots rotate
every object toward its flattest side, use the same wide-surface
aim, and wait longer for the tower to settle before dropping
again. Over 20 mixed 8-bot rounds hard averages about 1.6 times
the easy height, and even hard towers lean and topple.

| Difficulty | Aim noise | Reaction delay |
|---|---|---|
| Easy | up to 2.4 m | 1.05 to 1.55 s |
| Normal | up to 0.4 m | 0.18 to 0.32 s |
| Hard | up to 0.22 m | 0.06 to 0.14 s |

## Implementation notes

Each lane runs its own planck world at two sub-steps per tick with
sleeping enabled, so resting stacks settle instead of creeping;
bodies that stay calm on a surface are put to sleep after about
half a second. The awkward shapes (fish, duck, teapot, cone,
watermelon) are deliberately slippery and bouncy, so off-centre
drops slide and tip instead of sticking where they land. Bodies
live outside the plain-data state in a
module-level map keyed by `state.physicsId` and are deleted when
the round ends. At the end of the settle every body is frozen, so
the measured heights cannot change while the tapes run.

Snapshots pack each lane's 20 highest objects as compact items
joined by semicolons: the one-letter object code, then x and y in
tenths of a metre, then the angle in hundredths of a radian when
it is not zero. The count and height ride along, which keeps an
8-player view under the size budget. During the finale the view
also carries the measured heights, places, the measure order and
the settle/reveal clocks (the "Time!" banner, tapes, badges,
spotlight and confetti are drawn from those by the finale kit).
Events are `drop`, `land` (with impact strength), `topple`, `lost`,
`newRecord`, `countTick` (the accelerating last-stretch tick),
`timeUp`, `winner` and `feed` lines.
