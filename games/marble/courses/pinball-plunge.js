import { createBuilder, finalizeCourse } from './build.js';

// Pinball Plunge: switchbacks over a pinball mountain. Hairpins link
// traverses carrying bumper fields, twin flipper spinners of opposite
// sense, a spinning disc, a funnel dip, conveyor and ice lanes, a beam
// shortcut over the bumper field, a ferry and a seesaw; the finale
// spirals into a steep funnel finish.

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

  // Section 1: boost start, plunge into the first bumper field.
  b.flat(14, { width: 10, token: 'water' });
  b.prop('boost', { ds: -6, w: 12, d: 6, accel: 20, maxSpeed: 14 });
  b.ramp(16, -7, { width: 10, token: 'sand' });
  b.flat(20, { width: 10, token: 'water' });
  bumper(b, -15, 2.6);
  bumper(b, -10, -2.6);
  bumper(b, -5, 0.4);
  b.checkpoint();

  // Section 2: hairpin 1 (left), traverse: flipper spinners, hop.
  b.seg(22, { curve: 2.62, dy: -5, width: 9.5, bank: 0.2, token: 'sand' });
  b.flat(14, { width: 10, token: 'water' });
  b.flat(22, { width: 10, token: 'sand' });
  b.prop('spinner', { ds: -15, w: 6.8, h: 0.5, speed: 1.4, phase: 0.2 });
  b.prop('spinner', { ds: -6, w: 6.8, h: 0.5, speed: -1.2, phase: 2.4 });
  b.gap(3.4, { dy: -2 });
  b.flat(10, { width: 10, token: 'water' });
  b.checkpoint();

  // Section 3: hairpin 2 (right), traverse: disc bowl into a funnel dip.
  b.seg(22, { curve: -2.62, dy: -5, width: 9.5, bank: -0.2, token: 'water' });
  b.ramp(16, -5, { width: 10, token: 'sand' });
  b.flat(14, { width: 10, token: 'water' });
  b.disc({ ds: -7, r: 3.8, omega: 1.3, topOffset: 0.06 });
  b.funnel(18, { dy: -6, width: 10.5, sideRise: 1.9, token: 'water' });
  b.checkpoint();

  // Section 4: hairpin 3 (left), traverse: conveyor lane, hop, ice drop.
  b.seg(22, { curve: 2.62, dy: -5, width: 9.5, bank: 0.2, token: 'sand' });
  b.flat(26, { width: 9.5, token: 'sand' });
  b.prop('conveyor', { ds: -13, w: 22, d: 8, speed: 2.4, angleOffset: -Math.PI / 2 });
  b.gap(3.4, { dy: -2 });
  b.ramp(20, -8, { width: 9.5, token: 'ice' });
  b.prop('ice', { ds: -10, w: 14, d: 8, grip: 0.35 });
  b.checkpoint();

  // Section 5: hairpin 4 (right), split traverse: beam over the bumpers.
  b.seg(22, { curve: -2.62, dy: -5, width: 9.5, bank: -0.2, token: 'water' });
  b.shortcutBegin({ side: -1, offset: 3.0, up: 0.9, width: 2.6 });
  b.flat(32, { width: 10, token: 'water' });
  b.shortcutEnd();
  bumper(b, -26, 2.2);
  bumper(b, -19, -1.8);
  bumper(b, -11, 2.2);
  bumper(b, -5, -1.2);
  b.flat(14, { width: 9.5, token: 'water' });
  b.checkpoint();

  // Section 6: hairpin 5 (left), traverse: ferry, seesaw bridge.
  b.seg(22, { curve: 2.62, dy: -5, width: 9.5, bank: 0.2, token: 'sand' });
  b.flat(10, { width: 9.5, token: 'water' });
  b.gap(8, { dy: -1.5 });
  b.movingBlock({ ds: -8, w: 5.5, d: 5, h: 0.9, period: 5.2, toDs: 8, phase: 0.6 });
  b.flat(12, { width: 9.5, token: 'sand' });
  b.gap(7.5, { dy: 0 });
  b.seesaw({ ds: -3.75, len: 7.5, width: 8, period: 4.4, tilt: 0.17, phase: 2.0 });
  b.flat(6, { width: 9.5, token: 'sand' });
  b.checkpoint();

  // Section 7 (hardest): beam, jump-pad leap, spiral curve into funnel.
  b.beam(10, { width: 2.2, token: 'wood' });
  b.flat(10, { width: 10, token: 'water' });
  b.prop('jumpPad', { ds: -1.6, w: 3.2, d: 3.2, power: 9, vy: 11.5 });
  b.gap(5, { dy: -3.5 });
  b.seg(40, { curve: 3.6, dy: -14, width: 11, bank: 0.12, token: 'sand' });
  b.funnel(30, { dy: -13, width: 12, sideRise: 2.6, token: 'water' });
  b.finishHere();
  b.flat(18, { width: 10, token: 'sand' });

  return finalizeCourse(b);
}
