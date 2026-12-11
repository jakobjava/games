# Junk Tower (working title)

Everyone builds their own tower at the same time by dropping odd objects from a
moving crane. The physics is real: badly placed objects wobble, slide and topple. The
tallest tower when time runs out wins. Kind: **simple**. Dimension: **2d**.

- id `tower`; modes `ffa`, `teams`; players 1-8; `roundSeconds: 90`; camera fixed;
  `showdown: true` (two towers side by side); physics with planck.js (see the contract)
- Each player has their own lane and platform. Towers never touch each other, so
  there is no netcode chaos and it is fair.

## Controls

| Input | Action |
|---|---|
| jump (Space) or primary | drop the current object |
| secondary, or Q / E (`alt` / `ability`) | rotate the held object by 45° (before dropping) |

## Rules

1. Above each lane a crane moves left and right on its own (sine motion, speed rises
   slowly over the round). It holds the next object; the object after that is shown
   small as a preview.
2. After a drop, the next object appears after 0.6 s.
3. Objects come in a fixed random order per round (the same order for everyone,
   from `ctx.rng`), so it is fair: a mix of easy shapes (crate, book, pancake) and
   awkward ones (fish, rubber duck, teapot, traffic cone, anvil, cactus pot, watermelon).
4. An object that falls off the platform is gone (a little "plop" into the void).
5. **Height** = the highest point of all objects that are resting on your tower (not
   moving for 1 s). It is shown live as a dashed line with the number.
6. At 90 s the cranes stop, and 3 s later the final heights count. The tallest tower
   wins; ties go to fewer objects used.
7. **Teams**: the team score is the sum of its members' heights.
8. Bonus (Olympiad): +1 per 10 % of the winner's height, capped at 20.

## Look

- Eight narrow lanes side by side (240 px each at 8 players; wider with fewer). Each
  lane scrolls vertically to follow its own tower top, so tall towers stay in view.
  Lanes are separated by subtle gaps, not by heavy frames.
- The local player's lane gets the "you" marker treatment (an accent frame on the
  lane's platform and crane).
- Objects are bold cartoon shapes with ink outlines, each recognizable at a glance.
- Readability first: show the height line, the crane, the preview and the timer;
  nothing else.

## Bots

They time the drop so that the object's center lands near the center of their
tower's top, with aim noise and reaction delay by difficulty. On hard they rotate
awkward objects to their flattest side.
