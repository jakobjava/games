// Junk Tower placeholder renderer: lanes, platforms, cranes, packed
// objects and height lines drawn plainly from the view. The finished
// look (recognizable junk, scrolling lanes) comes in task 026b.

import { clamp } from '../../src/engine/math.js';
import { colorFor, playerColor } from '../../src/gfx/palette.js';
import { objectByCode, rotatedPoints } from './objects.js';

const WIDTH = 1920;
const HEIGHT = 1080;
const TOP_BAND = 96;
const PLATFORM_WIDTH = 8;

/**
 * Parse a packed object string from the view.
 * @param {string} packed - Objects as code,x10,y10[,angle100] joined by semicolons.
 * @returns {Array<object>} The parsed objects.
 */
function parseObjects(packed) {
  if (!packed) return [];
  const objects = [];
  for (const chunk of packed.split(';')) {
    if (!chunk) continue;
    const def = objectByCode(chunk.charAt(0));
    if (!def) continue;
    const parts = chunk.slice(1).split(',');
    const x = Number.parseInt(parts[0], 10) / 10;
    const y = Number.parseInt(parts[1], 10) / 10;
    const angle = parts[2] === undefined ? 0 : Number.parseInt(parts[2], 10) / 100;
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle)) {
      objects.push({ def, x, y, angle });
    }
  }
  return objects;
}

/**
 * Draw one junk object at a lane position.
 * @param {object} r - The renderer drawing kit.
 * @param {object} def - The object definition.
 * @param {number} centreX - The screen centre x.
 * @param {number} centreY - The screen centre y.
 * @param {number} angle - The rotation in radians.
 * @param {number} scale - Pixels per metre.
 * @param {number} alphaValue - The opacity from 0 to 1.
 * @returns {void}
 */
function drawObject(r, def, centreX, centreY, angle, scale, alphaValue) {
  const fill = r.palette[def.color] || r.palette.text;
  if (def.shape === 'circle') {
    r.shape.circle(centreX, centreY, def.radius * scale, {
      fill, outline: r.palette.ink, width: 4, alpha: alphaValue,
    });
    return;
  }
  const points = rotatedPoints(def, angle).map(([x, y]) => ({
    x: centreX + x * scale,
    y: centreY - y * scale,
  }));
  r.shape.polygon(points, { fill, outline: r.palette.ink, width: 4, alpha: alphaValue });
}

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
  const count = view.lanes.length;
  const laneWidth = WIDTH / count;
  const scale = clamp((laneWidth * 0.8) / PLATFORM_WIDTH, 16, 85);
  const visibleMetres = (HEIGHT - TOP_BAND) / scale;

  view.lanes.forEach((lane, index) => {
    const laneX = index * laneWidth;
    const centreX = laneX + laneWidth / 2;
    const isLocal = ctx && ctx.myId === lane.id;
    const viewBottom = Math.max(0, lane.top - visibleMetres * 0.62);
    const groundY = HEIGHT - 28 - viewBottom * scale;
    const toScreenX = (x) => centreX + x * scale;
    const toScreenY = (y) => groundY - y * scale;
    const accent = isLocal ? r.palette.accent : r.palette.ink;

    r.shape.rect(laneX, TOP_BAND, laneWidth, HEIGHT - TOP_BAND, {
      fill: index % 2 ? r.palette.surface : r.palette.night, outline: null, width: 0,
    });
    r.shape.rect(laneX + 2, TOP_BAND + 2, laneWidth - 4, HEIGHT - TOP_BAND - 4, {
      fill: null, outline: accent, width: isLocal ? 5 : 2, alpha: isLocal ? 1 : 0.35,
    });
    const lanePlayer = ctx && Array.isArray(ctx.players)
      ? ctx.players.find((player) => player.id === lane.id)
      : null;
    r.shape.rect(laneX, TOP_BAND, laneWidth, 12, {
      fill: lanePlayer ? colorFor(lanePlayer, ctx.mode) : playerColor(index),
      outline: null,
      width: 0,
    });

    const platformWidth = PLATFORM_WIDTH * scale;
    r.shadow(centreX, groundY + 16, platformWidth / 2);
    r.shape.rect(centreX - platformWidth / 2, groundY, platformWidth, 18, {
      fill: r.palette.stone, outline: r.palette.ink, width: 3,
    });

    for (const entry of parseObjects(lane.objs)) {
      drawObject(r, entry.def, toScreenX(entry.x), toScreenY(entry.y), entry.angle, scale, 1);
    }

    if (lane.h > 0) {
      const lineY = toScreenY(lane.h);
      r.ctx.save();
      r.ctx.setLineDash([14, 10]);
      r.shape.line([
        { x: laneX + 8, y: lineY },
        { x: laneX + laneWidth - 8, y: lineY },
      ], { outline: r.palette.accent, width: 4 });
      r.ctx.restore();
    }

    const craneX = toScreenX(lane.cx);
    const craneY = toScreenY(lane.cy);
    r.shape.line([
      { x: craneX, y: TOP_BAND + 12 },
      { x: craneX, y: craneY },
    ], { outline: r.palette.textMuted, width: 4 });
    r.shape.roundRect(craneX - 42, Math.max(TOP_BAND + 12, craneY - 46), 84, 26, 8, {
      fill: accent, outline: r.palette.ink, width: 3,
    });
    if (lane.held) {
      const heldDef = objectByCode(lane.held.charAt(0));
      const steps = Number.parseInt(lane.held.slice(1), 10) || 0;
      if (heldDef) {
        drawObject(r, heldDef, craneX, craneY, (steps * Math.PI) / 4, scale, 1);
      }
    }

    const titleSize = clamp(laneWidth * 0.13, 20, 42);
    r.text(`${lane.h.toFixed(1)} m`, centreX, TOP_BAND + 42, {
      size: titleSize, weight: 800, align: 'center', baseline: 'middle', color: r.palette.text,
    });
    if (lane.next) {
      const nextDef = objectByCode(lane.next.charAt(0));
      if (nextDef) {
        const previewX = laneX + laneWidth - 44;
        const previewY = TOP_BAND + 96;
        r.text('Next', previewX, previewY - 34, {
          size: 20, weight: 700, align: 'center', baseline: 'middle', color: r.palette.textMuted,
        });
        drawObject(r, nextDef, previewX, previewY, 0, scale * 0.42, 0.9);
      }
    }
    if (lane.n > 20) {
      r.text(`+${lane.n - 20} more`, centreX, HEIGHT - 52, {
        size: 20, weight: 700, align: 'center', baseline: 'middle', color: r.palette.textMuted,
      });
    }
    if (!lane.held && view.phase === 'build') {
      r.text('Ready...', centreX, TOP_BAND + 96, {
        size: 22, weight: 700, align: 'center', baseline: 'middle', color: r.palette.textMuted,
      });
    }
  });
}

/**
 * React to effect events. Placeholder: effects arrive with the finished
 * renderer in task 026b, so events are quietly ignored here.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onTowerEvent(r, event, ctx) {
  void r;
  void event;
  void ctx;
}
