# Props library

Interactive map elements with one look and one behaviour in every game
(see `docs/props.md` for the catalog and colour code). A game describes
props in its map data, steps them with the library, includes the compact
view in its snapshots, and draws them with `src/gfx/props` (2D) or
`src/gfx3d/props` (3D). It never invents its own version of a prop.

## Quick start (simulation)

```js
import { createProps, stepProps, damageProp, propsView } from '../src/props/index.js';

// In setup(ctx): plain JSON state, stored in the game state.
state.props = createProps([
  { type: 'jumpPad', x: 400, y: 700, angle: -Math.PI / 2 },
  { type: 'teleporter', id: 'ta', x: 200, y: 300, link: 'pair1' },
  { type: 'teleporter', id: 'tb', x: 1700, y: 300, link: 'pair1' },
  { type: 'crate', x: 900, y: 500, hp: 3, drop: 'health', respawn: 6 },
  { type: 'switch', x: 300, y: 800, link: 'door1', reset: 4 },
  { type: 'gate', x: 600, y: 800, angle: Math.PI / 2, link: 'door1' },
], { dimension: '2d' }); // '3d' picks meter-sized defaults

// In step(state, inputs, ctx): move your bodies first, then step props.
// Bodies are plain objects the library mutates (velocity, position):
//   2D: { id, x, y, vx, vy, r }        (r or radius both work)
//   3D: { id, pos: {x,y,z}, vel: {x,y,z}, radius }
// Flag shells/balls with `projectile: true` so they damage crates, light
// barrels and reflect off mirrors instead of merely colliding.
const events = stepProps(state.props, ctx, state.tanks);
```

`stepProps` also forwards every event to `ctx.emit`, so clients get the
usual one-shot effects. It returns the same events for tests and local
play. Options: `{ dimension: '2d'|'3d', solids, triggers, projectiles,
emit }` (all default on; dimension is inferred from bodies/props).

## Hits and explosions

```js
damageProp(props, ctx, propIdOrProp, 1, { bodyId, kind }); // shells, punches
explodeAt(props, ctx, x, y, { bodies, radius, push, z, is3d, sourceId });
```

- Crate/glass lose hp and `break` at 0, then respawn after `respawn`
  seconds (0 = never). A crate's `drop` item name rides on the break event.
- A barrel hit lights its fuse (`fuse` seconds of blinking), then explodes:
  radial push with falloff, crates/glass destroyed, nearby barrels lit
  with a stagger so chains ripple. Player damage stays with the game,
  which reads the `explode` event.
- A switch hit toggles it, same as a touch.

## Events

All events are `{type, propId, x, y, ...}`. `propSoundForEvent(event)`
(src/props) maps them to `sfx.js` names; `propEventFx(r, event)` in
`src/gfx/props` adds matching particles and returns the sound name.

| Event | When | Extra fields |
|---|---|---|
| `propHit` | crate/glass damaged, bumper/mirror/spinner contact, jump launch, fuse lit | `kind`, `bodyId`, `damage`, `hp` |
| `teleport` | a body enters a teleporter | `toPropId`, `bodyId` |
| `explode` | a barrel (or `explodeAt`) blows | `radius`, `propId` is the source barrel |
| `switch` | switch toggled or reset | `on`, `link`, `bodyId`, `reset?` |
| `plate` | pressure plate pressed/released | `on`, `link` |
| `gate` | gate target flips | `open`, `link` |
| `break` | crate/glass destroyed | `propType`, `drop` |
| `respawn` | crate/glass/barrel restored | `propType` |
| `pickupReady` | pedestal item available | `item` |
| `pedestalTaken` | emitted by `takePedestal` via ctx | `item`, `bodyId` |
| `capture` | capture holder changed | `bodyId` (null = contested/empty), `bodies` |
| `spikeHit`, `pitFall` | a body enters spikes / a pit | `bodyId` |

## Snapshots (`propsView`)

Static layout is sent once; changing state rides along compactly.

```js
// First snapshot (or the map): full objects the client can draw from.
view.propsFull = propsView(state.props, { full: true });
// Later snapshots: rows aligned by index, null = unchanged static prop.
view.props = propsView(state.props);
// Client render:
import { drawProps } from '../src/gfx/props/index.js';
drawProps(r, applyPropsView(view.propsFull, view.props), { time });
```

Row layout: `[type, x, y, z, angle, a, b, flash]` with coordinates rounded
to 1 decimal and angles/flash to 2. Meaning of `a`/`b` by type: crate and
glass `hp`/`hidden`, barrel `fusing`/`hidden`, switch `on`, plate
`active`, gate `open01`, pedestal `ready`/`spawnFrac`, capture holder id
(or `''`). Moving blocks and spinners ride on `x/y/z/angle`. Pure floor
surfaces (ice/mud/water/pit) are always `null` rows.

## Queries and bot helpers

```js
surfaceAt(props, x, y)          // {type, grip, speedMul, drag, canFire} | null
propsAtPoint(props, x, y)       // every prop containing the point
bodiesInProp(prop, bodies)      // bodies inside one prop
isPassableAt(props, x, y, { is3d, radius })
blockersAt(props, x, y, opts)   // solid props touching a circle there
dangerZones(props)              // barrels (blast radius), spikes, pits, spinners
dangerAt(props, x, y, opts)     // {level 0..1, propId, type} with falloff
travelLinks(props)              // teleporter exits as path-graph edges
teleporterExit(props, propId)   // partner teleporter prop | null
mirrorReflect(prop, vx, vy)     // perfect 2D reflection for swept shells
mirrorReflect3d(prop, vx, vz)   // same in the XZ plane for 3D shells/balls
pedestalReady(prop) / takePedestal(props, ctx, ref, { bodyId })
movingBlockPosition(prop, time) // pure function of time
spinnerAngleAt(prop, time)      // pure function of time
propBlocks(prop)                // solid right now (closed gates block)
```

In 3D, `opts.dimension` (or `{is3d: true}`) switches queries to the XZ
plane. Surface zones overlap by priority: water > mud > ice.

## Map data

`{ type, x, y, ...params }` per prop. `x/y` are the centre in 2D; in 3D
`x/z` are the centre on the ground and `y` is the base height. `angle`
points along local +x (0 = east; in 3D the direction is
`(cos angle, 0, sin angle)`). Sizes are pixels in 2D and meters in 3D.
Types and their main params (defaults in `create.js`):

| Type | Shape | Main params |
|---|---|---|
| `jumpPad` | rect | `power` (launch speed), `vy` (3D up speed) |
| `boost` | rect | `accel`, `maxSpeed` along the chevrons |
| `conveyor` | rect | `speed` belt drift |
| `teleporter` | circle | `link` pairs exits; keeps velocity; per-body cooldown |
| `crate` | rect | `hp`, `respawn`, `drop` (item name for the game) |
| `glass` | thin rect | `hp` (default 1), `respawn` |
| `barrel` | circle | `fuse`, `blastRadius`/`blast`, `push`, `hardSpeed`, `respawn` |
| `switch` | circle | `link`, `reset` (0 = never), starts `on` with `on: true` |
| `plate` | rect | `link`; active while occupied |
| `gate` | segment | `link` driver, or timer `period`/`duty`/`phase`; starts `open: true` |
| `bumper` | circle | `minExit` speed after the bounce |
| `mirror` | segment | reflects `projectile` bodies perfectly in 2D and 3D |
| `spinner` | rotating segment | `speed` rad/s (pure function of time) |
| `movingBlock` | rect | path `x2/y2/z2` or `dx/dy/dz` or `to`; `period`, `phase`, `pingpong` |
| `ice`/`mud`/`water` | rect or circle (`r`) | `grip`, `speedMul`, `drag`, `canFire` overrides |
| `pedestal` | circle | `item` name, `ready: false` to start empty, `respawn` |
| `capture` | circle | holder is the sole body inside |
| `spikes`, `pit` | rect / circle | warn via events; bots get danger levels |

Aliases accepted: `pair`/`target` for `link`, `beltSpeed`, `radius`,
`length`, and type aliases such as `jump-pad`, `pressurePlate`,
`mirrorWall`, `pickup`, `captureZone` (see `PROP_ALIASES`).

Behaviour notes worth knowing:

- Entry-edge effects (teleporter, switch toggle, spikes, pit) fire when a
  body newly arrives; standing still does not retrigger them.
- Jump pads and boost/conveyor act while a body is inside. Solids
  (crate, glass, barrel, closed gate, mirror, spinner, bumper, moving
  block) push bodies out and slide them along the surface.
- In 2D a moving block is a rideable platform: bodies inside it are
  carried by its delta and not pushed out. In 3D bodies standing on top
  are carried (including vertically); others are pushed out sideways.
- Mud and water drag bodies inside `stepProps`. Ice changes nothing by
  itself: games apply `surfaceAt(...).grip` in their own movement, and
  water's `canFire: false` is reported, not enforced.
- Moving blocks and spinners are pure functions of `ctx.time`: stepping
  to a time gives the same pose however you got there.

## Drawing

2D (`src/gfx/props/index.js`): `drawProps(r, props, {time})` draws in
layers; `drawProp(r, prop, opts)` draws one. One function per prop is
exported (`drawJumpPad`, `drawCrate`, ...). `propEventFx(r, event)` adds
particles/shake and returns the sound name.

3D (`src/gfx3d/props/index.js`): `createProps3d(props)` returns
`{object, update(props, time, dt), dispose()}`; `createProp3d(prop)`
does one prop. Every prop has both versions with the same look given
depth; the registries are exported as `PROP_DRAWERS_2D` and
`PROP_BUILDERS_3D` and parity between them is tested.

Colours come from the `props` group in `src/gfx/palette.js` plus the
existing `wood`/`ice`/`water`/`stone` tokens; every prop also carries a
pattern (chevrons, swirl, stripes, planks) so it reads without colour.

## Showcase

`dev/props.html` shows every prop animated in 2D and 3D with a drivable
test body (WASD, Space fires a test shell, V cycles 2D / side-by-side /
3D views for comparing the two versions of each prop).
