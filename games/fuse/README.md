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

A rounded arena centered on the canvas, sized by player count so the
floor area per player stays near 245-390k px² instead of dropping
fourfold (a fixed 1700 x 900 arena gave 765k per player at 2, 191k
at 8):

| Players | Arena | Area per player |
|---|---|---|
| 2 | 1180 x 660 | 389k |
| 3-4 | 1440 x 780 | 374k (3), 281k (4) |
| 5-6 | 1700 x 900 | 306k (5), 255k (6) |
| 7-8 | 1920 x 1020 | 280k (7), 245k (8) |

Round obstacles are solid circles that players slide around: no
player starts or stays inside one. One layout per round, chosen from
3 base layouts written on the 1700 x 900 arena and scaled into the
round's arena from the center (positions by the width and height
ratios, radii by their geometric mean) — that scaled placement is
the per-size variant bots, movement and drawing all share. Spawns
sit on a circle of at most 36% of the arena's smaller side.

- Pillars: a center pillar and four more toward the corners.
- Pond: a no-go pond south of the center, with pillars north of it.
- Bush ring: a ring of hedge clumps around the center with gaps between
  them, plus a pillar on each side.

The fixed camera fits the arena (plus a small rim margin) into the
visible rectangle (`r.view`) at zoom at most 1, never below the zoom
that would take the avatar (about 86 px tall at scale 1.02) under
64 px on screen at 1920 × 1080; the largest arena fits at zoom
about 0.96, so avatars stay near full size. Measured with all-bot
matches over 8 seeds, average round length is about 20 s at 2
players, 64 s at 4 and 103 s at 8 — close to the fixed arena, since
fuse timing (12-25 s per explosion) dominates how fast players are
eliminated.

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

- `arena.js`: the three base obstacle layouts, the arena size per
  player count, obstacle scaling into each size, and rounded-arena
  clamping. The round's arena rectangle is plain data in the state
  and the view.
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
  the arena layout index and rectangle, and per-bomb carrier and danger
  tier (or break time). Fuse ends and totals never leave the host.
