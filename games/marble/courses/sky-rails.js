import { createBuilder, finalizeCourse } from './build.js';

// Sky Rails: switchbacks high above the clouds. Channelled traverses drop
// between banked 150-degree hairpins; a sidewind conveyor, a seesaw
// bridge, a ferry, spinner/disc lanes and icy ramps ride the traverses, a
// beam shortcut splits the boost straight, and the final third tightens
// into a narrower spiral. Beams are shortcuts only, never the main line.

// Place a bumper behind the cursor.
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

  // Section 1: beam interlude, then the first plunge.
  b.flat(12, { width: 8, token: 'ice' });
  b.flat(12, { width: 8.5, token: 'wood' });
  b.flat(8, { width: 8, token: 'stone' });
  b.ramp(16, -8, { width: 8, token: 'ice' });
  b.checkpoint();

  // Section 2: hairpin 1 (left), traverse: descent, hop, rest.
  b.seg(30, { curve: 2.62, dy: -5, width: 8, bank: 0.18, token: 'stone' });
  b.ramp(24, -6, { width: 8, token: 'ice' });
  b.flat(10, { width: 8, token: 'stone' });
  b.gap(3.4, { dy: -2 });
  b.flat(14, { width: 8.5, token: 'ice' });
  b.checkpoint();

  // Section 3: hairpin 2 (right), traverse: sidewind conveyor descent.
  b.seg(30, { curve: -2.62, dy: -5, width: 8, bank: -0.18, token: 'ice' });
  b.ramp(30, -7, { width: 7.5, token: 'stone' });
  b.prop('conveyor', { ds: -15, w: 7, d: 10, speed: 3.0, angleOffset: Math.PI / 2 });
  b.flat(10, { width: 8, token: 'ice' });
  b.checkpoint();

  // Section 4: hairpin 3 (left), traverse: plunge, beam landing, disc.
  b.seg(30, { curve: 2.62, dy: -5, width: 8, bank: 0.18, token: 'stone' });
  b.ramp(14, -6, { width: 8, token: 'ice' });
  b.gap(3.2, { dy: -1.5 });
  b.flat(14, { width: 8.5, token: 'wood' });
  b.flat(18, { width: 8, token: 'stone' });
  b.prop('spinner', { ds: -11, w: 6.4, h: 0.5, speed: 1.15, phase: 1.2 });
  bumper(b, -15, 2);
  b.disc({ ds: -4, r: 3.3, omega: 0.8, topOffset: 0.06 });
  b.ramp(18, -7, { width: 8, token: 'ice' });
  b.prop('ice', { ds: -9, w: 13, d: 7, grip: 0.35 });
  b.checkpoint();

  // Section 5: hairpin 4 (right), traverse: seesaw bridge, bumper slalom.
  b.seg(30, { curve: -2.62, dy: -5, width: 8, bank: -0.18, token: 'ice' });
  b.flat(10, { width: 8.5, token: 'stone' });
  b.gap(7.5, { dy: -1.5 });
  b.seesaw({ ds: -3.75, len: 7.5, width: 7, period: 4.6, tilt: 0.18, phase: 0.7 });
  b.flat(10, { width: 8, token: 'ice' });
  bumper(b, -5, -2);
  b.halfPipe(16, { dy: -3, width: 8.5, sideRise: 1.4, token: 'ice' });
  b.checkpoint();

  // Section 6: hairpin 5 (left), traverse: ferry, boost split route.
  b.seg(30, { curve: 2.62, dy: -5, width: 8, bank: 0.18, token: 'stone' });
  b.flat(10, { width: 8.5, token: 'ice' });
  b.gap(8.5, { dy: -1.5 });
  b.movingBlock({ ds: -8.5, w: 5.5, d: 4.6, h: 0.9, period: 5.8, toDs: 8.5, phase: 0.3 });
  b.shortcutBegin({ side: 1, offset: 2.9, up: 1.1, width: 1.9 });
  b.flat(26, { width: 8, token: 'stone' });
  b.shortcutEnd();
  b.prop('boost', { ds: -13, w: 22, d: 5.5, accel: 32, maxSpeed: 25 });
  b.checkpoint();

  // Section 7 (hardest): tight hairpin 6, jump pad, narrow spiral.
  b.seg(28, { curve: -2.62, dy: -6, width: 7, bank: -0.2, token: 'ice' });
  b.flat(8, { width: 8.5, token: 'stone' });
  b.prop('jumpPad', { ds: -1.6, w: 3.2, d: 3.2, power: 8.5, vy: 11 });
  b.gap(5.5, { dy: -4 });
  b.seg(48, { curve: -4.8, dy: -17, width: 8.5, bank: -0.16, token: 'ice' });
  b.finishHere();
  b.flat(18, { width: 9, token: 'stone' });

  return finalizeCourse(b);
}
