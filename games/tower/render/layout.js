// Junk Tower lane layout: lane widths, the metre-to-pixel scale and the
// smooth per-lane vertical scroll that keeps each tower top in view. The
// last geometry computed here is remembered so effect events (which carry
// lane-local metres, no view) can be placed on screen.

import { clamp } from '../../../src/engine/math.js';
import { countUpValue } from '../../../src/gfx/finale.js';
import { finaleSchedule, measurePosition } from '../finale-timeline.js';
import { objectByCode, objectTopOffset } from '../objects.js';

export const WIDTH = 1920;
export const HEIGHT = 1080;
export const HEADER_H = 86;
export const RAIL_Y = HEADER_H + 34;
export const GROUND_Y = HEIGHT - 46;
export const PLATFORM_METRES = 8;

const scrollById = new Map();
const scaleById = new Map();
const layoutById = new Map();
let lastRenderTime = -Infinity;

// The view chases a rising tower at a brisk but capped pace, and
// settles back down only slowly after a topple, mirroring the crane.
const SCROLL_RISE_SPEED = 4.5;
const SCROLL_RISE_RATE = 5;
const SCROLL_DESCEND_SPEED = 0.55;
const SCROLL_DESCEND_RATE = 1.1;

/**
 * The lane width and pixels-per-metre scale for a player count.
 * Fewer lanes are wider, and the scale grows with them (capped so a
 * single lane does not become absurdly tall in metres).
 * @param {number} count - The number of lanes.
 * @returns {{laneWidth: number, scale: number}} The lane geometry numbers.
 */
export function laneScaleFor(count) {
  const safeCount = Math.max(1, Math.floor(count) || 1);
  const laneWidth = WIDTH / safeCount;
  const scale = clamp((laneWidth * 0.9) / PLATFORM_METRES, 20, 64);
  return { laneWidth, scale };
}

// Headroom above the tallest tower in the finale, in metres and
// pixels: room for the tape pill and badge, and clearance under
// the parked crane claw.
const FINALE_TOP_METRES = 3;
const FINALE_TOP_PX = 150;
const FINALE_MIN_SCALE = 8;

/**
 * The tallest tower the finale must frame: final heights once
 * measured, live object tops while settling.
 * @param {object} view - The interpolated snapshot.
 * @returns {number} The tallest height in metres.
 */
export function finaleTallest(view) {
  if (!view || !Array.isArray(view.lanes)) return 0;
  const settled = view.phase === 'reveal' || view.phase === 'finished';
  return view.lanes.reduce((top, lane) => Math.max(
    top,
    settled ? (lane.h || 0) : Math.max(lane.top || 0, lane.h || 0),
  ), 0);
}

/**
 * The one common scale for every lane in the finale: the normal
 * scale zoomed out just enough that the tallest tower (plus tape
 * headroom) fits between the rail and the ground, so every
 * platform stays visible and heights compare directly.
 * @param {number} baseScale - The normal pixels-per-metre scale.
 * @param {number} tallest - The tallest tower in metres.
 * @returns {number} The finale scale in pixels per metre.
 */
export function finaleScaleFor(baseScale, tallest) {
  const base = Number.isFinite(baseScale) && baseScale > 0 ? baseScale : 20;
  const fitMetres = Math.max(0, Number.isFinite(tallest) ? tallest : 0) + FINALE_TOP_METRES;
  const fitScale = (GROUND_Y - RAIL_Y - FINALE_TOP_PX) / fitMetres;
  return clamp(Math.min(base, fitScale), FINALE_MIN_SCALE, base);
}

/**
 * Parse a packed object string from the view.
 * @param {string} packed - Objects as code,x10,y10[,angle100] joined by semicolons.
 * @returns {Array<object>} The parsed objects with def, x, y and angle.
 */
export function parseLaneObjects(packed) {
  if (!packed) return [];
  const objects = [];
  for (const chunk of packed.split(';')) {
    if (!chunk) continue;
    const def = objectByCode(chunk.charAt(0));
    if (!def) continue;
    const parts = chunk.slice(1).split(',');
    const x = Number.parseInt(parts[0], 10) / 10;
    const y = Number.parseInt(parts[1], 10) / 10;
    const angle = parts[2] === undefined ? 0 : Number.parseInt(parts[2], 10) / 100;
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle)) {
      objects.push({ def, x, y, angle });
    }
  }
  return objects;
}

let cachedScheduleCount = -1;
let cachedSchedule = null;

/**
 * The cached reveal schedule for a lane count.
 * @param {number} count - How many lanes are measured.
 * @returns {object} The schedule.
 */
function scheduleFor(count) {
  if (cachedScheduleCount !== count) {
    cachedScheduleCount = count;
    cachedSchedule = finaleSchedule(count);
  }
  return cachedSchedule;
}

/**
 * Where a lane's measuring tape has got to, when it is running.
 * @param {object} lane - The view lane.
 * @param {object} view - The interpolated snapshot.
 * @returns {?object} Position, local seconds, tape length and measured height.
 */
export function measureTapeFor(lane, view) {
  if (!lane || !view || view.phase !== 'reveal' || !Array.isArray(view.measure)) return null;
  const position = measurePosition(view.measure, lane.id);
  if (position < 0) return null;
  const schedule = scheduleFor(view.measure.length);
  const local = (view.revealElapsed || 0) - schedule.laneStarts[position];
  if (local < 0) return null;
  const final = Math.max(0, lane.fm ?? lane.h ?? 0);
  return {
    position,
    local,
    tapeSeconds: schedule.tapeSeconds,
    height: countUpValue(0, final, local, schedule.tapeSeconds),
    final,
    done: local >= schedule.tapeSeconds,
  };
}

/**
 * The scroll target (metres hidden below the viewport) for a lane: zero
 * while the tower top and crane fit, then just enough that the highest
 * point sits about 82% of the way up the visible world. The crane (and
 * the top of whatever it holds) anchors the view, so the lane follows
 * the crane rather than only the resting tower. In the finale every
 * lane instead shares one framing: no scroll at all, so each
 * platform sits on the same ground line and towers compare at a
 * glance while the tapes run.
 * @param {object} lane - The view lane.
 * @param {number} scale - Pixels per metre.
 * @param {object} view - The interpolated snapshot.
 * @returns {number} The target scroll in metres.
 */
function scrollTargetFor(lane, scale, view) {
  if (view && (view.phase === 'settle' || view.phase === 'reveal' || view.phase === 'finished')) {
    return 0;
  }
  const visible = (GROUND_Y - RAIL_Y - 34) / scale;
  let topNeeded = Math.max(0, lane.top || 0, lane.h || 0, lane.cy || 0);
  if (lane.held) {
    const def = objectByCode(lane.held.charAt(0));
    const steps = Number.parseInt(lane.held.slice(1), 10) || 0;
    if (def) topNeeded = Math.max(topNeeded, (lane.cy || 0) + objectTopOffset(def, (steps * Math.PI) / 4));
  }
  return topNeeded > visible * 0.82 ? topNeeded - visible * 0.82 : 0;
}

/**
 * Build (and remember) the screen geometry for one lane this frame,
 * easing its scroll toward the target. The first sighting of a lane
 * snaps to the target so fast-forwarded previews start framed right.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} lane - The view lane.
 * @param {number} index - The lane index.
 * @returns {object} Geometry with laneX, centreX, scale, groundY and scroll.
 */
export function laneGeometry(view, ctx, lane, index) {
  const count = view && Array.isArray(view.lanes) ? view.lanes.length : 1;
  const { laneWidth, scale } = laneScaleFor(count);
  const laneX = index * laneWidth;
  const centreX = laneX + laneWidth / 2;

  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;
  if (now < lastRenderTime - 0.001) {
    scrollById.clear();
    scaleById.clear();
  }
  lastRenderTime = now;

  const rawDt = ctx && Number.isFinite(ctx.dt) ? ctx.dt : 1 / 60;
  const dt = clamp(rawDt > 0 ? rawDt : 1 / 60, 0.001, 0.05);
  const inFinale = Boolean(view && (view.phase === 'settle'
    || view.phase === 'reveal' || view.phase === 'finished'));
  // One shared scale in the finale: ease every lane toward the
  // common fit-to-tallest scale (and back to normal after), so the
  // zoom-out at time up settles over about half a second.
  const targetScale = inFinale ? finaleScaleFor(scale, finaleTallest(view)) : scale;
  let currentScale = scaleById.get(lane.id);
  if (currentScale === undefined) {
    currentScale = targetScale;
  } else {
    currentScale += (targetScale - currentScale) * (1 - Math.exp(-dt * 5));
    if (Math.abs(targetScale - currentScale) < 0.02) currentScale = targetScale;
  }
  scaleById.set(lane.id, currentScale);

  const target = scrollTargetFor(lane, currentScale, view);
  let scroll = scrollById.get(lane.id);
  if (scroll === undefined) {
    scroll = target;
  } else {
    // Ease toward the target, faster up than down and never faster
    // than the speed caps, so a toppling tower or a bouncing object
    // cannot jerk the lane view around. In the finale the lanes
    // glide back to the shared ground line quickly instead.
    const rising = target > scroll;
    const rate = inFinale ? 6 : rising ? SCROLL_RISE_RATE : SCROLL_DESCEND_RATE;
    const upSpeed = inFinale ? 45 : SCROLL_RISE_SPEED;
    const downSpeed = inFinale ? 45 : SCROLL_DESCEND_SPEED;
    const maxStep = (rising ? upSpeed : downSpeed) * dt;
    const step = clamp((target - scroll) * (1 - Math.exp(-dt * rate)), -maxStep, maxStep);
    scroll += step;
    if (Math.abs(target - scroll) < 0.02) scroll = target;
  }
  scrollById.set(lane.id, scroll);

  const geometry = {
    id: lane.id,
    index,
    count,
    laneX,
    laneWidth,
    centreX,
    scale: currentScale,
    scroll,
    groundY: GROUND_Y + scroll * currentScale,
  };
  layoutById.set(lane.id, geometry);
  return geometry;
}

/**
 * Convert a lane-local point (metres, origin at the platform centre)
 * to logical screen pixels for a lane geometry.
 * @param {object} geometry - A geometry from laneGeometry.
 * @param {number} x - The local x in metres.
 * @param {number} y - The local height in metres.
 * @returns {{x: number, y: number}} The screen point.
 */
export function toScreen(geometry, x, y) {
  return {
    x: geometry.centreX + x * geometry.scale,
    y: geometry.groundY - y * geometry.scale,
  };
}

/**
 * The most recent geometry for a player, for placing effect events.
 * Falls back to a freshly computed unscrolled geometry from the render
 * context's player list when no frame has been drawn yet.
 * @param {string} playerId - The player id.
 * @param {object} ctx - The render context, may be null.
 * @returns {?object} The lane geometry, or null when unknown.
 */
export function layoutForPlayer(playerId, ctx) {
  if (layoutById.has(playerId)) return layoutById.get(playerId);
  const players = ctx && Array.isArray(ctx.players) ? ctx.players : [];
  const index = players.findIndex((player) => player.id === playerId);
  if (index < 0) return null;
  const { laneWidth, scale } = laneScaleFor(players.length);
  return {
    id: playerId,
    index,
    count: players.length,
    laneX: index * laneWidth,
    laneWidth,
    centreX: index * laneWidth + laneWidth / 2,
    scale,
    scroll: 0,
    groundY: GROUND_Y,
  };
}
