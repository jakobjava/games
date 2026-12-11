import { tracePath } from './path.js';
import { addBlock, addSlab } from './blocks.js';

// Track segments laid along the cursor's -Z run: flats, ramps, gaps and
// beams. Each advances the builder cursor and traces the spline.

/**
 * Attach the track segment methods (flat, ramp, gap, beam) to a builder.
 * @param {object} builder - The course builder.
 * @returns {void}
 */
export function attachTrackSegments(builder) {
  /**
   * Flat segment heading -Z. opts: {width, dx, lane, color, risk}.
   * @param {number} len - Segment length in meters.
   * @param {object} [opts] - Width, centre shift, path lane offset, flags.
   * @returns {object} Segment record {cx, cz, topY, startX, startZ, endX, endZ}.
   */
  builder.flat = (len, opts = {}) => {
    len *= builder.lengthScale;
    const width = opts.width || 9;
    const dx = opts.dx || 0;
    const lane = opts.lane || 0;
    const startX = builder.x;
    const startZ = builder.z;
    const endX = builder.x + dx;
    addSlab(builder, startX, endX, startZ, startZ - len, builder.y, width, { color: opts.color });
    tracePath(builder, { x: endX + lane, y: builder.y, z: startZ - len }, { risk: opts.risk });
    builder.x = endX;
    builder.z = startZ - len;
    return {
      cx: (startX + endX) / 2 + lane, cz: (startZ + builder.z) / 2, topY: builder.y,
      startX, startZ, endX, endZ: builder.z, width,
    };
  };

  /**
   * Ramp segment heading -Z. rise is signed: positive climbs toward -Z.
   * opts: {width, dx, lane, color, risk}.
   * @param {number} len - Segment length in meters.
   * @param {number} rise - Height change over the segment.
   * @param {object} [opts] - Width, centre shift, path lane offset, flags.
   * @returns {object} Segment record.
   */
  builder.ramp = (len, rise, opts = {}) => {
    len *= builder.lengthScale;
    const width = opts.width || 9;
    const dx = opts.dx || 0;
    const lane = opts.lane || 0;
    const startX = builder.x;
    const startZ = builder.z;
    const startY = builder.y;
    const endX = builder.x + dx;
    const endY = builder.y + rise;
    const minX = Math.min(startX, endX) - width / 2;
    const maxX = Math.max(startX, endX) + width / 2;
    // Wedge heights: min.y is the surface at the low edge, max.y at the
    // high edge, so the wedge meets the neighbouring surfaces exactly.
    addBlock(
      builder,
      { x: minX, y: Math.min(startY, endY), z: startZ - len },
      { x: maxX, y: Math.max(startY, endY), z: startZ },
      { color: opts.color, ramp: rise >= 0 ? 'north' : 'south' },
    );
    tracePath(builder, { x: endX + lane, y: endY, z: startZ - len }, { risk: opts.risk });
    builder.x = endX;
    builder.y = endY;
    builder.z = startZ - len;
    return {
      cx: (startX + endX) / 2 + lane, cz: (startZ + builder.z) / 2, topY: (startY + endY) / 2,
      startX, startZ, endX, endZ: builder.z, width, topStart: startY, topEnd: endY,
    };
  };

  /**
   * Gap with no blocks. The last path point before it is flagged hop.
   * opts: {drop, lane}.
   * @param {number} len - Gap length in meters.
   * @param {object} [opts] - Landing drop and path lane offset.
   * @returns {object} The recorded gap {x, z, y, len, drop}.
   */
  builder.gap = (len, opts = {}) => {
    const drop = opts.drop || 0;
    const lane = opts.lane || 0;
    const last = builder.path[builder.path.length - 1];
    if (last) last.hop = 1;
    const record = {
      x: builder.x + lane, z: builder.z, y: builder.y, len, drop,
    };
    builder.gaps.push(record);
    tracePath(builder, { x: builder.x + lane, y: builder.y - drop, z: builder.z - len });
    builder.y -= drop;
    builder.z -= len;
    return record;
  };

  /**
   * Narrow beam segment as the main route. opts: {width, dx, color}.
   * @param {number} len - Segment length in meters.
   * @param {object} [opts] - Beam width and centre shift.
   * @returns {object} Segment record.
   */
  builder.beam = (len, opts = {}) => {
    len *= builder.lengthScale;
    const width = opts.width || 1.6;
    const dx = opts.dx || 0;
    const startX = builder.x;
    const startZ = builder.z;
    addSlab(builder, startX, startX + dx, startZ, startZ - len, builder.y, width, {
      color: opts.color, thick: 0.7,
    });
    tracePath(builder, { x: startX + dx, y: builder.y, z: startZ - len }, { risk: 1 });
    builder.x = startX + dx;
    builder.z = startZ - len;
    return {
      cx: startX + dx / 2, cz: (startZ + builder.z) / 2, topY: builder.y,
      startX, startZ, endX: builder.x, endZ: builder.z, width,
    };
  };

}
