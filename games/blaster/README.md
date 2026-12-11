# Blaster Arena

A fast first-person arena shooter. Players are the bean avatars with chunky
toy-like blasters. Bolts are bright colored energy. A knockout is a cartoon
"poof" with stars, not gore.

The simulation in this task is complete (movement, blasters, health, maps,
bots and results). The render is a placeholder: flat boxes and capsules when
a 3D layer is available, plus a compact HUD. Full first-person art follows
in the render task.

## Goal

Be the first to reach the knockout target:

- Free-for-all: first to 20 knockouts, or the most after 6 minutes.
- Teams (2 teams): first to 40 team knockouts, or the most after 8 minutes.
- Showdown (2 players): first to 7 knockouts.

## Rules

- 100 HP. Health regenerates at 15 HP/s after 4 seconds without damage.
- Health packs heal 50 HP and respawn after 20 seconds.
- Respawn after 2.5 seconds at the spawn point furthest from enemies, with
  1.5 seconds of spawn protection. Shooting ends the protection.
- Falling below the arena is a knockout with no credit.
- In teams there is no friendly damage; shots pass teammates by.
- Ranking is by knockouts, ties broken by fewer deaths. Teams rank by team
  knockouts, then fewer team deaths.
- Olympiad bonus is +2 per knockout, capped at 20.

## Movement

| Action | Value |
|---|---|
| Walk | 6.5 m/s, air control 30% of ground acceleration |
| Sprint (Shift, forward only) | 9 m/s, cannot shoot; 0.15 s to ready the blaster after |
| Crouch (C or Ctrl) | 3.5 m/s, smaller hitbox, head lower |
| Slide (crouch while sprinting) | Boost to 11 m/s decaying to crouch speed over 0.8 s; 1 s cooldown; jumping out of a slide keeps its speed |
| Jump (Space) | 7 m/s up, gravity 20 m/s² |
| Jump pads (map) | Launch 14 m/s up plus a 6 m/s forward push |

Movement is built on `moveCharacter` from `src/engine/mover3d.js` and shared
between the host `step` and client `predictSelf`.

## Blasters

All blasters are hitscan with lag compensation: shots test against the
target positions from the tick the shooter was looking at (the framework's
`ctx.historyAt(input.viewTick)`, with an in-state buffer as a fallback while
that support is missing). A headshot is a hit on the head sphere.

| Blaster | Fire | Damage (body / head) | Magazine, reload | Notes |
|---|---|---|---|---|
| Zapper | Auto, 10/s | 12 / 18 | 30, 1.8 s | Falls to 60% between 25 and 45 m; spread grows while moving or firing |
| Boomer | 0.6 s between shots | 8 pellets × 9 / 13.5 | 2, 2.2 s | 7° spread; falls to 20% between 8 and 20 m |
| Longshot | Charge 0-0.8 s while holding, fires on release | 40-90 / ×2 | 5, 2.4 s | Right mouse zooms (view FOV 70° to 35°) at 50% move speed; a full-charge headshot knocks out |
| Pop pistol (sidearm) | Semi-automatic, up to 5/s | 22 / 33 | 10, 1.2 s | Q swaps main and sidearm (0.35 s) |

Ability (E): throw a bounce pad in an arc of about 12 m. On landing it
becomes a jump pad for 8 seconds. 12 second cooldown.

Loadout per life: on the respawn screen, A and D change the main blaster
(shown as three cards). The choice locks in when you respawn. The default
is your last pick.

## Maps

Three maps of about 60 × 60 m with two or three levels, built from boxes and
ramps: three lanes, high ground with exposed routes, flank routes, 4 health
packs, 2-3 jump pads and 12 spawn points each.

- Rooftops: a playground on rooftops with vents, water tanks and a skybridge.
- Toy Factory: conveyor halls, giant blocks and a central press.
- Frost Yard: a snowy courtyard with ice walls and a frozen fountain.

Map data is plain JS in `games/blaster/maps/`, cached as a `world3d` world
and a `nav3d` graph per map outside the state.

## Controls

| Input | Action |
|---|---|
| move | WASD movement relative to where you look |
| look | Mouse look (pointer lock) |
| primary | Shoot (hold Longshot to charge, release to fire) |
| secondary | Zoom with the Longshot at 50% move speed |
| jump | Jump; jump out of a slide to keep its speed |
| dash | Sprint (forward only) |
| crouch | Crouch; tap while sprinting to slide |
| reload | Reload the current blaster |
| ability | Throw a bounce pad |
| alt | Swap main blaster and Pop pistol |

## Bots

Bots choose targets by line of sight and distance. Aiming uses a reaction
delay plus an error that grows with target speed and distance and shrinks
while tracking the same target. They strafe in fights at their blaster's
ideal range, use the nav graph to roam, hunt and reach health packs when
low, and prefer high ground on hard. Hard bots also slide along roam runs
and favour the Longshot; easy bots wander and rarely retreat.

| Difficulty | Reaction | Aim error | Tactics |
|---|---|---|---|
| easy | 0.45 s | Large, slow tracking | Wanders, rarely retreats |
| normal | 0.28 s | Medium | Strafes, retreats to packs |
| hard | 0.18 s | Small, good tracking | High ground, slides, flanks |

## Implementation notes

- `movement.js`: walk, sprint, crouch, slide, jump and pads on `mover3d`,
  shared by `step` and `predictSelf`.
- `weapons.js`: blaster definitions, damage falloff, spread, magazines,
  reloads, swaps, Longshot charging and thrown bounce pads.
- `combat.js`: lag-compensated hitscan against the world and players.
- `rules.js`: knockouts, respawns, loadout choice, regeneration, packs and
  round limits.
- `results.js`: ranking, team ranking, bonuses and highlights.
- `maps/`: the three arena definitions plus world/nav caches.
- `bot.js` and `bot-nav.js`: target selection, aim tracking, navigation,
  stuck recovery and firing.
- `render.js`: placeholder 3D boxes and capsules plus the HUD.
- The view is flat numeric player fields (positions to 2 decimals, angles
  to 3 decimals) so snapshot interpolation works per field; sparse fields
  (reload, charge, loadout while dead) only appear when set.
