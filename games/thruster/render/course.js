// The course in world space: soft force-field bands, chunky tunnel and
// gate walls, faceted asteroids, shared-library props (boost strips,
// wormhole teleporters, drifting blocks), gravity wells and shield
// bubbles. Drawn translated by the simulation camera.

import { alpha, palette, shade, tint } from '../../../src/gfx/palette.js';
import { drawProp } from '../../../src/gfx/props/index.js';

const WORLD_H = 1080;
const FIELD_H = 46;

/**
 * Deterministic 0..1 hash of a point, stable for a given rock row.
 * @param {number} x - Value a.
 * @param {number} y - Value b.
 * @param {number} salt - Extra seed.
 * @returns {number} A fraction in [0, 1).
 */
function hash01(x, y, salt) {
  const value = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * Draw the soft force-field bands at the top and bottom edges, with a
 * row of small inward chevrons scrolling with the world.
 * @param {object} r - The renderer drawing kit.
 * @param {number} camX - The camera left edge in world x.
 * @returns {void}
 */
function drawForceFields(r, camX) {
  const from = camX - 60;
  const to = camX + 2040;
  r.shape.rect(from, 0, to - from, FIELD_H, {
    fill: alpha(palette.props.bounce, 0.13), outline: null, width: 0,
  });
  r.shape.rect(from, WORLD_H - FIELD_H, to - from, FIELD_H, {
    fill: alpha(palette.props.bounce, 0.13), outline: null, width: 0,
  });
  const step = 84;
  const startX = camX - (camX % step);
  for (let x = startX; x < to; x += step) {
    r.shape.polygon([
      { x: x - 11, y: FIELD_H + 4 }, { x: x + 11, y: FIELD_H + 4 }, { x, y: FIELD_H + 20 },
    ], { fill: alpha(palette.props.bounce, 0.5), outline: null, width: 0 });
    r.shape.polygon([
      { x: x - 11, y: WORLD_H - FIELD_H - 4 },
      { x: x + 11, y: WORLD_H - FIELD_H - 4 },
      { x, y: WORLD_H - FIELD_H - 20 },
    ], { fill: alpha(palette.props.bounce, 0.5), outline: null, width: 0 });
  }
}

/**
 * Draw one wall chunk with a highlighted gap-facing edge and bolts.
 * @param {object} r - The renderer drawing kit.
 * @param {Array} row - Wall row [x, y, w, h, kind].
 * @returns {void}
 */
function drawWall(r, row) {
  const [x, y, w, h, kind] = row;
  const left = x - w / 2;
  const top = y - h / 2;
  const fill = kind === 1 ? shade(palette.stone, 0.08) : palette.stone;
  r.shape.rect(left, top, w, h, { fill, outline: palette.ink, width: 4 });
  // Soft top highlight keeps the chunk reading as solid, not flat.
  r.shape.rect(left + 5, top + 5, w - 10, 7, {
    fill: alpha(tint(palette.stone, 0.3), 0.5), outline: null, width: 0,
  });
  // Panel seams break up the big slabs so tunnels read as built walls.
  const seamColor = alpha(shade(palette.stone, 0.22), 0.55);
  for (let seamY = top + 96; seamY < top + h - 40; seamY += 104) {
    r.shape.line([
      { x: left + 8, y: seamY }, { x: left + w - 8, y: seamY },
    ], { fill: null, outline: seamColor, width: 3 });
  }
  if (w > 220) {
    r.shape.line([
      { x: left + w / 2, y: top + 8 }, { x: left + w / 2, y: top + h - 8 },
    ], { fill: null, outline: seamColor, width: 3 });
  }
  // The edge facing the flyable gap gets a pale line; gates also get
  // accent studs so the gap reads at speed.
  const gapIsBelow = y < WORLD_H / 2;
  const edgeY = gapIsBelow ? top + h - 6 : top + 6;
  r.shape.line([
    { x: left + 5, y: edgeY }, { x: left + w - 5, y: edgeY },
  ], { fill: null, outline: alpha(tint(palette.stone, 0.4), 0.9), width: 5 });
  if (kind === 1) {
    const studs = Math.max(1, Math.floor(w / 46));
    for (let index = 0; index < studs; index += 1) {
      const studX = left + (w * (index + 0.5)) / studs;
      r.shape.circle(studX, edgeY + (gapIsBelow ? -13 : 13), 5, {
        fill: palette.accent, outline: palette.ink, width: 2,
      });
    }
  }
  if (w > 90 && h > 90) {
    for (const [boltX, boltY] of [
      [left + 17, top + 17], [left + w - 17, top + 17],
      [left + 17, top + h - 17], [left + w - 17, top + h - 17],
    ]) {
      r.shape.circle(boltX, boltY, 4.5, {
        fill: shade(palette.stone, 0.32), outline: null, width: 0,
      });
    }
  }
}

/**
 * Draw one faceted asteroid with craters, rotated by its snapshot angle.
 * @param {object} r - The renderer drawing kit.
 * @param {Array} row - Rock row [x, y, r, rot].
 * @returns {void}
 */
function drawRock(r, row) {
  const [x, y, radius, rot] = row;
  const points = [];
  const sides = 9;
  for (let index = 0; index < sides; index += 1) {
    const angle = rot + (index / sides) * Math.PI * 2;
    const reach = radius * (0.78 + 0.38 * hash01(x, y, index));
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  const shadeAmount = hash01(x, y, 99) * 0.16;
  r.shape.polygon(points, {
    fill: shade(palette.stone, shadeAmount),
    outline: palette.ink,
    width: radius > 52 ? 4 : 3,
  });
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  for (const [offX, offY, craterR, salt] of [
    [-0.32, -0.2, 0.24, 7], [0.28, 0.3, 0.17, 13],
  ]) {
    const craterX = x + (offX * cos - offY * sin) * radius;
    const craterY = y + (offX * sin + offY * cos) * radius;
    r.shape.circle(craterX, craterY, radius * craterR * (0.7 + hash01(x, y, salt) * 0.5), {
      fill: alpha(shade(palette.stone, 0.3), 0.55), outline: null, width: 0,
    });
  }
}

/**
 * Rebuild a minimal live prop object from a compact view row for the
 * shared 2D prop drawers.
 * @param {Array} row - Prop row from the snapshot.
 * @returns {?object} The prop object, or null for unknown kinds.
 */
function propFromRow(row) {
  if (row[0] === 0) {
    return { type: 'boost', x: row[1], y: row[2], w: row[3], h: row[4], angle: 0 };
  }
  if (row[0] === 1) {
    return { type: 'teleporter', x: row[1], y: row[2], r: row[3], angle: 0 };
  }
  if (row[0] === 2) {
    return {
      type: 'movingBlock', x: row[1], y: row[2], w: row[3], h: row[4],
      sx: row[5], sy: row[6], tx: row[7], ty: row[8], angle: 0,
    };
  }
  return null;
}

/**
 * Draw one gravity well: faint disc, rotating swirl arcs and sparks.
 * @param {object} r - The renderer drawing kit.
 * @param {Array} row - Well row [x, y, r].
 * @param {number} time - The render clock in seconds.
 * @returns {void}
 */
function drawWell(r, row, time) {
  const [x, y, radius] = row;
  const ctx = r.ctx;
  r.shape.circle(x, y, radius, {
    fill: alpha(palette.props.bounce, 0.07), outline: null, width: 0,
  });
  ctx.save();
  ctx.translate(x, y);
  const rings = [
    { scale: 1, alpha: 0.75, width: 5, speed: 1.15 },
    { scale: 0.68, alpha: 0.55, width: 4, speed: -1.7 },
    { scale: 0.4, alpha: 0.85, width: 4, speed: 2.3 },
  ];
  for (const ring of rings) {
    const start = time * ring.speed;
    ctx.beginPath();
    ctx.arc(0, 0, radius * ring.scale, start, start + 2.1);
    ctx.strokeStyle = alpha(palette.props.bounce, ring.alpha);
    ctx.lineWidth = ring.width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  for (let index = 0; index < 3; index += 1) {
    const angle = time * 2 + (index * Math.PI * 2) / 3;
    r.shape.circle(Math.cos(angle) * radius * 0.82, Math.sin(angle) * radius * 0.82, 4, {
      fill: palette.text, outline: null, width: 0,
    });
  }
  ctx.restore();
  r.shape.circle(x, y, 9, {
    fill: shade(palette.props.bounce, 0.35), outline: palette.ink, width: 3,
  });
}

/**
 * Draw one shield bubble pickup: bobbing bubble with a shield glyph.
 * @param {object} r - The renderer drawing kit.
 * @param {Array} row - Pickup row [kind, x, y].
 * @param {number} time - The render clock in seconds.
 * @returns {void}
 */
function drawShieldPickup(r, row, time) {
  const bob = Math.sin(time * 2.2 + row[1] * 0.01) * 4;
  const x = row[1];
  const y = row[2] + bob;
  r.shape.circle(x, y, 27, {
    fill: alpha(palette.success, 0.18), outline: palette.success, width: 3,
  });
  r.shape.polygon([
    { x, y: y - 13 }, { x: x + 10, y: y - 8 }, { x: x + 10, y: y + 2 },
    { x, y: y + 14 }, { x: x - 10, y: y + 2 }, { x: x - 10, y: y - 8 },
  ], { fill: alpha(palette.success, 0.9), outline: palette.ink, width: 3 });
  r.shape.circle(x - 9, y - 12, 5, {
    fill: alpha(palette.text, 0.8), outline: null, width: 0,
  });
}

/**
 * Draw the whole windowed course in world space (walls behind rocks,
 * then props, wells and pickups in front).
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render clock in seconds.
 * @returns {void}
 */
export function drawCourse(r, view, time) {
  const camX = typeof view.camX === 'number' ? view.camX : 0;
  drawForceFields(r, camX);
  for (const row of view.walls || []) {
    drawWall(r, row);
  }
  for (const row of view.rocks || []) {
    drawRock(r, row);
  }
  for (const row of view.props || []) {
    const prop = propFromRow(row);
    if (prop) {
      drawProp(r, prop, { time });
    }
  }
  for (const row of view.wells || []) {
    drawWell(r, row, time);
  }
  for (const row of view.pickups || []) {
    drawShieldPickup(r, row, time);
  }
}
