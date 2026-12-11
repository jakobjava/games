# Ricochet Tanks

Small cartoon tanks in a maze. Shells bounce off walls, often back at
you. One hit knocks a tank out, so aiming around corners is half the
game and the other half is not standing where your own shell lands.

## Goal

Win short rounds on fresh mazes: be the last tank (or team) standing,
or be standing with the best record when the round timer runs out.
First to 3 round wins takes the match, or whoever has most wins after
7 rounds.

## Rules

- A match is a series of rounds. Each round uses a new random maze and
  tanks spawn spread around the perimeter, opposite-ish corners first.
- A round ends when one tank (or one team) remains, or after 30 s. On
  timeout the leader wins the round: most knockouts that round in
  free-for-all, then most tanks alive and most team knockouts in teams.
  A tie awards no win. There is a 2.5 s break between rounds.
- One hit of any kind knocks a tank out for the rest of the round.
- Shells fly at 520 px/s and bounce off walls up to 3 times, then
  fizzle at the next wall. Shells destroy each other on contact. A
  shell hits any tank, including your own and your teammates', once it
  has left your barrel.
- Mines arm after 1 s, explode on touch when armed or when shot at any
  time, and chain-detonate nearby mines. The blast knocks out every
  tank in it, owner included. The mine's owner is credited with the
  knockouts.
- Ranking is by round wins, then knockouts, then fewer deaths. Teams
  rank by team round wins, then team knockouts, then team deaths.
  Bonus is +2 per knockout, capped at 20.

## Modes

- `ffa`: every tank for itself.
- `teams`: shared round wins per team, but shells and mines still hurt
  teammates. A team wins the round when it is the only team standing.

## Controls

| Input | Action |
|---|---|
| move | Drive twin-stick style: WASD moves in that direction at up to 270 px/s; the hull turns smoothly toward it. |
| aim | Turret follows the mouse, turning at up to 10 rad/s. |
| primary | Fire a shell. At most 4 of your shells alive at once, 0.25 s cooldown. Holding fire keeps shooting as cooldown and the cap allow. |
| secondary | Lay a mine at your tank. At most 2 live mines, 0.4 s between lays. |

## Scoring

Placement decides the ranking above. The Olympiad bonus is +2 per
knockout across the whole match, capped at 20. Round wins decide the
ranking before knockouts do.

## Bots

Bots plan shots by casting the shell path with the simulation's own
path code, considering direct shots, one-bounce reflections off wall
segments and (on hard) multi-bounce sweeps. They reject shots whose
cast path first hits themselves or a teammate, lead moving targets by
difficulty, dodge shells whose cast path crosses them, slip behind
walls while reloading, and lay mines in corridors on their route.
They navigate cell to cell through the maze and keep a preferred
fighting range.

| Difficulty | Reaction | Aim noise | Shot planning |
|---|---|---|---|
| easy | 0.45 s | +/-10 degrees | Direct shots only, poor target lead, dodges rarely. |
| normal | 0.27 s | +/-4 degrees | Direct and one-bounce shots, leads targets partly. |
| hard | 0.15 s | +/-1.5 degrees | Direct, one-bounce and swept multi-bounce shots, reliable dodging. |

Bots re-plan on their reaction timer and act on that snapshot in
between, so the delay is real.

## Implementation notes

- `maze.js`: the 13 by 7 cell grid fitted between the clear top HUD band
  (0 to 180) and bottom HUD band (1000 to 1080) so no panel covers the
  playfield, wall code encoding, maze generation (spanning tree plus loop
  walls), spawn spread and cell pathfinding.
- `movement.js`: driving, hull and turret turning, wall and tank
  separation, shared by `step` and `predictSelf`.
- `path.js`: shell path casting against walls and circles, shared by
  shell flight and bot aim planning.
- `shells.js`: firing, shell flight, bounces, fizzles and shell clashes.
- `combat.js`: knockouts, mine laying, explosions and chains.
- `rounds.js`: round setup, elimination and timeout decisions, breaks,
  and match ending.
- `aiming.js`, `bot.js` and `bot-move.js`: shot search, target choice,
  dodging, cover, corridor mines, line of sight and steering.
- `results.js`: match ranking, team ranking, bonuses and highlights.
- `render/`: the real look split by responsibility: `arena.js` (toy wall
  blocks and floor), `tanks.js` (treads, hulls, turrets, drivers and
  wrecks), `projectiles.js` (shell trails and blinking mines), `hud.js`
  (round wins, round pill, local fire and mine status, announcements),
  `effects.js` (event sounds, particles and shake) and `state.js`
  (render-only trails, recoil and hit marks).
- The view carries the 202 character wall code, per-tank position,
  velocity, hull and turret angles, cooldown and mine count, plus
  shells and mines as bare positions.
