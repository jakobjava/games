// Sparse off-track decoration and road texture for Drift Derby tiles:
// tufts, pebbles, flowers, dune arcs, snow sparkles, occasional bushes
// and the speckles or shine streaks clipped to the road surface.

import { createRng } from '../../../src/engine/rng.js';
import { palette, shade, tint } from '../../../src/gfx/palette.js';
import { distanceToPolyline, nearestOnTrack } from '../track.js';
import { ellipseShape, fillCircle, fillPoints, segmentLine, strokePoints } from './paint.js';

const DECOR_CELL = 256;

/**
 * World-cell range overlapped by a tile grown by a margin, so items
 * near an edge are generated (identically) for both neighbouring tiles.
 * @param {object} tile - The tile rectangle.
 * @param {number} margin - Extra world units around the tile.
 * @returns {{x0: number, x1: number, y0: number, y1: number}} Cell range.
 */
function cellRange(tile, margin) {
  return {
    x0: Math.floor((tile.x - margin) / DECOR_CELL),
    x1: Math.floor((tile.x + tile.w + margin) / DECOR_CELL),
    y0: Math.floor((tile.y - margin) / DECOR_CELL),
    y1: Math.floor((tile.y + tile.h + margin) / DECOR_CELL),
  };
}

/**
 * Whether a point sits within the tile rectangle grown by a margin.
 * @param {object} tile - The tile rectangle.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} margin - The margin in world units.
 * @returns {boolean} True when the point is near the tile.
 */
export function nearTile(tile, x, y, margin) {
  return x >= tile.x - margin && x <= tile.x + tile.w + margin
    && y >= tile.y - margin && y <= tile.y + tile.h + margin;
}

/**
 * A few grass blades fanning up from a point.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The base x.
 * @param {number} y - The base y.
 * @param {object} rng - The seeded decoration rng.
 * @param {string} dark - The darker blade color.
 * @param {string} light - The lighter blade color.
 * @returns {void}
 */
function drawTuft(ctx, x, y, rng, dark, light) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  for (let blade = -1; blade <= 1; blade += 1) {
    ctx.strokeStyle = blade === 0 ? light : dark;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(x + blade * 4, y);
    ctx.lineTo(x + blade * 8 + rng.range(-3, 3), y - rng.range(13, 22));
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * One sparse bush or mound well away from the road, by theme.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
function drawBush(ctx, track, x, y, rng) {
  ellipseShape(ctx, x + 7, y + 12, 34, 14, palette.ink, 0.16);
  if (track.offSurface === 'sand') {
    const fill = shade(palette.sand, 0.34);
    fillCircle(ctx, x, y, 20, fill, palette.ink, 3);
    fillCircle(ctx, x - 18, y + 8, 14, fill, null, 0);
    fillCircle(ctx, x + 18, y + 8, 14, fill, null, 0);
    ctx.save();
    ctx.strokeStyle = palette.wood;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let index = 0; index < 3; index += 1) {
      const lean = rng.range(-10, 10);
      segmentLine(ctx, { x, y: y - 4 }, { x: x + lean, y: y - rng.range(16, 26) }, 4, palette.wood, 0.85);
    }
    ctx.restore();
    return;
  }
  if (track.offSurface === 'snow') {
    ellipseShape(ctx, x, y, 34, 17, palette.text, 0.95);
    ellipseShape(ctx, x - 20, y + 7, 20, 10, shade(palette.ice, 0.12), 0.7);
    ellipseShape(ctx, x + 18, y + 6, 18, 9, palette.text, 0.9);
    return;
  }
  const fill = shade(palette.grass, 0.3);
  fillCircle(ctx, x, y - 8, 24, fill, palette.ink, 3.5);
  fillCircle(ctx, x - 20, y + 7, 18, fill, null, 0);
  fillCircle(ctx, x + 20, y + 7, 18, fill, null, 0);
  fillCircle(ctx, x - 8, y - 16, 6, tint(palette.grass, 0.25), null, 0, 0.8);
  fillCircle(ctx, x + 10, y - 4, 5, tint(palette.grass, 0.25), null, 0, 0.8);
}

/**
 * Rotate the context around a point for one decor item.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - pivot x.
 * @param {number} y - pivot y.
 * @param {number} angle - Rotation in radians.
 * @returns {void}
 */
function atPoint(ctx, x, y, angle) {
  ctx.translate(x, y);
  ctx.rotate(angle);
}

/**
 * One larger themed landmark well clear of the road: construction
 * cones, pallets and a crane shadow; neon rooftops; glacier pines;
 * lava rocks and cracks; pinball light strings; backyard hedges,
 * hoses and flowers. Drawn only from world cells far outside the
 * walls (see drawDecorCell clearance), so the asphalt stays readable.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
function drawThemeItem(ctx, track, x, y, rng) {
  ctx.save();
  if (track.theme === 'construction') {
    const roll = rng.next();
    if (roll < 0.4) {
      // Traffic cone.
      ellipseShape(ctx, x + 4, y + 10, 22, 9, palette.ink, 0.18);
      fillPoints(ctx, [{ x, y: y - 26 }, { x: x - 17, y: y + 12 }, { x: x + 17, y: y + 12 }], palette.lava);
      strokePoints(ctx, [{ x, y: y - 26 }, { x: x - 17, y: y + 12 }, { x: x + 17, y: y + 12 }], 3.5, palette.ink, { close: true });
      segmentLine(ctx, { x: x - 9, y: y + 1 }, { x: x + 9, y: y + 1 }, 5, palette.text, 0.95);
    } else if (roll < 0.72) {
      // Stacked pallets.
      atPoint(ctx, x, y, rng.range(-0.5, 0.5));
      ellipseShape(ctx, 5, 16, 52, 14, palette.ink, 0.16);
      ctx.fillStyle = palette.wood;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-44, -26, 88, 52, 6);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = shade(palette.wood, 0.3);
      ctx.lineWidth = 4;
      for (const ly of [-14, 0, 14]) {
        ctx.beginPath();
        ctx.moveTo(-44, ly);
        ctx.lineTo(44, ly);
        ctx.stroke();
      }
    } else {
      // A crane's shadow sweeping the gravel (shadow only, no crane).
      atPoint(ctx, x, y, rng.range(0, Math.PI));
      ellipseShape(ctx, 0, 0, rng.range(130, 200), rng.range(18, 30), palette.ink, 0.13, 0.3);
      segmentLine(ctx, { x: -120, y: -46 }, { x: 90, y: 30 }, 4, palette.ink, 0.12);
      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(78, 24, 22, 16);
    }
  } else if (track.theme === 'neon') {
    if (rng.chance(0.75)) {
      // A building roof with a few lit windows.
      const w = rng.range(130, 210);
      const h = rng.range(95, 150);
      atPoint(ctx, x, y, rng.range(-0.35, 0.35));
      ellipseShape(ctx, 8, 12, w * 0.55, h * 0.55, palette.ink, 0.25);
      ctx.fillStyle = shade(palette.surface2, 0.32);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = shade(palette.surface2, 0.12);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 6);
      ctx.stroke();
      const cols = 3;
      const rows = 2;
      for (let cx = 0; cx < cols; cx += 1) {
        for (let cy = 0; cy < rows; cy += 1) {
          if (!rng.chance(0.55)) continue;
          const lit = [palette.accent, palette.p6, palette.text][Math.floor(rng.next() * 3)];
          ctx.fillStyle = lit;
          ctx.globalAlpha = rng.range(0.5, 0.95);
          ctx.fillRect(-w / 2 + 24 + cx * (w - 48) / cols, -h / 2 + 24 + cy * (h - 48) / rows, 16, 11);
        }
      }
      ctx.globalAlpha = 1;
    } else {
      // Faded road-marking dashes on a side lot.
      atPoint(ctx, x, y, rng.range(-0.4, 0.4));
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = i === 1 ? palette.accent : palette.text;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(-70 + i * 52, -6, 36, 10);
      }
      ctx.globalAlpha = 1;
    }
  } else if (track.theme === 'glacier') {
    // A snow-dusted pine.
    ellipseShape(ctx, x + 6, y + 12, 34, 12, palette.ink, 0.14);
    ctx.fillStyle = palette.wood;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x - 5, y + 4, 10, 22, 3);
    ctx.fill();
    ctx.stroke();
    const green = shade(palette.grass, 0.38);
    const tiers = [[-34, 34], [-22, 26], [-8, 18]];
    for (const [topY, halfW] of tiers) {
      fillPoints(ctx, [
        { x, y: y + topY - 14 }, { x: x - halfW, y: y + 8 }, { x: x + halfW, y: y + 8 },
      ], green);
      strokePoints(ctx, [
        { x, y: y + topY - 14 }, { x: x - halfW, y: y + 8 }, { x: x + halfW, y: y + 8 },
      ], 3, palette.ink, { close: true });
    }
    fillPoints(ctx, [{ x, y: y - 48 }, { x: x - 9, y: y - 30 }, { x: x + 9, y: y - 30 }], palette.text);
  } else if (track.theme === 'lava') {
    if (rng.chance(0.55)) {
      // A basalt rock.
      ellipseShape(ctx, x + 6, y + 12, 40, 13, palette.ink, 0.2);
      const points = [];
      const spikes = 7;
      for (let i = 0; i < spikes; i += 1) {
        const a = (i / spikes) * Math.PI * 2;
        const r = rng.range(22, 42);
        points.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.72 });
      }
      fillPoints(ctx, points, shade(palette.stone, 0.3));
      strokePoints(ctx, points, 3.5, palette.ink, { close: true });
    } else {
      // A glowing crack in the crust.
      atPoint(ctx, x, y, rng.range(0, Math.PI));
      const crack = [{ x: -70, y: 0 }];
      for (let i = 1; i <= 4; i += 1) crack.push({ x: -70 + i * 35, y: rng.range(-16, 16) });
      strokePoints(ctx, crack, 11, palette.ink, { alpha: 0.4 });
      strokePoints(ctx, crack, 5, palette.lava);
      strokePoints(ctx, crack, 2, tint(palette.lava, 0.35), { alpha: 0.9 });
    }
  } else if (track.theme === 'pinball') {
    // A short string of bumper lights along the ground.
    atPoint(ctx, x, y, rng.range(0, Math.PI));
    const bulbs = [palette.accent, palette.p5, palette.p6, palette.success];
    for (let i = 0; i < 5; i += 1) {
      const bx = -64 + i * 32;
      const by = Math.sin(i * 1.3) * 10;
      const color = bulbs[i % bulbs.length];
      fillCircle(ctx, bx, by, 13, color, null, 0, 0.22);
      fillCircle(ctx, bx, by, 7, color, palette.ink, 2.5);
    }
  } else {
    // Backyard: hedge, garden hose, or a flower cluster.
    const roll = rng.next();
    if (roll < 0.4) {
      atPoint(ctx, x, y, rng.range(-0.4, 0.4));
      ellipseShape(ctx, 5, 14, 66, 16, palette.ink, 0.16);
      ctx.fillStyle = shade(palette.grass, 0.42);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-62, -18, 124, 36, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tint(palette.grass, 0.18);
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.arc(-46 + i * 23, -12, 11, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (roll < 0.7) {
      // A coiled garden hose.
      ctx.strokeStyle = palette.p6;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y, 26, 0.4, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 15, Math.PI * 1.2, Math.PI * 0.4, true);
      ctx.stroke();
      segmentLine(ctx, { x: x + 22, y: y - 16 }, { x: x + 44, y: y - 30 }, 6, palette.ink, 0.85);
      fillCircle(ctx, x + 47, y - 32, 6, palette.accent, palette.ink, 2.5);
    } else {
      for (let i = 0; i < 6; i += 1) {
        const fx = x + rng.range(-26, 26);
        const fy = y + rng.range(-16, 16);
        const petal = [palette.p7, palette.accent, palette.text][i % 3];
        for (let p = 0; p < 4; p += 1) {
          const a = (p / 4) * Math.PI * 2 + i;
          fillCircle(ctx, fx + Math.cos(a) * 5, fy + Math.sin(a) * 5, 4, petal, null, 0, 0.95);
        }
        fillCircle(ctx, fx, fy, 3, palette.accent, null, 0);
      }
    }
  }
  ctx.restore();
}

/**
 * Sparse off-track decoration for one tile: tufts, pebbles, flowers,
 * dune arcs and snow sparkles, kept clear of the road and corridors.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} theme - The track theme.
 * @param {object} tile - The tile rectangle.
 * @returns {void}
 */
export function drawDecor(ctx, track, theme, tile) {
  // Items come from world cells seeded by cell coordinates, never from
  // the tile being painted, so an item crossing a tile boundary is
  // generated (and clipped) identically by both neighbouring tiles.
  const cells = cellRange(tile, 170);
  for (let cellY = cells.y0; cellY <= cells.y1; cellY += 1) {
    for (let cellX = cells.x0; cellX <= cells.x1; cellX += 1) {
      drawDecorCell(ctx, track, theme, cellX, cellY);
    }
  }
  const bushCells = cellRange(tile, 90);
  for (let cellY = bushCells.y0; cellY <= bushCells.y1; cellY += 1) {
    for (let cellX = bushCells.x0; cellX <= bushCells.x1; cellX += 1) {
      drawBushCell(ctx, track, cellX, cellY);
    }
  }
}

/**
 * The decor items of one world cell, drawn when they fall near a tile.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} theme - The track theme.
 * @param {number} cellX - Cell column.
 * @param {number} cellY - Cell row.
 * @returns {void}
 */
function drawDecorCell(ctx, track, theme, cellX, cellY) {
  const rng = createRng(`${track.id}-decor-${cellX}-${cellY}`);
  const originX = cellX * DECOR_CELL;
  const originY = cellY * DECOR_CELL;
  const attempts = 4;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const x = originX + rng.range(0, DECOR_CELL);
    const y = originY + rng.range(0, DECOR_CELL);
    const near = nearestOnTrack(track, x, y);
    if (Math.abs(near.lateral) < near.w + 88) continue;
    let blocked = false;
    for (const shortcut of track.shortcuts) {
      const found = distanceToPolyline(shortcut.points, x, y);
      if (found.dist < shortcut.w + shortcut.runoff + 44) blocked = true;
    }
    for (const zone of track.zones) {
      if (Math.hypot(x - zone.x, y - zone.y) < zone.r + 26) blocked = true;
    }
    if (blocked) continue;
    // Occasional larger themed landmark, kept well clear of the wall
    // edge so it never crowds the racing line (buildings need more
    // room than cones or pines).
    const clearance = track.theme === 'neon' ? near.wall + 165 : near.wall + 55;
    if (Math.abs(near.lateral) > clearance && rng.chance(0.34)) {
      drawThemeItem(ctx, track, x, y, rng);
      continue;
    }
    const roll = rng.next();
    if (track.offSurface === 'sand') {
      if (roll < 0.45) {
        ellipseShape(ctx, x, y, rng.range(5, 11), rng.range(3, 6), shade(palette.sand, 0.24), 0.75, rng.range(0, Math.PI));
      } else if (roll < 0.72) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, rng.range(16, 34), Math.PI * 1.08, Math.PI * 1.86);
        ctx.strokeStyle = theme.groundDark;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      } else if (roll < 0.9) {
        drawTuft(ctx, x, y, rng, shade(palette.wood, 0.15), shade(palette.sand, 0.32));
      } else {
        ellipseShape(ctx, x, y, rng.range(7, 12), rng.range(5, 8), shade(palette.stone, 0.15), 0.8);
      }
    } else if (track.offSurface === 'snow') {
      if (roll < 0.5) {
        ellipseShape(ctx, x, y, rng.range(18, 42), rng.range(8, 16), shade(palette.ice, 0.1), 0.45, rng.range(-0.4, 0.4));
      } else if (roll < 0.8) {
        const size = rng.range(6, 11);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x, y - size);
        ctx.lineTo(x + size * 0.5, y);
        ctx.lineTo(x, y + size);
        ctx.lineTo(x - size * 0.5, y);
        ctx.closePath();
        ctx.fillStyle = palette.text;
        ctx.globalAlpha = rng.range(0.5, 0.9);
        ctx.fill();
        ctx.restore();
      } else {
        ellipseShape(ctx, x, y, rng.range(6, 12), rng.range(4, 7), tint(palette.ice, 0.15), 0.8);
      }
    } else if (roll < 0.62) {
      drawTuft(ctx, x, y, rng, theme.groundDark, theme.groundLight);
    } else if (roll < 0.8) {
      ellipseShape(ctx, x, y, rng.range(5, 10), rng.range(3, 6), shade(palette.stone, 0.1), 0.7);
    } else if (roll < 0.93) {
      fillCircle(ctx, x, y, 3.2, palette.text, null, 0, 0.9);
      fillCircle(ctx, x, y, 2, palette.accent, null, 0, 0.9);
    } else {
      ellipseShape(ctx, x, y, rng.range(14, 26), rng.range(8, 14), theme.groundLight, 0.5);
    }
  }
}

/**
 * The bush of one world cell, when the cell rolls one and finds clear
 * ground well away from the road edge.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {number} cellX - Cell column.
 * @param {number} cellY - Cell row.
 * @returns {void}
 */
function drawBushCell(ctx, track, cellX, cellY) {
  const rng = createRng(`${track.id}-bush-${cellX}-${cellY}`);
  if (!rng.chance(0.16)) return;
  const originX = cellX * DECOR_CELL;
  const originY = cellY * DECOR_CELL;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const x = originX + rng.range(30, DECOR_CELL - 30);
    const y = originY + rng.range(30, DECOR_CELL - 30);
    const near = nearestOnTrack(track, x, y);
    if (Math.abs(near.lateral) < near.w + 175) continue;
    drawBush(ctx, track, x, y, rng);
    return;
  }
}

/**
 * Speckles and shine streaks clipped to the road surface. Like the
 * decor, they come from world cells so a streak crossing a tile seam
 * paints identically in both tiles.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} theme - The track theme.
 * @param {object} tile - The tile rectangle.
 * @returns {void}
 */
export function drawRoadTexture(ctx, track, theme, tile) {
  const cells = cellRange(tile, 90);
  const perCell = track.roadSurface === 'ice' ? 2 : 4;
  for (let cellY = cells.y0; cellY <= cells.y1; cellY += 1) {
    for (let cellX = cells.x0; cellX <= cells.x1; cellX += 1) {
      const rng = createRng(`${track.id}-road-${cellX}-${cellY}`);
      const originX = cellX * DECOR_CELL;
      const originY = cellY * DECOR_CELL;
      for (let attempt = 0; attempt < perCell; attempt += 1) {
        const x = originX + rng.range(0, DECOR_CELL);
        const y = originY + rng.range(0, DECOR_CELL);
        const near = nearestOnTrack(track, x, y);
        if (Math.abs(near.lateral) > near.w - 14) continue;
        if (track.roadSurface === 'ice') {
          ellipseShape(ctx, x, y, rng.range(30, 72), rng.range(4, 9), palette.text, rng.range(0.12, 0.26), Math.atan2(near.ty, near.tx));
        } else {
          const fill = attempt % 2 === 0 ? theme.roadDark : theme.roadLight;
          ellipseShape(ctx, x, y, rng.range(4, 10), rng.range(2, 5), fill, 0.22, Math.atan2(near.ty, near.tx));
        }
      }
    }
  }
}

