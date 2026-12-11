# Tag Arena 3D

A tiny first-person test game proving the 3D framework: a block arena, the
shared 3D avatars, pointer-lock look, 30 Hz snapshots and lag-compensated
hitscan tags. It is not registered as a playable game; run it with
`dev/match.html?game=dummy3d`.

## Goal

Tag the other players as often as you can before the round ends.

## Rules

- Players walk and jump around a walled block arena in first person.
- Clicking uses a hitscan ray (with lag compensation) from your eyes along
  your look direction. Hitting another player scores one tag, and the
  tagged player respawns at their spawn point.
- Arena blocks block both movement and tags.
- The round ends after 60 seconds.
- Supports 1 to 8 players, free-for-all.

## Controls

- Walk: WASD or the arrow keys.
- Look around: mouse (click the arena to grab it, Esc opens the menu).
- Tag: left mouse button.
- Jump: Space.

## Scoring

Players are ranked by tags, with equal scores tied in one group.

## Bot behavior

Bots pick the nearest opponent they can actually see (arena blocks block
their view too), or wander to a random point when nobody is visible.
Easy bots rethink every 0.75 seconds, turn slowly with large aim error,
move slower and shoot less often. Normal bots rethink every third of a
second with medium error. Hard bots rethink almost every tick, turn fast
with small aim error and full speed.
