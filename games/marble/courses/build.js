// Course builder core: the cursor state, the start platform, checkpoint
// and finish markers, and assembly of the segment and feature methods
// from segments.js and features.js. Course body files compose segments;
// everything here is plain data, cached outside the game state.

import { pushPath, tracePath } from './path.js';
import { addSlab } from './blocks.js';
import { attachTrackSegments } from './segments.js';
import { attachFeatures } from './features.js';

export { closestOnPath, pathLengths, finalizeCourse } from './path.js';

/**
 * Create a course builder with its cursor on the start platform.
 * @param {string} id - Course id.
 * @param {string} name - Display name.
 * @param {object} [opts] - {lengthScale} stretches segment lengths (gaps stay fixed).
 * @returns {object} The builder (course under construction).
 */
export function createBuilder(id, name, opts = {}) {
  const builder = {
    id,
    name,
    lengthScale: (opts && opts.lengthScale) || 1,
    blocks: [],
    path: [],
    checkpoints: [],
    gaps: [],
    spinners: [],
    bumpers: [],
    boosts: [],
    movers: [],
    shortcuts: [],
    startLine: null,
    finish: null,
    x: 0,
    y: 0,
    z: 0,
  };

  /**
   * Lay the start platform and mark the start line at z = 0.
   * @param {object} [opts] - {width, color} extras.
   * @returns {object} The builder.
   */
  builder.begin = (opts = {}) => {
    const width = opts.width || 12;
    const color = opts.color;
    builder.x = 0;
    builder.y = 0;
    builder.z = 9;
    pushPath(builder, { x: 0, y: 0, z: 9 });
    addSlab(builder, 0, 0, 9, -7, 0, width, { color, thick: 1.4 });
    tracePath(builder, { x: 0, y: 0, z: -7 });
    builder.z = -7;
    builder.startLine = { x: 0, y: 0, z: 0 };
    builder.checkpoints.push({ x: 0, y: 0, z: 0 });
    return builder;
  };

  /**
   * Record a checkpoint arch at the cursor (call before its platform).
   * @returns {object} The recorded checkpoint.
   */
  builder.checkpoint = () => {
    const point = { x: builder.x, y: builder.y, z: builder.z };
    builder.checkpoints.push(point);
    return point;
  };

  /**
   * Record the finish line at the cursor.
   * @returns {object} The recorded finish point.
   */
  builder.finishHere = () => {
    builder.finish = { x: builder.x, y: builder.y, z: builder.z };
    return builder.finish;
  };

  attachTrackSegments(builder);
  attachFeatures(builder);
  return builder;
};
