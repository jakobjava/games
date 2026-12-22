// 2D drawing for props: one function per prop, drawn in layers (floors and
// surfaces first, then triggers, then walls and objects on top) so bodies
// and halos layer sensibly. Games call drawProps from their render.
import { palette, shade, tint } from '../palette.js';
import { propSoundForEvent } from '../../props/events.js';
import { drawIce, drawMud, drawPit, drawSpikes, drawWater } from './surfaces.js';
import { drawBoost, drawConveyor, drawJumpPad, drawMovingBlock, drawSpinner } from './movement.js';
import { drawBumper, drawMirror } from './bounce.js';
import { drawTeleporter } from './travel.js';
import { drawBarrel, drawCrate, drawGlass } from './objects.js';
import { drawCapture, drawGate, drawPedestal, drawPlate, drawSwitch } from './control.js';
import { drawScenery } from '../scenery/index.js';

export { drawScenery, drawSceneryModel, sceneryVariants } from '../scenery/index.js';
export { drawIce, drawMud, drawWater, drawSpikes, drawPit } from './surfaces.js';
export { drawJumpPad, drawBoost, drawConveyor, drawSpinner, drawMovingBlock } from './movement.js';
export { drawBumper, drawMirror } from './bounce.js';
export { drawTeleporter } from './travel.js';
export { drawCrate, drawGlass, drawBarrel } from './objects.js';
export { drawSwitch, drawPlate, drawGate, drawCapture, drawPedestal } from './control.js';

const DRAWERS = {
  ice: drawIce,
  mud: drawMud,
  water: drawWater,
  spikes: drawSpikes,
  pit: drawPit,
  boost: drawBoost,
  conveyor: drawConveyor,
  plate: drawPlate,
  capture: drawCapture,
  jumpPad: drawJumpPad,
  pedestal: drawPedestal,
  teleporter: drawTeleporter,
  mirror: drawMirror,
  gate: drawGate,
  bumper: drawBumper,
  spinner: drawSpinner,
  movingBlock: drawMovingBlock,
  crate: drawCrate,
  glass: drawGlass,
  barrel: drawBarrel,
  switch: drawSwitch,
  scenery: drawScenery,
};

/**
 * The 2D drawer registry: prop type to draw function. Mirrored by the 3D
 * builder registry in src/gfx3d/props (parity is tested).
 */
export const PROP_DRAWERS_2D = DRAWERS;

// Draw order: floors, floor triggers, rings, walls, objects.
const LAYERS = [
  'ice', 'mud', 'water', 'pit', 'spikes',
  'boost', 'conveyor', 'plate', 'capture',
  'jumpPad', 'pedestal', 'teleporter',
  'mirror', 'gate',
  'bumper', 'spinner', 'movingBlock',
  'crate', 'glass', 'barrel', 'switch', 'scenery',
];
const LAYER_OF = new Map(LAYERS.map((type, index) => [type, index]));

/**
 * Draw one prop (2D). Broken crates, glass and barrels draw nothing.
 * @param {object} r - The renderer kit from src/gfx/renderer.js.
 * @param {object} prop - The prop (live state, full view, or merged view).
 * @param {object} [opts] - {time} animation time in seconds.
 * @returns {void}
 */
export function drawProp(r, prop, opts = {}) {
  if (!r || !prop) {
    return;
  }
  const draw = DRAWERS[prop.type];
  if (draw) {
    draw(r, prop, opts);
  }
}

/**
 * Draw every prop in layer order.
 * @param {object} r - The renderer kit.
 * @param {Array<object>} props - The props to draw.
 * @param {object} [opts] - {time} animation time in seconds.
 * @returns {void}
 */
export function drawProps(r, props, opts = {}) {
  if (!r || !Array.isArray(props)) {
    return;
  }
  const sorted = props.slice().sort(
    (a, b) => (LAYER_OF.get(a.type) ?? 99) - (LAYER_OF.get(b.type) ?? 99),
  );
  for (const prop of sorted) {
    drawProp(r, prop, opts);
  }
}

/**
 * Particle bursts and a light shake for a prop event. Returns the sfx
 * sound name for it (or null); games play it through sfx themselves.
 * @param {object} r - The renderer kit (particles, camera).
 * @param {object} event - A prop event ({type, x, y, kind, ...}).
 * @returns {?string} The sound name to play, or null.
 */
export function propEventFx(r, event) {
  const sound = propSoundForEvent(event);
  if (!r || !event || typeof event.x !== 'number' || typeof event.y !== 'number') {
    return sound;
  }
  const particles = r.particles;
  const burst = particles && typeof particles.burst === 'function'
    ? (opts) => particles.burst(event.x, event.y, opts)
    : null;
  if (!burst) {
    return sound;
  }
  switch (event.type) {
    case 'explode':
      burst({ count: 26, colors: [palette.props.danger, palette.lava, palette.accent, palette.text], speed: [260, 640], size: [4, 10], life: [0.3, 0.6] });
      if (r.camera && typeof r.camera.shake === 'function') {
        r.camera.shake(7);
      }
      break;
    case 'break':
      burst({ count: 18, colors: [palette.wood, shade(palette.wood, 0.3), tint(palette.wood, 0.3)], shape: 'square', speed: [180, 420], life: [0.3, 0.55] });
      break;
    case 'teleport':
      burst({ count: 16, colors: [palette.props.travel, tint(palette.props.travel, 0.4), palette.text], shape: 'star', speed: [120, 320], life: [0.3, 0.55] });
      break;
    case 'switch':
    case 'plate':
      burst({ count: 7, colors: [palette.props.control, palette.accent], speed: [90, 220], size: [3, 6], life: [0.25, 0.45] });
      break;
    case 'pickupReady':
    case 'pedestalTaken':
      burst({ count: 12, colors: [palette.props.reward, palette.success, palette.text], shape: 'star', speed: [100, 260], life: [0.3, 0.5] });
      break;
    case 'propHit':
      if (event.kind === 'jump') {
        burst({ count: 10, colors: [palette.props.movement, tint(palette.props.movement, 0.4)], speed: [120, 300], life: [0.25, 0.45] });
      } else if (event.kind === 'bumper') {
        burst({ count: 8, colors: [palette.props.bounce, palette.text], shape: 'spark', speed: [160, 340], life: [0.2, 0.35] });
      } else if (event.kind === 'fuse' || event.kind === 'chain') {
        burst({ count: 8, colors: [palette.accent, palette.text], shape: 'spark', speed: [80, 200], life: [0.2, 0.35] });
      }
      break;
    default:
      break;
  }
  return sound;
}
