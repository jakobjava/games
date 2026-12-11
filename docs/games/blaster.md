# Blaster Arena (draft)

A fast first-person arena shooter in the bold cartoon style. Players are the bean
avatars with chunky toy-like blasters. Bolts are bright colored energy. A knockout
is a cartoon "poof" with stars, not gore.

- modes `ffa` (first to 20 KOs or 6 min) and `teams` (2 teams, first to 40 team KOs)
- players 2-8, bots fill; `showdown: true` (1v1, first to 7)
- respawn after 2.5 s at the spawn point furthest from enemies, with 1.5 s of spawn
  protection

## Movement

WASD, mouse look, Space to jump, Shift to sprint, Ctrl or C to slide (keeps
momentum; a slide-jump is the fast move to master). Fast, but readable.

## Blasters

Every player picks one main blaster before each life, plus a fixed sidearm.

| Blaster | Role |
|---|---|
| Zapper | automatic, medium range, the all-rounder |
| Boomer | short-range spread, two shots per reload |
| Longshot | charge-up precision shot; a full charge knocks out in one headshot |
| Pop pistol (sidearm) | semi-automatic, quick to swap to |

Ability (E): a short-cooldown utility, for example a bounce pad grenade.

## Maps

Built from chunky blocks and ramps (box geometry), in 2-3 themes: rooftop
playground, toy factory, frozen courtyard. Mid-sized for 8 players, with three
lanes, high ground and a few flanking routes.

## Health

100 HP. Health regenerates 15 HP/s after 4 s without taking damage. A few health
packs on each map give +50 instantly and respawn after 20 s (a reason to fight over
spots on the map).

## Decisions

- The main blaster is chosen per life on the respawn screen. The last pick is the
  default, so respawning is one click.
- Team mode: team deathmatch for now.
