# Thruster Rush

Little spaceships race through an asteroid field. Tap to fire a burst of thrust;
gravity pulls you down. The screen follows the leader: fall off its left edge and you
explode. Last ship flying wins. Kind: **simple**. Dimension: **2d**.

- id `thruster`; modes `ffa`, `teams` (last team flying); players 1-8 (solo: survive
  as long as possible against bots); `roundSeconds: 150`; `showdown: true`;
  `entities: ['ships']`; `predictSelf`; `onLeave: 'bot'`

## Controls

| Input | Action |
|---|---|
| primary or Space (tap) | a thrust burst: an impulse up and slightly forward |
| move left/right | a gentle trim of forward speed (lean back to slow down, forward to push) |

## Rules

1. Ships fly right at a base speed. Gravity pulls down; each tap gives an upward and
   slightly forward impulse with a short cooldown (0.12 s). The ship tilts with its
   velocity (readable).
2. The camera follows the leader horizontally and scrolls at least at a minimum speed
   that slowly increases over the round. A ship that leaves the left edge of the
   screen explodes and is out. The top and bottom are soft force fields that push
   back (no instant death).
3. Hitting an asteroid or a wall bounces you back and costs speed (not death): bad
   flying means falling behind, then off the screen. Ships bump each other.
4. Pickups along the way: a boost ring (a burst forward), a shield bubble (one free
   bump), a gravity well (a short pull that bends paths). Props: boost strips as
   boost rings, teleporters as wormholes, moving blocks as drifting asteroids.
5. The course is generated per round from the rng in readable sections (gates, tight
   tunnels, open fields with drifting rocks, wormhole splits).
6. The ranking is the order of elimination (later is better); the last ship flying
   wins. If time runs out, ships still flying rank by distance. Bonus: +1 per 10 s
   survived after half the field is out, capped at 20.

## Look and readability

A dark, star-speckled space with a slow parallax of planets and nebula clouds in
palette colors. Ships are small rounded rockets in the player color with the avatar's
face in the cockpit window, a flame puff on each burst. Asteroids are chunky with ink
outlines. A danger glow at the left edge of the screen pulses when you are near it.
The you-marker on your ship. The HUD: ships still flying and the distance.

**Finale**: the last ship does a victory loop, fireworks in its color.

## Bots

Bots plan a path through the next gates with a simple lookahead of the burst physics,
tap with timing noise by difficulty, grab pickups on hard, and avoid others.
