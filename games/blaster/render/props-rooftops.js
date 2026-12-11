import { palette, shade, tint } from '../../../src/gfx/palette.js';

// Rooftops theme props: railings, vent and AC dressing, water tank roofs.
// Builders receive the shared merged-geometry builder from props.js.

/**
 * Add a railing along a segment: posts, a top rail and a mid rail.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Segment endpoints and deck height.
 * @param {object} theme - The map theme.
 * @returns {void}
 */
export function addRailing(three, builder, prop, theme) {
  void three;
  const metal = shade(palette.stone, 0.35);
  const dx = prop.x2 - prop.x1;
  const dz = prop.z2 - prop.z1;
  const length = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const posts = Math.max(1, Math.round(length / 2.4));
  for (let index = 0; index <= posts; index += 1) {
    const at = index / posts;
    builder.add('box', metal, [0.14, 1, 0.14],
      [prop.x1 + dx * at, prop.y + 0.5, prop.z1 + dz * at], [0, yaw, 0]);
  }
  const midX = (prop.x1 + prop.x2) / 2;
  const midZ = (prop.z1 + prop.z2) / 2;
  builder.add('box', theme.trim, [0.14, 0.14, length], [midX, prop.y + 1, midZ], [0, yaw, 0]);
  builder.add('box', metal, [0.1, 0.1, length], [midX, prop.y + 0.55, midZ], [0, yaw, 0]);
}

/**
 * Add a rooftop vent dressing (cap, side slats, stub pipe) to a block.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height and footprint.
 * @returns {void}
 */
export function addVent(three, builder, prop) {
  void three;
  const metal = shade(palette.stone, 0.18);
  const dark = shade(palette.stone, 0.45);
  builder.add('box', metal, [prop.w + 0.3, 0.12, prop.d + 0.3],
    [prop.x, prop.y + prop.h + 0.06, prop.z]);
  for (let row = 0; row < 3; row += 1) {
    const slatY = prop.y + prop.h * (0.3 + row * 0.25);
    builder.add('box', dark, [prop.w * 0.72, 0.1, 0.07], [prop.x, slatY, prop.z + prop.d / 2 + 0.05]);
    builder.add('box', dark, [0.07, 0.1, prop.d * 0.72], [prop.x + prop.w / 2 + 0.05, slatY, prop.z]);
  }
  builder.add('cylinder', dark, [0.16, 0.4, 0.16],
    [prop.x - prop.w * 0.28, prop.y + prop.h + 0.3, prop.z - prop.d * 0.28]);
  builder.add('cylinder', metal, [0.25, 0.08, 0.25],
    [prop.x - prop.w * 0.28, prop.y + prop.h + 0.52, prop.z - prop.d * 0.28]);
}

/**
 * Add a rooftop AC unit dressing (top fan ring, blades, side grille).
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height and footprint.
 * @returns {void}
 */
export function addAcUnit(three, builder, prop) {
  void three;
  const metal = tint(palette.stone, 0.12);
  const dark = shade(palette.stone, 0.45);
  const fanR = Math.min(prop.w, prop.d) * 0.34;
  builder.add('torus', metal, [fanR, fanR, fanR],
    [prop.x, prop.y + prop.h + 0.08, prop.z], [Math.PI / 2, 0, 0]);
  builder.add('cylinder', dark, [0.2, 0.14, 0.2], [prop.x, prop.y + prop.h + 0.1, prop.z]);
  for (let blade = 0; blade < 3; blade += 1) {
    builder.add('box', dark, [fanR * 1.7, 0.05, 0.2],
      [prop.x, prop.y + prop.h + 0.09, prop.z], [0, (blade * Math.PI * 2) / 3, 0]);
  }
  builder.add('box', dark, [prop.w * 0.7, prop.h * 0.45, 0.07],
    [prop.x, prop.y + prop.h * 0.45, prop.z + prop.d / 2 + 0.05]);
}

/**
 * Add a water tank roof, body bands and ladder to a legged tank block.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre and roof base height.
 * @returns {void}
 */
export function addWaterTank(three, builder, prop) {
  void three;
  const band = shade(palette.wood, 0.35);
  const metal = shade(palette.stone, 0.3);
  builder.add('cone', metal, [2.5, 1.15, 2.5], [prop.x, prop.y + 4.07, prop.z]);
  builder.add('sphere', 'accent', [0.22, 0.22, 0.22], [prop.x, prop.y + 4.75, prop.z]);
  builder.add('box', band, [3.78, 0.18, 3.78], [prop.x, prop.y + 2.1, prop.z]);
  builder.add('box', band, [3.78, 0.18, 3.78], [prop.x, prop.y + 3.0, prop.z]);
  for (const side of [-0.35, 0.35]) {
    builder.add('box', metal, [0.09, 3.4, 0.09], [prop.x + side, prop.y + 1.8, prop.z + 1.86]);
  }
  for (let rung = 0; rung < 6; rung += 1) {
    builder.add('box', metal, [0.8, 0.08, 0.08], [prop.x, prop.y + 0.5 + rung * 0.55, prop.z + 1.86]);
  }
}
