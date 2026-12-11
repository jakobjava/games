// Occupancy and gates: pressure plates and capture zones read body
// positions, gates follow their drivers (linked switch/plate, or a timer)
// and animate open. Runs inside stepProps before body interactions.
import { bodyIdOf } from './geometry.js';
import { bodyInside } from './bodykit.js';
import { emitEvent } from './events.js';

/**
 * Whether a gate is open enough to pass through.
 * @param {object} prop - The gate prop.
 * @returns {boolean} True when open01 >= 0.8.
 */
export function gateIsPassable(prop) {
  return (prop.open01 || 0) >= 0.8;
}

/**
 * Update plate activity and capture holders from body positions, emitting
 * plate/capture events when they change.
 * @param {Array<object>} props - The props.
 * @param {Array<object>} bodies - The bodies.
 * @param {object} env - The event environment.
 * @param {boolean} is3d - True in 3D.
 * @returns {void}
 */
export function updateOccupancy(props, bodies, env, is3d) {
  for (const prop of props) {
    if (prop.type !== 'plate' && prop.type !== 'capture') {
      continue;
    }
    const insideIds = [];
    bodies.forEach((body, index) => {
      if (bodyInside(prop, body, is3d, 0)) {
        insideIds.push(bodyIdOf(body, index));
      }
    });
    if (prop.type === 'plate') {
      const active = insideIds.length > 0;
      if (active !== prop.active) {
        prop.active = active;
        prop.flash = active ? 1 : prop.flash;
        emitEvent(env, 'plate', {
          propId: prop.id,
          link: prop.link || null,
          on: active,
          x: prop.x,
          y: prop.y,
        });
      }
      prop.inside = insideIds;
    } else {
      const holder = insideIds.length === 1 ? insideIds[0] : null;
      if (holder !== prop.holder) {
        prop.holder = holder;
        emitEvent(env, 'capture', {
          propId: prop.id,
          bodyId: holder,
          bodies: insideIds.slice(),
          x: prop.x,
          y: prop.y,
        });
      }
      prop.inside = insideIds;
    }
  }
}

/**
 * Recompute every gate's target from its drivers: any linked switch that
 * is on or plate that is active opens it; with no driver, a timer gate
 * (period/duty) follows the clock and other gates keep their target.
 * Emits a gate event when a target flips.
 * @param {Array<object>} props - The props.
 * @param {object} env - The event environment.
 * @param {number} time - Current time in seconds.
 * @returns {void}
 */
export function updateGateTargets(props, env, time) {
  const drivers = new Map();
  for (const prop of props) {
    if (!prop.link) {
      continue;
    }
    const isDriverOn = (prop.type === 'switch' && prop.on)
      || (prop.type === 'plate' && prop.active);
    const isDriverType = prop.type === 'switch' || prop.type === 'plate';
    if (!isDriverType) {
      continue;
    }
    const entry = drivers.get(prop.link) || { has: false, anyOn: false };
    entry.has = true;
    entry.anyOn = entry.anyOn || isDriverOn;
    drivers.set(prop.link, entry);
  }
  for (const prop of props) {
    if (prop.type !== 'gate') {
      continue;
    }
    let target = prop.targetOpen;
    const linked = prop.link ? drivers.get(prop.link) : undefined;
    if (linked && linked.has) {
      target = linked.anyOn;
    } else if (prop.period > 0) {
      const cycle = (((time + (prop.phase || 0)) % prop.period) + prop.period) % prop.period;
      target = cycle < (prop.duty || 0.6) * prop.period;
    }
    if (target !== prop.targetOpen) {
      prop.targetOpen = target;
      emitEvent(env, 'gate', {
        propId: prop.id,
        link: prop.link || null,
        open: target,
        x: prop.x,
        y: prop.y,
      });
    }
  }
}
