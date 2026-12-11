// Per-kart animation poses and fading skid marks for Drift Derby.
// Poses (smoothed steering, slip, landing and bump timing) are kept
// between frames so karts.js can draw lean and squash; skid segments
// are recorded from the rear wheels while a kart slides.

import { clamp, wrapAngle } from '../../../src/engine/math.js';
import { palette } from '../../../src/gfx/palette.js';

const SKID_LIFE = 6;
const MAX_SKID_SEGMENTS = 640;

const poseById = new Map();
const skidLastById = new Map();
const skidSegments = [];

/**
 * Get (creating if needed) the animation pose kept for one kart.
 * @param {string} id - The kart id.
 * @returns {object} The pose record.
 */
function ensurePose(id) {
  let pose = poseById.get(id);
  if (!pose) {
    pose = {
      x: 0, y: 0, a: 0, seen: false, seenAt: -1,
      steer: 0, speed: 0, slip: 0, airborne: false, wasAirborne: false,
      bumpAt: -99, wallAt: -99, landAt: -99,
      nextSparkAt: 0,
    };
    poseById.set(id, pose);
  }
  return pose;
}

/**
 * Forget every kart pose and skid mark (new race or new track).
 * @returns {void}
 */
export function resetKartMemory() {
  poseById.clear();
  skidLastById.clear();
  skidSegments.length = 0;
}

/**
 * Note a bump involving a kart, for its hurt squash.
 * @param {string} id - The kart id.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function noteKartBump(id, now) {
  if (typeof id === 'string') ensurePose(id).bumpAt = now;
}

/**
 * Note a wall hit for a kart, for its hurt squash.
 * @param {string} id - The kart id.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function noteKartWall(id, now) {
  if (typeof id === 'string') ensurePose(id).wallAt = now;
}

/**
 * Refresh one kart pose from the current view values: smoothed steering
 * from the yaw rate, speed, slip angle and landing detection.
 * @param {object} kart - The view kart.
 * @param {number} now - The render time in seconds.
 * @returns {object} The pose record.
 */
export function updatePose(kart, now) {
  const pose = ensurePose(kart.id);
  if (pose.seenAt === now) return pose;
  const angle = typeof kart.a === 'number' ? kart.a : 0;
  const vx = typeof kart.vx === 'number' ? kart.vx : 0;
  const vy = typeof kart.vy === 'number' ? kart.vy : 0;
  pose.speed = Math.hypot(vx, vy);
  pose.slip = pose.speed > 90 ? wrapAngle(Math.atan2(vy, vx) - angle) : 0;
  if (now > pose.seenAt && pose.seen) {
    const dt = Math.max(0.001, now - pose.seenAt);
    const yawRate = clamp(wrapAngle(angle - pose.a) / dt, -6, 6);
    const steerTarget = clamp(yawRate * 0.16, -0.5, 0.5);
    pose.steer += (steerTarget - pose.steer) * 0.4;
  } else {
    pose.steer *= 0.8;
  }
  pose.wasAirborne = pose.airborne;
  pose.airborne = (kart.h || 0) > 0;
  // Remember the longest hop of this flight (driver hops and jump-pad
  // launches differ) so the lift arc scales to the flight actually taken.
  pose.maxHop = pose.airborne ? Math.max(pose.maxHop || 0, kart.h || 0) : 0;
  if (pose.seen && pose.wasAirborne && !pose.airborne) pose.landAt = now;
  pose.x = kart.x;
  pose.y = kart.y;
  pose.a = angle;
  pose.seen = true;
  pose.seenAt = now;
  return pose;
}

/**
 * Feed one kart into the skid-mark trail: while it slides on the ground,
 * record segments between the rear wheel positions over time.
 * @param {object} kart - The view kart.
 * @param {object} pose - The refreshed pose.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function updateSkidTrail(kart, pose, now) {
  const sliding = pose.speed > 190 && !pose.airborne
    && (kart.drift || Math.abs(pose.slip) > 0.16);
  let last = skidLastById.get(kart.id);
  if (!sliding) {
    if (last) lastSkidWheels(kart.id, null);
    return;
  }
  if (!last) {
    last = { left: null, right: null };
    skidLastById.set(kart.id, last);
  }
  const fx = Math.cos(pose.a);
  const fy = Math.sin(pose.a);
  const nx = -fy;
  const ny = fx;
  const rearX = kart.x - fx * 27;
  const rearY = kart.y - fy * 27;
  const wheels = {
    left: { x: rearX + nx * 19, y: rearY + ny * 19 },
    right: { x: rearX - nx * 19, y: rearY - ny * 19 },
  };
  for (const side of ['left', 'right']) {
    const previous = last[side];
    const wheel = wheels[side];
    if (previous) {
      const dist = Math.hypot(wheel.x - previous.x, wheel.y - previous.y);
      if (dist > 4 && dist < 240) {
        skidSegments.push({
          x1: previous.x, y1: previous.y, x2: wheel.x, y2: wheel.y, born: now,
          level: Math.round(typeof kart.lvl === 'number' ? kart.lvl : 0),
        });
        while (skidSegments.length > MAX_SKID_SEGMENTS) skidSegments.shift();
      }
    }
    last[side] = wheel;
  }
}

/**
 * Set the last skid wheel positions for one kart.
 * @param {string} id - The kart id.
 * @param {?object} wheels - The last wheel points, or null to break the trail.
 * @returns {void}
 */
function lastSkidWheels(id, wheels) {
  if (wheels) skidLastById.set(id, wheels);
  else skidLastById.delete(id);
}

/**
 * Update skid trails for every kart and drop expired marks.
 * @param {object} view - The interpolated snapshot.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function updateSkids(view, now) {
  const seen = new Set(((view && view.karts) || []).map((kart) => kart.id));
  for (const id of poseById.keys()) {
    if (!seen.has(id)) poseById.delete(id);
  }
  const cutoff = now - SKID_LIFE;
  let expired = 0;
  while (expired < skidSegments.length && skidSegments[expired].born < cutoff) {
    expired += 1;
  }
  if (expired > 0) skidSegments.splice(0, expired);
  for (const kart of (view && view.karts) || []) {
    updateSkidTrail(kart, updatePose(kart, now), now);
  }
}

/**
 * Draw the fading skid marks, batched by age so the road stays cheap.
 * @param {object} r - The renderer drawing kit.
 * @param {number} now - The render time in seconds.
 * @param {number} [level] - Driving level to draw; omitted draws all.
 * @returns {void}
 */
export function drawSkids(r, now, level) {
  if (!r || skidSegments.length === 0) return;
  const ctx = r.ctx;
  const buckets = [];
  for (let index = 0; index < 8; index += 1) buckets.push([]);
  for (const segment of skidSegments) {
    if (level !== undefined && level !== null && (segment.level || 0) !== level) continue;
    const age = now - segment.born;
    if (age < 0 || age > SKID_LIFE) continue;
    const fraction = 1 - age / SKID_LIFE;
    buckets[Math.min(7, Math.floor(fraction * 8))].push(segment);
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8.5;
  ctx.strokeStyle = palette.ink;
  for (let bucket = 0; bucket < buckets.length; bucket += 1) {
    if (buckets[bucket].length === 0) continue;
    ctx.globalAlpha = 0.05 + 0.26 * ((bucket + 0.5) / 8);
    ctx.beginPath();
    for (const segment of buckets[bucket]) {
      ctx.moveTo(segment.x1, segment.y1);
      ctx.lineTo(segment.x2, segment.y2);
    }
    ctx.stroke();
  }
  ctx.restore();
}
