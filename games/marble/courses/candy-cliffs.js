import { createBuilder, finalizeCourse } from './build.js';

// Candy Cliffs: switchbacks down a candy mountain. Four banked 150-degree
// hairpins link long descending traverses (wide and friendly first, tight
// and feature-stuffed last), with hops, a half-pipe, a disc, spinner and
// ice lanes, a seesaw bridge, a ferry, a beam shortcut split, and a
// narrow spiral finale. Heading changes are cumulative: hairpins
// alternate left/right so the ribbon zigzags in plan view.

/**
 * Build the Candy Cliffs course.
 * @returns {object} The finalized course definition.
 */
export function buildCandyCliffs() {
  const b = createBuilder('candy-cliffs', 'Candy Cliffs', { pattern: 'candy', trim: 'danger' });
  b.begin({ width: 12, token: 'sand' });

  // Section 1: friendly plunge and a gentle bend (traverse 1, heading -Z).
  b.flat(12, { width: 11, token: 'sand' });
  b.ramp(18, -7, { width: 11, token: 'grass' });
  b.seg(30, { curve: 0.45, dy: -5, width: 10.5, bank: 0.1, token: 'sand' });
  b.flat(12, { width: 10.5, token: 'grass' });
  b.checkpoint();

  // Section 2: first hop, S-bend, bumper slalom into a boost run.
  b.flat(10, { width: 10, token: 'sand' });
  b.gap(3.4, { dy: -1.5 });
  b.flat(14, { width: 10, token: 'grass' });
  b.prop('bumper', { ds: -9, lateral: 2.4, r: 0.55, minExit: 8 });
  b.prop('bumper', { ds: -4, lateral: -2.4, r: 0.55, minExit: 8 });
  b.ramp(16, -5, { width: 10, token: 'sand' });
  b.seg(26, { curve: -0.55, dy: -5, width: 10, bank: -0.12, token: 'grass' });
  b.flat(22, { width: 10, token: 'sand' });
  b.prop('boost', { ds: -11, w: 18, d: 6, accel: 20, maxSpeed: 15 });
  b.checkpoint();

  // Section 3: half-pipe, then the seesaw bridge.
  b.halfPipe(28, { dy: -6, width: 10, sideRise: 1.5, token: 'sand' });
  b.ramp(14, -4, { width: 9.5, token: 'grass' });
  b.flat(10, { width: 9.5, token: 'sand' });
  b.gap(7.5, { dy: 0 });
  b.seesaw({ ds: -3.75, len: 7.5, width: 8, period: 5, tilt: 0.15 });
  b.flat(8, { width: 10, token: 'grass' });
  b.checkpoint();

  // Section 4: hairpin 1 (left, banked), traverse 2 back across the hill:
  // a hop, a downhill disc, a rest at the far side.
  b.seg(24, { curve: 2.62, dy: -5, width: 9.5, bank: 0.2, token: 'sand' });
  b.flat(12, { width: 9.5, token: 'grass' });
  b.gap(3.4, { dy: -1.5 });
  b.ramp(22, -6, { width: 9.5, token: 'sand' });
  b.flat(14, { width: 10, token: 'grass' });
  b.disc({ ds: -7, r: 3.6, omega: 0.55, topOffset: 0.06 });
  b.checkpoint();

  // Section 5: hairpin 2 (right), traverse 3: spinner lane or the beam
  // shortcut split, then the icy drop.
  b.seg(24, { curve: -2.62, dy: -5, width: 9, bank: -0.2, token: 'grass' });
  b.shortcutBegin({ side: 1, offset: 3.2, up: 1.0, width: 2.2 });
  b.flat(26, { width: 9.5, token: 'sand' });
  b.shortcutEnd();
  b.prop('spinner', { ds: -4, w: 6.5, h: 0.5, speed: 0.9, phase: 0.4 });
  b.ramp(18, -6, { width: 9.5, token: 'ice' });
  b.prop('ice', { ds: -9, w: 12, d: 8, grip: 0.4 });
  b.checkpoint();
  b.beam(10, { width: 2.2, token: 'wood' });

  // Section 6: hairpin 3 (left), traverse 4: sidewind conveyor, ferry.
  b.seg(22, { curve: 2.62, dy: -5, width: 9, bank: 0.2, token: 'sand' });
  b.flat(30, { width: 9.5, token: 'grass' });
  b.prop('conveyor', { ds: -15, w: 26, d: 8.5, speed: 2.6, angleOffset: Math.PI / 2 });
  b.gap(9, { dy: 0 });
  b.movingBlock({ ds: -9, w: 6, d: 5, h: 0.9, period: 6.5, toDs: 9 });
  b.flat(12, { width: 9.5, token: 'sand' });
  b.checkpoint();

  // Section 7 (hardest): tight hairpin 4, jump-pad leap, boost, spiral.
  b.seg(20, { curve: -2.62, dy: -5, width: 7.5, bank: -0.22, token: 'grass' });
  b.flat(8, { width: 9, token: 'sand' });
  b.prop('jumpPad', { ds: -1.6, w: 3.2, d: 3.2, power: 8, vy: 10.5 });
  b.gap(5.5, { dy: -4 });
  b.flat(14, { width: 9.5, token: 'grass' });
  b.prop('boost', { ds: -7, w: 12, d: 6, accel: 20, maxSpeed: 15 });
  b.seg(44, { curve: 4.4, dy: -13, width: 7.5, bank: 0.15, token: 'sand' });
  b.finishHere();
  b.flat(18, { width: 9, token: 'grass' });

  return finalizeCourse(b);
}
