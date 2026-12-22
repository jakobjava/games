# Props: the shared library of interactive map elements

Games share one library of interactive map elements ("props"): jump pads, teleporters,
crates, switches and so on. The same prop works the same way and looks the same in
every game that uses it, so players learn it once, and the games feel like one
collection. A game picks the props that fit it; it never invents its own version of a
prop that is in the library.

## Rules

1. **2D and 3D, always both**: every prop exists in a 2D and a 3D version with the
   same behavior, the same parameters and the same look (a 3D prop is the 2D prop
   given depth: same colors, pattern and animation). A prop is only done when both
   versions are done. New props are always added in both.
2. **Look**: every prop has one fixed look and one fixed color code (below), in 2D and
   in 3D. A game may scale a prop, never restyle it.
3. **Behavior**: the numbers (strength, timing, radius) are parameters with library
   defaults. Games may tune them, but the behavior stays recognizable (a teleporter
   always keeps your speed, a crate always breaks after the same kind of hits).
4. **Simulation code is pure** (the AGENTS.md simulation rules): plain JSON state, no
   DOM, `ctx.rng` and `ctx.time` only. Moving props are pure functions of time.
5. **Small views**: a static prop is sent once (in the map or the first snapshot); only
   changing props (crate health, switch state, cooldowns) appear in snapshots, as
   compact arrays.
6. **Bots know props**: each prop exposes what a bot needs (is it passable, where it
   leads, is it dangerous), and the library gives shared bot helpers.

## Color code

The library adds a `props` group to `src/gfx/palette.js` with one token per family.
Prop colors must never be mistaken for a player: they are deeper and less saturated
than the player colors, and always carry their pattern (chevrons, swirl, stripes) so
they read without color too.

| Family | Token | Props |
|---|---|---|
| Movement | `props.movement` (teal) | jump pad, boost strip, conveyor |
| Travel | `props.travel` (violet) | teleporter pair, portal |
| Danger | `props.danger` (red-orange) with dark stripes | explosive barrel, spike strip, pit |
| Breakable | `wood` with ink planks | crate, glass panel |
| Control | `props.control` (accent yellow) | switch, pressure plate, gate (its frame), capture zone |
| Surface | lighter or darker tint of the floor | ice, mud, water |
| Bounce | `props.bounce` (blue) | bumper, mirror wall |
| Reward | `props.reward` (green) | pickup pedestal (with its item on top) |

## Catalog (first set)

| Prop | Behavior | 2D | 3D |
|---|---|---|---|
| Jump pad | launches up and along its arrow | yes | yes |
| Boost strip | pushes along its chevrons while on it | yes | yes |
| Conveyor | constant drift along its belt | yes | yes |
| Teleporter pair | enter one, exit the other keeping speed and facing; short cooldown per object | yes | yes |
| Crate | blocks; breaks after N hits or one explosion; may drop a pickup; respawns after a delay | yes | yes |
| Explosive barrel | blocks; explodes when shot or hit hard: radial push and damage; chains; respawns | yes | yes |
| Switch | toggled by a touch or a hit; drives one or more gates; resets after a delay | yes | yes |
| Pressure plate | active while something stands on it; drives gates | yes | yes |
| Gate | a wall segment that opens or closes, driven by a switch, a plate or a timer | yes | yes |
| Bumper | round; strong elastic push-back | yes | yes |
| Mirror wall | reflects projectiles (and balls) perfectly | yes | yes |
| Spinner | a rotating bar that pushes | yes | yes |
| Moving block | moves on a path, pure function of time; carries what stands on it in 3D | yes | yes |
| Ice, mud, water | surface zones: less grip, slower, or slow plus no firing | yes | yes |
| Pickup pedestal | spawns an item (game-defined: health, shield, ammo, speed) on a timer | yes | yes |
| Scenery | 45 everyday objects (trees, cars, houses, a clock tower): solid decoration, see below | yes | yes |
| Capture zone | a ring that tracks who is inside (for game modes like king of the hill) | yes | yes |

## Scenery

`{ type: 'scenery', model: 'tree', variant: 0 }` places one of the everyday objects: plants and
animals, street furniture, vehicles and buildings. All are on show in `dev/scenery.html`
(V switches between 2D and 3D, the arrow keys change the variant).

- `src/props/scenery.js`: names, footprint radius and height in meters (simulation data).
- `src/gfx/scenery/`: the look. A model is a list of simple parts (box, cylinder, ball, roof)
  in palette colors. One mesher turns it into faces; the 3D builder makes geometry from them
  and the 2D drawer projects the same faces, so both versions always match.
- `drawSceneryModel(r, model, x, y, { size })` draws a model anywhere in 2D, for example as an
  icon. `sceneryGeometry(model, variant)` gives the geometry for instancing.

To add a model: write its parts, add its size to the catalog. `tests/scenery.test.mjs` checks
that both agree.

## Code layout

- `src/props/`: the simulation side. One file per prop family, plus `index.js`
  (registry, generic `step`, collision and trigger queries for 2D circles and 3D
  capsules or spheres) and `bot.js` (bot helpers: passability, danger zones, travel
  links for path graphs).
- `src/gfx/props/`: 2D drawing, one function per prop, using the shared kit.
- `src/gfx3d/props/`: 3D builders and per-frame updates (three.js is allowed here).
- `dev/props.html`: a showcase page with every prop, animated, in 2D and 3D.

Games describe props in their map data (`{ type, x, y, ...params }`), call the
library's `step` and queries from their own `step`, include changing prop state in
`view`, and call the library's draw functions from their render.

## Adoption

| Game | Props that fit |
|---|---|
| Ricochet Tanks | teleporters, crates, explosive barrels, switches and gates, mirror walls, bumpers, conveyors, mud, pickup pedestals |
| Blaster Arena | jump pads, teleporters, explosive barrels, crates, gates with switches, moving blocks, pickup pedestals, capture zones (a future mode) |
| Marble Run | boost strips, jump pads, bumpers, spinners, moving blocks, conveyors, ice |
| Chaos Golf | already has conveyors, boost and water: move them onto the library later |
| Brawl Ring | bumpers, jump pads, explosive barrels, spinners |
| Hot Fuse | teleporters, ice, bumpers, conveyors |
| Bottomless | scenery (everything edible), explosive barrels |
| Drift Derby | boost strips (already), jump pads, ice, mud |
