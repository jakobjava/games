// Bot helpers: what a bot needs to know about props without reading hidden
// state. Everything here works from the same plain prop state a player
// could see: positions, open gates, unbroken crates, lit fuses.
import { pointInProp, propContactPlane } from './geometry.js';
import { PROP_INFO, propExtent } from './create.js';
import { gateIsPassable } from './gates.js';

/**
 * Whether a prop currently blocks movement.
 * @param {object} prop - The prop.
 * @returns {boolean} True when solid right now (gates when closed).
 */
export function propBlocks(prop) {
  if (!prop || prop.hidden || !PROP_INFO[prop.type] || !PROP_INFO[prop.type].solid) {
    return false;
  }
  if (prop.type === 'gate') {
    return !gateIsPassable(prop);
  }
  return true;
}

/**
 * Props blocking a circle at a point (a bot's next step, a target cell).
 * @param {Array<object>} props - The props.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {object} [opts] - {is3d, radius} circle radius around the point.
 * @returns {Array<object>} The blocking props touching the circle.
 */
export function blockersAt(props, x, y, opts = {}) {
  const is3d = Boolean(opts && opts.is3d);
  const radius = (opts && opts.radius) || 0;
  const result = [];
  for (const prop of Array.isArray(props) ? props : []) {
    if (!propBlocks(prop)) {
      continue;
    }
    if (propContactPlane(prop, x, y, radius, is3d)) {
      result.push(prop);
    }
  }
  return result;
}

/**
 * Whether a bot can stand or step at a point: no blocking prop touches it.
 * @param {Array<object>} props - The props.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {object} [opts] - {is3d, radius} for the bot's body circle.
 * @returns {boolean} True when the point is passable.
 */
export function isPassableAt(props, x, y, opts = {}) {
  return blockersAt(props, x, y, opts).length === 0;
}

/**
 * Danger zones for path costs: barrels (with blast radius), spikes, pits
 * and spinners, each with a level (0 none, 1 deadly).
 * @param {Array<object>} props - The props.
 * @returns {Array<{propId: string, type: string, x: number, y: number,
 *   z: number, radius: number, level: number}>} The zones.
 */
export function dangerZones(props) {
  const zones = [];
  for (const prop of Array.isArray(props) ? props : []) {
    if (prop.hidden) {
      continue;
    }
    const info = PROP_INFO[prop.type];
    if (!info || info.danger <= 0) {
      continue;
    }
    zones.push({
      propId: prop.id,
      type: prop.type,
      x: prop.x,
      y: prop.y,
      z: prop.z || 0,
      radius: prop.type === 'barrel' ? (prop.blastRadius || propExtent(prop)) : propExtent(prop),
      level: info.danger,
    });
  }
  return zones;
}

/**
 * Danger at a point: the worst zone covering it, fading out to 1.5x the
 * zone radius. 0 means safe.
 * @param {Array<object>} props - The props.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {object} [opts] - {is3d} for the XZ plane in 3D.
 * @returns {{level: number, propId: string|null, type: string|null}} The
 *   worst danger and the prop causing it.
 */
export function dangerAt(props, x, y, opts = {}) {
  const is3d = Boolean(opts && opts.is3d);
  let best = { level: 0, propId: null, type: null };
  for (const zone of dangerZones(props)) {
    const cy = is3d ? zone.z : zone.y;
    const dist = Math.hypot(x - zone.x, y - cy);
    let level = 0;
    if (dist <= zone.radius) {
      level = zone.level;
    } else if (dist <= zone.radius * 1.5 && zone.radius > 0) {
      level = zone.level * (1 - (dist - zone.radius) / (zone.radius * 0.5));
    }
    if (level > best.level) {
      best = { level, propId: zone.propId, type: zone.type };
    }
  }
  return best;
}

/**
 * Teleporter partner groups: props sharing a link (all unlinked
 * teleporters share one group).
 * @param {Array<object>} props - The props.
 * @returns {Map<string, Array<object>>} Link key to teleporters.
 */
function teleporterGroups(props) {
  const groups = new Map();
  for (const prop of props) {
    if (prop.type !== 'teleporter') {
      continue;
    }
    const key = prop.link || '__teleporters__';
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(prop);
  }
  return groups;
}

/**
 * The teleporter a body exits at when entering the given one.
 * @param {Array<object>} props - The props.
 * @param {string} propId - Entry teleporter id.
 * @returns {?object} The exit teleporter prop, or null when unpaired.
 */
export function teleporterExit(props, propId) {
  const list = Array.isArray(props) ? props : [];
  const entry = list.find((prop) => prop.id === propId) || null;
  if (!entry || entry.type !== 'teleporter') {
    return null;
  }
  const group = teleporterGroups(list).get(entry.link || '__teleporters__') || [];
  if (group.length < 2) {
    return null;
  }
  return group[(group.indexOf(entry) + 1) % group.length];
}

/**
 * Travel links for path graphs: one entry per teleporter exit, so a bot
 * pathfinder can jump from entry to exit at the same cost as walking in.
 * @param {Array<object>} props - The props.
 * @returns {Array<{fromId: string, toId: string, from: object, to: object,
 *   type: string}>} The links.
 */
export function travelLinks(props) {
  const list = Array.isArray(props) ? props : [];
  const links = [];
  for (const [key, group] of teleporterGroups(list)) {
    void key;
    if (group.length < 2) {
      continue;
    }
    group.forEach((prop, index) => {
      const exit = group[(index + 1) % group.length];
      links.push({
        fromId: prop.id,
        toId: exit.id,
        from: { x: prop.x, y: prop.y, z: prop.z || 0 },
        to: { x: exit.x, y: exit.y, z: exit.z || 0 },
        type: 'teleporter',
      });
    });
  }
  return links;
}

/**
 * Whether a point is inside a prop shape (re-exported convenience).
 * @param {object} prop - The prop.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {object} [opts] - {is3d, pad}.
 * @returns {boolean} True when inside.
 */
export function pointInsideProp(prop, x, y, opts = {}) {
  return pointInProp(prop, x, y, Boolean(opts && opts.is3d), (opts && opts.pad) || 0);
}
