import { alpha, palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Points of a starburst centred on a point.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The outer radius.
 * @returns {Array<{x: number, y: number}>} The burst points.
 */
function burstPoints(x, y, radius) {
  const points = [];
  for (let index = 0; index < 16; index += 1) {
    const angle = (index * Math.PI) / 8 - Math.PI / 2;
    const reach = index % 2 === 0 ? radius : radius * 0.42;
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  return points;
}

/**
 * Draw the Blaster Arena thumbnail: a first-person view down an arena
 * corridor, toy blaster in the foreground, bolt hitting the rival bean
 * in the crosshair.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Back wall and ceiling.
  r.shape.rect(0, 0, 480, 270, { fill: tint(palette.ice, 0.25), outline: null, width: 0 });
  r.shape.rect(0, 0, 480, 66, { fill: tint(palette.ice, 0.45), outline: null, width: 0 });
  for (const x of [120, 240, 360]) {
    r.shape.roundRect(x - 34, 14, 68, 14, 7, {
      fill: palette.accent, outline: palette.ink, width: 3,
    });
  }
  // Side walls in perspective.
  r.shape.polygon(
    [{ x: 0, y: 0 }, { x: 104, y: 58 }, { x: 104, y: 196 }, { x: 0, y: 270 }],
    { fill: shade(palette.water, 0.15), outline: null, width: 0 },
  );
  r.shape.polygon(
    [{ x: 480, y: 0 }, { x: 376, y: 58 }, { x: 376, y: 196 }, { x: 480, y: 270 }],
    { fill: shade(palette.water, 0.3), outline: null, width: 0 },
  );
  // Windows on the side walls.
  for (const side of [1, -1]) {
    const cx = side === 1 ? 42 : 438;
    r.shape.polygon([
      { x: cx - 22, y: 84 }, { x: cx + 22, y: 84 },
      { x: cx + 14, y: 132 }, { x: cx - 14, y: 132 },
    ], { fill: palette.ice, outline: palette.ink, width: 3.5 });
    r.shape.line([{ x: cx, y: 86 }, { x: cx, y: 130 }], {
      outline: palette.ink, width: 3,
    });
    r.shape.line([{ x: cx - 19, y: 108 }, { x: cx + 19, y: 108 }], {
      outline: palette.ink, width: 3,
    });
  }
  // Floor in perspective, with lane lines running to the vanishing point.
  r.shape.polygon(
    [{ x: 0, y: 270 }, { x: 104, y: 196 }, { x: 376, y: 196 }, { x: 480, y: 270 }],
    { fill: palette.stone, outline: null, width: 0 },
  );
  for (const x of [150, 330]) {
    r.shape.line([{ x, y: 270 }, { x: x === 150 ? 196 : 284, y: 196 }], {
      outline: alpha(palette.ink, 0.45), width: 4,
    });
  }
  r.shape.line([{ x: 104, y: 196 }, { x: 376, y: 196 }], {
    outline: palette.ink, width: 3, alpha: 0.6,
  });
  // Crates flanking the corridor.
  r.shape.polygon(
    [{ x: 108, y: 196 }, { x: 152, y: 182 }, { x: 152, y: 220 }, { x: 108, y: 234 }],
    { fill: palette.wood, outline: palette.ink, width: 3.5 },
  );
  r.shape.polygon(
    [{ x: 372, y: 196 }, { x: 328, y: 182 }, { x: 328, y: 220 }, { x: 372, y: 234 }],
    { fill: palette.wood, outline: palette.ink, width: 3.5 },
  );
  r.shape.polygon(
    [{ x: 152, y: 182 }, { x: 196, y: 170 }, { x: 196, y: 200 }, { x: 152, y: 220 }],
    { fill: tint(palette.wood, 0.18), outline: palette.ink, width: 3.5 },
  );
  // Health pack on the floor.
  r.shape.roundRect(52, 222, 44, 34, 8, {
    fill: palette.text, outline: palette.ink, width: 3.5,
  });
  r.shape.rect(68, 230, 12, 18, { fill: palette.danger, outline: null, width: 0 });
  r.shape.rect(61, 236, 26, 7, { fill: palette.danger, outline: null, width: 0 });

  // The rival in the middle distance, inside the crosshair ring.
  r.shadow(238, 210, 38);
  r.avatar(238, 206, {
    player: { slot: 1, team: null },
    mode: 'ffa',
    expression: 'hurt',
    facing: -0.4,
    scale: 1.0,
    blink: false,
    time: 0,
  });
  // Crosshair.
  const cy = 156;
  r.shape.circle(238, cy, 42, {
    fill: null, outline: palette.accent, width: 4.5,
  });
  for (const [x1, y1, x2, y2] of [
    [238, 100, 238, 116], [238, 196, 238, 212],
    [182, cy, 198, cy], [278, cy, 294, cy],
  ]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.accent, width: 4,
    });
  }

  // Energy bolt from the blaster to the rival, with an impact burst.
  r.shape.line([{ x: 338, y: 188 }, { x: 264, y: 162 }], {
    outline: palette.accent, width: 7,
  });
  r.shape.line([{ x: 338, y: 188 }, { x: 264, y: 162 }], {
    outline: palette.text, width: 2.5,
  });
  r.shape.polygon(burstPoints(260, 158, 22), {
    fill: palette.lava, outline: palette.ink, width: 3,
  });

  // The chunky toy blaster in the near foreground.
  r.shape.polygon(
    [{ x: 296, y: 218 }, { x: 396, y: 182 }, { x: 408, y: 200 }, { x: 308, y: 238 }],
    { fill: palette.p5, outline: palette.ink, width: 4.5 },
  );
  r.shape.polygon(
    [{ x: 396, y: 182 }, { x: 430, y: 168 }, { x: 438, y: 184 }, { x: 408, y: 200 }],
    { fill: palette.ink, outline: palette.ink, width: 3.5 },
  );
  r.shape.polygon(
    [{ x: 262, y: 230 }, { x: 352, y: 200 }, { x: 390, y: 238 }, { x: 336, y: 266 }, { x: 274, y: 258 }],
    { fill: shade(palette.p5, 0.12), outline: palette.ink, width: 4.5 },
  );
  r.shape.polygon(
    [{ x: 306, y: 244 }, { x: 336, y: 234 }, { x: 350, y: 266 }, { x: 316, y: 266 }],
    { fill: shade(palette.p5, 0.35), outline: palette.ink, width: 3.5 },
  );
  r.shape.circle(352, 216, 10, { fill: palette.accent, outline: palette.ink, width: 3 });
  r.shape.circle(438, 176, 6, { fill: palette.accent, outline: null, width: 0 });
  // Muzzle flash where the bolt leaves the barrel.
  r.shape.polygon(burstPoints(340, 186, 21), {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  // Spent energy cells drifting beside the blaster.
  for (const [x, y] of [[416, 232], [446, 220]]) {
    r.shape.roundRect(x - 6, y - 9, 12, 18, 4, {
      fill: palette.accent, outline: palette.ink, width: 2.5,
    });
  }
}
