// Precomputed animation points for Chaos Golf elements: where water
// ripples sit, where ice glints sparkle, and the base grids that slope
// arrows and conveyor chevrons drift along. Built once per hole and
// cached, so the frame loop never allocates to place them.

import { clamp } from '../../../src/engine/math.js';
import { createRng } from '../../../src/engine/rng.js';
import { pointInShape } from '../geometry.js';
import * as paint from './paint.js';

const animationCache = new Map();

/**
 * Collect evenly spaced points inside a shape.
 * @param {object} shape - The shape to sample.
 * @param {number} spacing - The grid spacing.
 * @param {Array} out - The point list to append to.
 * @returns {void}
 */
function gridPoints(shape, spacing, out) {
  const bounds = paint.shapeBounds(shape);
  const rowOffset = (Math.floor(bounds.minY / spacing) % 2) * spacing * 0.5;
  for (let y = bounds.minY + spacing * 0.5; y < bounds.maxY; y += spacing) {
    for (let x = bounds.minX + spacing * 0.5 + rowOffset; x < bounds.maxX; x += spacing) {
      if (pointInShape({ x, y }, shape)) out.push({ x, y });
    }
  }
}

/**
 * Collect seeded random points inside a shape.
 * @param {object} shape - The shape to sample.
 * @param {number} count - How many points to place.
 * @param {object} rng - The seeded rng.
 * @param {Array} out - The point list to append to.
 * @returns {void}
 */
function scatteredPoints(shape, count, rng, out) {
  const bounds = paint.shapeBounds(shape);
  let placed = 0;
  let tries = 0;
  while (placed < count && tries < count * 8) {
    tries += 1;
    const x = rng.range(bounds.minX + 12, bounds.maxX - 12);
    const y = rng.range(bounds.minY + 12, bounds.maxY - 12);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (!pointInShape({ x, y }, shape)) continue;
    out.push({ x, y, phase: rng.range(0, Math.PI * 2), size: rng.range(0.7, 1.3) });
    placed += 1;
  }
}

/**
 * Build (and cache) the animation points for a hole.
 * @param {object} hole - The hole definition.
 * @param {object} prep - The prepared hole geometry.
 * @returns {object} The animation point sets.
 */
export function animationData(hole, prep) {
  const cached = animationCache.get(hole.id);
  if (cached) return cached;
  const rng = createRng(`anim-${hole.id}`);
  const data = { ripples: [], glints: [], slopeArrows: [], conveyorChevrons: [] };

  for (const shape of prep.waters) {
    const bounds = paint.shapeBounds(shape);
    const area = Math.max(0, bounds.maxX - bounds.minX) * Math.max(0, bounds.maxY - bounds.minY);
    const points = [];
    scatteredPoints(shape, Math.round(clamp(area / 22000, 3, 12)), rng, points);
    for (const point of points) data.ripples.push(point);
  }
  for (const shape of prep.ices) {
    const bounds = paint.shapeBounds(shape);
    const area = Math.max(0, bounds.maxX - bounds.minX) * Math.max(0, bounds.maxY - bounds.minY);
    const points = [];
    scatteredPoints(shape, Math.round(clamp(area / 30000, 3, 10)), rng, points);
    for (const point of points) data.glints.push(point);
  }
  for (const zone of prep.slopes) {
    if (!zone.shape) continue;
    const magnitude = Math.hypot(zone.ax, zone.ay) || 1;
    const points = [];
    gridPoints(zone.shape, 88, points);
    for (const point of points) {
      data.slopeArrows.push({
        x: point.x, y: point.y,
        dx: zone.ax / magnitude, dy: zone.ay / magnitude,
        phase: (point.x * zone.ax + point.y * zone.ay) / magnitude,
      });
    }
  }
  for (const zone of prep.conveyors) {
    if (!zone.shape) continue;
    const magnitude = Math.hypot(zone.ax, zone.ay) || 1;
    const points = [];
    gridPoints(zone.shape, 82, points);
    for (const point of points) {
      data.conveyorChevrons.push({
        x: point.x, y: point.y,
        dx: zone.ax / magnitude, dy: zone.ay / magnitude,
        phase: (point.x * zone.ax + point.y * zone.ay) / magnitude,
      });
    }
  }
  animationCache.set(hole.id, data);
  return data;
}

