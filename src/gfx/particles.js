import { createRng } from '../engine/rng.js';
import { palette } from './palette.js';

const DEFAULT_SPEED = [120, 320];
const DEFAULT_SIZE = [4, 9];
const DEFAULT_LIFE = [0.35, 0.7];
const FULL_CIRCLE = Math.PI * 2;

/**
 * Read a range option that may be a number, a [min, max] pair, or missing.
 * @param {number|number[]} value - The option value.
 * @param {number[]} fallback - The [min, max] pair to use when missing.
 * @returns {number[]} The [min, max] pair.
 */
function rangeOption(value, fallback) {
  if (Array.isArray(value)) {
    const low = typeof value[0] === 'number' ? value[0] : fallback[0];
    const high = typeof value[1] === 'number' ? value[1] : fallback[1];
    return [Math.min(low, high), Math.max(low, high)];
  }
  if (typeof value === 'number') {
    return [value, value];
  }
  return [fallback[0], fallback[1]];
}

/**
 * Create a particle system with a fixed pool. Particles are pre-allocated
 * once, so bursts never allocate per particle, and randomness comes from a
 * seeded rng. When the pool is full the oldest particles are replaced.
 * @param {object} [opts] - Max pool size (default 1500) and seed (default 1).
 * @returns {object} The particle system: burst, update, draw, clear and count.
 */
export function createParticles(opts = {}) {
  const requestedMax = opts.max ?? 1500;
  const capacity = typeof requestedMax === 'number' && requestedMax > 0 ? Math.floor(requestedMax) : 0;
  const rng = createRng(opts.seed ?? 1);

  const pool = [];
  for (let index = 0; index < capacity; index += 1) {
    pool.push({
      alive: false,
      x: 0,
      y: 0,
      velocityX: 0,
      velocityY: 0,
      angle: 0,
      spinVelocity: 0,
      size: 0,
      age: 0,
      lifeSpan: 1,
      gravity: 0,
      drag: 0,
      color: palette.accent,
      shape: 'circle',
    });
  }

  let nextIndex = 0;
  let aliveCount = 0;

  /**
   * Emit a burst of particles from a point.
   * @param {number} x - The burst centre x.
   * @param {number} y - The burst centre y.
   * @param {object} [burstOpts] - Count, color/colors, shape, speed, direction,
   *   spread, size, life, gravity, drag and spin options.
   * @returns {void}
   */
  function burst(x, y, burstOpts = {}) {
    if (capacity === 0) {
      return;
    }
    const count = Math.max(0, Math.floor(typeof burstOpts.count === 'number' ? burstOpts.count : 12));
    const colors = Array.isArray(burstOpts.colors) && burstOpts.colors.length > 0
      ? burstOpts.colors
      : [burstOpts.color ?? palette.accent];
    const shape = typeof burstOpts.shape === 'string' ? burstOpts.shape : 'circle';
    const [speedLow, speedHigh] = rangeOption(burstOpts.speed, DEFAULT_SPEED);
    const [sizeLow, sizeHigh] = rangeOption(burstOpts.size, DEFAULT_SIZE);
    const [lifeLow, lifeHigh] = rangeOption(burstOpts.life, DEFAULT_LIFE);
    const direction = burstOpts.direction ?? 0;
    const spread = burstOpts.spread ?? FULL_CIRCLE;
    const gravity = burstOpts.gravity ?? 0;
    const drag = burstOpts.drag ?? 2;
    const spin = burstOpts.spin ?? 0;

    for (let index = 0; index < count; index += 1) {
      const particle = pool[nextIndex];
      nextIndex = (nextIndex + 1) % capacity;
      if (!particle.alive) {
        aliveCount += 1;
      }

      const angle = direction + rng.range(-spread / 2, spread / 2);
      const speed = rng.range(speedLow, speedHigh);

      particle.alive = true;
      particle.x = x;
      particle.y = y;
      particle.velocityX = Math.cos(angle) * speed;
      particle.velocityY = Math.sin(angle) * speed;
      particle.angle = rng.range(0, FULL_CIRCLE);
      particle.spinVelocity = spin === 0 ? 0 : rng.range(-spin, spin);
      particle.size = rng.range(sizeLow, sizeHigh);
      particle.age = 0;
      particle.lifeSpan = Math.max(0.01, rng.range(lifeLow, lifeHigh));
      particle.gravity = gravity;
      particle.drag = drag;
      particle.color = rng.pick(colors);
      particle.shape = shape;
    }
  }

  /**
   * Advance every live particle by dt seconds.
   * @param {number} dt - The elapsed time in seconds.
   * @returns {void}
   */
  function update(dt) {
    const step = typeof dt === 'number' && dt > 0 ? dt : 0;
    if (step === 0) {
      return;
    }
    for (let index = 0; index < pool.length; index += 1) {
      const particle = pool[index];
      if (!particle.alive) {
        continue;
      }
      particle.age += step;
      if (particle.age >= particle.lifeSpan) {
        particle.alive = false;
        aliveCount -= 1;
        continue;
      }
      particle.velocityY += particle.gravity * step;
      if (particle.drag !== 0) {
        const dragFactor = Math.exp(-particle.drag * step);
        particle.velocityX *= dragFactor;
        particle.velocityY *= dragFactor;
      }
      particle.x += particle.velocityX * step;
      particle.y += particle.velocityY * step;
      particle.angle += particle.spinVelocity * step;
    }
  }

  /**
   * Draw one particle. Size and alpha shrink/fade over the last 40% of life.
   * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
   * @param {object} particle - The particle to draw.
   * @param {number} fade - The 0 to 1 shrink/fade factor.
   * @returns {void}
   */
  function drawParticle(ctx, particle, fade) {
    const size = particle.size * fade;
    ctx.globalAlpha = fade;
    if (particle.shape === 'spark') {
      const velocityAngle = Math.atan2(particle.velocityY, particle.velocityX);
      const angle = particle.velocityX === 0 && particle.velocityY === 0
        ? particle.angle
        : velocityAngle;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      ctx.beginPath();
      ctx.moveTo(particle.x - cos * size * 2, particle.y - sin * size * 2);
      ctx.lineTo(particle.x + cos * size * 0.8, particle.y + sin * size * 0.8);
      ctx.strokeStyle = particle.color;
      ctx.lineWidth = Math.max(1, size * 0.35);
      ctx.lineCap = 'round';
      ctx.stroke();
      return;
    }
    ctx.fillStyle = particle.color;
    if (particle.shape === 'square') {
      const half = size * 0.9;
      const cos = Math.cos(particle.angle);
      const sin = Math.sin(particle.angle);
      ctx.beginPath();
      ctx.moveTo(particle.x - half * cos + half * sin, particle.y - half * sin - half * cos);
      ctx.lineTo(particle.x + half * cos + half * sin, particle.y + half * sin - half * cos);
      ctx.lineTo(particle.x + half * cos - half * sin, particle.y + half * sin + half * cos);
      ctx.lineTo(particle.x - half * cos - half * sin, particle.y - half * sin + half * cos);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (particle.shape === 'star') {
      const outer = size * 1.3;
      const inner = outer * 0.45;
      ctx.beginPath();
      for (let point = 0; point < 10; point += 1) {
        const pointAngle = particle.angle - Math.PI / 2 + (point * Math.PI) / 5;
        const radius = point % 2 === 0 ? outer : inner;
        const pointX = particle.x + Math.cos(pointAngle) * radius;
        const pointY = particle.y + Math.sin(pointAngle) * radius;
        if (point === 0) {
          ctx.moveTo(pointX, pointY);
        } else {
          ctx.lineTo(pointX, pointY);
        }
      }
      ctx.closePath();
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, size, 0, FULL_CIRCLE);
    ctx.fill();
  }

  /**
   * Draw every live particle.
   * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
   * @returns {void}
   */
  function draw(ctx) {
    if (!ctx || aliveCount === 0) {
      return;
    }
    const canSave = typeof ctx.save === 'function' && typeof ctx.restore === 'function';
    if (canSave) {
      ctx.save();
    }
    for (let index = 0; index < pool.length; index += 1) {
      const particle = pool[index];
      if (!particle.alive) {
        continue;
      }
      const remaining = 1 - particle.age / particle.lifeSpan;
      const fade = remaining < 0.4 ? Math.max(0, remaining / 0.4) : 1;
      if (fade <= 0) {
        continue;
      }
      drawParticle(ctx, particle, fade);
    }
    if (canSave) {
      ctx.restore();
    } else {
      ctx.globalAlpha = 1;
    }
  }

  /**
   * Remove every particle from the pool.
   * @returns {void}
   */
  function clear() {
    for (let index = 0; index < pool.length; index += 1) {
      pool[index].alive = false;
    }
    aliveCount = 0;
    nextIndex = 0;
  }

  return {
    burst,
    update,
    draw,
    clear,
    get count() {
      return aliveCount;
    },
  };
}
