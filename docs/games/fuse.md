# Hot Fuse

Bomb tag on a small top-down arena. One player carries a bomb with a hidden fuse;
touching someone passes it on. When it explodes, the carrier is out. Last one
standing wins. Kind: **simple**. Dimension: **2d**.

- id `fuse`; modes `ffa`; players 2-8 (bots fill to 2); `roundSeconds: 120`; camera
  fixed; `showdown: true`; `entities: ['players']`; `predictSelf` for movement;
  `onLeave: 'bot'`

## Controls

| Input | Action |
|---|---|
| move | run (max 300 px/s, quick acceleration) |
| dash (Shift) | short burst, 1.5 s cooldown |

## Rules

1. Each "fuse round" starts with a random carrier among the players still in. The fuse
   lasts a hidden 12-25 s (`ctx.rng`). The carrier glows and pulses faster as the fuse
   runs down (the last 4 s are obvious), and runs 12% faster than everyone else.
2. Touching passes the bomb. The new carrier can't pass it back to the same player for
   0.6 s (no instant ping-pong). A short freeze (0.25 s) on the new carrier.
3. On explosion: the carrier is out (a cartoon "poof" plus a light knockback ring
   that pushes nearby players). Then a 2 s break, and a new fuse round.
4. With 6 or more players still in, there are two bombs at once.
5. The ranking is the order of being knocked out (later is better), and the last
   player standing wins. Bonus: +2 per successful pass in the last 3 s of a fuse,
   capped at 20.

## Arena

A rounded arena about 1700 × 900 with a few round obstacles (pillars, a bush ring, a
small pond as a no-go zone) for dodging around. One arena per round, chosen from 3
layouts.

## Look and readability

The bomb is a big round cartoon bomb with a sparking fuse, held above the carrier's
head. Everyone else is a plain avatar with the you-marker for yourself. No name tags.
The HUD shows the players still in (top left) and, for the carrier only, a shaking
screen edge in the last 4 s.

## Bots

Carriers chase the nearest target (with prediction and dash at close range).
Others flee from the nearest carrier, using obstacles, and avoid corners. Difficulty
sets reaction, prediction and dash timing.
