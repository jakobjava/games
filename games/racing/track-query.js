// Track surface, wall, gate and spawn queries over the built centerline
// in track.js. Split out so each file stays focused: track.js builds and
// samples the spline, this file answers what is under a kart and where
// the walls and gates are.

import { segmentIntersect } from '../../src/engine/collide.js';
import { pointInProp, propsAtPoint, surfaceAt as propsSurfaceLib } from '../../src/props/index.js';
import { KART_RADIUS } from './kart.js';
import { SURFACES, distanceToPolyline, nearestOnTrack, sampleAtDistance } from './track.js';

/**
 * The shortcut a point sits in, if any.
 * @param {object} track - The runtime track.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {?object} The shortcut plus distance to its centerline.
 */
export function shortcutAt(track, x, y) {
  let best = null;
  for (const shortcut of track.shortcuts) {
    const found = distanceToPolyline(shortcut.points, x, y);
    if (!best || found.dist < best.dist) {
      best = { shortcut, dist: found.dist, x: found.x, y: found.y };
    }
  }
  return best;
}

/**
 * Arc position of a point along a shortcut polyline.
 * @param {object} shortcut - The runtime shortcut (points and cum).
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {number} Arc length along the shortcut.
 */
export function shortcutArcAtPoint(shortcut, x, y) {
  const found = distanceToPolyline(shortcut.points, x, y);
  const cum = shortcut.cum || [0];
  const segLen = (cum[found.seg + 1] || (cum[found.seg] || 0)) - (cum[found.seg] || 0);
  return (cum[found.seg] || 0) + segLen * found.t;
}

/**
 * Point and tangent on a shortcut polyline at an arc length.
 * @param {object} shortcut - The runtime shortcut (points and cum).
 * @param {number} arc - Arc length along the shortcut.
 * @returns {{x: number, y: number, tx: number, ty: number}} The point.
 */
export function pointAlongShortcut(shortcut, arc) {
  const points = shortcut.points;
  const cum = shortcut.cum || [0];
  const total = cum[cum.length - 1] || 0;
  const clamped = Math.max(0, Math.min(total, arc));
  let seg = 0;
  while (seg < cum.length - 2 && cum[seg + 1] < clamped) seg += 1;
  const segLen = Math.max(1, (cum[seg + 1] || clamped) - (cum[seg] || 0));
  const t = Math.max(0, Math.min(1, (clamped - (cum[seg] || 0)) / segLen));
  const a = points[seg];
  const b = points[Math.min(points.length - 1, seg + 1)];
  let tx = b.x - a.x;
  let ty = b.y - a.y;
  const len = Math.hypot(tx, ty) || 1;
  tx /= len;
  ty /= len;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, tx, ty };
}

/**
 * Surface under a point, with grip and speed factors for kart physics.
 * @param {object} track - The runtime track.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [hint] - Nearby sample index for the track search.
 * @returns {object} Surface info including the nearest centerline data.
 */
export function surfaceAt(track, x, y, hint) {
  const nearest = nearestOnTrack(track, x, y, hint);
  const shortcut = shortcutAt(track, x, y);
  if (shortcut && shortcut.dist <= shortcut.shortcut.w) {
    const surface = shortcut.shortcut.surface;
    return {
      surface,
      props: SURFACES[surface] || SURFACES.dirt,
      onRoad: false,
      shortcut: shortcut.shortcut,
      nearest,
    };
  }
  for (const zone of track.zones) {
    if (Math.hypot(x - zone.x, y - zone.y) <= zone.r) {
      return {
        surface: zone.surface,
        props: SURFACES[zone.surface] || SURFACES.grass,
        onRoad: false,
        shortcut: null,
        nearest,
      };
    }
  }
  const onRoad = Math.abs(nearest.lateral) <= nearest.w;
  const surface = onRoad ? track.roadSurface : track.offSurface;
  return {
    surface,
    props: SURFACES[surface] || SURFACES.road,
    onRoad,
    shortcut: null,
    nearest,
  };
}

/**
 * Kart surface imposed by a props surface zone or pit at a point.
 * Ice, mud and water props report through the library query; a pit
 * (a lava pool or a gap a jump pad clears) slows grounded karts like
 * the lava surface. Returns null on plain ground.
 * @param {Array<object>} props - Live props from the library.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {?{surface: string, props: object}} Kart surface info.
 */
export function propSurfaceAt(props, x, y) {
  if (!Array.isArray(props) || props.length === 0) return null;
  const zone = propsSurfaceLib(props, x, y);
  if (zone && SURFACES[zone.type]) {
    return { surface: zone.type, props: SURFACES[zone.type] };
  }
  for (const prop of propsAtPoint(props, x, y)) {
    if (prop.type === 'pit' && pointInProp(prop, x, y, false, 0)) {
      return { surface: 'lava', props: SURFACES.lava };
    }
  }
  return null;
}

/**
 * Boost pad under a point, if any, optionally on one driving level.
 * @param {object} track - The runtime track.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [level] - Driving level to match, when given.
 * @returns {?object} The pad, or null.
 */
export function padAt(track, x, y, level) {
  for (const pad of track.pads) {
    if (typeof level === 'number' && (pad.trackLevel || 0) !== level) continue;
    if (Math.hypot(x - pad.x, y - pad.y) <= pad.r) return pad;
  }
  return null;
}

/**
 * Jump pad under a point, if any, optionally on one driving level.
 * @param {object} track - The runtime track.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [level] - Driving level to match, when given.
 * @returns {?object} The jump pad, or null.
 */
export function jumpAt(track, x, y, level) {
  for (const jump of track.jumps) {
    if (typeof level === 'number' && (jump.trackLevel || 0) !== level) continue;
    if (Math.hypot(x - jump.x, y - jump.y) <= jump.r) return jump;
  }
  return null;
}

/**
 * Slide a kart along the track walls (main corridor or a shortcut
 * corridor). The wall only removes the velocity component that points
 * into it (with a small restitution bounce); the component along the
 * wall is kept, so a kart scraping a wall keeps rolling instead of
 * stopping dead. Corners read rounded because the wall limit follows
 * the interpolated nearest segment of the smooth centerline (and
 * shortcut polylines are corner-cut when the track is built), so a
 * kart sliding through a hairpin apex follows a smooth arc.
 * @param {object} track - The runtime track.
 * @param {object} kart - The kart-like object to mutate (x, y, vx, vy).
 * @param {number} [radius] - Kart collision radius.
 * @returns {{hit: boolean, impact: number, nx: number, ny: number}} The slide.
 */
export function collideWalls(track, kart, radius = KART_RADIUS) {
  const result = { hit: false, impact: 0, nx: 0, ny: 0 };
  const corridors = [];
  const nearest = nearestOnTrack(track, kart.x, kart.y, kart.sampleIndex);
  corridors.push({
    cx: nearest.x,
    cy: nearest.y,
    lateral: nearest.lateral,
    limit: Math.max(10, nearest.wall - radius),
    nx: nearest.nx,
    ny: nearest.ny,
    tx: nearest.tx,
    ty: nearest.ty,
  });
  for (const shortcut of track.shortcuts) {
    const found = distanceToPolyline(shortcut.points, kart.x, kart.y);
    const seg = shortcut.points[found.seg];
    const segNext = shortcut.points[found.seg + 1];
    let sx = segNext.x - seg.x;
    let sy = segNext.y - seg.y;
    const segLen = Math.hypot(sx, sy) || 1;
    sx /= segLen;
    sy /= segLen;
    const nx = -sy;
    const ny = sx;
    corridors.push({
      cx: found.x,
      cy: found.y,
      lateral: (kart.x - found.x) * nx + (kart.y - found.y) * ny,
      limit: Math.max(8, shortcut.w + shortcut.runoff - radius),
      nx,
      ny,
      tx: sx,
      ty: sy,
    });
  }

  // Inside any corridor is fine: the corridors overlap at shortcut mouths,
  // which is what makes the shortcut reachable from the road.
  for (const corridor of corridors) {
    if (Math.abs(corridor.lateral) <= corridor.limit) return result;
  }

  let chosen = corridors[0];
  let chosenExcess = Infinity;
  for (const corridor of corridors) {
    const excess = Math.abs(corridor.lateral) - corridor.limit;
    if (excess < chosenExcess) {
      chosenExcess = excess;
      chosen = corridor;
    }
  }
  const side = chosen.lateral >= 0 ? 1 : -1;
  const outX = chosen.nx * side;
  const outY = chosen.ny * side;
  kart.x = chosen.cx + outX * chosen.limit;
  kart.y = chosen.cy + outY * chosen.limit;
  const intoWall = kart.vx * outX + kart.vy * outY;
  if (intoWall > 0) {
    // Slide: cancel the into-wall component and bounce a small part
    // back, leaving the along-wall component untouched. The kart
    // keeps most of its speed and rattles along the wall instead of
    // sticking to it.
    const restitution = 0.22;
    kart.vx -= (1 + restitution) * intoWall * outX;
    kart.vy -= (1 + restitution) * intoWall * outY;
    result.hit = true;
    result.impact = intoWall;
    result.nx = -outX;
    result.ny = -outY;
    // A kart that arrived almost head-on has nearly no along-wall
    // speed left: swing its nose toward the driving direction so the
    // next throttle press rolls it along the wall instead of into it.
    const speed = Math.hypot(kart.vx, kart.vy);
    if (speed < 130 && typeof kart.angle === 'number' && chosen.tx !== undefined) {
      // The driving direction along this wall segment.
      const target = Math.atan2(chosen.ty, chosen.tx);
      let diff = target - kart.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      kart.angle += diff * 0.18;
    }
  }
  return result;
}

/**
 * Whether a move crossed a checkpoint gate in the driving direction.
 * @param {object} track - The runtime track.
 * @param {number} gateIndex - The checkpoint index.
 * @param {number} ax - Previous x.
 * @param {number} ay - Previous y.
 * @param {number} bx - New x.
 * @param {number} by - New y.
 * @param {number} [kartLevel] - The kart driving level; a gate on a
 *   different level (a bridge over the crossing) is never crossed.
 * @returns {boolean} True when the gate was crossed forward.
 */
export function crossedGate(track, gateIndex, ax, ay, bx, by, kartLevel) {
  const gate = track.checkpoints[gateIndex];
  if (!gate) return false;
  if (typeof kartLevel === 'number' && typeof gate.level === 'number'
    && gate.level !== kartLevel) return false;
  const first = { x: gate.x - gate.nx * gate.half, y: gate.y - gate.ny * gate.half };
  const second = { x: gate.x + gate.nx * gate.half, y: gate.y + gate.ny * gate.half };
  const hit = segmentIntersect({ x: ax, y: ay }, { x: bx, y: by }, first, second);
  if (!hit) return false;
  return (bx - ax) * gate.tx + (by - ay) * gate.ty > 0;
}

/**
 * Spawn transform for a grid slot behind the start line.
 * @param {object} track - The runtime track.
 * @param {number} index - Participant index (row-major, two per row).
 * @returns {object} Spawn x, y, angle, sample hint and distance along.
 */
export function spawnPoint(track, index) {
  const row = Math.floor(index / 2);
  const column = index % 2;
  const behind = 300 + row * 190;
  const lateral = column === 0 ? -95 : 95;
  const at = sampleAtDistance(track, -behind);
  return {
    x: at.x + at.nx * lateral,
    y: at.y + at.ny * lateral,
    angle: Math.atan2(at.ty, at.tx),
    distAlong: at.distAlong,
    sampleIndex: at.index,
    behind,
  };
}
