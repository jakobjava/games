import { damageProp } from '../../src/props/index.js';

// Shot-versus-prop geometry for blaster combat: which library prop a
// hitscan ray touches first, and applying that hit through the library.

/**
 * Ray-sphere intersection distance along a unit direction.
 * @param {object} origin - Ray origin.
 * @param {object} dir - Unit ray direction.
 * @param {object} centre - Sphere centre.
 * @param {number} radius - Sphere radius.
 * @returns {?number} The entry distance, or null.
 */
function raySphere(origin, dir, centre, radius) {
  const ox = origin.x - centre.x;
  const oy = origin.y - centre.y;
  const oz = origin.z - centre.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const near = -b - root;
  if (near >= 0) return near;
  const far = -b + root;
  return far >= 0 ? far : null;
}

/**
 * Ray-box distance in a prop's local frame (u along its angle in the
 * XZ plane, v across, y up between the given bounds).
 * @param {object} origin - Ray origin.
 * @param {object} dir - Unit ray direction.
 * @param {object} prop - The prop centre and angle.
 * @param {number} halfU - Half size along the prop angle.
 * @param {number} halfV - Half size across.
 * @param {number} y0 - Box bottom.
 * @param {number} y1 - Box top.
 * @returns {?number} The entry distance, or null.
 */
function rayLocalBox(origin, dir, prop, halfU, halfV, y0, y1) {
  const angle = prop.angle || 0;
  const ux = Math.cos(angle);
  const uz = Math.sin(angle);
  const ox = origin.x - prop.x;
  const oz = origin.z - (prop.z || 0);
  const axes = [
    [ox * ux + oz * uz, dir.x * ux + dir.z * uz, -halfU, halfU],
    [ox * -uz + oz * ux, dir.x * -uz + dir.z * ux, -halfV, halfV],
    [origin.y - (y0 + y1) / 2, dir.y, -(y1 - y0) / 2, (y1 - y0) / 2],
  ];
  let entry = 0;
  let exit = Infinity;
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
    } else {
      let t0 = (lo - o) / d;
      let t1 = (hi - o) / d;
      if (t0 > t1) {
        const swap = t0;
        t0 = t1;
        t1 = swap;
      }
      entry = Math.max(entry, t0);
      exit = Math.min(exit, t1);
      if (entry > exit) return null;
    }
  }
  return entry >= 0 ? entry : exit;
}

/**
 * Nearest prop a shot ray touches: barrels and switches as spheres,
 * crates, moving platforms and closed gates as boxes.
 * @param {Array<object>} props - The live props.
 * @param {object} origin - Ray origin (the shooter's eye).
 * @param {object} dir - Unit ray direction.
 * @param {number} [maxDist] - Furthest distance considered.
 * @returns {?{prop: object, dist: number, point: object}} The hit.
 */
export function raycastProps(props, origin, dir, maxDist = 160) {
  let best = null;
  for (const prop of props || []) {
    if (!prop || prop.hidden) continue;
    let dist = null;
    if (prop.type === 'barrel') {
      dist = raySphere(origin, dir, {
        x: prop.x, y: prop.y + (prop.h || 1.15) / 2, z: prop.z || 0,
      }, (prop.r || 0.55) + 0.08);
    } else if (prop.type === 'switch') {
      dist = raySphere(origin, dir, {
        x: prop.x, y: prop.y + 0.28, z: prop.z || 0,
      }, 0.62);
    } else if (prop.type === 'crate' || prop.type === 'movingBlock') {
      dist = rayLocalBox(origin, dir, prop,
        (prop.w || 1.35) / 2, (prop.d || prop.w || 1.35) / 2,
        prop.y, prop.y + (prop.h || 1.35));
    } else if (prop.type === 'gate') {
      const open01 = prop.open01 || 0;
      if (open01 < 0.8) {
        const panelH = (prop.panelH || 1.7) * (1 - open01 * 0.92);
        dist = rayLocalBox(origin, dir, prop,
          (prop.w || 2.7) / 2, 0.24, prop.y, prop.y + Math.max(0.1, panelH));
      }
    }
    if (dist === null || dist < 0 || dist > maxDist) continue;
    if (!best || dist < best.dist) {
      best = {
        prop,
        dist,
        point: {
          x: origin.x + dir.x * dist,
          y: origin.y + dir.y * dist,
          z: origin.z + dir.z * dist,
        },
      };
    }
  }
  return best;
}

/**
 * Apply one shot's hit to a prop through the library, tracking who lit
 * a barrel so the explosion can credit them.
 * @param {object} state - The game state.
 * @param {object} shooter - The player who fired.
 * @param {object} prop - The prop that was hit.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function damageShotProp(state, shooter, prop, ctx) {
  if (!prop) return;
  if (!state.propAttackers) state.propAttackers = {};
  damageProp(state.props, ctx, prop, 1, { bodyId: shooter.id, kind: 'shot' });
  if (prop.type === 'barrel' && prop.fusing && !state.propAttackers[prop.id]) {
    state.propAttackers[prop.id] = shooter.id;
  }
}
