// Placeholder renderer for Chaos Golf (012a).
//
// Plain shapes in palette colors: fairway, zones, walls, hazards, cup, tee
// and balls. The real art arrives in 012b.

import { colorFor } from '../../src/gfx/palette.js';
import { getHole } from './holes/index.js';
import {
  BALL_RADIUS, CUP_RADIUS, moverCenterAt, pointInShape, prepareHole, windmillSegmentsAt,
} from './physics.js';

const WIDTH = 1920;
const HEIGHT = 1080;

/**
 * Draw one zone shape.
 * @param {object} r - The renderer drawing kit.
 * @param {object} shape - The zone shape.
 * @param {object} opts - Shape options (fill, alpha and so on).
 * @returns {void}
 */
function drawShape(r, shape, opts) {
  if (!shape) return;
  if (shape.kind === 'rect') {
    r.shape.rect(shape.x, shape.y, shape.w, shape.h, opts);
  } else if (shape.kind === 'circle') {
    r.shape.circle(shape.x, shape.y, shape.r, opts);
  } else if (shape.kind === 'polygon') {
    r.shape.polygon(shape.points, opts);
  } else if (shape.points) {
    r.shape.polygon(shape.points, opts);
  }
}

/**
 * Bounding box of a zone shape.
 * @param {object} shape - The zone shape.
 * @returns {{minX: number, minY: number, maxX: number, maxY: number}} The box.
 */
function shapeBounds(shape) {
  if (shape.kind === 'rect') {
    return { minX: shape.x, minY: shape.y, maxX: shape.x + shape.w, maxY: shape.y + shape.h };
  }
  if (shape.kind === 'circle') {
    return { minX: shape.x - shape.r, minY: shape.y - shape.r, maxX: shape.x + shape.r, maxY: shape.y + shape.r };
  }
  const points = shape.points || [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Draw drifting arrows over a slope or conveyor zone.
 * @param {object} r - The renderer drawing kit.
 * @param {object} zone - The zone with shape and acceleration vector.
 * @param {string} color - The arrow color.
 * @returns {void}
 */
function drawArrows(r, zone, color) {
  if (!zone.shape) return;
  const bounds = shapeBounds(zone.shape);
  const angle = Math.atan2(zone.ay, zone.ax);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  for (let y = bounds.minY + 40; y < bounds.maxY; y += 85) {
    for (let x = bounds.minX + 40; x < bounds.maxX; x += 85) {
      if (!pointInShape({ x, y }, zone.shape)) continue;
      const tail = { x: x - dx * 16, y: y - dy * 16 };
      const tip = { x: x + dx * 16, y: y + dy * 16 };
      r.shape.line([tail, tip], { outline: color, width: 4 });
      const headA = { x: tip.x - dx * 10 - dy * 7, y: tip.y - dy * 10 + dx * 7 };
      const headB = { x: tip.x - dx * 10 + dy * 7, y: tip.y - dy * 10 - dx * 7 };
      r.shape.line([tip, headA], { outline: color, width: 4 });
      r.shape.line([tip, headB], { outline: color, width: 4 });
    }
  }
}

/**
 * Draw the aim line and a hint of the shot direction for one ball.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ball - The ball from the view.
 * @param {string} color - The owning player's color.
 * @param {boolean} isMine - True for the local player's ball.
 * @returns {void}
 */
function drawAim(r, ball, color, isMine) {
  if (!ball.aiming) return;
  const alpha = isMine ? 0.95 : 0.45;
  r.shape.line(
    [{ x: ball.aimX, y: ball.aimY }, { x: ball.x, y: ball.y }],
    { outline: color, width: 5, alpha },
  );
  const dx = ball.x - ball.aimX;
  const dy = ball.y - ball.aimY;
  const distance = Math.hypot(dx, dy);
  if (distance < 15) return;
  const reach = Math.min(distance, 300) * 0.8;
  const tip = {
    x: ball.x + (dx / distance) * reach,
    y: ball.y + (dy / distance) * reach,
  };
  r.shape.line([{ x: ball.x, y: ball.y }, tip], { outline: color, width: 3, alpha: alpha * 0.8 });
}

/**
 * Draw the placeholder scene for Chaos Golf.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderGolf(r, view, ctx) {
  const palette = r.palette;
  r.shape.rect(0, 0, WIDTH, HEIGHT, { fill: palette.night, outline: null, width: 0 });
  if (!view || !view.holeId) return;
  const hole = getHole(view.holeId);
  if (!hole) return;
  const prep = prepareHole(hole);
  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;

  const fairwayColor = palette[hole.fairway] || palette.grass;
  const wallColor = palette[hole.wall] || palette.stone;
  if (hole.outline) {
    r.shape.polygon(hole.outline, { fill: fairwayColor, outline: null, width: 0 });
  }

  for (const shape of prep.sands) {
    drawShape(r, shape, { fill: r.shade(palette.sand, 0.22), outline: null, width: 0 });
  }
  for (const shape of prep.ices) {
    drawShape(r, shape, { fill: palette.ice, outline: null, width: 0 });
  }
  for (const shape of prep.waters) {
    drawShape(r, shape, { fill: palette.water, outline: null, width: 0 });
  }
  for (const zone of prep.slopes) {
    drawShape(r, zone.shape, { fill: palette.accent, outline: null, width: 0, alpha: 0.18 });
  }
  for (const zone of prep.conveyors) {
    drawShape(r, zone.shape, { fill: palette.stone, outline: null, width: 0, alpha: 0.75 });
  }

  for (const segment of prep.segments) {
    r.shape.line([segment.a, segment.b], { outline: wallColor, width: 12 });
  }

  for (const zone of prep.slopes) drawArrows(r, zone, palette.ink);
  for (const zone of prep.conveyors) drawArrows(r, zone, palette.text);

  for (const bumper of prep.bumpers) {
    r.shape.circle(bumper.x, bumper.y, bumper.r, { fill: palette.accent, width: 5 });
    r.shape.circle(bumper.x, bumper.y, bumper.r * 0.45, { fill: palette.text, width: 3 });
  }

  for (const portal of prep.teleporters) {
    r.shape.circle(portal.x, portal.y, portal.r, {
      fill: palette.success, outline: palette.success, width: 4, alpha: 0.35,
    });
    r.shape.circle(portal.x, portal.y, portal.r * 0.45, {
      fill: palette.success, width: 3,
    });
  }

  for (const mover of prep.movers) {
    const center = moverCenterAt(mover, now);
    r.shape.roundRect(
      center.x - (mover.w || 44) / 2, center.y - (mover.h || 44) / 2,
      mover.w || 44, mover.h || 44, 8,
      { fill: wallColor, width: 5 },
    );
  }

  for (const windmill of prep.windmills) {
    for (const segment of windmillSegmentsAt(windmill, now)) {
      r.shape.line([segment.a, segment.b], { outline: wallColor, width: 12 });
    }
    r.shape.circle(windmill.x, windmill.y, 16, { fill: palette.accent, width: 4 });
  }

  r.shape.circle(hole.tee.x, hole.tee.y, 12, { fill: palette.text, width: 3 });
  r.shape.circle(hole.cup.x, hole.cup.y, CUP_RADIUS, { fill: palette.void, width: 4 });
  r.shape.circle(hole.cup.x, hole.cup.y, 7, { fill: palette.ink, outline: null, width: 0 });

  const players = (ctx && ctx.players) || [];
  for (const ball of view.balls || []) {
    if (ball.state === 'sunk') continue;
    const player = players.find((entry) => entry.id === ball.id);
    const color = player ? colorFor(player, ctx.mode) : palette.accent;
    if (r.shadow) r.shadow(ball.x, ball.y, BALL_RADIUS + 4);
    r.shape.circle(ball.x, ball.y, BALL_RADIUS, {
      fill: color, width: 3, alpha: ball.state === 'capped' ? 0.45 : 1,
    });
    r.shape.circle(ball.x - 4, ball.y - 4, 3.5, {
      fill: palette.text, outline: null, width: 0, alpha: 0.8,
    });
    drawAim(r, ball, color, Boolean(ctx) && ctx.myId === ball.id);
  }

  r.text(`${hole.name} - par ${hole.par}`, 32, 56, {
    size: 32, color: palette.text, align: 'left',
  });
  (view.balls || []).forEach((ball, index) => {
    const player = players.find((entry) => entry.id === ball.id);
    const name = player ? player.name : ball.id;
    r.text(`${name}: ${ball.strokes}`, 32, 150 + index * 28, {
      size: 24, color: palette.text, align: 'left', outline: { color: palette.ink },
    });
  });

  if (view.phase === 'scorecard') {
    r.shape.roundRect(510, 230, 900, 620, 16, { fill: palette.surface, outline: null, width: 0 });
    r.text('Scorecard', WIDTH / 2, 320, {
      size: 56, align: 'center', color: palette.text, font: 'display',
    });
    players.forEach((player, index) => {
      const total = view.totals ? view.totals[player.id] : view.scores?.[player.id];
      const lines = view.holeScores ? (view.holeScores[player.id] || []).join('  ') : '';
      r.text(`${player.name}: ${total}`, WIDTH / 2 - 320, 400 + index * 48, {
        size: 32, align: 'left', color: palette.text,
      });
      r.text(lines, WIDTH / 2 + 80, 400 + index * 48, {
        size: 32, align: 'left', color: palette.textMuted,
      });
    });
  }
}

/**
 * Handle effect events in the placeholder renderer.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onGolfEvent(r, event, ctx) {
  if (!r.particles || typeof r.particles.burst !== 'function' || !event || !event.data) return;
  const data = event.data;
  if (event.type === 'sink' || event.type === 'holeInOne') {
    const player = ((ctx && ctx.players) || []).find((entry) => entry.id === data.playerId);
    const color = player ? colorFor(player, ctx.mode) : r.palette.accent;
    r.particles.burst(data.x, data.y, { count: event.type === 'holeInOne' ? 28 : 18, color });
  } else if (event.type === 'splash') {
    r.particles.burst(data.x, data.y, { count: 12, color: r.palette.water });
  } else if (event.type === 'bump') {
    r.particles.burst(data.x, data.y, { count: 6, color: r.palette.accent });
  }
}
