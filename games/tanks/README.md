# Ricochet Tanks

Small cartoon tanks in designed arenas. Shells bounce off walls, often
back at you. One hit knocks a tank out, so aiming around corners is half
the game and the other half is not standing where your own shell lands.

## Goal

Win short rounds in fresh arenas: be the last tank (or team) standing,
or be standing with the best record when the round timer runs out.
First to 3 round wins takes the match, or whoever has most wins after
7 rounds.

## Arenas

There is no maze any more. Each round picks one of six hand-made,
point-symmetric arenas with the seeded rng — never the same arena twice
in a row — plus one of two prop variants for it and a possible
left-right mirror, so no round plays quite like the last. (The game
also honours an `arena` setting when one is offered, for later.)

- **Crossroads** — a centre plaza with pillars and lanes off to the
  sides, a portal pair on the middle row and a contested prize in the
  middle.
- **Ricochet Court** — big 45 degree diagonals and a low centre wall:
  straight shots become bank shots here.
- **Gatehouse** — two halves joined by a gated middle lane. Drive over
  a gold switch (or shoot one) to open the gate. Mud guards the gate.
- **Overpass** — long low walls that stop tanks but let shells fly
  over, with a diagonal low wall across the centre.
- **Barrel Yard** — open ground, clusters of explosive barrels that
  chain, and a barrel sitting right in the middle.
- **Portal Court** — two teleporter pairs in opposite corners, mirror
  walls and conveyors. Shots teleport too.

Wall shapes come in three kinds: wooden blocks (tanks and shells both
bounce), stone pillars, and pale hatched **low walls** that block
driving but not shells, so you can shoot over a barrier you cannot
cross. Diagonal walls at 45 degrees give the bank shots that decide
centre fights.

## Props in play

Arenas use the shared props library, so every element behaves the same
in every game:

- **Teleporters** carry tanks and shells to their pair, keeping speed
  and direction. Shooting down a portal lane is a real tactic.
- **Crates** are destructible cover: a few shells break them (a couple
  spill a power-up to the nearest tank besides).
- **Explosive barrels** light a sputtering fuse when shot, then blow
  up with a chain reaction between neighbours. Standing in the blast
  knocks you out; whoever lit it gets the credit.
- **Switches and gates**: driving over (or shooting) a switch opens
  its gate for a while, then it closes again.
- **Mirror walls** reflect shells perfectly without spending bounce
  budget, and **bumpers** bounce shells and shove tanks.
- **Conveyors** carry idle tanks along the belt; driving against one
  is a fight you mostly lose. **Mud** slows driving to a crawl.
- **Pickup pedestals** in the middle of the action offer four
  power-ups (below), respawning after a while.

## Power-ups

- **Triple shot** (8 s): every shot fires three shells in a spread.
- **Shield** (10 s): soaks one hit of any kind, then pops. The
  shrinking arena is a place, not a hit, and still gets you.
- **Speed** (6 s): drive about a third faster.
- **Homing missile**: a charge for your next shot. The missile locks
  onto the nearest enemy in clear sight — the target gets spinning
  lock brackets and a closing ring, plus a feed warning — then steers
  firmly after a short lock-on moment. Walls stop it, and breaking
  line of sight stops the steering, so keep cover between you and it.

## Rules

- A match is a series of rounds. Tanks spawn spread around the
  perimeter, opposite-ish corners first, facing the centre.
- A round ends when one tank (or one team) remains, or after 30 s. On
  timeout the leader wins the round: most knockouts that round in
  free-for-all, then most tanks alive and most team knockouts in
  teams. A tie awards no win. There is a 2.5 s break between rounds.
- **Sudden death**: at 15 s a warning appears; at 19 s the arena
  starts shrinking toward the centre. The safe ground is rimmed in
  danger red, and a tank that stays outside it for over a second is
  knocked out. Nobody gets to camp a stalemate until the timer.
- One hit of any kind knocks a tank out for the rest of the round,
  unless a shield soaks it.
- Shells fly at 520 px/s and bounce off walls up to 3 times, then
  fizzle at the next wall. Mirror walls reflect without spending that
  budget. Shells destroy each other on contact. A shell hits any
  tank, including your own and your teammates', once it has left your
  barrel.
- Firing takes about 1 s to reload between shots, and at most 2 of
  your own shells may be alive at once. The barrel recoils, a ring
  around the turret fills as the reload runs, and your own tank
  clicks softly when loaded (the HUD fire bar fills the same way;
  it stays dull while two shells are still out). Triple shot is the
  exception that stays special: its three-shell volley still fits
  under its own cap of 3, fired together in one reload or not at all.
- Mines arm after 1 s, explode on touch when armed or when shot at any
  time, and chain-detonate nearby mines and barrels. The blast knocks
  out every tank in it, owner included. The mine's owner is credited
  with the knockouts.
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
| primary | Fire a shell. About 1 s reload between shots and at most 2 of your shells alive at once (triple shot fires 3 together under a cap of 3). Holding fire keeps shooting as the reload and the cap allow. |
| secondary | Lay a mine at your tank. At most 2 live mines, 0.4 s between lays. |

## Scoring

Placement decides the ranking above. The Olympiad bonus is +2 per
knockout across the whole match, capped at 20. Round wins decide the
ranking before knockouts do.

## Bots

Bots plan shots by casting the shell path with the simulation's own
path code — walls, diagonals, pillars, mirrors, gates and portal warps
included — considering direct shots, one-bounce reflections and (on
hard) multi-bounce sweeps. They reject shots whose cast path first
hits themselves or a teammate, lead moving targets by difficulty,
dodge shells whose cast path crosses them (portal jumps included),
slip out of sight while reloading, and lay mines while on the move.

They also respect the reload instead of spending it: a bot only
fires when its cast shot clears the difficulty's score bar (a real
direct or banked hit, a mine or barrel beside an enemy, a switch),
and ordinary shots then wait out a patience pause after the reload
before leaving the barrel — excellent casts (score 95+) go as soon
as the barrel loads. While the barrel reloads they use the second
to reposition: strafing in their preferred range and slipping
behind cover with the enemy watching, on top of dodging.

They understand the props, each at its difficulty's level:

- **Barrels**: hard bots aim at barrels next to enemies and never
  their own feet; all difficulties drift away from barrels they are
  standing next to (hard notices sooner), and path costs near barrels
  rise with difficulty.
- **Teleporters**: navigation routes through portals when that is
  shorter, and shot planning casts through them.
- **Switches**: when a closed gate blocks the way, bots drive over
  the switch (hard always, easy rarely); hard and normal bots also
  shoot switches credited as opening their lane.
- **Power-ups**: bots detour to ready pedestals within a range that
  grows with difficulty, skip power-ups they already have, and fire a
  homing charge on sight.
- **Shrinking arena**: bots head for the safe ground ahead of the
  shrink, sooner on harder difficulties.

Movement itself uses a nav grid sampled from the real arena shapes
plus solid props, smoothed into driveable waypoints, so bots route
around walls, through gates when open, and out of mud when a fight is
not there.

| Difficulty | Reaction | Aim noise | Shot planning | Patience after reload |
|---|---|---|---|---|
| easy | 0.45 s | +/-10 degrees | Direct shots only, poor target lead, dodges rarely. | None: fires when loaded if the cast hits. |
| normal | 0.27 s | +/-4 degrees | Direct and one-bounce shots, leads targets partly. | About 1.25 s on ordinary shots. |
| hard | 0.15 s | +/-1.5 degrees | Direct, one-bounce and swept multi-bounce shots, reliable dodging. | About 1.75 s unless the cast scores 95+. |

Bots re-plan on their reaction timer and act on that snapshot in
between, so the delay is real.

## Implementation notes

- `arenas.js`: the six designed layouts, wall shapes (rectangles,
  diagonals, pillars, low walls), spawn spread, prop variants and the
  pure builder behind the compact `[id, variant, flip]` snapshot key.
  `navigate.js`: the bot nav grid (passability from real shapes and
  solid props, barrel danger costs, teleporter edges).
- `movement.js`: driving (including speed multipliers and conveyor
  drift), hull and turret turning, wall/diagonal/pillar/tank
  separation, shared by `step` and `predictSelf`.
- `path.js`: shell path casting against walls, diagonals, pillars,
  mirrors, gates, bumpers, crates and portal warps, shared by shell
  flight and bot aim planning.
- `shells.js`: firing with the 1 s reload and shell caps (triple
  shot, homing missiles), the once-only loaded event when a reload
  finishes, shell flight, bounces, portal warps, fizzles and clashes.
- `combat.js`: knockouts and shields, mines, barrel explosions and
  chain credits, crate drops. `powerups.js`: the four pedestal items.
- `rounds.js`: arena picking per round, elimination and timeout
  decisions, sudden-death shrinking, breaks, and match ending.
- `aiming.js`, `bot.js` and `bot-move.js`: shot search, target choice,
  dodging, cover, corridor mines, line of sight and steering.
- `results.js`: match ranking, team ranking, bonuses and highlights.
- `render/`: `arena.js` (floor, wall blocks, low slabs, diagonals,
  pillars, shrink zone, and the rebuilt arena props), `tanks.js`
  (treads, hulls, turrets with recoil and reload rings, drivers,
  wrecks, shield rings and homing lock warnings), `projectiles.js`
  (shell and missile trails, blinking mines), `hud.js` (round wins,
  round pill with sudden-death states, the fire bar on the same 1 s
  reload as the barrel ring, local power-up chips, announcements),
  `effects.js` (event sounds via the props FX including the own-only
  reload-done click, particles and shake) and `state.js`
  (render-only trails, recoil, reload-glow and hit marks).
- The view carries the arena key `[id, variant, flip]`, compact prop
  rows from the props library, the shrink zone when sudden death is
  live, per-tank position, velocity, angles, cooldown, own live
  shell count, mine count and any active power timers (short field
  names, only while active), plus shells and mines as bare positions
  (missiles add their lock target and lock fraction).
