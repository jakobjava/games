# Blaster Arena

A fast first-person arena shooter. Players are the bean avatars with chunky
toy-like blasters. Bolts are bright colored energy. A knockout is a cartoon
"poof" with stars, not gore.

The simulation is complete (movement, blasters, health, maps, bots and
results) with a full first-person 3D render: patterned arena surfaces,
props and decals, bean avatars, a viewmodel blaster and a compact HUD.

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
`ctx.historyAt(input.viewTick)`, recorded outside the state by the
simulation). A headshot is a hit on the head sphere.

| Blaster | Fire | Damage (body / head) | Magazine, reload | Notes |
|---|---|---|---|---|
| Zapper | Auto, 10/s | 12 / 18 | 30, 1.8 s | Reliable all-rounder. Falls to 60% between 25 and 45 m |
| Boomer | 0.6 s between shots | 8 pellets × 9 / 13.5 | 2, 2.2 s | Close-range burst. Falls to 20% between 8 and 20 m |
| Longshot | Charge 0-0.8 s while holding, fires on release | 40-90 / ×2 | 5, 2.4 s | Long-range precision. Right mouse zooms (view FOV 70° to 35°) at 50% move speed; a full-charge headshot knocks out |
| Pop pistol (sidearm) | Semi-automatic, up to 5/s | 22 / 33 | 10, 1.2 s | Real fallback when the main blaster is empty. Q swaps (0.35 s) |

There is no random spread. The first shot of a burst goes exactly where the
crosshair points; sustained fire climbs in a fixed pattern (more while
moving) that resets after 0.35 s without firing, and the crosshair opens up
to show it. Boomer pellets use one fixed pattern with a centre pellet exactly
on the crosshair, and a part-charged Longshot lands high while a full charge
is exact. Time to kill at 100 HP: Zapper 9 body hits (0.8 s) or 6 head hits
(0.5 s) up close; Boomer two full blasts (1.2 s), or one centred all-head
blast; Longshot one full-charge headshot, two full-charge body shots; Pop
pistol 5 body hits or 4 head hits at maximum click rate. Headshots always
matter, and strafing or sliding still wins duels against a still target.

Feedback: a white hitmarker for body hits, accent for headshots and a bigger
accent one for your knockout, small damage numbers by the crosshair, a damage
direction wedge, a kill feed line, and a respawn card naming who popped you,
with what, and how much health they had left.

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
while tracking the same target, turns at a human-limited rate, and pulls
against the fixed recoil climb (hard bots compensate almost fully, easy bots
barely). They strafe in fights at their blaster's ideal range, use the nav
graph to roam, hunt and reach health packs when low, and prefer high ground
on hard. Hard bots also slide along roam runs and favour the Longshot; easy
bots wander and rarely retreat. Bots move only through the shared character
mover on nav-verified routes; stuck detection measures real displacement, a
player cannot stand up into a low solid (they stay crouched until clear),
and a long-run test asserts no bot body ever overlaps a block on any map.

| Difficulty | Reaction | Aim error | Tactics |
|---|---|---|---|
| easy | 0.45 s | Large, slow tracking | Wanders, rarely retreats |
| normal | 0.28 s | Medium | Strafes, retreats to packs |
| hard | 0.18 s | Small, good tracking | High ground, slides, flanks |

## Sound and feel

Every blaster has its own soft, low-to-mid shot sound with slight pitch
variation, played quietly; distant shots are quieter and duller. Your own
hits tick (a distinct ding for headshots, a bigger confirm for a knockout),
damage taken thumps, and there are reload start/done clicks, an empty click,
a subtle heartbeat under 35 HP, and quiet footsteps from nearby enemies.
Arena surfaces use shared procedural canvas patterns (roof gravel, planks,
panels, tiles, snow speckle) with per-block tint variation, edge trim,
darker base shadows where blocks meet the floor, painted launch arrows and
health rings, and wall signs. Players stay saturated and readable on top.

## Implementation notes

- `movement.js`: walk, sprint, crouch, slide, jump and pads on `mover3d`,
  shared by `step` and `predictSelf`. Standing up is blocked (the player
  stays crouched) when full height would enter a low solid.
- `weapons.js`: blaster definitions, damage falloff, the fixed recoil and
  pellet patterns (`shotOffsetFor`), magazines, reloads, swaps, Longshot
  charging and thrown bounce pads.
- `combat.js`: lag-compensated hitscan against the world and players, with
  deterministic pattern offsets instead of random spread.
- `rules.js`: knockouts, respawns, loadout choice, regeneration, packs and
  round limits.
- `results.js`: ranking, team ranking, bonuses and highlights.
- `maps/`: the three arena definitions plus world/nav caches.
- `bot.js` and `bot-nav.js`: target selection, aim tracking with recoil
  compensation, navigation, displacement-based stuck recovery and firing.
- `render/`: the 3D arena (merged patterned blocks, props, decals, avatars,
  viewmodel and effects) plus the HUD.
- The view is flat numeric player fields (positions to 2 decimals, angles
  to 3 decimals) so snapshot interpolation works per field; sparse fields
  (reload, charge, recoil, loadout while dead) only appear when set.
