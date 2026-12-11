# Marble Run

A 3D race of marbles down a long, steep obstacle course in the sky: gravity provides
the speed, the player steers and brakes. You roll your marble;
others can bump you off. Fall off and you respawn at the last checkpoint. Kind:
**skill**. Dimension: **3d**.

- id `marble`; modes `ffa`, `teams`; players 1-8; `roundSeconds: 150`;
  `firstPerson: true` (this enables pointer lock and mouse look; the camera itself is
  a third-person chase camera behind your marble, turned with the mouse); `netRate: 30`; `entities: ['marbles']`; `predictSelf` for
  your marble's movement; `showdown: true`

## Controls

| Input | Action |
|---|---|
| move | roll (force relative to the camera direction) |
| look (mouse, pointer lock) | turn the chase camera |
| jump (Space) | a small hop (only when touching ground) |
| dash (Shift) | a short burst forward, 3 s cooldown |

## Rules and physics

1. A marble is a sphere (radius 0.5 m) with rolling physics: gravity, rolling
   friction, air control 25%, bouncing off walls and other marbles (elastic, a heavier
   feel than golf). It is simulated with the 3D engine helpers (world blocks and ramps),
   using sweeps so fast marbles do not tunnel.
2. Course elements: ramps, half-pipes made of slanted blocks, gaps to hop, spinning
   bars, bumpers, moving platforms, narrow beams (risky shortcuts), boost strips.
   Moving elements are pure functions of time.
3. Checkpoints every section; falling below the course respawns you at the last
   checkpoint after 1 s.
4. The race ends 25 s after the first finisher, or at the time limit; unfinished
   marbles rank by progress. Teams: the sum of placement points. Bonus: +3 for the
   fastest section time, capped at 20.

## Courses

Three courses, each 60-90 s for a good player: Candy Cliffs (wide, friendly), Clockwork
(spinners and moving platforms), Sky Rails (narrow beams, big shortcuts).

## Look and readability

Glossy toon marbles in the player color with the slot symbol on them and the owner's
tiny avatar face visible inside (or a small avatar riding on top; pick what reads
best), the course in bright toon blocks with ink outlines, a soft sky with distant
floating islands, checkpoints as arches, a finish arch with confetti. The you-marker
ring under your marble. The HUD: position, the progress bar with dots for all marbles,
and the time.

## Bots

Follow the course path (a precomputed spline through all sections) with speed
control before risky parts, hop gaps, take shortcuts on hard, and recover after a
fall. Difficulty sets line accuracy, speed and shortcut use.
