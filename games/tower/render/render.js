// Junk Tower top-level renderer: the header band (left empty for the
// framework timer and feed, drawn from view.timeLeft above this scene),
// then every lane side by side.

import { alpha } from '../../../src/gfx/palette.js';
import { drawFinaleOverlay } from './finale.js';
import { HEADER_H, laneGeometry } from './layout.js';
import { drawLane } from './lane.js';

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

/**
 * Draw the whole Junk Tower round from the interpolated view.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderTower(r, view, ctx) {
  const rect = visibleRect(r);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, { fill: r.palette.night, outline: null, width: 0 });
  if (!view || !Array.isArray(view.lanes) || view.lanes.length === 0) {
    r.text('Junk Tower', rect.x + rect.w / 2, rect.y + rect.h / 2, {
      size: 72, weight: 800, align: 'center', baseline: 'middle', color: r.palette.text,
    });
    return;
  }

  r.shape.rect(rect.x, 0, rect.w, HEADER_H, { fill: r.palette.void, outline: null, width: 0 });
  r.shape.line([
    { x: rect.x, y: HEADER_H },
    { x: rect.x + rect.w, y: HEADER_H },
  ], { outline: alpha(r.palette.surface2, 0.6), width: 2 });

  const topHeight = view.lanes.reduce((top, lane) => Math.max(top, lane.h || 0), 0);

  view.lanes.forEach((lane, index) => {
    const geometry = laneGeometry(view, ctx, lane, index);
    const isLeader = topHeight > 0 && (lane.h || 0) >= topHeight - 1e-9;
    drawLane(r, view, ctx, lane, index, geometry, isLeader);
  });

  drawFinaleOverlay(r, view, ctx);
}
