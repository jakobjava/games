// Hook Rush themed backdrops: layered parallax scenery per course
// theme (jungle canopy with a waterfall, dusk clocktower skyline,
// neon skyline), the void/water floor and the finish ribbon. Layers
// are deterministic functions of the visible world rectangle and an
// item index, so every machine draws the same scene with no seams
// at any camera position. Colours come only from the palette.

import { alpha, palette, shade, tint } from '../../../src/gfx/palette.js';
import { finishGlow } from './state.js';

/**
 * A deterministic 0-to-1 hash of an integer, for scenery variation.
 * @param {number} value - The seed value (usually an item index).
 * @returns {number} A pseudo-random number in [0, 1).
 */
function hash01(value) {
  const scaled = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return scaled - Math.floor(scaled);
}

/**
 * World x positions of repeating layer items inside the visible rect.
 * @param {object} rect - The visible world rectangle.
 * @param {number} parallax - Layer speed factor (0.25 far, 1 near).
 * @param {number} spacing - Item spacing in layer pixels.
 * @param {number} margin - Extra room past both screen edges.
 * @returns {Array<{x: number, index: number}>} Items with layer index.
 */
function layerItems(rect, parallax, spacing, margin) {
  const items = [];
  const base = rect.x * parallax;
  let index = Math.floor((base - margin) / spacing);
  for (;;) {
    const x = index * spacing + rect.x * (1 - parallax);
    if (x > rect.x + rect.w + margin) break;
    items.push({ x, index });
    index += 1;
  }
  return items;
}

/**
 * The sky colour of a theme (also the fill inside anchor rings, so
 * the hole shows the sky behind it).
 * @param {string} theme - 'jungle', 'clock' or 'neon'.
 * @returns {string} The sky colour token value.
 */
export function skyColor(theme) {
  if (theme === 'jungle') return tint(palette.water, 0.5);
  if (theme === 'neon') return palette.night;
  return tint(palette.surface2, 0.08);
}

/**
 * Draw the jungle backdrop: sun, far hills, mid canopy, hanging
 * vines, the waterfall at the long gap, and the pool below.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawJungle(r, course, rect, now) {
  r.shape.rect(rect.x, rect.y - 4, rect.w, rect.h + 8, {
    fill: skyColor(course.theme), outline: null, width: 0,
  });
  // Sun with a soft halo, drifting slowly with the far layer.
  const sunX = rect.x + rect.w * 0.8 - (rect.x * 0.08) % 40;
  const sunY = rect.y + 128;
  r.shape.circle(sunX, sunY, 104, {
    fill: alpha(palette.accent, 0.22), outline: null, width: 0,
  });
  r.shape.circle(sunX, sunY, 62, {
    fill: alpha(palette.accent, 0.9), outline: null, width: 0,
  });

  // Soft cloud puffs drifting in the far layer.
  for (const item of layerItems(rect, 0.35, 620, 300)) {
    const cy = rect.y + 66 + hash01(item.index * 3 + 6) * 130;
    for (let puff = 0; puff < 3; puff += 1) {
      r.shape.circle(item.x + puff * 44 - 44, cy + hash01(item.index + puff) * 10,
        24 + hash01(item.index * 7 + puff) * 20, {
          fill: alpha(palette.text, 0.5), outline: null, width: 0,
        });
    }
  }
  // Far hills.
  for (const item of layerItems(rect, 0.25, 440, 260)) {
    const lift = hash01(item.index * 3 + 1) * 70;
    r.shape.circle(item.x, course.killY - 200 + lift, 118 + hash01(item.index) * 62, {
      fill: shade(palette.grass, 0.3), outline: null, width: 0,
    });
  }
  // Mid canopy blobs.
  for (const item of layerItems(rect, 0.5, 360, 220)) {
    const tone = hash01(item.index * 5 + 2);
    r.shape.circle(item.x, course.killY - 105 + hash01(item.index * 7) * 46,
      72 + hash01(item.index * 11) * 52, {
        fill: tone < 0.5 ? shade(palette.grass, 0.1) : tint(palette.grass, 0.14),
        outline: null, width: 0,
      });
  }
  // Simple trees rising from the canopy line.
  for (const item of layerItems(rect, 0.6, 700, 260)) {
    const topY = course.killY - 60 - hash01(item.index * 3 + 12) * 70;
    r.shape.line([
      { x: item.x, y: course.killY + 34 },
      { x: item.x + 6, y: topY },
    ], { outline: shade(palette.grass, 0.45), width: 7 });
    for (let blob = 0; blob < 3; blob += 1) {
      r.shape.circle(item.x + (blob - 1) * 34, topY + (blob === 1 ? -16 : 6),
        30 + hash01(item.index * 13 + blob) * 16, {
          fill: shade(palette.grass, 0.16), outline: null, width: 0,
        });
    }
  }
  // Hanging vines with leaf timeouts from the top of the view.
  for (const item of layerItems(rect, 0.65, 830, 160)) {
    const sway = Math.sin(now * 0.9 + item.index * 1.7) * 10;
    const length = 170 + hash01(item.index * 13) * 190;
    const topX = item.x;
    const botX = item.x + sway;
    r.shape.line([
      { x: topX, y: rect.y - 12 },
      { x: (topX + botX) / 2, y: rect.y + length * 0.55 },
      { x: botX, y: rect.y + length },
    ], { outline: shade(palette.grass, 0.25), width: 5, alpha: 0.75 });
    for (let leaf = 0; leaf < 3; leaf += 1) {
      const frac = 0.35 + leaf * 0.25;
      const lx = topX + (botX - topX) * frac + (leaf % 2 === 0 ? -9 : 9);
      const ly = rect.y + length * frac;
      r.shape.circle(lx, ly, 11 + hash01(item.index * 17 + leaf) * 7, {
        fill: shade(palette.grass, 0.15), outline: null, width: 0, alpha: 0.9,
      });
    }
  }

  // The waterfall at the long gap (anchors 17 to 18 on this course).
  const from = course.anchors[17];
  const to = course.anchors[18];
  if (from && to && onScreenX(rect, Math.round((from.x + to.x) / 2), 320)) {
    const fallX = Math.round((from.x + to.x) / 2);
    r.shape.rect(fallX - 95, rect.y - 10, 190, course.killY + 50 - rect.y, {
      fill: alpha(palette.water, 0.5), outline: null, width: 0,
    });
    const drift = (now * 150) % 30;
    for (let offset = -80; offset <= 80; offset += 27) {
      r.shape.line([
        { x: fallX + offset, y: rect.y + drift },
        { x: fallX + offset + 4, y: course.killY + 30 },
      ], { outline: alpha(palette.ice, 0.55), width: 5 });
    }
    for (let mist = 0; mist < 4; mist += 1) {
      r.shape.circle(fallX - 70 + mist * 46, course.killY + 26, 24 + mist * 5, {
        fill: alpha(palette.text, 0.35), outline: null, width: 0,
      });
    }
  }

  // The pool at the bottom.
  const floorY = course.killY + 40;
  r.shape.rect(rect.x, floorY, rect.w, rect.y + rect.h - floorY + 30, {
    fill: palette.water, outline: null, width: 0,
  });
  r.shape.line([
    { x: rect.x, y: floorY },
    { x: rect.x + rect.w, y: floorY },
  ], { outline: alpha(palette.ice, 0.8), width: 4 });
  for (const item of layerItems(rect, 1, 300, 60)) {
    r.shape.circle(item.x, floorY + 22 + hash01(item.index * 19) * 26,
      7 + hash01(item.index * 23) * 9, {
        fill: alpha(palette.ice, 0.5), outline: null, width: 0,
      });
  }
}

/**
 * Whether a world x is inside the visible rect (with margin).
 * @param {object} rect - The visible world rectangle.
 * @param {number} x - The world x.
 * @param {number} margin - Extra room past both edges.
 * @returns {boolean} True when the x is worth drawing.
 */
function onScreenX(rect, x, margin) {
  return x >= rect.x - margin && x <= rect.x + rect.w + margin;
}

/**
 * Draw the clocktower backdrop: dusk sky, moon, far skyline with lit
 * windows and clock faces, near rooftops, and the dark floor.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @returns {void}
 */
function drawClock(r, course, rect) {
  r.shape.rect(rect.x, rect.y - 4, rect.w, rect.h + 8, {
    fill: skyColor(course.theme), outline: null, width: 0,
  });
  // Moon, kept clear of the top-left place panel.
  const moonX = rect.x + rect.w * 0.82 - (rect.x * 0.05) % 30;
  const moonY = rect.y + 150;
  r.shape.circle(moonX, moonY, 58, {
    fill: tint(palette.ice, 0.25), outline: palette.ink, width: 4,
  });
  r.shape.circle(moonX - 18, moonY - 10, 10, {
    fill: alpha(palette.stone, 0.5), outline: null, width: 0,
  });
  r.shape.circle(moonX + 16, moonY + 14, 7, {
    fill: alpha(palette.stone, 0.5), outline: null, width: 0,
  });

  // Far skyline with lit windows; every fourth tower carries a clock.
  for (const item of layerItems(rect, 0.3, 330, 320)) {
    const h = hash01(item.index * 3 + 4);
    const towerH = 300 + h * 260;
    const towerW = 150 + hash01(item.index * 7 + 1) * 90;
    const baseY = course.killY + 44;
    const x = item.x - towerW / 2;
    r.shape.rect(x, baseY - towerH, towerW, towerH + 4, {
      fill: shade(palette.surface, 0.35), outline: null, width: 0,
    });
    r.shape.line([
      { x, y: baseY - towerH },
      { x: x + towerW, y: baseY - towerH },
    ], { outline: alpha(palette.accent, 0.35), width: 3 });
    for (let win = 0; win < 7; win += 1) {
      if (hash01(item.index * 31 + win * 7) < 0.35) continue;
      const wx = x + 18 + hash01(item.index * 37 + win) * (towerW - 36);
      const wy = baseY - towerH + 24 + hash01(item.index * 41 + win * 3) * (towerH - 60);
      r.shape.rect(wx, wy, 8, 12, {
        fill: alpha(palette.accent, 0.85), outline: null, width: 0,
      });
    }
    if (item.index % 4 === 0) {
      const cx = item.x;
      const cy = baseY - towerH + 74;
      r.shape.circle(cx, cy, 52, {
        fill: tint(palette.text, 0.08), outline: palette.accent, width: 6,
      });
      r.shape.line([
        { x: cx, y: cy },
        { x: cx + 8, y: cy - 34 },
      ], { outline: palette.ink, width: 6 });
      r.shape.line([
        { x: cx, y: cy },
        { x: cx - 26, y: cy + 12 },
      ], { outline: palette.ink, width: 6 });
    }
  }

  // Near rooftops with spires and brass roof lines.
  for (const item of layerItems(rect, 0.55, 520, 340)) {
    const roofH = 150 + hash01(item.index * 3 + 9) * 130;
    const roofW = 250 + hash01(item.index * 5 + 2) * 110;
    const baseY = course.killY + 44;
    const x = item.x - roofW / 2;
    r.shape.rect(x, baseY - roofH, roofW, roofH + 4, {
      fill: shade(palette.surface, 0.55), outline: null, width: 0,
    });
    r.shape.line([
      { x, y: baseY - roofH },
      { x: x + roofW, y: baseY - roofH },
    ], { outline: alpha(palette.accent, 0.55), width: 4 });
    if (item.index % 3 === 0) {
      r.shape.polygon([
        { x: item.x - 42, y: baseY - roofH },
        { x: item.x + 42, y: baseY - roofH },
        { x: item.x, y: baseY - roofH - 96 },
      ], { fill: shade(palette.surface, 0.55), outline: null, width: 0 });
    }
  }

  const floorY = course.killY + 40;
  r.shape.rect(rect.x, floorY, rect.w, rect.y + rect.h - floorY + 30, {
    fill: shade(palette.surface, 0.55), outline: null, width: 0,
  });
}

/**
 * Draw the neon skyline backdrop: night sky with stars, dark towers
 * with neon windows and signs, near rooftops with neon edges, void.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @returns {void}
 */
function drawNeon(r, course, rect) {
  r.shape.rect(rect.x, rect.y - 4, rect.w, rect.h + 8, {
    fill: palette.night, outline: null, width: 0,
  });
  // Stars in the far layer.
  for (const item of layerItems(rect, 0.15, 250, 120)) {
    for (let star = 0; star < 3; star += 1) {
      const sx = item.x + hash01(item.index * 7 + star * 3) * 220;
      const sy = rect.y + 30 + hash01(item.index * 11 + star * 5) * rect.h * 0.42;
      r.shape.circle(sx, sy, 2 + hash01(item.index + star) * 2, {
        fill: alpha(palette.text, 0.55), outline: null, width: 0,
      });
    }
  }
  const windowColors = [palette.accent, palette.p6, palette.p5, palette.textMuted];
  // Far towers with neon windows; every fifth carries a neon sign ring.
  for (const item of layerItems(rect, 0.3, 350, 340)) {
    const towerH = 320 + hash01(item.index * 3 + 2) * 270;
    const towerW = 160 + hash01(item.index * 7 + 4) * 100;
    const baseY = course.killY + 44;
    const x = item.x - towerW / 2;
    r.shape.rect(x, baseY - towerH, towerW, towerH + 4, {
      fill: shade(palette.surface, 0.42), outline: null, width: 0,
    });
    for (let win = 0; win < 7; win += 1) {
      if (hash01(item.index * 29 + win * 11) < 0.3) continue;
      const wx = x + 16 + hash01(item.index * 31 + win) * (towerW - 32);
      const wy = baseY - towerH + 22 + hash01(item.index * 37 + win * 3) * (towerH - 56);
      const colorIndex = ((item.index + win) % windowColors.length
        + windowColors.length) % windowColors.length;
      const color = windowColors[colorIndex];
      r.shape.rect(wx, wy, 9, 13, {
        fill: alpha(color, 0.95), outline: null, width: 0,
      });
    }
    if (item.index % 5 === 0) {
      const sx = item.x;
      const sy = baseY - towerH + 96;
      r.shape.circle(sx, sy, 27, {
        fill: null, outline: alpha(palette.p6, 0.9), width: 5,
      });
      r.shape.circle(sx, sy, 8, {
        fill: alpha(palette.p6, 0.9), outline: null, width: 0,
      });
    }
  }
  // Near rooftops with a neon roof edge and antennae.
  for (const item of layerItems(rect, 0.55, 550, 360)) {
    const roofH = 170 + hash01(item.index * 3 + 6) * 150;
    const roofW = 280 + hash01(item.index * 5 + 8) * 120;
    const baseY = course.killY + 44;
    const x = item.x - roofW / 2;
    r.shape.rect(x, baseY - roofH, roofW, roofH + 4, {
      fill: shade(palette.surface, 0.62), outline: null, width: 0,
    });
    r.shape.line([
      { x, y: baseY - roofH },
      { x: x + roofW, y: baseY - roofH },
    ], { outline: alpha(palette.p6, 0.8), width: 5 });
    r.shape.line([
      { x: item.x, y: baseY - roofH },
      { x: item.x, y: baseY - roofH - 64 },
    ], { outline: alpha(palette.textMuted, 0.7), width: 3 });
    r.shape.circle(item.x, baseY - roofH - 68, 5, {
      fill: alpha(palette.p7, 0.9), outline: null, width: 0,
    });
  }
  // The void below with a faint neon horizon line.
  const floorY = course.killY + 40;
  r.shape.rect(rect.x, floorY, rect.w, rect.y + rect.h - floorY + 30, {
    fill: palette.void, outline: null, width: 0,
  });
  r.shape.line([
    { x: rect.x, y: floorY },
    { x: rect.x + rect.w, y: floorY },
  ], { outline: alpha(palette.p5, 0.5), width: 3 });
}

/**
 * Draw the themed backdrop for a course.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawBackdrop(r, course, rect, now) {
  if (course.theme === 'jungle') drawJungle(r, course, rect, now);
  else if (course.theme === 'neon') drawNeon(r, course, rect);
  else drawClock(r, course, rect);
}

/**
 * Draw the finish ribbon: a checker column, a sign board and posts.
 * It glows briefly after each crossing.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawFinishRibbon(r, course, rect, now) {
  const x = course.finishX;
  if (!onScreenX(rect, x, 320)) return;
  const glow = finishGlow(now);
  const topY = 150;
  const bottomY = course.killY + 10;
  for (let y = topY, row = 0; y < bottomY; y += 30, row += 1) {
    r.shape.rect(x - 15, y, 30, 30, {
      fill: row % 2 === 0 ? palette.accent : palette.ink,
      outline: null, width: 0, alpha: 0.92,
    });
  }
  if (glow > 0) {
    r.shape.line([
      { x: x - 30, y: topY },
      { x: x - 30, y: bottomY },
    ], { outline: alpha(palette.accent, glow), width: 8 });
    r.shape.line([
      { x: x + 30, y: topY },
      { x: x + 30, y: bottomY },
    ], { outline: alpha(palette.accent, glow), width: 8 });
  }
  // Sign board over the line.
  r.shape.roundRect(x - 200, 118, 400, 78, 18, {
    fill: palette.surface, outline: glow > 0 ? palette.accent : palette.ink,
    width: glow > 0 ? 6 : 4,
  });
  r.text('Finish', x, 160, {
    font: 'display', size: 46, weight: 700, align: 'center', baseline: 'middle',
    color: palette.accent,
    outline: { color: palette.ink, width: 8 },
  });
  r.shape.circle(x - 200, 154, 10, { fill: palette.accent, outline: palette.ink, width: 3 });
  r.shape.circle(x + 200, 154, 10, { fill: palette.accent, outline: palette.ink, width: 3 });
}
