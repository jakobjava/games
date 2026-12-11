# Blaster Arena

A fast first-person arena shooter in the bold cartoon style. Players are the bean
avatars with chunky toy-like blasters. Bolts are bright colored energy. A knockout
is a cartoon "poof" with stars, not gore. Kind: **skill**. Dimension: **3d**.

- id `blaster`; modes `ffa` and `teams` (2 teams); players 2-8 (bots fill);
  `showdown: true`; `firstPerson: true`; `netRate: 30`; `lagCompensation: true`;
  `onLeave: 'bot'`; `entities: ['players']`; it provides `predictSelf` (movement only)
- **FFA**: first to 20 knockouts, or the most after 6 min. **Teams**: first to 40
  team knockouts, or 8 min. **Showdown** (2 players): first to 7.
- Units are meters and seconds. Y is up. Uses `src/engine/vec3.js`, `world3d.js`,
  `mover3d.js`, `ray3d.js` and `nav3d.js`.

## Movement

| Action | Value |
|---|---|
| walk | 6.5 m/s; air control 30% |
| sprint (Shift, forward only) | 9 m/s; you can't shoot while sprinting; 0.15 s to ready after |
| crouch (C or Ctrl) | 3.5 m/s; smaller hitbox; head lower |
| slide (crouch while sprinting) | boost to 11 m/s, decaying to crouch speed over 0.8 s; 1 s cooldown; jumping out of a slide keeps its speed |
| jump (Space) | 7 m/s up, gravity 20 m/s² |
| jump pads (map) | launch 14 m/s up plus a forward push |

## Health

100 HP. Regenerates 15 HP/s after 4 s without damage. Health packs (+50) respawn
after 20 s. Respawn after 2.5 s at the spawn point furthest from enemies, with 1.5 s
of spawn protection (ends when you shoot).

## Blasters

All are hitscan, with lag compensation. The bolts drawn are cosmetic tracers. A
headshot is a hit on the head sphere.

| Blaster | Fire | Damage (body / head) | Magazine, reload | Notes |
|---|---|---|---|---|
| Zapper | auto, 10/s | 12 / 18 | 30, 1.8 s | damage falls to 60% between 25 and 45 m; spread grows while moving or firing |
| Boomer | 0.6 s between shots | 8 pellets × 9 / 13.5 | 2, 2.2 s | 7° spread; damage falls to 20% between 8 and 20 m |
| Longshot | charge 0-0.8 s while holding, fires on release | 40-90 / ×2 | 5, 2.4 s | right mouse zooms (FOV 70° to 35°) at 50% move speed; a full-charge headshot knocks out |
| Pop pistol (sidearm) | semi-automatic, up to 5/s | 22 / 33 | 10, 1.2 s | Q swaps main and sidearm (0.35 s) |

**Ability (E): bounce pad.** Throw it (an arc of about 12 m). On landing it becomes a
small jump pad for 8 s. 12 s cooldown.

**Loadout per life**: on the respawn screen, A and D change the main blaster (shown
as three cards). The choice locks in when you respawn. The default is your last pick.

## Maps

Three maps, built from boxes and ramps (`world3d` blocks), about 60 × 60 m, with two
or three levels. Each has three lanes, high ground with a cost (exposed routes), flank
routes, 4 health packs, 2-3 jump pads and 12 spawn points spread out.

| Map | Theme |
|---|---|
| Rooftops | a playground on rooftops: vents, water tanks, a skybridge |
| Toy Factory | conveyor halls, giant blocks, a central press |
| Frost Yard | a snowy courtyard with ice walls and a frozen fountain |

Map data is plain JS in `games/blaster/maps/`, cached as a `world3d` world and nav
graph per map (outside the state).

## Bots

They choose targets by visibility (line of sight) and distance. Aiming uses a
reaction delay plus an error that grows with target speed and distance, and shrinks
while tracking. They strafe in fights, use the nav graph to roam and to reach health
packs when low, and prefer high ground on hard. Loadouts are random but sensible per
difficulty (hard bots use Longshot more often).

| Difficulty | Reaction | Aim error | Tactics |
|---|---|---|---|
| easy | 0.45 s | large, slow tracking | wanders, rarely retreats |
| normal | 0.28 s | medium | strafes, retreats to packs |
| hard | 0.18 s | small, good tracking | uses high ground, slides, flanks |

## Results and Olympiad

The ranking is by knockouts (ties broken by fewer deaths); teams by team knockouts.
Bonus: +2 per knockout, capped at 20. Highlights: most knockouts, the longest streak,
Longshot headshots.

## Feel

Chunky first-person blasters in the player's color, with recoil kick and a muzzle
flash; the screen tints the damage direction; a hit marker and a "pop" sound on hits,
a distinct "ding" on headshots; a knockout is a "poof" of stars and a feed line ("P3
popped P5 with a Longshot."); a respawn screen with loadout cards; a minimal HUD
(health, ammo, ability cooldown, score race at the top).
