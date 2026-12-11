# Ricochet Tanks

Small cartoon tanks in an arena. Shells bounce off walls, often back at you. Three
hits knock a tank out. Kind: **skill**. Dimension: **2d**.

- id `tanks`; modes `ffa`, `teams`; players 2-8 (bots fill to 2); `roundSeconds: 180`;
  camera fixed; `showdown: true`; `entities: ['tanks', 'shells']`; `predictSelf` for
  movement; `onLeave: 'bot'`

## Controls

| Input | Action |
|---|---|
| move | drive (twin-stick: WASD moves in that direction; the hull turns smoothly toward it) |
| aim | the turret follows the mouse |
| primary | fire a shell (at most 2 of your own shells alive at once, about 1 s reload) |
| secondary | lay a mine (at most 2; it arms after 1 s and explodes on touch or when shot) |

## Rules

1. Shells fly at 520 px/s and bounce off walls up to 3 times, then fizzle. Shells
   destroy each other on contact. A shell hits any tank, including your own (after it
   has left your barrel).
2. A match is a series of short rounds on new random mazes (from the rng): the last
   tank (or team) standing wins the round. The first to 3 round wins (or the most after
   7 rounds) wins the match.
3. The ranking is by round wins, then knockouts, then fewer deaths. Teams: by team round
   wins. Bonus: +2 per knockout, capped at 20.

## Maze

A grid of cells (about 13 × 7 over the 1920 × 1080 arena, under the HUD band),
generated per round with loops (no dead-end-only mazes), with wall segments of
uniform thickness. Spawn points are in opposite corners and spread out.

## Look and readability

Chunky top-down tanks in the player color (treads, hull, turret with outline), small
bright shells with a short trail and a bounce spark, wall blocks in a toy-like style,
mines as small blinking discs. The you-marker on your own tank. No name tags. The HUD
shows round wins per player (top left) and "Round N".

## Bots

Shot planning by casting the shell's path with up to 3 bounces (the same code as the
simulation) to find hits and avoid self-hits; dodging shells whose predicted path
crosses them; using cover; laying mines in corridors on hard. Difficulty sets
reaction, aim noise and how many bounce paths they consider.
