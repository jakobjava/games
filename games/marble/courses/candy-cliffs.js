import { createBuilder, finalizeCourse } from './build.js';

// Candy Cliffs: the friendly first course. Wide ribbon, gentle banked
// curves, a half-pipe, small hops, a slow disc and spinner, a seesaw bridge
// and a ferry, then a narrow spiral finale. Everywhere downhill: gravity
// does the work, the roll force is only a push.

/**
 * Build the Candy Cliffs course.
 * @returns {object} The finalized course definition.
 */
export function buildCandyCliffs() {
  const b = createBuilder('candy-cliffs', 'Candy Cliffs', { pattern: 'candy', trim: 'danger' });
  b.begin({ width: 12, token: 'sand' });

  // Section 1: a friendly downhill start into a gentle banked curve.
  b.flat(12, { width: 11, token: 'sand' });
  b.ramp(18, -9, { width: 11, token: 'grass' });
  b.seg(28, { curve: 0.55, dy: -7, width: 10.5, bank: 0.13, token: 'sand' });
  b.flat(14, { width: 10.5, token: 'grass' });
  b.checkpoint();

  // Section 2: hop a gap, sweep right, ride the slow disc.
  b.ramp(16, -7, { width: 10, token: 'sand' });
  b.gap(3.2, { dy: -2 });
  b.seg(30, { curve: -0.65, dy: -7, width: 10, bank: -0.14, token: 'grass' });
  b.flat(12, { width: 10, token: 'sand' });
  b.disc({ ds: -6, r: 3.6, omega: 0.55, topOffset: 0.06 });
  b.checkpoint();

  // Section 3: half-pipe breather, then a slow spinner lane.
  b.flat(10, { width: 10, token: 'grass' });
  b.halfPipe(30, { dy: -8, width: 10, sideRise: 1.5, token: 'sand' });
  b.ramp(14, -5, { width: 9.5, token: 'grass' });
  b.flat(20, { width: 9.5, token: 'sand' });
  b.prop('spinner', { ds: 0, w: 6.5, h: 0.5, speed: 0.85, phase: 0.4 });
  b.checkpoint();

  // Section 4: bumper slalom, an ice patch, then a boost run.
  b.flat(16, { width: 9.5, token: 'grass' });
  b.prop('bumper', { ds: -8, lateral: 2.4, r: 0.55, minExit: 8 });
  b.prop('bumper', { ds: -3, lateral: -2.4, r: 0.55, minExit: 8 });
  b.ramp(18, -6, { width: 9.5, token: 'ice' });
  b.prop('ice', { ds: -9, w: 12, d: 8, grip: 0.4 });
  b.flat(24, { width: 9.5, token: 'sand' });
  b.prop('boost', { ds: -12, w: 20, d: 6, accel: 20, maxSpeed: 15 });
  b.checkpoint();

  // Section 5: raised beam shortcut over a conveyor long way round.
  b.shortcutBegin({ side: 1, offset: 3.4, up: 1.0, width: 2.2 });
  b.flat(36, { width: 10, token: 'grass' });
  b.shortcutEnd();
  b.prop('conveyor', { ds: -18, w: 30, d: 8.5, speed: 2.6, angleOffset: Math.PI / 2 });
  b.flat(10, { width: 10, token: 'sand' });
  b.seg(26, { curve: 0.6, dy: -7, width: 10, bank: 0.14, token: 'sand' });
  b.checkpoint();

  // Section 6: ferry across, seesaw bridge, beam stretch.
  b.flat(10, { width: 10, token: 'sand' });
  b.gap(9, { dy: 0 });
  b.movingBlock({ ds: -9, w: 6, d: 5, h: 0.9, period: 6.5, toDs: 9 });
  b.flat(12, { width: 10, token: 'grass' });
  b.gap(7.5, { dy: 0 });
  b.seesaw({ ds: -3.75, len: 7.5, width: 8, period: 5, tilt: 0.15 });
  b.flat(8, { width: 10, token: 'sand' });
  b.checkpoint();
  b.beam(10, { width: 2.4, token: 'wood' });

  // Section 7: plunge, jump-pad gap, boost, then the narrow spiral finale.
  b.ramp(20, -8, { width: 10, token: 'sand' });
  b.flat(8, { width: 10, token: 'grass' });
  b.prop('jumpPad', { ds: -1.6, w: 3.2, d: 3.2, power: 8, vy: 10.5 });
  b.gap(5.5, { dy: -4 });
  b.flat(16, { width: 10, token: 'grass' });
  b.prop('boost', { ds: -8, w: 14, d: 6, accel: 20, maxSpeed: 15 });
  b.seg(46, { curve: 4.4, dy: -12, width: 7.5, bank: 0.15, token: 'sand' });
  b.finishHere();
  b.flat(18, { width: 9, token: 'grass' });

  return finalizeCourse(b);
}
