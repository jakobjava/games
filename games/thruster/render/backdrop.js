// The space backdrop: a dark void, three parallax star layers, soft
// nebula clouds and a few calm planets drifting past. Seeded once, so
// every machine paints the same sky; positions are pure functions of
// the camera x, wrapped into the visible span.

import { alpha, mix, palette, shade, tint } from '../../../src/gfx/palette.js';
import { createRng } from '../../../src/engine/rng.js';

const WIDTH = 1920;
const HEIGHT = 1080;

/**
 * Positive modulo for wrapping sky positions.
 * @param {number} value - The value to wrap.
 * @param {number} span - The wrap span.
 * @returns {number} The wrapped value in [0, span).
 */
function wrapMod(value, span) {
  const wrapped = value % span;
  return wrapped < 0 ? wrapped + span : wrapped;
}

/**
 * Build the seeded sky: star layers, nebula puffs and planets.
 * @returns {object} The backdrop data.
 */
function buildSky() {
  const rng = createRng('thruster-backdrop');
  const layers = [
    { factor: 0.16, count: 70, rMin: 1.1, rMax: 2.0, alpha: 0.45, sparkle: 0 },
    { factor: 0.38, count: 48, rMin: 1.5, rMax: 2.6, alpha: 0.65, sparkle: 0.12 },
    { factor: 0.62, count: 30, rMin: 2.0, rMax: 3.4, alpha: 0.9, sparkle: 0.3 },
  ];
  const stars = [];
  for (const layer of layers) {
    for (let index = 0; index < layer.count; index += 1) {
      stars.push({
        x: rng.range(0, 2600),
        y: rng.range(16, HEIGHT - 16),
        r: rng.range(layer.rMin, layer.rMax),
        factor: layer.factor,
        alpha: layer.alpha,
        phase: rng.range(0, Math.PI * 2),
        sparkle: rng.chance(layer.sparkle),
      });
    }
  }

  const puffTemplate = [
    { x: 0, y: 8, rx: 150, ry: 46 },
    { x: -105, y: 10, rx: 92, ry: 36 },
    { x: 110, y: 12, rx: 98, ry: 40 },
    { x: -55, y: -22, rx: 88, ry: 44 },
    { x: 30, y: -30, rx: 104, ry: 50 },
    { x: 85, y: -14, rx: 76, ry: 38 },
  ];
  const nebulaLayers = [
    { factor: 0.1, color: palette.props.travel, alpha: 0.07, count: 5 },
    { factor: 0.22, color: palette.props.bounce, alpha: 0.06, count: 5 },
    { factor: 0.34, color: palette.p5, alpha: 0.05, count: 4 },
  ];
  const nebulae = [];
  for (const layer of nebulaLayers) {
    for (let index = 0; index < layer.count; index += 1) {
      const scaleJitter = rng.range(0.8, 1.6);
      nebulae.push({
        x: rng.range(0, 2800),
        y: rng.range(120, HEIGHT - 120),
        factor: layer.factor,
        color: layer.color,
        alpha: layer.alpha,
        puffs: puffTemplate.map((puff) => ({
          x: puff.x * scaleJitter + rng.range(-12, 12),
          y: puff.y * scaleJitter + rng.range(-6, 6),
          rx: puff.rx * scaleJitter,
          ry: puff.ry * scaleJitter,
        })),
      });
    }
  }

  const planetColors = [
    palette.water, palette.props.travel, palette.sand,
    palette.p3, palette.ice, palette.p4,
  ];
  const planets = [];
  for (let index = 0; index < 6; index += 1) {
    planets.push({
      x: rng.range(0, 2700),
      y: rng.range(130, HEIGHT - 130),
      r: rng.range(17, 42),
      factor: rng.range(0.12, 0.22),
      color: rng.pick(planetColors),
      ring: index % 3 === 0,
      bandY: rng.range(-0.3, 0.3),
    });
  }
  return { stars, nebulae, planets };
}

const SKY = buildSky();

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area.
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
 * Draw one distant planet: a small, dim, desaturated disc with a faint
 * band and optional ring. Planets are pure background: no ink outline,
 * low contrast and slow parallax, so they never read as obstacles.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - Centre x (screen space).
 * @param {number} y - Centre y.
 * @param {object} planet - The planet record.
 * @returns {void}
 */
function drawPlanet(r, x, y, planet) {
  const ctx = r.ctx;
  const calm = mix(planet.color, palette.surface2, 0.62);
  if (planet.ring && typeof ctx.ellipse === 'function') {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, planet.r * 1.7, planet.r * 0.42, -0.32, 0, Math.PI * 2);
    ctx.strokeStyle = alpha(mix(palette.accent, palette.surface2, 0.5), 0.3);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, planet.r, 0, Math.PI * 2);
  ctx.fillStyle = alpha(calm, 0.38);
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = alpha(shade(calm, 0.25), 0.16);
  ctx.fillRect(x - planet.r, y + planet.bandY * planet.r - planet.r * 0.14,
    planet.r * 2, planet.r * 0.28);
  ctx.fillStyle = alpha(tint(calm, 0.3), 0.14);
  ctx.fillRect(x - planet.r, y + planet.bandY * planet.r + planet.r * 0.18,
    planet.r * 2, planet.r * 0.1);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x - planet.r * 0.38, y - planet.r * 0.4, planet.r * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = alpha(palette.text, 0.16);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw the space backdrop in screen space: void, nebulae, planets, stars.
 * @param {object} r - The renderer drawing kit.
 * @param {number} camX - The camera left edge in world x.
 * @param {number} time - The render clock in seconds.
 * @returns {void}
 */
export function drawBackdrop(r, camX, time) {
  const ctx = r.ctx;
  const rect = visibleRect(r);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: palette.void, outline: null, width: 0,
  });
  const span = rect.w + 700;
  const left = rect.x - 350;

  // Nebula clouds: stepped ellipses (wide and faint outside, smaller
  // and stronger inside) so the edges dissolve instead of stamping.
  for (const cloud of SKY.nebulae) {
    const x = left + wrapMod(cloud.x - camX * cloud.factor, span);
    ctx.save();
    for (const puff of cloud.puffs) {
      for (const [scaleStep, alphaStep] of [[1, 0.4], [0.7, 0.7], [0.42, 1]]) {
        ctx.beginPath();
        ctx.ellipse(
          x + puff.x, cloud.y + puff.y,
          puff.rx * scaleStep, puff.ry * scaleStep, 0, 0, Math.PI * 2,
        );
        ctx.fillStyle = alpha(cloud.color, cloud.alpha * alphaStep);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Planets sit between the nebulae and the stars.
  for (const planet of SKY.planets) {
    const x = left + wrapMod(planet.x - camX * planet.factor, span);
    if (x < rect.x - planet.r * 2 || x > rect.x + rect.w + planet.r * 2) {
      continue;
    }
    drawPlanet(r, x, planet.y, planet);
  }

  // Stars in three parallax layers, batched by fill style.
  ctx.save();
  let currentAlpha = -1;
  for (const star of SKY.stars) {
    const twinkle = star.sparkle ? 0.75 + 0.25 * Math.sin(time * 2 + star.phase) : 1;
    const starAlpha = Math.round(star.alpha * twinkle * 100) / 100;
    if (starAlpha !== currentAlpha) {
      ctx.fillStyle = alpha(palette.text, starAlpha);
      currentAlpha = starAlpha;
    }
    const x = left + wrapMod(star.x - camX * star.factor, span);
    ctx.beginPath();
    ctx.arc(x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
    if (star.sparkle) {
      drawSparkle(ctx, x, star.y, star.r * 3.2, starAlpha);
    }
  }
  ctx.restore();
}

/**
 * Draw a tiny four-point sparkle cross around a bright star.
 * @param {object} ctx - The canvas context.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} reach - Half-length of the cross arms.
 * @param {number} starAlpha - The star alpha to match.
 * @returns {void}
 */
function drawSparkle(ctx, x, y, reach, starAlpha) {
  ctx.save();
  ctx.strokeStyle = alpha(palette.text, starAlpha * 0.7);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - reach, y);
  ctx.lineTo(x + reach, y);
  ctx.moveTo(x, y - reach);
  ctx.lineTo(x, y + reach);
  ctx.stroke();
  ctx.restore();
}
