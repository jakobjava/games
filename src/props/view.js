// Snapshots. Static props are sent once (the full view, usually in the map
// or the first snapshot); after that only the compact rows change. Compact
// rows align with the props array by index, and null means "unchanged
// static prop, use the full view". Row layout: [type, x, y, z, angle, a, b,
// c] with coordinates rounded to 1 decimal and angles to 2, per the budget
// rules. a/b/c are type-specific (see rowFor); c is the hit flash (0..1).
import { round1, round2, wrapAngle } from '../engine/math.js';

const STATIC_TYPES = new Set(['ice', 'mud', 'water', 'pit', 'scenery']);

/**
 * One full-view prop: everything a client needs to draw it, rounded.
 * @param {object} prop - The live prop.
 * @returns {object} The snapshot prop.
 */
function fullProp(prop) {
  return {
    id: prop.id,
    type: prop.type,
    dim: prop.dim,
    shape: prop.shape,
    x: round1(prop.x),
    y: round1(prop.y),
    z: round1(prop.z || 0),
    angle: round2(wrapAngle(prop.angle || 0)),
    w: round1(prop.w || 0),
    h: round1(prop.h || 0),
    d: round1(prop.d || 0),
    r: round1(prop.r || 0),
    link: prop.link || null,
    hp: prop.hp || 0,
    maxHp: prop.maxHp || 0,
    hidden: Boolean(prop.hidden),
    flash: round2(prop.flash || 0),
    on: Boolean(prop.on),
    active: Boolean(prop.active),
    open01: round2(prop.open01 || 0),
    targetOpen: Boolean(prop.targetOpen),
    fusing: Boolean(prop.fusing),
    ready: Boolean(prop.ready),
    item: prop.item || null,
    holder: prop.holder || null,
    coolFrac: round2(prop.coolFrac ?? 1),
    spawnFrac: round2(prop.spawnFrac ?? 1),
    drop: prop.drop || null,
    ...(prop.type === 'scenery' ? { model: prop.model, variant: prop.variant || 0 } : {}),
    sx: round1(prop.sx ?? prop.x),
    sy: round1(prop.sy ?? prop.y),
    sz: round1(prop.sz ?? prop.z ?? 0),
    tx: round1(prop.tx ?? prop.x),
    ty: round1(prop.ty ?? prop.y),
    tz: round1(prop.tz ?? prop.z ?? 0),
    panelH: round1(prop.panelH || 0),
    period: prop.period || 0,
    phase: prop.phase || 0,
    pingpong: prop.pingpong !== false,
    grip: prop.grip,
    speedMul: prop.speedMul,
    drag: prop.drag,
    canFire: prop.canFire,
  };
}

/**
 * Build full and compact snapshot views of the props.
 * @param {Array<object>} props - The live props.
 * @param {object} [opts] - {full: true} for full objects instead of rows.
 * @returns {Array} Full objects, or compact rows aligned by index (null for
 *   static surface props that never change).
 */
export function propsView(props, opts = {}) {
  const list = Array.isArray(props) ? props : [];
  if (opts && opts.full) {
    return list.map((prop) => fullProp(prop));
  }
  return list.map((prop) => {
    if (STATIC_TYPES.has(prop.type)) {
      return null;
    }
    let a = 0;
    let b = 0;
    if (prop.type === 'crate' || prop.type === 'glass') {
      a = prop.hp || 0;
      b = prop.hidden ? 1 : 0;
    } else if (prop.type === 'barrel') {
      a = prop.fusing ? 1 : 0;
      b = prop.hidden ? 1 : 0;
    } else if (prop.type === 'switch') {
      a = prop.on ? 1 : 0;
    } else if (prop.type === 'plate') {
      a = prop.active ? 1 : 0;
    } else if (prop.type === 'gate') {
      a = round2(prop.open01 || 0);
    } else if (prop.type === 'pedestal') {
      a = prop.ready ? 1 : 0;
      b = round2(prop.spawnFrac ?? 1);
    } else if (prop.type === 'capture') {
      a = prop.holder || '';
    } else if (prop.type === 'teleporter') {
      a = round2(prop.coolFrac ?? 1);
    }
    return [
      prop.type,
      round1(prop.x),
      round1(prop.y),
      round1(prop.z || 0),
      round2(wrapAngle(prop.angle || 0)),
      a,
      b,
      round2(prop.flash || 0),
    ];
  });
}

/**
 * Merge a full view with compact rows back into draw-ready props. The full
 * view is sent once; rows then update positions and dynamic state.
 * @param {Array<object>} full - Props from propsView(props, {full: true}).
 * @param {Array} compact - Rows from propsView(props).
 * @returns {Array<object>} New plain props for the draw functions.
 */
export function applyPropsView(full, compact) {
  const base = Array.isArray(full) ? JSON.parse(JSON.stringify(full)) : [];
  const rows = Array.isArray(compact) ? compact : [];
  base.forEach((prop, index) => {
    const row = rows[index];
    if (!row) {
      return;
    }
    const [, x, y, z, angle, a, b, c] = row;
    prop.x = x;
    prop.y = y;
    prop.z = z;
    prop.angle = angle;
    prop.flash = c;
    if (prop.type === 'crate' || prop.type === 'glass') {
      prop.hp = a;
      prop.hidden = b === 1;
    } else if (prop.type === 'barrel') {
      prop.fusing = a === 1;
      prop.hidden = b === 1;
    } else if (prop.type === 'switch') {
      prop.on = a === 1;
    } else if (prop.type === 'plate') {
      prop.active = a === 1;
    } else if (prop.type === 'gate') {
      prop.open01 = a;
      prop.targetOpen = a >= 0.8;
    } else if (prop.type === 'pedestal') {
      prop.ready = a === 1;
      prop.spawnFrac = b;
    } else if (prop.type === 'capture') {
      prop.holder = a ? a : null;
    } else if (prop.type === 'teleporter') {
      prop.coolFrac = a;
    }
  });
  return base;
}
