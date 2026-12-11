# Hot Fuse

Bomb tag on a small top-down arena. One player carries a bomb with a hidden
fuse; touching someone passes it on. When it explodes, the carrier is out.
Last one standing wins.

## Goal

Be the last player left in. Every pass moves the danger somewhere else, and
the fuse keeps burning while the bomb changes hands.

## Rules

- Each fuse starts with a random carrier among the players still in. The
  fuse lasts a hidden 12-25 s. Players see only a visible danger tier that
  rises as the fuse runs down; the last 4 s are obvious. The carrier runs
  12% faster than everyone else (336 px/s against 300 px/s).
- Touching passes the bomb: a carrier within 58 px of a player who is not
  already carrying gives it to the nearest such player. The new carrier
  cannot give it back to the player who just passed it for 0.6 s, and is
  frozen for 0.25 s on receipt (no movement, no dash, no pass while frozen).
- On explosion the carrier is out. Players within 240 px are pushed away
  from the blast by a light ring (up to about 380 px/s, less with distance).
  That bomb then takes a 2 s break before a new fuse is lit for a random
  player who is still in and not carrying another bomb.
- While 6 or more players are still in there are two bombs at once. When
  the count drops below 6, the bomb that is on its break is not relit after
  the break, leaving one bomb in play.
- A pass made in the last 3 s of a fuse earns the passer a bonus of +2,
  capped at 20 for the round.
- Round end: one player remains, or 120 s pass. The ranking is the order
  of being knocked out, later knockouts ranking better; players knocked
  out on the same tick share a place. At the time limit, players still in
  share the top place.

## Arena

A rounded arena about 1700 x 900 centered on the canvas, with round
obstacles as solid circles that players slide around: no player starts or
stays inside one. One arena per round, chosen from 3 layouts:

- Pillars: a center pillar and four more toward the corners.
- Pond: a no-go pond south of the center, with pillars north of it.
- Bush ring: a ring of hedge clumps around the center with gaps between
  them, plus a pillar on each side.

## Controls

| Input | Action |
|---|---|
| move | Run (max 300 px/s, quick acceleration). |
| dash (Shift) | A 0.16 s burst at 820 px/s toward the move direction. Cooldown 1.5 s. |

## Scoring

Placement decides the ranking above. The Olympiad bonus is +2 per pass made
in the last 3 s of a fuse, capped at 20.

## Bots

A carrier bot chases the nearest player who is not carrying (with lead
prediction and a dash at close range, but not trying to pass straight back
to the previous carrier during the 0.6 s block). Other bots flee from the
nearest carrier, bending sideways for room, pulling toward the center near
walls instead of backing into corners, and picking a calm spot during a
break. Difficulty sets reaction time, speed, prediction and dash timing.

| Difficulty | Reaction | Speed | Notes |
|---|---|---|---|
| easy | 0.35 s | 70% | No prediction, timid dashes, sometimes flees the wrong way around. |
| normal | 0.27 s | 85% | Predicts a moving target a little, dashes at close range. |
| hard | 0.15 s | 100% | Leads targets, corners prey near walls, picks the flee bend with more room, dashes early. |

Bots re-plan on their reaction timer and steer to the stored point in
between, so the delay is real. Bots use only the visible danger tier of a
fuse, never its exact remaining time.

## Implementation notes

- `arena.js`: the three obstacle layouts and rounded-arena clamping.
- `movement.js`: run, dash and freeze movement, shared by `step` and
  `predictSelf`, plus player separation (step only) and obstacle sliding.
- `bombs.js`: fuse lighting, danger tiers, touch passes, explosions,
  breaks and bomb counts.
- `bot.js`: chase and flee planning per difficulty.
- `results.js`: knockout ranking, bonuses and highlights.
- `render/`: the arena and obstacles, players, the bomb, the HUD, event
  effects and render-only animation memory (client side only). The bomb
  is a big cartoon bomb with a sparking fuse held above the carrier,
  pulsing and shaking faster as its danger tier rises; carriers glow
  warm in the last seconds and get a shaking danger edge on screen when
  the local player is carrying. The HUD shows the players still in at
  top left and the local player's bomb status and dash cooldown at
  bottom center. There are no name tags.
- The view carries per-player movement, dash, freeze and carrier flags,
  the arena layout index, and per-bomb carrier and danger tier (or break
  time). Fuse ends and totals never leave the host.
