// Prop catalog: types, per-dimension defaults and createProps, which turns
// plain map data ({type, x, y, ...params}) into plain JSON prop state.
import { numOr } from './geometry.js';
import { SCENERY } from './scenery.js';

/** Every prop type in the library, in catalog order. */
export const PROP_TYPES = [
  'jumpPad', 'boost', 'conveyor', 'teleporter', 'crate', 'barrel', 'switch',
  'plate', 'gate', 'bumper', 'mirror', 'spinner', 'movingBlock', 'ice',
  'mud', 'water', 'pedestal', 'capture', 'glass', 'spikes', 'pit',
  'scenery',
];

const ALIASES = {
  'jump-pad': 'jumpPad',
  jump: 'jumpPad',
  boostStrip: 'boost',
  'boost-strip': 'boost',
  pressurePlate: 'plate',
  'pressure-plate': 'plate',
  explosiveBarrel: 'barrel',
  mirrorWall: 'mirror',
  pickup: 'pedestal',
  pickupPedestal: 'pedestal',
  captureZone: 'capture',
  'capture-zone': 'capture',
  movingPlatform: 'movingBlock',
  'moving-block': 'movingBlock',
  glassPanel: 'glass',
  spikeStrip: 'spikes',
  'spike-strip': 'spikes',
};

/**
 * Shorthand map names accepted by createProps, mapped to canonical types.
 */
export const PROP_ALIASES = ALIASES;

const CIRCLE_TYPES = new Set([
  'teleporter', 'barrel', 'bumper', 'switch', 'pedestal', 'capture', 'scenery',
]);
const SEGMENT_TYPES = new Set(['gate', 'mirror', 'spinner']);

/**
 * Surface behaviour per surface type. Games read these through surfaceAt()
 * and apply the grip in their own movement code; mud and water also drag
 * bodies inside stepProps. canFire is false in water (a game rule the
 * library only reports).
 */
export const SURFACES = {
  ice: { grip: 0.12, speedMul: 1, drag: 0, canFire: true },
  mud: { grip: 0.5, speedMul: 0.55, drag: 2.2, canFire: true },
  water: { grip: 0.35, speedMul: 0.5, drag: 1.6, canFire: false },
};

/**
 * Static facts bots and games need per type: whether the prop blocks
 * movement, and how dangerous standing in it is (0 none, 1 deadly).
 */
export const PROP_INFO = {
  jumpPad: { solid: false, danger: 0, label: 'Jump pad' },
  boost: { solid: false, danger: 0, label: 'Boost strip' },
  conveyor: { solid: false, danger: 0, label: 'Conveyor' },
  teleporter: { solid: false, danger: 0, label: 'Teleporter' },
  crate: { solid: true, danger: 0.05, label: 'Crate' },
  barrel: { solid: true, danger: 1, label: 'Explosive barrel' },
  switch: { solid: false, danger: 0, label: 'Switch' },
  plate: { solid: false, danger: 0, label: 'Pressure plate' },
  gate: { solid: true, danger: 0, label: 'Gate' },
  bumper: { solid: true, danger: 0.1, label: 'Bumper' },
  mirror: { solid: true, danger: 0, label: 'Mirror wall' },
  spinner: { solid: true, danger: 0.3, label: 'Spinner' },
  movingBlock: { solid: true, danger: 0, label: 'Moving block' },
  ice: { solid: false, danger: 0, label: 'Ice', surface: true },
  mud: { solid: false, danger: 0, label: 'Mud', surface: true },
  water: { solid: false, danger: 0.05, label: 'Water', surface: true },
  pedestal: { solid: false, danger: 0, label: 'Pickup pedestal' },
  capture: { solid: false, danger: 0, label: 'Capture zone' },
  glass: { solid: true, danger: 0.05, label: 'Glass panel' },
  spikes: { solid: false, danger: 0.85, label: 'Spike strip' },
  pit: { solid: false, danger: 1, label: 'Pit' },
  scenery: { solid: true, danger: 0, label: 'Scenery' },
};

// Library defaults per type and dimension. 2D sizes are logical pixels and
// speeds pixels per second; 3D sizes are meters and speeds meters per second.
const DEFAULTS_2D = {
  jumpPad: { w: 170, h: 100, power: 950 },
  boost: { w: 250, h: 96, accel: 1700, maxSpeed: 1050 },
  conveyor: { w: 290, h: 120, speed: 230 },
  teleporter: { r: 54, cooldown: 1 },
  crate: { w: 112, h: 112, hp: 3, respawn: 6 },
  glass: { w: 180, h: 34, hp: 1, respawn: 6 },
  barrel: { r: 46, fuse: 0.45, blastRadius: 235, push: 720, respawn: 7, hardSpeed: 560 },
  switch: { r: 40, reset: 4 },
  plate: { w: 165, h: 105 },
  gate: { w: 235, h: 42, openSpeed: 2.4 },
  bumper: { r: 56, minExit: 560 },
  mirror: { w: 250, h: 14 },
  spinner: { w: 290, h: 48, speed: 1.4 },
  movingBlock: { w: 195, h: 195, period: 4, phase: 0 },
  ice: { w: 250, h: 250 },
  mud: { w: 250, h: 250 },
  water: { w: 250, h: 250 },
  pedestal: { r: 44, item: 'health', respawn: 8 },
  capture: { r: 145 },
  spikes: { w: 250, h: 115 },
  pit: { r: 95 },
  scenery: { model: 'tree', variant: 0 },
};

const DEFAULTS_3D = {
  jumpPad: { w: 2.6, h: 0.18, d: 1.8, power: 7, vy: 10 },
  boost: { w: 3.4, h: 0.1, d: 1.7, accel: 26, maxSpeed: 13 },
  conveyor: { w: 3.8, h: 0.16, d: 1.9, speed: 3.4 },
  teleporter: { r: 1.15, cooldown: 1 },
  crate: { w: 1.35, h: 1.35, d: 1.35, hp: 3, respawn: 6 },
  glass: { w: 2.1, h: 1.5, d: 0.16, hp: 1, respawn: 6 },
  barrel: { r: 0.55, h: 1.15, fuse: 0.45, blastRadius: 4.6, push: 11, respawn: 7, hardSpeed: 11 },
  switch: { r: 0.55, reset: 4 },
  plate: { w: 2.1, h: 0.14, d: 1.5 },
  gate: { w: 2.7, h: 0.3, d: 0.3, panelH: 1.7, openSpeed: 2.4 },
  bumper: { r: 0.8, minExit: 9 },
  mirror: { w: 3, h: 0.18, panelH: 1.6 },
  spinner: { w: 3.4, h: 0.45, speed: 1.4 },
  movingBlock: { w: 2.2, h: 0.9, d: 2.2, period: 4, phase: 0 },
  ice: { w: 2.8, h: 0.06, d: 2.8 },
  mud: { w: 2.8, h: 0.08, d: 2.8 },
  water: { w: 2.8, h: 0.06, d: 2.8 },
  pedestal: { r: 0.65, item: 'health', respawn: 8 },
  capture: { r: 2.3 },
  spikes: { w: 2.8, h: 0.3, d: 1.7 },
  pit: { r: 1.4 },
  scenery: { model: 'tree', variant: 0 },
};

/**
 * Canonical prop type for a map data type name (aliases accepted).
 * @param {*} type - The type as written in map data.
 * @returns {string} The canonical type.
 */
export function normalizePropType(type) {
  const name = typeof type === 'string' ? type : '';
  return ALIASES[name] || name;
}

/**
 * Rough radius of a prop footprint, for range checks (explosions, danger).
 * @param {object} prop - The prop.
 * @returns {number} The extent in world units.
 */
export function propExtent(prop) {
  if (prop.shape === 'circle') {
    return prop.r || 0;
  }
  if (prop.shape === 'segment') {
    return (prop.w || 0) / 2;
  }
  return Math.hypot(prop.w || 0, prop.h || 0) / 2;
}

/**
 * Shape of a prop from its type and definition.
 * @param {string} type - Canonical type.
 * @param {object} def - The map definition.
 * @param {boolean} is3d - True in 3D.
 * @returns {string} 'circle', 'rect' or 'segment'.
 */
function shapeFor(type, def, is3d) {
  if (def.shape === 'circle' || def.shape === 'rect' || def.shape === 'segment') {
    return def.shape;
  }
  if (CIRCLE_TYPES.has(type)) {
    return 'circle';
  }
  if (SEGMENT_TYPES.has(type)) {
    return 'segment';
  }
  if (type === 'pit' || SURFACES[type] || type === 'spikes') {
    // Zones are circles when given a radius and no size, rects otherwise.
    const hasSize = def.w !== undefined || def.h !== undefined || def.d !== undefined;
    if (!hasSize && (def.r !== undefined || def.radius !== undefined || type === 'pit')) {
      return 'circle';
    }
  }
  void is3d;
  return 'rect';
}

/**
 * Copy plain-data fields from a definition over the defaults.
 * @param {object} target - The prop being built.
 * @param {object} def - The map definition.
 * @returns {void}
 */
function overlayDef(target, def) {
  for (const key of Object.keys(def)) {
    if (key === 'type' || key === 'id') {
      continue;
    }
    const value = def[key];
    if (value === undefined || typeof value === 'function') {
      continue;
    }
    if (value === null || typeof value === 'number' || typeof value === 'string'
      || typeof value === 'boolean') {
      target[key] = value;
    }
  }
}

/**
 * Create plain JSON prop state from map data.
 * @param {Array<object>} [defs] - Map entries: {type, x, y, ...params}.
 *   Common aliases: pair/target for link, beltSpeed for conveyor speed,
 *   blast for blastRadius, radius for r, length for w, x2/y2/z2 (or dx/dy/dz,
 *   or a `to` point) for a moving block's far end.
 * @param {object} [opts] - {dimension: '2d' (default) or '3d'} picks the
 *   default sizes and speeds.
 * @returns {Array<object>} The props, in definition order. Static layout
 *   plus dynamic state (hp, on, open01, ...) in one plain object per prop.
 */
export function createProps(defs = [], opts = {}) {
  const is3d = opts && opts.dimension === '3d';
  const table = is3d ? DEFAULTS_3D : DEFAULTS_2D;
  const list = Array.isArray(defs) ? defs : [];
  const usedIds = new Set();

  return list.map((def, index) => {
    const raw = def && typeof def === 'object' ? def : {};
    const type = normalizePropType(raw.type);
    if (!PROP_TYPES.includes(type)) {
      throw new TypeError(`createProps: unknown prop type "${raw.type}" at index ${index}`);
    }
    let id = typeof raw.id === 'string' && raw.id ? raw.id : `${type}${index}`;
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}-${suffix}`)) {
        suffix += 1;
      }
      id = `${id}-${suffix}`;
    }
    usedIds.add(id);

    const x = numOr(raw.x, 0);
    const y = numOr(raw.y, 0);
    const z = numOr(raw.z, 0);
    const to = raw.to && typeof raw.to === 'object' ? raw.to : {};
    const prop = {
      id,
      type,
      dim: is3d ? '3d' : '2d',
      shape: shapeFor(type, raw, is3d),
      x,
      y,
      z,
      angle: numOr(raw.angle ?? raw.rotation, 0),
      w: 0,
      h: 0,
      d: 0,
      r: 0,
      link: null,
      ...table[type],
    };
    overlayDef(prop, raw);
    if (type === 'scenery') {
      // The footprint follows the model: meters in 3D, 48 px per meter in 2D.
      const info = SCENERY[prop.model];
      if (!info) {
        throw new TypeError(`createProps: unknown scenery model "${prop.model}" at index ${index}`);
      }
      prop.r = numOr(raw.r, info.r * (is3d ? 1 : 48));
      prop.h = numOr(raw.h, info.h * (is3d ? 1 : 48));
    }

    // Field aliases from map data.
    const linkRaw = raw.link ?? raw.pair ?? raw.target;
    prop.link = Array.isArray(linkRaw)
      ? (linkRaw.length > 0 ? String(linkRaw[0]) : null)
      : (linkRaw === undefined || linkRaw === null ? null : String(linkRaw));
    if (raw.radius !== undefined) prop.r = numOr(raw.radius, prop.r);
    if (raw.length !== undefined) prop.w = numOr(raw.length, prop.w);
    if (raw.beltSpeed !== undefined) prop.speed = numOr(raw.beltSpeed, prop.speed);
    if (raw.blast !== undefined) prop.blastRadius = numOr(raw.blast, prop.blastRadius);
    if (raw.itemType !== undefined) prop.item = String(raw.itemType);
    if (raw.depth !== undefined) prop.d = numOr(raw.depth, prop.d);
    if (prop.d === 0 && !is3d) prop.d = prop.h;
    if (raw.shape) prop.shape = raw.shape;
    prop.x = x;
    prop.y = y;
    prop.z = z;
    prop.angle = numOr(raw.angle ?? raw.rotation, prop.angle);

    // Moving block path: start (x, y, z), far end (tx, ty, tz).
    prop.sx = x;
    prop.sy = y;
    prop.sz = z;
    prop.tx = numOr(raw.x2 ?? to.x ?? (raw.dx !== undefined ? x + numOr(raw.dx, 0) : undefined), x);
    prop.ty = numOr(raw.y2 ?? to.y ?? (raw.dy !== undefined ? y + numOr(raw.dy, 0) : undefined), y);
    prop.tz = numOr(raw.z2 ?? to.z ?? (raw.dz !== undefined ? z + numOr(raw.dz, 0) : undefined), z);
    prop.px = x;
    prop.py = y;
    prop.pz = z;
    if (type === 'movingBlock') {
      prop.period = numOr(raw.period, prop.period ?? 4);
      prop.phase = numOr(raw.phase, 0);
      prop.pingpong = raw.pingpong !== false;
    }

    if (type === 'spinner') {
      prop.baseAngle = prop.angle;
      prop.speed = numOr(raw.speed, 1.4);
    }

    const maxHp = numOr(prop.hp, type === 'crate' || type === 'glass' ? 1 : 0);
    prop.maxHp = maxHp;
    prop.hp = maxHp;
    if (typeof raw.hp === 'number') {
      prop.hp = Math.min(maxHp, raw.hp);
    }
    prop.hidden = false;
    prop.respawnAt = -1;
    prop.flash = 0;
    prop.on = Boolean(raw.on);
    prop.active = false;
    prop.open01 = raw.open ? 1 : 0;
    prop.targetOpen = Boolean(raw.open);
    prop.fusing = false;
    prop.fuseAt = -1;
    prop.ready = type === 'pedestal' ? raw.ready !== false : false;
    prop.nextAt = -1;
    prop.spawnFrac = 1;
    prop.item = type === 'pedestal' ? String(prop.item || raw.item || 'health') : (raw.item ? String(raw.item) : null);
    prop.drop = raw.drop ? String(raw.drop) : null;
    prop.holder = null;
    prop.coolFrac = 1;
    prop.inside = [];
    prop.cool = {};
    prop.resetAt = -1;
    prop.switchCoolUntil = -1;

    if (SURFACES[type]) {
      const base = SURFACES[type];
      prop.grip = numOr(raw.grip, base.grip);
      prop.speedMul = numOr(raw.speedMul, base.speedMul);
      prop.drag = numOr(raw.drag, base.drag);
      prop.canFire = raw.canFire !== undefined ? Boolean(raw.canFire) : base.canFire;
    }
    if (type === 'gate') {
      prop.period = numOr(raw.period, 0);
      prop.duty = numOr(raw.duty, 0.6);
      prop.phase = numOr(raw.phase, 0);
    }
    return prop;
  });
}
