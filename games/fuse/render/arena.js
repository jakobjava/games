// The Hot Fuse arena: a night backdrop with faint stars, a grass platform
// with a chunky rim and quiet seeded decor, and the round obstacles drawn
// as stone pillars, a sandy pond and hedge clumps. Decor is built once per
// layout with a seeded rng, so a frame only draws paths.

import { alpha, palette, shade, tint } from '../../../src/gfx/palette.js';
import { createRng } from '../../../src/engine/rng.js';
import { arenaOf, getLayout } from '../arena.js';

const WIDTH = 1920;
const HEIGHT = 1080;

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
  return { x: 0, y: 0, w: WIDTH, h: HEIGHT };
}

/**
 * Trace a rounded rectangle path on the raw context.
 * @param {object} ctx - The canvas context.
 * @param {number} x - The left x.
 * @param {number} y - The top y.
 * @param {number} w - The width.
 * @param {number} h - The height.
 * @param {number} radius - The corner radius.
 * @returns {void}
 */
function roundRectPath(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

/**
 * Build the static decor for one layout: floor tufts, pebbles and flowers
 * kept clear of obstacles, plus per-obstacle speckle and ripple offsets.
 * @param {number} layoutIndex - The layout index.
 * @param {object} arena - The arena rectangle for this round.
 * @returns {object} The decor data for the layout.
 */
function buildDecor(layoutIndex, arena) {
  const rect = arenaOf(arena);
  const rng = createRng(`fuse-arena-decor-${layoutIndex}-${rect.width}x${rect.height}`);
  const obstacles = getLayout(layoutIndex, rect).obstacles;
  const clearOfObstacles = (x, y, margin) => obstacles.every((obstacle) => {
    const reach = obstacle.r + margin;
    return Math.hypot(x - obstacle.x, y - obstacle.y) >= reach;
  });

  const tufts = [];
  let tries = 0;
  while (tufts.length < 26 && tries < 300) {
    tries += 1;
    const x = rng.range(rect.x + 70, rect.x + rect.width - 70);
    const y = rng.range(rect.y + 70, rect.y + rect.height - 70);
    if (!clearOfObstacles(x, y, 46)) {
      continue;
    }
    const blades = [];
    const count = rng.int(3, 4);
    for (let blade = 0; blade < count; blade += 1) {
      blades.push({
        x1: x + rng.range(-7, 7),
        y1: y + rng.range(-2, 3),
        x2: x + rng.range(-9, 9),
        y2: y - rng.range(11, 19),
        light: rng.next() < 0.5,
      });
    }
    tufts.push({ blades });
  }

  const pebbles = [];
  tries = 0;
  while (pebbles.length < 14 && tries < 200) {
    tries += 1;
    const x = rng.range(rect.x + 80, rect.x + rect.width - 80);
    const y = rng.range(rect.y + 80, rect.y + rect.height - 80);
    if (!clearOfObstacles(x, y, 36)) {
      continue;
    }
    pebbles.push({ x, y, rx: rng.range(5, 10), ry: rng.range(3, 6) });
  }

  const flowers = [];
  tries = 0;
  while (flowers.length < 8 && tries < 200) {
    tries += 1;
    const x = rng.range(rect.x + 90, rect.x + rect.width - 90);
    const y = rng.range(rect.y + 90, rect.y + rect.height - 90);
    if (!clearOfObstacles(x, y, 44)) {
      continue;
    }
    flowers.push({ x, y, color: rng.pick([palette.accent, palette.text, palette.p7]) });
  }

  const obstacleDecor = obstacles.map((obstacle) => {
    const speckles = [];
    const speckleCount = obstacle.kind === 'pond' ? 0 : rng.int(4, 6);
    for (let index = 0; index < speckleCount; index += 1) {
      const angle = rng.range(0, Math.PI * 2);
      const dist = rng.range(0.25, 0.75) * obstacle.r;
      speckles.push({
        x: obstacle.x + Math.cos(angle) * dist,
        y: obstacle.y + Math.sin(angle) * dist,
        r: rng.range(2.5, 5),
        light: rng.next() < 0.5,
      });
    }
    const ripples = [];
    if (obstacle.kind === 'pond') {
      const rippleCount = rng.int(2, 3);
      for (let index = 0; index < rippleCount; index += 1) {
        ripples.push({
          x: obstacle.x + rng.range(-0.45, 0.45) * obstacle.r,
          y: obstacle.y + rng.range(-0.4, 0.45) * obstacle.r,
          r: rng.range(14, 26),
          start: rng.range(0, Math.PI * 2),
        });
      }
    }
    return { speckles, ripples };
  });

  const stars = [];
  for (let index = 0; index < 70; index += 1) {
    stars.push({ x: rng.range(10, WIDTH - 10), y: rng.range(10, HEIGHT - 10), r: rng.range(1.2, 2.6) });
  }

  return {
    tufts, pebbles, flowers, obstacleDecor, stars,
  };
}

const decorCache = new Map();

/**
 * Get the decor for a layout, building it once.
 * @param {number} layoutIndex - The layout index.
 * @param {object} arena - The arena rectangle for this round.
 * @returns {object} The decor data.
 */
function decorFor(layoutIndex, arena) {
  const rect = arenaOf(arena);
  const index = Number.isInteger(layoutIndex) ? layoutIndex : 0;
  const key = `${index}:${rect.width}x${rect.height}`;
  if (!decorCache.has(key)) {
    decorCache.set(key, buildDecor(index, rect));
  }
  return decorCache.get(key);
}

/**
 * Draw the night backdrop, platform and floor decor.
 * @param {object} r - The renderer drawing kit.
 * @param {object} decor - The layout decor.
 * @param {object} arena - The arena rectangle for this round.
 * @returns {void}
 */
function drawFloor(r, decor, arena) {
  const ctx = r.ctx;
  const rect = arenaOf(arena);
  const view = visibleRect(r);
  r.shape.rect(view.x, view.y, view.w, view.h, { fill: palette.night, outline: null, width: 0 });

  ctx.save();
  ctx.fillStyle = alpha(palette.text, 0.3);
  for (const star of decor.stars) {
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Soft platform shadow on the night, then the rim band, then the floor.
  ctx.save();
  ctx.fillStyle = alpha(palette.ink, 0.4);
  ctx.beginPath();
  ctx.ellipse(
    rect.x + rect.width / 2, rect.y + rect.height / 2 + 42,
    rect.width / 2 + 30, rect.height / 2 + 26,
    0, 0, Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  r.shape.roundRect(rect.x, rect.y + 16, rect.width, rect.height, rect.corner, {
    fill: shade(palette.grass, 0.42), outline: null, width: 0,
  });
  r.shape.roundRect(rect.x, rect.y, rect.width, rect.height, rect.corner, {
    fill: palette.grass, outline: null, width: 0,
  });

  // Quiet mowing bands, clipped to the rounded floor.
  ctx.save();
  roundRectPath(ctx, rect.x, rect.y, rect.width, rect.height, rect.corner);
  ctx.clip();
  ctx.fillStyle = alpha(tint(palette.grass, 0.25), 0.16);
  const bandWidth = rect.width / 8;
  for (let band = 1; band < 8; band += 2) {
    ctx.fillRect(rect.x + band * bandWidth, rect.y, bandWidth, rect.height);
  }
  // Pebble specks sit under the tufts and flowers.
  ctx.fillStyle = alpha(shade(palette.stone, 0.1), 0.5);
  for (const pebble of decor.pebbles) {
    ctx.beginPath();
    ctx.ellipse(pebble.x, pebble.y, pebble.rx, pebble.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.lineCap = 'round';
  for (const tuft of decor.tufts) {
    for (const blade of tuft.blades) {
      ctx.beginPath();
      ctx.moveTo(blade.x1, blade.y1);
      ctx.lineTo(blade.x2, blade.y2);
      ctx.strokeStyle = blade.light
        ? alpha(tint(palette.grass, 0.22), 0.8)
        : alpha(shade(palette.grass, 0.24), 0.8);
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
  ctx.restore();

  for (const flower of decor.flowers) {
    r.shape.circle(flower.x, flower.y, 4.5, { fill: flower.color, outline: null, width: 0 });
    r.shape.circle(flower.x, flower.y, 2, { fill: palette.accent, outline: null, width: 0 });
  }
}

/**
 * Draw one stone pillar: shaded base, lit top dome and speckles.
 * @param {object} r - The renderer drawing kit.
 * @param {object} obstacle - The obstacle circle.
 * @param {object} decor - The per-obstacle decor.
 * @returns {void}
 */
function drawPillar(r, obstacle, decor) {
  const { x, y, r: radius } = obstacle;
  r.shape.circle(x, y, radius, {
    fill: shade(palette.stone, 0.18), outline: palette.ink, width: 5,
  });
  // Flat top face with a rim ring and one soft highlight, so the pillar
  // reads as a stone column seen from above rather than a ball.
  r.shape.circle(x, y, radius * 0.74, {
    fill: tint(palette.stone, 0.14), outline: alpha(shade(palette.stone, 0.35), 0.7), width: 4,
  });
  r.shape.circle(x - radius * 0.3, y - radius * 0.38, radius * 0.26, {
    fill: alpha(tint(palette.stone, 0.42), 0.55), outline: null, width: 0,
  });
  for (const speckle of decor.speckles) {
    r.shape.circle(speckle.x, speckle.y, speckle.r * 0.8, {
      fill: speckle.light ? alpha(tint(palette.stone, 0.3), 0.45) : alpha(shade(palette.stone, 0.3), 0.45),
      outline: null, width: 0,
    });
  }
}

/**
 * Draw the pond: a sandy rim, water with a soft highlight and ripples.
 * @param {object} r - The renderer drawing kit.
 * @param {object} obstacle - The obstacle circle.
 * @param {object} decor - The per-obstacle decor.
 * @returns {void}
 */
function drawPond(r, obstacle, decor) {
  const ctx = r.ctx;
  const { x, y, r: radius } = obstacle;
  r.shape.circle(x, y, radius, {
    fill: palette.sand, outline: palette.ink, width: 4,
  });
  r.shape.circle(x, y, radius - 13, {
    fill: palette.water, outline: null, width: 0,
  });
  ctx.save();
  ctx.fillStyle = alpha(tint(palette.water, 0.4), 0.5);
  ctx.beginPath();
  ctx.ellipse(x - radius * 0.18, y - radius * 0.3, radius * 0.52, radius * 0.2, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = alpha(palette.text, 0.45);
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const ripple of decor.ripples) {
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, ripple.r, ripple.start, ripple.start + 1.9);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw one hedge clump: a dark leafy disc with lit humps and speckles.
 * @param {object} r - The renderer drawing kit.
 * @param {object} obstacle - The obstacle circle.
 * @param {object} decor - The per-obstacle decor.
 * @returns {void}
 */
function drawBush(r, obstacle, decor) {
  const { x, y, r: radius } = obstacle;
  const humps = [
    { dx: -0.32, dy: -0.18, s: 0.52 },
    { dx: 0.3, dy: -0.26, s: 0.46 },
    { dx: 0.05, dy: 0.3, s: 0.55 },
  ];
  r.shape.circle(x, y, radius, {
    fill: shade(palette.grass, 0.3), outline: palette.ink, width: 3,
  });
  for (const hump of humps) {
    r.shape.circle(x + hump.dx * radius, y + hump.dy * radius, radius * hump.s, {
      fill: shade(palette.grass, 0.16), outline: null, width: 0,
    });
  }
  r.shape.circle(x - radius * 0.28, y - radius * 0.34, radius * 0.3, {
    fill: alpha(tint(palette.grass, 0.2), 0.7), outline: null, width: 0,
  });
  for (const speckle of decor.speckles) {
    r.shape.circle(speckle.x, speckle.y, speckle.r * 0.8, {
      fill: speckle.light ? alpha(tint(palette.grass, 0.3), 0.45) : alpha(shade(palette.grass, 0.4), 0.45),
      outline: null, width: 0,
    });
  }
}

/**
 * Draw the backdrop, arena floor and every obstacle of the layout.
 * @param {object} r - The renderer drawing kit.
 * @param {number} layoutIndex - The arena layout index.
 * @param {object} [arena] - The arena rectangle for this round.
 * @returns {void}
 */
export function drawArena(r, layoutIndex, arena) {
  const rect = arenaOf(arena);
  const layout = getLayout(layoutIndex, rect);
  const decor = decorFor(layoutIndex, rect);
  drawFloor(r, decor, rect);

  for (const obstacle of layout.obstacles) {
    if (typeof r.shadow === 'function') {
      r.shadow(obstacle.x, obstacle.y + obstacle.r * 0.62, obstacle.r * 0.95, { alpha: 0.22 });
    }
  }
  layout.obstacles.forEach((obstacle, index) => {
    const obstacleDecor = decor.obstacleDecor[index] || { speckles: [], ripples: [] };
    if (obstacle.kind === 'pond') {
      drawPond(r, obstacle, obstacleDecor);
    } else if (obstacle.kind === 'bush') {
      drawBush(r, obstacle, obstacleDecor);
    } else {
      drawPillar(r, obstacle, obstacleDecor);
    }
  });
}
