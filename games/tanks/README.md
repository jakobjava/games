# Ricochet Tanks

Small cartoon tanks in designed arenas. Shells bounce off walls twice,
then fizzle. Every tank has three hit points, so aiming around corners
is half the game and the other half is holding your nerve at one pip
left. Your own shells can't hurt you: they fly straight through your
tank, and shells are drawn in their shooter's color so you can always
tell whose shot is coming back at you.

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

## Space per player

The whole authored layout scales about the arena centre by how many
tanks are playing: **0.9x for 2-3 tanks** (a compact duel), **1x for
4-5** (the authored size), and **1.18x for 6-8** (roomier, so eight
tanks are not shoulder to shoulder). Walls, spawns and props scale
together; tank size, speeds and timers do not. The fixed camera
zooms to fit the arena inside the window with the HUD bands clear
(zooming in on the compact size, out on the large one), so the
smallest on-screen tank is still about 61 px long at 1920x1080 in
the largest arena — never below readable. Bot preferred engagement
ranges scale with the arena too, keeping round lengths in band at
every count (about 20 s a round with 3 bots, about 31 s with 8).

## Props in play

Arenas use the shared props library, so every element behaves the same
in every game:

- **Teleporters** carry tanks and shells to their pair, keeping speed
  and direction. Shooting down a portal lane is a real tactic. Each
  tank has a 1 s cooldown per pad after jumping, so you cannot bounce
  back and forth; while it recharges the pad dims and a ring fills
  back up around it.
- **Crates** are destructible cover: a few shells break them (a couple
  spill a power-up to the nearest tank besides).
- **Explosive barrels** light a sputtering fuse when shot, then blow
  up with a chain reaction between neighbours. Standing in the blast
  takes two hit points; whoever lit it gets the credit.
- **Switches and gates**: driving over (or shooting) a switch opens
  its gate for a while, then it closes again.
- **Mirror walls** reflect shells perfectly without spending bounce
  budget, and **bumpers** bounce shells and shove tanks.
- **Conveyors** carry idle tanks along the belt; driving against one
  is a fight you mostly lose. **Mud** slows driving to a crawl.
- **Pickup pedestals** in the middle of the action offer five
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
- **Health**: repairs one hit point (the green cross on some
  pedestals and in some crates). Useless at full health for bots,
  who skip it then.

## Rules

- A match is a series of rounds. Tanks spawn spread around the
  perimeter, opposite-ish corners first, facing the centre.
- A round ends when one tank (or one team) remains, or after 60 s. On
  timeout the leader wins the round: most knockouts that round in
  free-for-all, then most tanks alive and most team knockouts in
  teams. A tie awards no win. There is a 2.5 s break between rounds.
- **Sudden death**: at 38 s a warning appears; at 45 s the arena
  starts shrinking toward the centre. The safe ground is rimmed in
  danger red, and a tank that stays outside it for over a second is
  knocked out. Nobody gets to camp a stalemate until the timer.
- Every tank has **3 hit points**, shown as three pips above the
  tank (yours always, others once hurt) and in the HUD status bar.
  A shell takes 1 pip, a mine or barrel blast takes 2. A landed hit
  flashes white, knocks the tank back, and grants 0.6 s of
  invulnerability (the tank blinks at 2 flashes a second). A tank
  at zero is knocked out for the rest of the round. The shield
  power-up still soaks one whole hit before any pip is lost.
- Tanks spawn under a **2 s spawn shield** (a bubble): hits landing
  in the first volley are blocked, so nobody dies before moving.
- Shells fly at 380 px/s and bounce off walls up to 2 times, then
  fizzle at the next wall it meets. Mirror walls reflect without
  spending that budget. Shells destroy each other on contact, and each
  shell is drawn in its shooter's color with the usual ink outline, so
  you can read whose shot is whose on any floor. Your own shells can't
  hurt you: a shell passes through the tank that fired it (after a
  bounce or a portal warp it comes right back through you) and never
  damages its shooter. It still damages everyone else, teammates
  included.
- Firing takes about 1.15 s to reload between shots, and at most 2 of
  your own shells may be alive at once. The barrel recoils, a ring
  around the turret fills as the reload runs, and your own tank
  clicks softly when loaded (the HUD fire bar fills the same way;
  it stays dull while two shells are still out). Triple shot is the
  exception that stays special: its three-shell volley still fits
  under its own cap of 3, fired together in one reload or not at all.
- Mines have a 2.5 s cooldown between lays (at most 2 live mines).
  Any tank that drives over a mine sets it off immediately, at any
  age — except its owner, who gets a short 0.6 s arming grace after
  laying so driving clear does not blow up in their face. Being shot
  also detonates a mine at any time, and blasts chain-detonate nearby
  mines and barrels. The blast takes two hit points from every tank
  in it, owner included, and shoves them away. The mine's owner is
  credited with the knockouts.
- Ranking is by round wins, then knockouts, then fewer deaths. Teams
  rank by team round wins, then team knockouts, then team deaths.
  Bonus is +2 per knockout, capped at 20.

## Modes

- `ffa`: every tank for itself.
- `teams`: shared round wins per team, but shells and mines still
  hurt teammates (a shell just never hurts its own shooter). A team
  wins the round when it is the only team standing.

## Controls

| Input | Action |
|---|---|
| move | Drive twin-stick style: WASD moves in that direction at up to 270 px/s; the hull turns smoothly toward it. |
| aim | Turret follows the mouse, turning at up to 10 rad/s. |
| primary | Fire a shell. About 1.15 s reload between shots and at most 2 of your shells alive at once (triple shot fires 3 together under a cap of 3). Holding fire keeps shooting as the reload and the cap allow. |
| secondary | Lay a mine at your tank. At most 2 live mines, 2.5 s between lays. Any enemy driving over a mine sets it off at once; you get 0.6 s of grace on your own fresh mine. |

## Scoring

Placement decides the ranking above. The Olympiad bonus is +2 per
knockout across the whole match, capped at 20. Round wins decide the
ranking before knockouts do.

## Bots

Bots plan shots by casting the shell path with the simulation's own
path code — walls, diagonals, pillars, mirrors, gates and portal warps
included — considering direct shots, one-bounce reflections and (on
hard) two-bounce sweeps. They reject shots whose cast path first
hits a teammate (their own tank no longer blocks a cast: own shells
pass through it), lead moving targets by difficulty,
dodge shells whose cast path crosses them (portal jumps included),
slip out of sight while reloading, and lay mines while on the move.

They also respect the reload instead of spending it: a bot only
fires when its cast shot clears the difficulty's score bar (a real
direct or banked hit, a mine or barrel beside an enemy, a switch),
and ordinary shots then wait out a patience pause after the reload
before leaving the barrel — excellent casts (score 98+) go as soon
as the barrel loads. While the barrel reloads they use the second
to reposition: strafing in their preferred range and slipping
behind cover with the enemy watching, on top of dodging.

Bots value hit points. On one pip a bot breaks away from its target
(or detours to a health pack) instead of closing in, and target
choice presses hurt enemies — harder difficulties weight a
low-health enemy much more heavily. Mine and barrel shots score
higher against enemies they can finish (two damage kills at two
pips or fewer).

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
| easy | 0.45 s | +/-10 degrees | Direct shots only, poor target lead, dodges rarely. | About 0.5 s on ordinary shots. |
| normal | 0.27 s | +/-4 degrees | Direct and one-bounce shots, leads targets partly. | About 2.6 s on ordinary shots. |
| hard | 0.15 s | +/-1.5 degrees | Direct, one-bounce and swept multi-bounce shots, reliable dodging. | About 3.1 s unless the cast scores 98+. |

Bots re-plan on their reaction timer and act on that snapshot in
between, so the delay is real.

## Implementation notes

- `arenas.js`: the six designed layouts, wall shapes (rectangles,
  diagonals, pillars, low walls), spawn spread, prop variants, the
  participant-count scale tiers, and the pure builder behind the
  compact `[id, variant, flip, scale]` snapshot key. The shared
  camera's zoom/`fitRect` (`src/gfx/camera.js`) fits each size; aim
  input converts through it, so turrets still track the mouse
  exactly at every zoom.
  `navigate.js`: the bot nav grid (passability from real shapes and
  solid props, barrel danger costs, teleporter edges).
- `movement.js`: driving (including speed multipliers and conveyor
  drift), hull and turret turning, wall/diagonal/pillar/tank
  separation, shared by `step` and `predictSelf`.
- `path.js`: shell path casting against walls, diagonals, pillars,
  mirrors, gates, bumpers, crates and portal warps, shared by shell
  flight and bot aim planning.
- `shells.js`: firing with the 1.15 s reload and shell caps (triple
  shot, homing missiles), the once-only loaded event when a reload
  finishes, shell flight with at most 2 bounces, portal warps,
  fizzles, clashes, and own shells passing through their shooter.
- `combat.js`: damage and hit points, shields and the spawn shield,
  post-hit invulnerability, knockback, mines, barrel explosions and
  chain credits, crate drops. `powerups.js`: the five pedestal items
  (health repairs one pip; shield still soaks one whole hit).
- `rounds.js`: arena picking per round, elimination and timeout
  decisions, sudden-death shrinking, breaks, and match ending.
- `aiming.js`, `bot.js` and `bot-move.js`: shot search, target choice,
  dodging, cover, corridor mines, line of sight and steering.
- `results.js`: match ranking, team ranking, bonuses and highlights.
- `render/`: `arena.js` (floor, wall blocks, low slabs, diagonals,
  pillars, shrink zone, and the rebuilt arena props), `tanks.js`
  (treads, hulls, turrets with recoil and reload rings, drivers,
  wrecks, health pips, shield and spawn-shield bubbles, homing lock
  warnings), `projectiles.js` (shells in their shooter's color with
  ink outlines and trails, missiles, blinking mines), `hud.js`
  (round wins, round pill with sudden-death states, the
  "Your own shells can't hurt you." help line for the first seconds
  of each round,
  your health pips and the fire bar on the same 1.15 s reload as the
  barrel ring, local power-up chips, announcements), `effects.js`
  (event sounds via the props FX including the own-only reload-done
  click and hit feedback, particles and shake) and `state.js`
  (render-only trails, recoil, reload-glow and hit marks).
- The view carries the arena key `[id, variant, flip]`, compact prop
  rows from the props library, the shrink zone when sudden death is
  live, per-tank position, velocity, angles, cooldown, own live
  shell count, hit points, mine count and any active power, spawn
  shield or invulnerability timers (short field names, only while
  active), plus shells and mines as bare positions (missiles add
  their lock target and lock fraction).
