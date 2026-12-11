# Junk Tower

Everyone builds their own tower at the same time by dropping odd
objects from a moving crane. The physics is real: badly placed
objects wobble, slide and topple. The tallest tower when time runs
out wins.

## Goal

Build the tallest tower you can in 90 seconds. Each player has a
private lane and platform, so towers never touch each other.

## Rules

- A crane sweeps left and right above each lane on its own. Its
  sine motion speeds up slowly over the round. It holds the next
  object, and the object after that is shown as a preview.
- After a drop, the next object appears after 0.6 seconds.
- Everyone builds from the same object order, drawn from the round
  seed in setup: easy shapes (crate, book, pancake, plank, brick)
  come up more often than awkward ones (fish, rubber duck, teapot,
  traffic cone, anvil, cactus pot, watermelon).
- An object that falls off the platform is gone.
- Height is the highest point of all objects resting on your tower
  (not moving for 1 second). It is shown live as a dashed line with
  the number. Falling or wobbling objects do not count.
- At 90 seconds the cranes stop. Three seconds later the heights
  count as they stand. The tallest tower wins; ties go to the
  player who used fewer objects.
- Teams: the team score is the sum of its members' heights.

## Controls

- Space or left mouse button: drop the current object.
- Right mouse button, E or Q: rotate the held object by 45 degrees
  (before dropping).

## Scoring

- Free-for-all: tallest resting tower ranks best. Ties go to fewer
  objects used.
- Teams: the team score is the sum of its members' heights. Ties
  go to the team that used fewer objects in total.
- Olympiad bonus: +1 for every 10 percent of the winner's height,
  capped at 20.

## Bots

A bot times its drop so the crane crosses the centre of its
tower's top surface, with aim noise and a reaction delay by
difficulty. Easy bots also rotate at random instead of finding a
flat side and ignore a wobbling tower. Normal bots rotate easy
shapes to their flattest side and aim at the highest surface wide
enough to build on. Hard bots rotate every object to its flattest
side, use the same wide-surface aim, and wait longer for the
tower to settle before dropping again.

| Difficulty | Aim noise | Reaction delay |
|---|---|---|
| Easy | up to 2.0 m | 0.55 to 0.95 s |
| Normal | up to 0.6 m | 0.22 to 0.38 s |
| Hard | up to 0.08 m | 0.03 to 0.08 s |

## Implementation notes

Each lane runs its own planck world at two sub-steps per tick with
sleeping enabled, so resting stacks settle instead of creeping.
Bodies live outside the plain-data state in a module-level map
keyed by `state.physicsId` and are deleted when the round ends.

Snapshots pack each lane's 20 highest objects as compact items
joined by semicolons: the one-letter object code, then x and y in
tenths of a metre, then the angle in hundredths of a radian when
it is not zero. The count and height ride along, which keeps an
8-player view under the size budget.
Events are `drop`, `land` (with impact strength), `topple`, `lost`,
`newRecord` and `feed` lines.
