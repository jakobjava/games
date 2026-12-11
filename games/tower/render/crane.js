// Junk Tower crane furniture: the platform each tower stands on, the
// gantry rail with its cab (and the little operator avatar), the cable
// and claw holding the current object, and the next-object preview.

import { clamp, ease } from '../../../src/engine/math.js';
import { alpha, colorFor, playerColor, shade, tint } from '../../../src/gfx/palette.js';
import {
  objectBottomOffset, objectByCode, rotatedPoints,
} from '../objects.js';
import { HEIGHT, PLATFORM_METRES, RAIL_Y, parseLaneObjects } from './layout.js';
import { drawJunkObject } from './objects-draw.js';

// Smallest gap drawn between the held object and the highest packed
// object. It only has to cover snapshot rounding and interpolation
// lag; the simulation keeps the full clearance in steady state.
const VISUAL_CLEARANCE_METRES = 0.18;

// Rotation animation: each 45-degree step turns in 0.08 s with a
// small overshoot (ease.outBack), tracked per lane from the last
// step count seen. A new held object snaps back to angle zero.
const ROTATE_SECONDS = 0.08;
const rotateAnimById = new Map();

/**
 * The displayed held-object angle, easing from the previous step
 * count to the new one over ROTATE_SECONDS with a tiny overshoot.
 * @param {object} lane - The view lane.
 * @param {?object} heldDef - The held object definition, or null.
 * @param {number} heldSteps - The held rotation in 45 degree steps.
 * @param {number} targetAngle - The target angle in radians.
 * @param {number} now - The render time in seconds.
 * @returns {number} The angle to draw, in radians.
 */
function heldDisplayAngle(lane, heldDef, heldSteps, targetAngle, now) {
  if (!heldDef) {
    rotateAnimById.delete(lane.id);
    return targetAngle;
  }
  const stepAngle = Math.PI / 4;
  let anim = rotateAnimById.get(lane.id);
  if (!anim || anim.code !== heldDef.code) {
    anim = {
      code: heldDef.code, from: heldSteps * stepAngle, to: heldSteps * stepAngle, at: now,
    };
    rotateAnimById.set(lane.id, anim);
    return targetAngle;
  }
  if (anim.to !== heldSteps * stepAngle && anim.at !== now) {
    // A new step count: turn the shortest way from the last target.
    let delta = ((heldSteps - Math.round(anim.to / stepAngle)) % 8 + 8) % 8;
    if (delta > 4) delta -= 8;
    anim = {
      code: heldDef.code,
      from: anim.to,
      to: anim.to + delta * stepAngle,
      at: now,
    };
    rotateAnimById.set(lane.id, anim);
  }
  const progress = clamp((now - anim.at) / ROTATE_SECONDS, 0, 1);
  return anim.from + (anim.to - anim.from) * ease.outBack(progress);
}

/**
 * The crane cab size for a lane width.
 * @param {number} laneWidth - The lane width in pixels.
 * @returns {{w: number, h: number}} The cab size in pixels.
 */
function cabSize(laneWidth) {
  const w = clamp(laneWidth * 0.36, 58, 132);
  return { w, h: clamp(w * 0.82, 44, 104) };
}

/**
 * Draw a lane's platform slab with its supports and shadow. The local
 * player's platform (and the winner's, at the end) gets an accent frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} geom - The lane geometry.
 * @param {object} opts - isLocal and isWinner flags.
 * @returns {void}
 */
export function drawPlatform(r, geom, opts) {
  const groundY = geom.groundY;
  if (groundY > HEIGHT + 60) return;
  const platformWidth = PLATFORM_METRES * geom.scale;
  const thickness = clamp(geom.scale * 0.6, 18, 40);
  const x = geom.centreX - platformWidth / 2;
  const framed = opts.isLocal || opts.isWinner;

  r.shadow(geom.centreX, groundY + thickness + 9, platformWidth / 2);
  const supportW = platformWidth * 0.16;
  for (const supportX of [x + platformWidth * 0.1, x + platformWidth * 0.74]) {
    r.shape.rect(supportX, groundY + thickness - 2, supportW, 30, {
      fill: r.palette.surface2, outline: r.palette.ink, width: 2,
    });
  }
  r.shape.roundRect(x, groundY, platformWidth, thickness, 6, {
    fill: r.palette.stone,
    outline: framed ? r.palette.accent : r.palette.ink,
    width: framed ? 5 : 3,
  });
  r.shape.rect(x + 4, groundY + 3, platformWidth - 8, thickness * 0.3, {
    fill: tint(r.palette.stone, 0.22), outline: null, width: 0,
  });
}

/**
 * The screen y of the highest point among a lane's packed objects.
 * @param {object} geom - The lane geometry.
 * @param {object} lane - The view lane.
 * @returns {number} The topmost screen y, or Infinity when lane is empty.
 */
function highestObjectScreenY(geom, lane) {
  let topY = Infinity;
  for (const entry of parseLaneObjects(lane.objs)) {
    for (const [pointX, pointY] of rotatedPoints(entry.def, entry.angle)) {
      const screenY = geom.groundY - (entry.y + pointY) * geom.scale;
      if (screenY < topY) topY = screenY;
    }
  }
  return topY;
}

/**
 * Draw a lane's gantry rail, moving cab with its operator avatar, the
 * cable and claw, and the held object hanging from the claw.
 * @param {object} r - The renderer drawing kit.
 * @param {object} geom - The lane geometry.
 * @param {object} lane - The view lane.
 * @param {object} ctx - The render context.
 * @param {?object} player - The lane owner from ctx.players, or null.
 * @param {boolean} isLocal - Whether this is the local player's lane.
 * @param {object} [opts] - Finale options: expression, parkT (0 to 1 as the crane drives home and reels the empty claw up) and celebrate.
 * @returns {void}
 */
export function drawCrane(r, geom, lane, ctx, player, isLocal, opts = {}) {
  const parkT = clamp((opts && opts.parkT) || 0, 0, 1);
  const pal = r.palette;
  const railX = geom.laneX + 10;
  const railW = geom.laneWidth - 20;
  r.shape.roundRect(railX, RAIL_Y - 10, railW, 20, 9, {
    fill: tint(pal.surface2, 0.22),
    outline: isLocal ? pal.accent : pal.ink,
    width: isLocal ? 4 : 3,
  });
  r.shape.line([
    { x: railX + 12, y: RAIL_Y },
    { x: railX + railW - 12, y: RAIL_Y },
  ], { outline: alpha(pal.ink, 0.45), width: 3 });

  const heldDef = lane.held ? objectByCode(lane.held.charAt(0)) : null;
  const heldSteps = lane.held ? Math.max(0, Number.parseInt(lane.held.slice(1), 10) || 0) : 0;
  const heldAngle = (heldSteps * Math.PI) / 4;
  const displayAngle = heldDisplayAngle(
    lane, heldDef, heldSteps, heldAngle, (ctx && ctx.time) || 0,
  );
  const travellingX = clamp(
    geom.centreX + (lane.cx || 0) * geom.scale,
    geom.laneX + 14,
    geom.laneX + geom.laneWidth - 14,
  );
  // In the finale the crane drives home to the lane centre and reels
  // the empty claw up, taking its load back off the tower.
  const screenX = travellingX + (geom.centreX - travellingX) * parkT;
  let heldCentreY = geom.groundY - (lane.cy || 0) * geom.scale;
  if (parkT > 0 && !heldDef) {
    heldCentreY += (RAIL_Y + 110 - heldCentreY) * parkT;
  }

  // Visual safety floor: snapshots are interpolated, and a body that
  // bounced up between two of them could otherwise meet the held
  // object mid-interpolation. Never draw the held object (or the
  // empty claw, whose arms hang a few pixels below its centre)
  // closer than a small visual clearance to the highest object.
  const highestY = highestObjectScreenY(geom, lane);
  if (Number.isFinite(highestY)) {
    const reachPx = heldDef
      ? (objectBottomOffset(heldDef, heldAngle) + VISUAL_CLEARANCE_METRES) * geom.scale
      : 12;
    heldCentreY = Math.min(heldCentreY, highestY - reachPx);
  }

  let gripX = screenX;
  let gripY = heldCentreY;
  let gripHalfW = 16;
  if (heldDef) {
    // The claw hangs over the object's centre, at the height of its
    // topmost point, whatever way up it is being held.
    let topY = Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const [pointX, pointY] of rotatedPoints(heldDef, displayAngle)) {
      const projectedX = screenX + pointX * geom.scale;
      const projectedY = heldCentreY - pointY * geom.scale;
      topY = Math.min(topY, projectedY);
      minX = Math.min(minX, projectedX);
      maxX = Math.max(maxX, projectedX);
    }
    if (maxX > minX) gripHalfW = clamp((maxX - minX) * 0.24, 10, 44);
    gripX = screenX;
    gripY = topY === Infinity ? heldCentreY : topY;
  }
  const blockX = gripX;
  const blockY = heldDef ? gripY - 26 : heldCentreY - 14;

  const { w: cabW, h: cabH } = cabSize(geom.laneWidth);
  const cabTop = RAIL_Y + 8;
  const cabCentreX = clamp(
    screenX,
    geom.laneX + cabW / 2 + 6,
    geom.laneX + geom.laneWidth - cabW / 2 - 6,
  );

  // Cable from the cab down to the claw block.
  if (blockY - 10 > cabTop + cabH - 6) {
    r.shape.line([
      { x: cabCentreX, y: cabTop + cabH - 4 },
      { x: blockX, y: blockY - 12 },
    ], { outline: pal.ink, width: 5, alpha: 0.9 });
  }

  // The held object hangs from the claw, over the tower it will land on.
  if (heldDef) {
    drawJunkObject(r, heldDef, screenX, heldCentreY, displayAngle, geom.scale, {});
  }

  // Claw arms gripping the object's top, then the block they hang from.
  const armTargets = heldDef
    ? [{ x: gripX - gripHalfW, y: gripY + 10 }, { x: gripX + gripHalfW, y: gripY + 10 }]
    : [{ x: screenX - 12, y: blockY + 26 }, { x: screenX + 12, y: blockY + 26 }];
  for (const target of armTargets) {
    r.shape.line([
      { x: blockX, y: blockY + 8 },
      { x: target.x, y: target.y },
    ], { outline: pal.ink, width: 5 });
    r.shape.circle(target.x, target.y, 4, { fill: pal.ink, outline: null, width: 0 });
  }
  r.shape.roundRect(blockX - 18, blockY - 12, 36, 24, 6, {
    fill: isLocal ? pal.accent : pal.surface2, outline: pal.ink, width: 3,
  });

  // The cab rides the rail; the operator avatar sits at its window with
  // the dashboard in front, highlighted for the local player.
  const cabX = cabCentreX - cabW / 2;
  const playerCol = player ? colorFor(player, ctx && ctx.mode) : playerColor(geom.index);
  r.shape.roundRect(cabX, cabTop, cabW, cabH, 10, {
    fill: playerCol,
    outline: isLocal ? pal.accent : pal.ink,
    width: isLocal ? 5 : 3,
  });
  r.shape.roundRect(cabX + 8, cabTop + 7, cabW - 16, cabH * 0.68, 8, {
    fill: pal.ice, outline: pal.ink, width: 2, alpha: 0.9,
  });
  if (player && r.avatar) {
    const now = (ctx && ctx.time) || 0;
    const hop = opts && opts.celebrate ? Math.abs(Math.sin(now * 3)) * 5 : 0;
    r.avatar(cabCentreX, cabTop + cabH * 0.84 - hop, {
      player,
      mode: ctx && ctx.mode,
      facing: Math.PI / 2,
      expression: (opts && opts.expression) || (isLocal ? 'determined' : 'normal'),
      scale: (cabH * 0.78) / 84,
      time: now,
      highlight: isLocal ? 'accent' : undefined,
    });
  }
  r.shape.roundRect(cabX + 5, cabTop + cabH * 0.72, cabW - 10, cabH * 0.25, 8, {
    fill: shade(playerCol, 0.18), outline: pal.ink, width: 3,
  });
  for (const wheelX of [cabCentreX - cabW * 0.27, cabCentreX + cabW * 0.27]) {
    r.shape.circle(wheelX, RAIL_Y, 7, { fill: pal.ink, outline: null, width: 0 });
    if (isLocal) {
      r.shape.circle(wheelX, RAIL_Y, 3, { fill: pal.accent, outline: null, width: 0 });
    }
  }
}

/**
 * Draw the small next-object preview panel in the lane's top corner.
 * @param {object} r - The renderer drawing kit.
 * @param {object} geom - The lane geometry.
 * @param {object} lane - The view lane.
 * @param {object} view - The interpolated snapshot.
 * @returns {void}
 */
export function drawPreview(r, geom, lane, view) {
  if (!lane.next || !view || view.phase !== 'build') return;
  const def = objectByCode(lane.next.charAt(0));
  if (!def) return;
  const pal = r.palette;
  const boxW = clamp(geom.laneWidth * 0.33, 56, 126);
  const boxH = boxW * 0.95;
  const x = geom.laneX + geom.laneWidth - boxW - 10;
  const y = RAIL_Y + cabSize(geom.laneWidth).h + 20;

  r.shape.roundRect(x, y, boxW, boxH, 12, {
    fill: alpha(pal.surface, 0.92), outline: pal.ink, width: 3,
  });
  r.text('Next', x + boxW / 2, y + 17, {
    size: clamp(boxW * 0.26, 15, 26), weight: 700, align: 'center',
    baseline: 'middle', color: pal.textMuted,
  });

  let maxX = 0.5;
  let maxY = 0.5;
  for (const [pointX, pointY] of rotatedPoints(def, 0)) {
    maxX = Math.max(maxX, Math.abs(pointX));
    maxY = Math.max(maxY, Math.abs(pointY));
  }
  const fitScale = Math.min(
    (boxW * 0.4) / maxX,
    ((boxH - 30) * 0.42) / maxY,
    geom.scale * 0.95,
  );
  drawJunkObject(r, def, x + boxW / 2, y + boxH / 2 + 9, 0, fitScale, {
    alpha: 0.96, outlineWidth: 3,
  });
}
