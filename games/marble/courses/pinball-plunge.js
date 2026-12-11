import { createBuilder, finalizeCourse } from './build.js';

// Pinball Plunge: bumper fields, flipper spinners guarding the lanes, a
// spinning disc, conveyor lanes and a funnel finale the marble spirals
// down into the finish.

/**
 * Place a bumper behind the cursor.
 * @param {object} builder - The course builder.
 * @param {number} ds - Along offset from the cursor.
 * @param {number} lateral - Lateral offset.
 * @returns {void}
 */
function bumper(builder, ds, lateral) {
  builder.prop('bumper', { ds, lateral, r: 0.6, minExit: 8.5 });
}

/**
 * Build the Pinball Plunge course.
 * @returns {object} The finalized course definition.
 */
export function buildPinballPlunge() {
  const b = createBuilder('pinball-plunge', 'Pinball Plunge', { pattern: 'diamonds', trim: 'lava' });
  b.begin({ width: 11, token: 'water' });

  // Section 1: boost start into the first bumper field.
  b.flat(14, { width: 10, token: 'water' });
  b.prop('boost', { ds: -6, w: 12, d: 6, accel: 20, maxSpeed: 14 });
  b.ramp(16, -3, { width: 10, token: 'sand' });
  b.flat(20, { width: 10, token: 'water' });
  bumper(b, -15, 2.6);
  bumper(b, -10, -2.6);
  bumper(b, -5, 0.4);
  b.checkpoint();

  // Section 2: flipper spinners guard the lanes.
  b.flat(12, { width: 10, token: 'sand' });
  b.seg(28, { curve: 0.7, dy: -3, width: 10, bank: 0.13, token: 'water' });
  b.flat(20, { width: 10, token: 'sand' });
  b.prop('spinner', { ds: -14, w: 6.8, h: 0.5, speed: 1.45, phase: 0.2 });
  b.prop('spinner', { ds: -6, w: 6.8, h: 0.5, speed: -1.25, phase: 2.4 });
  b.checkpoint();

  // Section 3: spinning disc bowl into a funnel dip.
  b.ramp(16, -3.5, { width: 10, token: 'water' });
  b.flat(14, { width: 10, token: 'sand' });
  b.disc({ ds: -7, r: 3.8, omega: 1.35, topOffset: 0.06 });
  b.funnel(18, { dy: -2.5, width: 10.5, sideRise: 1.9, token: 'water' });
  b.checkpoint();

  // Section 4: conveyor lane against the flow, ice patch at the drop.
  b.flat(26, { width: 9.5, token: 'sand' });
  b.prop('conveyor', { ds: -13, w: 22, d: 8, speed: 2.4, angleOffset: -Math.PI / 2 });
  b.ramp(18, -3.5, { width: 9.5, token: 'ice' });
  b.prop('ice', { ds: -9, w: 13, d: 8, grip: 0.35 });
  b.checkpoint();

  // Section 5: shortcut beam over the bumper field.
  b.shortcutBegin({ side: -1, offset: 3.0, up: 0.9, width: 2.6 });
  b.flat(32, { width: 10, token: 'water' });
  b.shortcutEnd();
  bumper(b, -26, 2.2);
  bumper(b, -19, -1.8);
  bumper(b, -11, 2.2);
  bumper(b, -5, -1.2);
  b.flat(14, { width: 9.5, token: 'water' });
  b.seg(26, { curve: -0.8, dy: -3.5, width: 9.5, bank: -0.13, token: 'sand' });
  b.checkpoint();

  // Section 6: ferry, seesaw bridge, beam interlude.
  b.flat(10, { width: 9.5, token: 'water' });
  b.gap(8, { dy: -0.5 });
  b.movingBlock({ ds: -8, w: 5.5, d: 5, h: 0.9, period: 5.2, toDs: 8, phase: 0.6 });
  b.flat(12, { width: 9.5, token: 'sand' });
  b.gap(7.5, { dy: 0 });
  b.seesaw({ ds: -3.75, len: 7.5, width: 8, period: 4.4, tilt: 0.17, phase: 2.0 });
  b.flat(6, { width: 9.5, token: 'sand' });
  b.checkpoint();
  b.beam(10, { width: 2.2, token: 'wood' });

  // Section 7: jump pad into the funnel finale spiral.
  b.flat(12, { width: 10, token: 'water' });
  b.prop('jumpPad', { ds: -1.6, w: 3.2, d: 3.2, power: 9, vy: 11.5 });
  b.gap(5, { dy: -2 });
  b.seg(40, { curve: 3.6, dy: -6, width: 11, bank: 0.1, token: 'sand' });
  b.funnel(30, { dy: -5, width: 12, sideRise: 2.6, token: 'water' });
  b.finishHere();
  b.flat(18, { width: 10, token: 'sand' });

  return finalizeCourse(b);
}
