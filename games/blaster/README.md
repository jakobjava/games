# Blaster Arena

A fast first-person arena shooter. Players are the bean avatars with chunky
toy-like blasters. Bolts are bright colored energy. A knockout is a cartoon
"poof" with stars, not gore.

The simulation is complete (movement, blasters, health, maps, bots and
results) with a full first-person 3D render: patterned arena surfaces,
shared-library interactive props, decals, bean avatars, a viewmodel
blaster and a compact HUD.

## Goal

Be the first to reach the knockout target:

- Free-for-all: first to 20 knockouts, or the most after 6 minutes.
- Teams (2 teams): first to 40 team knockouts, or the most after 8 minutes.
- Showdown (2 players): first to 7 knockouts.

## Rules

- 100 HP. Health regenerates at 15 HP/s after 4 seconds without damage.
- Health pedestals heal 50 HP and hold a new kit after 12 seconds.
- One overcharge pedestal per map: grabbing it empowers your blasters
  for 8 seconds (+50% damage, faster refire). It sits in the open at
  the map's centre, so taking it is a fight, not a detour.
- Explosive barrels light when shot (they blink, then boom): blast
  damage and a shove for everyone near, half damage to whoever set it
  off, and credit to the player who lit the fuse. Crates are cover
  with 3 HP: shoot them away, they come back after 8 seconds.
- Respawn after 2.5 seconds at the spawn point furthest from enemies, with
  1.5 seconds of spawn protection. Shooting ends the protection.
- Falling below the arena is a knockout with no credit.
- In teams there is no friendly damage; shots pass teammates by.
- Ranking is by knockouts, ties broken by fewer deaths. Teams rank by team
  knockouts, then fewer team deaths.
- Ending: the round never just stops. At the score limit or time up the
  game plays its own finale (7 seconds, inputs ignored): a "Knockout!"
  or "Time!" banner over a slowed kill cam replaying the last knockout
  (from the shooter's view when that is you, otherwise from behind the
  shooter), while the world settles; then the scoreboard reveals from
  last place to first with knockout count-ups, and the winner (or
  winning team) takes the spotlight with confetti.
- Olympiad bonus is +2 per knockout, capped at 20.

## Movement

| Action | Value |
|---|---|
| Walk | 6.5 m/s, air control 30% of ground acceleration |
| Sprint (Shift, forward only) | 9 m/s, cannot shoot; 0.15 s to ready the blaster after |
| Crouch (C or Ctrl) | 3.5 m/s, smaller hitbox, head lower |
| Slide (crouch while sprinting) | Boost to 11 m/s decaying to crouch speed over 0.8 s; 1 s cooldown; jumping out of a slide keeps its speed |
| Jump (Space) | 7 m/s up, gravity 20 m/s² |
| Jump pads (map) | Library pads tuned per pad: 12 to 15 m/s up plus a 6 m/s forward push, flighting onto decks and roofs |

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

Three maps of about 60 × 60 m with two or three levels, plus one compact
36 × 36 m yard, built from boxes and ramps in the classic arena shape:
three lanes everywhere, loops with no dead ends, cover every few metres,
one long contested sightline down the centre, and 12 spawn points spread
so no spawn is safe to camp (protection is short and ends on shooting).
Interactive elements are shared-library props (`src/props`) on every map:
jump pads flighting to high ground, a teleporter pair for fast rotations,
explosive barrels at choke points, breakable crates, a switch-and-gate
flank that opens for a few seconds, a rideable moving platform (ferry),
three health pedestals and one overcharge pedestal at the centre.

- Rooftops: a playground on rooftops with vents, water tanks and a
  skybridge. Overcharge sits mid-bridge; pads flight to the bridge and
  the corner roofs, portals join the side lanes, a roof switch opens
  the gate at the end of the west divider, and a ferry rides from the
  bridge to the NW roof.
- Toy Factory: conveyor halls, giant blocks and a central press.
  Overcharge on the press top's south edge; pads flight to the press,
  the NW stack and the east deck; the NW stack switch opens the west
  divider gate; a ferry rides from the press to the NW stack.
- Frost Yard: a snowy courtyard with ice walls and a frozen fountain.
  Overcharge on the fountain deck; pads flight to both snow decks and
  the west platform; a switch outside the hedge maze opens its gate;
  an ice ferry crosses the NE corner between platform and north deck.
- Pocket Yard: the compact map, dealt by Random only to rounds of 2
  to 4 players (it can also be picked directly by setting). A centre
  deck with overcharge, corner decks, one pad flight to the centre,
  portals, a gate closing the north ramp approach until the west-deck
  switch is touched, and a short west ferry.

Map data is plain JS in `games/blaster/maps/`, cached as a `world3d` world
and a `nav3d` graph per map outside the state. The nav graph gains prop
edges (pad entry to authored landing, teleporter exits both ways), so
bot routes ride the pads and portals.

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
graph to roam, hunt and reach health pedestals when low, and prefer high
ground on hard. The nav graph routes them over jump pads and through
teleporters, and around gates while a gate is shut. When a target stands
next to a barrel they can see, bots shoot the barrel instead (hard bots
most eagerly). A ready overcharge pulls normal and hard bots into the
centre fight. Hard bots also slide along roam runs and favour the
Longshot; easy bots wander and rarely retreat. Bots move only through
the shared character mover on nav-verified routes; stuck detection
measures real displacement, a player cannot stand up into a low solid
(they stay crouched until clear), and a long-run test asserts no bot
body ever overlaps a block on any map.

| Difficulty | Reaction | Aim error | Tactics |
|---|---|---|---|
| easy | 0.45 s | Large, slow tracking | Wanders, rarely retreats, seldom shoots barrels |
| normal | 0.28 s | Medium | Strafes, retreats to pedestals, contests overcharge |
| hard | 0.18 s | Small, good tracking | High ground, slides, flanks, shoots barrels by rivals |

## Sound and feel

Every blaster has its own soft, low-to-mid shot sound with slight pitch
variation, played quietly; distant shots are quieter and duller. Your own
hits tick (a distinct ding for headshots, a bigger confirm for a knockout),
damage taken thumps, and there are reload start/done clicks, an empty click,
a subtle heartbeat under 35 HP, and quiet footsteps from nearby enemies.
Barrels hiss then boom, crates crack, switches and gates clunk, portals
whoosh: library prop sounds, distance-scaled like shots.
Arena surfaces use shared procedural canvas patterns (roof gravel, planks,
panels, tiles, snow speckle) with per-block tint variation, edge trim,
darker base shadows where blocks meet the floor, painted launch arrows and
health rings, and wall signs. Players stay saturated and readable on top.

## Implementation notes

- `movement.js`: walk, sprint, crouch, slide, jump, thrown pads and
  moving-platform support on `mover3d`, shared by `step` and
  `predictSelf`. Standing up is blocked (the player stays crouched)
  when full height would enter a low solid.
- `weapons.js`: blaster definitions, damage falloff, the fixed recoil and
  pellet patterns (`shotOffsetFor`), magazines, reloads, swaps, Longshot
  charging, thrown bounce pads and overcharge tuning.
- `combat.js`: lag-compensated hitscan against the world, players and
  shot props (barrels, crates, switches, gates, platforms), with
  deterministic pattern offsets instead of random spread.
- `props-step.js`: the shared-library glue — one `stepProps` tick per
  round (moving blocks are carried by movement instead), teleport and
  launch fixes, explosion damage and credit, pedestal pickups and the
  compact snapshot rows. `prop-platforms.js` carries riders and
  predicts pads/portals; `prop-shots.js` raycasts shots against props.
- `rules.js`: knockouts, respawns, loadout choice, regeneration,
  overcharge expiry and round limits.
- `results.js`: ranking, team ranking, bonuses and highlights.
- `maps/`: the four arena definitions (blocks plus library `propDefs`)
  plus world/nav caches; the nav graph gains pad and teleporter edges.
- `bot.js` and `bot-nav.js`: target selection, aim tracking with recoil
  compensation, navigation (gate-aware), displacement-based stuck
  recovery, barrel shooting, overcharge contests and firing.
- `render/`: the 3D arena (merged patterned blocks, library props,
  decals, avatars, viewmodel and effects, with prop-event effects in
  `prop-events.js` and the finale overlay/camera in `finale.js` using
  the shared kit in `src/gfx/finale.js`) plus the HUD.
- The view is flat numeric player fields (positions to 2 decimals, angles
  to 3 decimals) so snapshot interpolation works per field; sparse fields
  (reload, charge, recoil, loadout while dead, overcharge) only appear
  when set. Prop rows are absolute and index-aligned, with static
  props (pads, portals) left to the shared map definition.
