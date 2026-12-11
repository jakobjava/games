# Brawl Ring

Top-down brawler on a floating island of hexagonal tiles. Hits push players
away, and the more damage they have taken, the further a hit pushes. The
island crumbles from the edge. The last one standing wins.

## Goal

Be the last player (or team) left on the island. Every player starts at 0%
damage. Punching opponents raises their damage percentage, which increases
the knockback they take from later hits.

## Rules

- Knockback is `base * (1 + damage / 80)`, using the target's damage after
  the hit lands. Jab and smash hits stun the target for 0.25 s (no control);
  exponential friction then slows the slide.
- The island is a pointy-top hex grid with ring radius 5 (91 tiles, tile
  size 52), centered on the canvas. From 20 s on, one random edge tile (a
  tile with a missing or fallen neighbor) cracks every 4 s. It shakes for
  1.5 s, then falls and stops supporting players. From 60 s a tile cracks
  every 1.5 s. From 80 s (sudden death) every edge tile cracks at once every
  2 s. The center tile never falls.
- A player whose center is not over an intact or cracking tile falls: they
  shrink for 0.5 s with no control, then are knocked out. Dashing over a gap
  is not possible (no air control).
- The knockout is credited to the last player who damaged the faller within
  3 s. Bonus is +4 per credited knockout, capped at 20.
- Round end: one player (or team) remains, or 120 s pass. At the time limit,
  survivors rank by lowest damage.
- Ranking: survivors first (by lowest damage), then players in order of
  knockout, later knockouts ranking better. Players knocked out on the same
  tick share a place. Team ranking uses when each team lost its last member,
  with surviving teams ranked by members alive, then lowest total damage.

## Modes

- `ffa`: every player for themselves.
- `teams`: no damage to teammates, but hits still push them at 40% of the
  normal knockback. A team is out when all its members are out.

## Controls

| Input | Action |
|---|---|
| move | Run with acceleration and friction (max 330 px/s). Acceleration is 2800 px/s^2, stopping deceleration is 2300 px/s^2. |
| aim | Facing direction (mouse position). |
| primary (tap) | Jab on release of a short tap: 0.35 s cooldown, hits every opponent within 70 px of the glove reach (98 px center to center) inside a +/-50 degree cone. Damage 6, base knockback 260. |
| primary (hold at least 0.5 s, release) | Smash: charges up to 1.2 s. Damage 12-22 and base knockback 520-900, scaled by charge between 0.5 s and 1.2 s. While primary is held you charge and move at 40% speed. |
| secondary (hold) | Block: hits from the front half deal 30% knockback and no damage. You move at 50% speed. The block meter drains in 2 s of holding and refills in 3 s while not blocking; when it empties you are stunned for 0.8 s. |
| dash | A 0.15 s burst at 900 px/s toward the move direction, or the facing if standing still. Cooldown 1.2 s. Dashing into a player pushes them (base 180, scaled knockback) with no damage, once per dash. |

Blocking has priority over charging when both buttons are held. Being
stunned cancels a charge in progress.

## Scoring

Placement decides the ranking above. The Olympiad bonus is +4 per credited
knockout, capped at 20. There is no health bar; damage percentage itself is
the resource that makes knockouts easier.

## Bots

Bots pick a target (nearest; hard prefers high-damage targets). They
approach to punch range, jab when in range and facing the target, and smash
when the target is stunned or near an edge. They block when a charging enemy
is close and facing them, dash to escape cracking tiles or to close in, and
steer away from edges (checking the tile ahead) and back toward the center
when knocked outward. Easy bots only sometimes mind edges.

| Difficulty | Reaction | Aim error | Notes |
|---|---|---|---|
| easy | 0.45 s | +/-25 degrees | Speed 82%, sometimes walks off edges, blocks and dashes up carelessly. |
| normal | 0.28 s | +/-12 degrees | Speed 92%, good edge awareness. |
| hard | 0.16 s | +/-5 degrees | Full speed, baits smashes by blocking reliably, prefers high-damage targets. |

Bots re-plan on their reaction timer and act on that snapshot in between,
so a short reaction delay is real.

## Implementation notes

- `island.js`: hex grid helpers (axial conversion, tile centers, point over
  ground test, edge detection) and the tile crack/fall schedule.
- `movement.js`: acceleration, friction, dash and stun movement, shared by
  `step` and `predictSelf`.
- `combat.js`: punch release rules, block meter, knockback and hit
  resolution.
- `bot.js`: bot target selection, steering, blocking, charging and dashes.
- `results.js`: ranking, team ranking, KO bonuses and highlights.
- `render/`: island, players, gloves, HUD and effects drawing (client side only).
- The view carries a compact tile string (one character per tile: `i`
  intact, `c` cracking, `f` falling, `g` gone), per-player movement and
  combat flags, and the glove animation phase.
