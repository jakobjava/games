# Brawl Ring

Top-down brawler on a floating island of hexagonal tiles. Hits push players away,
the more damage they have taken, the further. The island crumbles from the edge.
The last one standing wins.

- id: `brawl`; modes `ffa`, `teams`; players 2-8 (bots fill up to 2); teams 2-4
- camera fixed; `showdown: true`; `onLeave: 'bot'`; `roundSeconds: 90`
- `entities: ['players']`; it provides `predictSelf` (movement and dash only)

## Controls

| Input | Action |
|---|---|
| move | run (acceleration and friction, max 330 px/s) |
| aim | facing direction |
| primary (tap) | jab: a 0.35 s cooldown, a 70 px cone (±50°) in front, damage 6, base knockback 260 |
| primary (hold ≥ 0.5 s, release) | smash: charges up to 1.2 s; damage 12-22 and base knockback 520-900 by charge. While charging you move at 40% speed and glow. |
| secondary (hold) | block: hits from the front deal 30% knockback and no damage. You move at 50% speed. The block meter lasts 2 s and refills in 3 s. When it breaks, you are stunned for 0.8 s. |
| dash | a 0.15 s burst (900 px/s) toward the move direction, or the aim if standing still. Cooldown 1.2 s. Dashing into someone pushes them a little (base 180) with no damage. |

## Rules

1. Knockback = base × (1 + damage / 80), in the hit direction. Hit-stun of 0.25 s on
   the target (no control), then friction slows them down.
2. The island is a hex grid with ring radius 5 (91 tiles, tile size 52). From 20 s
   on, every 4 s one random edge tile (a tile with a missing neighbor) cracks: it
   shakes for 1.5 s, then falls. From 60 s it is one tile every 1.5 s. From 80 s
   (sudden death) every edge tile cracks at once every 2 s. The center tile never
   falls.
3. A player whose center is not over an intact tile falls: they shrink for 0.5 s,
   then are knocked out. Dashing over a gap is not possible (no air control).
4. The knockout goes to the last player who hit the faller within 3 s. Bonus +4 per
   KO, capped at 20.
5. **Teams**: no damage to teammates, but hits still push them at 40% (chaos stays).
   A team is out when all its members are.
6. The round ends when one player (or team) remains, or at 120 s. At the time limit,
   survivors rank by lowest damage.
7. **Ranking**: the order of knockouts (later is better), survivors first. Players
   knocked out on the same tick share a place.

## Feel

- Hits: the target squashes, the `hurt` expression for 0.3 s, a small burst, and
  a shake of 0.15 for a jab and 0.4 for a smash. A smash on a target with over
  100% damage gets an extra stars burst ("launch").
- The damage % is on each name tag. Above 100% it turns `danger` colored and the
  avatar looks `dizzy` while stunned.
- Gloves: two round gloves in `shade(color, 0.2)` with ink outlines, which swing
  forward on a jab and wind up back while charging a smash.
- Island: tiles with a light stone top and a darker side edge below them (fake 3D
  depth). Grass tufts on some tiles. Cracking tiles show ink crack lines and shake.
  Falling tiles shrink and darken into the void. The background is `void` with slow
  drifting cloud blobs at 15% alpha.
- Feed lines, for example "P3 sent P5 into orbit.", "P2 tripped over nothing."
  (self-falls), "Sudden death. The island has had enough."

## Bots

Pick a target (the nearest, preferring high damage on hard). Approach while keeping
away from edges (check that the tile ahead is intact). Jab when in range and facing
the target. Smash when the target is stunned or near an edge. Block when a charging
enemy is close and facing the bot. Dash to escape cracking tiles or to close in.

| Difficulty | Reaction | Aim error | Edge awareness |
|---|---|---|---|
| easy | 0.45 s | ±25° | sometimes walks off |
| normal | 0.28 s | ±12° | good |
| hard | 0.16 s | ±5° | good; baits smashes and blocks reliably |
