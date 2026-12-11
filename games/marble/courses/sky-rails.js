import { createBuilder, finalizeCourse } from './build.js';

// Sky Rails: narrow ribbon high above the clouds. Beam stretches, a
// sidewind conveyor, a seesaw bridge, a ferry, an icy spiral approach and
// a final narrow descent with no wall on the outside.

// Place a bumper on the current stretch (ds back from the cursor).
/**
 * Place a bumper behind the cursor.
 * @param {object} builder - The course builder.
 * @param {number} ds - Along offset from the cursor.
 * @param {number} lateral - Lateral offset.
 * @returns {void}
 */
function bumper(builder, ds, lateral) {
  builder.prop('bumper', { ds, lateral, r: 0.55, minExit: 8.5 });
}

/**
 * Build the Sky Rails course.
 * @returns {object} The finalized course definition.
 */
export function buildSkyRails() {
  const b = createBuilder('sky-rails', 'Sky Rails', { pattern: 'planks', trim: 'water' });
  b.begin({ width: 10, token: 'ice' });

  // Section 1: narrow start, a beam stretch, a steep drop.
  b.flat(12, { width: 8, token: 'ice' });
  b.beam(13, { width: 2, token: 'wood' });
  b.flat(10, { width: 8, token: 'stone' });
  b.ramp(16, -9, { width: 8, token: 'ice' });
  b.checkpoint();

  // Section 2: banked curves then a hop onto a rest island.
  b.seg(26, { curve: 0.8, dy: -8, width: 8, bank: 0.17, token: 'stone' });
  b.seg(26, { curve: -0.9, dy: -7, width: 8, bank: -0.17, token: 'ice' });
  b.gap(3.6, { dy: -2 });
  b.flat(12, { width: 8.5, token: 'ice' });
  b.checkpoint();

  // Section 3: sidewind conveyor crosswind over a narrow straight.
  b.ramp(30, -7, { width: 7.5, token: 'stone' });
  b.prop('conveyor', { ds: -15, w: 26, d: 7, speed: 3.6, angleOffset: Math.PI / 2 });
  b.flat(10, { width: 8, token: 'ice' });
  b.checkpoint();

  // Section 4: hop onto a beam, spinner and disc on the wide flat, icy ramp.
  b.ramp(14, -6, { width: 8, token: 'ice' });
  b.gap(3.2, { dy: -1.5 });
  b.beam(12, { width: 2.2, token: 'wood' });
  b.flat(18, { width: 8, token: 'stone' });
  b.prop('spinner', { ds: -11, w: 6.4, h: 0.5, speed: 1.15, phase: 1.2 });
  bumper(b, -15, 2);
  b.disc({ ds: -4, r: 3.3, omega: 0.8, topOffset: 0.06 });
  b.ramp(18, -8, { width: 8, token: 'ice' });
  b.prop('ice', { ds: -9, w: 13, d: 7, grip: 0.35 });
  b.checkpoint();

  // Section 5: seesaw bridge across, then a bumper slalom.
  b.flat(10, { width: 8.5, token: 'stone' });
  b.gap(7.5, { dy: -1.5 });
  b.seesaw({ ds: -3.75, len: 7.5, width: 7, period: 4.6, tilt: 0.18, phase: 0.7 });
  b.flat(18, { width: 8, token: 'ice' });
  bumper(b, -13, -2);
  bumper(b, -7, 2);
  b.checkpoint();

  // Section 6: ferry back, shortcut beam over the boost straight.
  b.flat(10, { width: 8.5, token: 'ice' });
  b.gap(8.5, { dy: -1.5 });
  b.movingBlock({ ds: -8.5, w: 5.5, d: 4.6, h: 0.9, period: 5.8, toDs: 8.5, phase: 0.3 });
  b.shortcutBegin({ side: 1, offset: 2.9, up: 1.1, width: 1.9 });
  b.flat(26, { width: 8, token: 'stone' });
  b.shortcutEnd();
  b.prop('boost', { ds: -13, w: 22, d: 5.5, accel: 20, maxSpeed: 15.5 });
  b.checkpoint();

  // Section 7: half-pipe breather, jump pad, narrow spiral finale.
  b.halfPipe(24, { dy: -7, width: 9, sideRise: 1.4, token: 'ice' });
  b.flat(10, { width: 8.5, token: 'stone' });
  b.prop('jumpPad', { ds: -1.6, w: 3.2, d: 3.2, power: 8.5, vy: 11 });
  b.gap(5.5, { dy: -4 });
  b.seg(48, { curve: -4.8, dy: -18, width: 6.8, bank: -0.16, token: 'ice' });
  b.finishHere();
  b.flat(18, { width: 9, token: 'stone' });

  return finalizeCourse(b);
}
