import { palette, shade, tint } from '../../../src/gfx/palette.js';

// Frost Yard theme props: frozen fountain, snowdrifts, hedge snow caps,
// ice wall icicles, corner pines and frozen ponds. Builders receive the
// shared merged-geometry builder from props.js.

/**
 * Add frozen fountain dressing: ice disc, rim ring, spikes and icicles.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Fountain centre.
 * @returns {void}
 */
export function addFountain(three, builder, prop) {
  void three;
  const iceLight = tint(palette.ice, 0.2);
  builder.add('cylinder', tint(palette.ice, 0.1), [5.6, 0.1, 5.6], [prop.x, 1.06, prop.z]);
  builder.add('torus', tint(palette.ice, 0.3), [2.5, 2.5, 2.5], [prop.x, 2.3, prop.z], [Math.PI / 2, 0, 0]);
  for (const cx of [-5.8, 5.8]) {
    for (const cz of [-5.8, 5.8]) {
      builder.add('cone', iceLight, [0.55, 1.2, 0.55], [prop.x + cx, 1.6, prop.z + cz]);
    }
  }
  for (let index = 0; index < 8; index += 1) {
    const angle = (index * Math.PI) / 4 + Math.PI / 8;
    builder.add('cone', 'ice', [0.2, 0.65, 0.2],
      [prop.x + Math.sin(angle) * 2.35, 1.95, prop.z + Math.cos(angle) * 2.35], [Math.PI, 0, 0]);
  }
  const blobs = [[3, 2], [-3.4, -1.5], [1.5, -3.6]];
  for (const [bx, bz] of blobs) {
    builder.add('sphere', tint(palette.ice, 0.35), [1, 0.4, 1],
      [prop.x + bx, 1.15, prop.z + bz]);
  }
}

/**
 * Add snow dome mounds on top of a snowdrift block.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height and footprint.
 * @returns {void}
 */
export function addSnowdrift(three, builder, prop) {
  void three;
  const snow = tint(palette.ice, 0.45);
  builder.add('sphere', snow, [prop.w * 0.46, 0.55, prop.d * 0.46],
    [prop.x - prop.w * 0.12, prop.y + prop.h + 0.05, prop.z]);
  builder.add('sphere', snow, [prop.w * 0.34, 0.42, prop.d * 0.34],
    [prop.x + prop.w * 0.22, prop.y + prop.h + 0.04, prop.z + prop.d * 0.18]);
}

/**
 * Add a snow cap slab and patches on top of a hedge wall block.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height and footprint.
 * @returns {void}
 */
export function addHedgeCap(three, builder, prop) {
  void three;
  builder.add('box', tint(palette.ice, 0.25), [prop.w + 0.16, 0.16, prop.d + 0.16],
    [prop.x, prop.y + prop.h + 0.08, prop.z]);
  const alongZ = prop.d > prop.w;
  for (const at of [-0.28, 0.05, 0.3]) {
    const size = alongZ ? [prop.w * 0.7, 0.1, prop.d * 0.2] : [prop.w * 0.2, 0.1, prop.d * 0.7];
    const offset = alongZ ? [0, at * prop.d] : [at * prop.w, 0];
    builder.add('box', tint(palette.ice, 0.5), size,
      [prop.x + offset[0], prop.y + prop.h + 0.2, prop.z + offset[1]]);
  }
}

/**
 * Add icicles and ice shards along the top of an ice wall block.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height and footprint.
 * @returns {void}
 */
export function addIceWall(three, builder, prop) {
  void three;
  const alongZ = prop.d > prop.w;
  const length = alongZ ? prop.d : prop.w;
  const step = 1.1;
  for (let at = -length / 2 + step; at < length / 2; at += step) {
    const pos = alongZ
      ? [prop.x, prop.y + prop.h - 0.25, prop.z + at]
      : [prop.x + at, prop.y + prop.h - 0.25, prop.z];
    builder.add('cone', 'ice', [0.18, 0.5, 0.18], pos, [Math.PI, 0, 0]);
  }
  for (const at of [-0.3, 0, 0.3]) {
    const pos = alongZ
      ? [prop.x, prop.y + prop.h + 0.3, prop.z + at * length]
      : [prop.x + at * length, prop.y + prop.h + 0.3, prop.z];
    builder.add('cone', tint(palette.ice, 0.25), [0.3, 0.7, 0.3], pos, [0, 0, at * 0.4]);
  }
}

/**
 * Add a pine tree (trunk, three cone layers, snow cap) on a planter.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, planter top height and scale s.
 * @returns {void}
 */
export function addPine(three, builder, prop) {
  void three;
  const s = prop.s || 1;
  builder.add('cylinder', shade(palette.wood, 0.3), [0.24 * s, 1.3 * s, 0.24 * s],
    [prop.x, prop.y + 0.65 * s, prop.z]);
  const layers = [
    [2.0, 2.2, 1.9],
    [1.6, 1.9, 3.1],
    [1.15, 1.6, 4.2],
  ];
  for (const [radius, height, centreY] of layers) {
    builder.add('cone', shade(palette.grass, 0.45), [radius * s, height * s, radius * s],
      [prop.x, prop.y + centreY * s, prop.z]);
  }
  builder.add('cone', tint(palette.ice, 0.2), [0.7 * s, 0.8 * s, 0.7 * s],
    [prop.x, prop.y + 5.1 * s, prop.z]);
}

/**
 * Add a frozen pond dressing: layered ice discs with crack lines.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height and radius.
 * @returns {void}
 */
export function addPond(three, builder, prop) {
  void three;
  builder.add('cylinder', shade(palette.water, 0.15), [prop.r, 0.07, prop.r],
    [prop.x, prop.y + 0.04, prop.z]);
  builder.add('cylinder', tint(palette.ice, 0.1), [prop.r * 0.62, 0.09, prop.r * 0.62],
    [prop.x, prop.y + 0.06, prop.z]);
  const cracks = [[0.4, 0, 0], [1.9, 0.3, 0.2], [3.4, -0.25, 0.3]];
  for (const [yaw, ox, oz] of cracks) {
    builder.add('box', 'text', [prop.r * 0.7, 0.02, 0.05],
      [prop.x + ox, prop.y + 0.105, prop.z + oz], [0, yaw, 0]);
  }
}
