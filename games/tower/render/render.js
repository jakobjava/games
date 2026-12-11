// Junk Tower top-level renderer: the header band (left empty for the
// framework timer and feed, drawn from view.timeLeft above this scene),
// then every lane side by side.

import { alpha } from '../../../src/gfx/palette.js';
import { HEADER_H, HEIGHT, WIDTH, laneGeometry } from './layout.js';
import { drawLane } from './lane.js';

/**
 * Draw the whole Junk Tower round from the interpolated view.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderTower(r, view, ctx) {
  r.shape.rect(0, 0, WIDTH, HEIGHT, { fill: r.palette.night, outline: null, width: 0 });
  if (!view || !Array.isArray(view.lanes) || view.lanes.length === 0) {
    r.text('Junk Tower', WIDTH / 2, HEIGHT / 2, {
      size: 72, weight: 800, align: 'center', baseline: 'middle', color: r.palette.text,
    });
    return;
  }

  r.shape.rect(0, 0, WIDTH, HEADER_H, { fill: r.palette.void, outline: null, width: 0 });
  r.shape.line([
    { x: 0, y: HEADER_H },
    { x: WIDTH, y: HEADER_H },
  ], { outline: alpha(r.palette.surface2, 0.6), width: 2 });

  const topHeight = view.lanes.reduce((top, lane) => Math.max(top, lane.h || 0), 0);

  view.lanes.forEach((lane, index) => {
    const geometry = laneGeometry(view, ctx, lane, index);
    const isLeader = topHeight > 0 && (lane.h || 0) >= topHeight - 1e-9;
    drawLane(r, view, ctx, lane, index, geometry, isLeader);
  });
}
