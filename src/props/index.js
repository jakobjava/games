// The shared props library: interactive map elements with one look and one
// behaviour in every game. Simulation entry points are createProps and
// stepProps; everything else is a query or a helper. See README.md.
import {
  bodyIdOf, bodyIs3d, bodyPos, bodyRadius, pointInProp,
} from './geometry.js';
import { SURFACES } from './create.js';
import { findProp } from './damage.js';
import { makeEventEnv, emitEvent } from './events.js';

export {
  PROP_TYPES, PROP_ALIASES, PROP_INFO, SURFACES,
  createProps, normalizePropType, propExtent,
} from './create.js';
export { SCENERY, SCENERY_MODELS } from './scenery.js';
export { stepProps } from './step.js';
export { damageProp, explodeAt, findProp } from './damage.js';
export { propsView, applyPropsView } from './view.js';
export { propSoundForEvent } from './events.js';
export {
  blockersAt, dangerAt, dangerZones, isPassableAt,
  pointInsideProp, propBlocks, teleporterExit, travelLinks,
} from './bot.js';
export {
  bodyIs3d, bodyPos, bodyRadius, bodySpeed, bodyVel,
  movingBlockPosition, pointInProp, segmentEndpoints, segmentEndpoints3,
  spinnerAngleAt,
} from './geometry.js';
export { gateIsPassable } from './gates.js';

const SURFACE_PRIORITY = ['water', 'mud', 'ice'];

/**
 * Dimension inference shared by the query helpers.
 * @param {object} [opts] - {dimension} passed by the caller.
 * @param {Array<object>} props - The props.
 * @param {Array<object>} [bodies] - Bodies to peek at.
 * @returns {boolean} True in 3D.
 */
function infer3d(opts, props, bodies) {
  if (opts && opts.dimension === '3d') return true;
  if (opts && opts.dimension === '2d') return false;
  if (Array.isArray(bodies) && bodies.some((body) => bodyIs3d(body))) return true;
  return (Array.isArray(props) && props.length > 0 && props[0].dim === '3d');
}

/**
 * All props containing a point, in prop order (surfaces included).
 * @param {Array<object>} props - The props.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {object} [opts] - {dimension} ('2d' or '3d', inferred otherwise).
 * @returns {Array<object>} The props containing the point.
 */
export function propsAtPoint(props, x, y, opts = {}) {
  const list = Array.isArray(props) ? props : [];
  const is3d = infer3d(opts, list);
  return list.filter((prop) => pointInProp(prop, x, y, is3d, 0));
}

/**
 * The surface at a point (water beats mud beats ice when zones overlap),
 * for games to apply grip, speed and firing rules in their own movement.
 * @param {Array<object>} props - The props.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {object} [opts] - {dimension}.
 * @returns {?{type: string, propId: string, grip: number, speedMul: number,
 *   drag: number, canFire: boolean}} The surface, or null on plain floor.
 */
export function surfaceAt(props, x, y, opts = {}) {
  const list = Array.isArray(props) ? props : [];
  const is3d = infer3d(opts, list);
  for (const type of SURFACE_PRIORITY) {
    const prop = list.find(
      (candidate) => candidate.type === type && pointInProp(candidate, x, y, is3d, 0),
    );
    if (prop) {
      const base = SURFACES[type];
      return {
        type,
        propId: prop.id,
        grip: typeof prop.grip === 'number' ? prop.grip : base.grip,
        speedMul: typeof prop.speedMul === 'number' ? prop.speedMul : base.speedMul,
        drag: typeof prop.drag === 'number' ? prop.drag : base.drag,
        canFire: prop.canFire !== undefined ? Boolean(prop.canFire) : base.canFire,
      };
    }
  }
  return null;
}

/**
 * Bodies whose centre is inside a prop (capture-zone occupants, plate
 * pressers, teleporter riders).
 * @param {object} prop - The prop.
 * @param {Array<object>} bodies - The bodies.
 * @param {object} [opts] - {dimension, padRatio} pad as a fraction of each
 *   body's radius (default 0).
 * @returns {Array<object>} The bodies inside.
 */
export function bodiesInProp(prop, bodies, opts = {}) {
  const list = Array.isArray(bodies) ? bodies : [];
  const is3d = infer3d(opts, prop ? [prop] : [], list);
  const padRatio = (opts && opts.padRatio) || 0;
  return list.filter((body) => {
    const pos = bodyPos(body);
    const pad = bodyRadius(body, is3d ? 0.4 : 20) * padRatio;
    return is3d
      ? pointInProp(prop, pos.x, pos.z, true, pad)
      : pointInProp(prop, pos.x, pos.y, false, pad);
  });
}

/**
 * Reflect a 2D velocity off a mirror wall (perfect reflection, speed kept).
 * Games with swept projectiles (tanks shells) can use this directly.
 * @param {object} prop - A mirror prop.
 * @param {number} vx - Velocity x component.
 * @param {number} vy - Velocity y component.
 * @returns {?{x: number, y: number}} The reflected velocity, or null when
 *   the prop is not a mirror wall.
 */
export function mirrorReflect(prop, vx, vy) {
  if (!prop || prop.type !== 'mirror') {
    return null;
  }
  const nx = -Math.sin(prop.angle || 0);
  const ny = Math.cos(prop.angle || 0);
  const vn = vx * nx + vy * ny;
  return { x: vx - 2 * vn * nx, y: vy - 2 * vn * ny };
}

/**
 * Reflect a 3D horizontal velocity off a mirror wall (perfect reflection
 * in the XZ plane, speed kept), for swept shells and balls.
 * @param {object} prop - A mirror prop.
 * @param {number} vx - Velocity x component.
 * @param {number} vz - Velocity z component.
 * @returns {?{x: number, z: number}} The reflected velocity, or null when
 *   the prop is not a mirror wall.
 */
export function mirrorReflect3d(prop, vx, vz) {
  if (!prop || prop.type !== 'mirror') {
    return null;
  }
  const nx = -Math.sin(prop.angle || 0);
  const nz = Math.cos(prop.angle || 0);
  const vn = vx * nx + vz * nz;
  return { x: vx - 2 * vn * nx, z: vz - 2 * vn * nz };
}

/**
 * Whether a pedestal currently holds an item ready to take.
 * @param {object} prop - The pedestal prop.
 * @returns {boolean} True when ready.
 */
export function pedestalReady(prop) {
  return Boolean(prop && prop.type === 'pedestal' && prop.ready && !prop.hidden);
}

/**
 * Take a pedestal's item, starting its respawn timer. Call during step:
 * emits a pedestalTaken event through ctx when available. The item effect
 * (health, ammo...) is the game's business; this only returns its name.
 * @param {Array<object>} props - The props.
 * @param {object} ctx - Simulation context ({time, emit}).
 * @param {string|object} ref - Pedestal id or prop.
 * @param {object} [opts] - {bodyId} the taker.
 * @returns {?string} The item name, or null when nothing was ready.
 */
export function takePedestal(props, ctx, ref, opts = {}) {
  const prop = findProp(props, ref);
  if (!pedestalReady(prop)) {
    return null;
  }
  const item = prop.item || 'health';
  prop.ready = false;
  prop.spawnFrac = 0;
  const time = typeof (ctx && ctx.time) === 'number' ? ctx.time : 0;
  prop.nextAt = prop.respawn > 0 ? time + prop.respawn : -1;
  const env = makeEventEnv(ctx, opts);
  emitEvent(env, 'pedestalTaken', {
    propId: prop.id, item, bodyId: opts.bodyId || null, x: prop.x, y: prop.y, z: prop.z || 0,
  });
  if (opts.events) {
    opts.events.push(...env.events);
  }
  return item;
}
