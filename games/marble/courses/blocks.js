// Low-level collision block helpers shared by the course segment and
// feature builders. Blocks carry an optional palette colour token and,
// for wedges, a ramp direction for the renderer; createWorld keeps only
// the physics fields.

/**
 * Add one collision block.
 * @param {object} builder - The course builder.
 * @param {object} min - Minimum corner.
 * @param {object} max - Maximum corner.
 * @param {object} [opts] - {color, ramp} render/physics extras.
 * @returns {object} The stored block.
 */
export function addBlock(builder, min, max, opts = {}) {
  const block = { min, max };
  if (opts.ramp) block.ramp = opts.ramp;
  if (opts.color) block.color = opts.color;
  builder.blocks.push(block);
  return block;
}

/**
 * Add a flat-top box segment spanning a z range at a surface height.
 * @param {object} builder - The course builder.
 * @param {number} x0 - Centre x at the near (larger z) edge.
 * @param {number} x1 - Centre x at the far edge.
 * @param {number} zNear - Near edge z.
 * @param {number} zFar - Far edge z.
 * @param {number} topY - Surface height.
 * @param {number} width - Width across x (plus the centre shift).
 * @param {object} [opts] - {color, thick} extras.
 * @returns {void}
 */
export function addSlab(builder, x0, x1, zNear, zFar, topY, width, opts = {}) {
  const minX = Math.min(x0, x1) - width / 2;
  const maxX = Math.max(x0, x1) + width / 2;
  const thick = opts.thick || 1.2;
  addBlock(
    builder,
    { x: minX, y: topY - thick, z: Math.min(zNear, zFar) },
    { x: maxX, y: topY, z: Math.max(zNear, zFar) },
    opts,
  );
}

