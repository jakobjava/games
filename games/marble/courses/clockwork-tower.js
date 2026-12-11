import { createBuilder, finalizeCourse } from './build.js';

// Clockwork Tower: a metal course wrapped around a tower. Spinners guard
// the lanes, gear discs turn under the marble, a piston ferry crosses the
// gap, and the finish spirals down the tower wall.

/**
 * Build the Clockwork Tower course.
 * @returns {object} The finalized course definition.
 */
export function buildClockworkTower() {
  const b = createBuilder('clockwork-tower', 'Clockwork Tower', { pattern: 'metal', trim: 'accent' });
  b.begin({ width: 11, token: 'stone' });

  // Section 1: downhill into a banked left sweeper and bumper slalom.
  b.flat(12, { width: 9.5, token: 'stone' });
  b.ramp(18, -3.5, { width: 9.5, token: 'wood' });
  b.seg(28, { curve: 0.75, dy: -3, width: 9, bank: 0.14, token: 'stone' });
  b.flat(16, { width: 9, token: 'stone' });
  b.prop('bumper', { ds: -9, lateral: 2.2, r: 0.55, minExit: 8.5 });
  b.prop('bumper', { ds: -4, lateral: -2.2, r: 0.55, minExit: 8.5 });
  b.checkpoint();

  // Section 2: spinner lane, then a gear disc.
  b.flat(12, { width: 9, token: 'wood' });
  b.flat(24, { width: 9, token: 'stone' });
  b.prop('spinner', { ds: -2, w: 7, h: 0.5, speed: 1.3, phase: 0.5 });
  b.flat(10, { width: 9, token: 'wood' });
  b.disc({ ds: -5, r: 3.5, omega: 0.95, topOffset: 0.06 });
  b.checkpoint();

  // Section 3: piston ferry across the gap, then a short climb.
  b.flat(12, { width: 9, token: 'stone' });
  b.gap(8, { dy: -1 });
  b.movingBlock({ ds: -8, w: 5.5, d: 5, h: 0.9, period: 5.5, toDs: 8 });
  b.ramp(16, 2, { width: 9, token: 'wood' });
  b.flat(12, { width: 9, token: 'stone' });
  b.checkpoint();

  // Section 4: half-pipe into a faster spinner, boost away.
  b.halfPipe(28, { dy: -3.5, width: 9.5, sideRise: 1.6, token: 'stone' });
  b.beam(10, { width: 2, token: 'wood' });
  b.flat(22, { width: 9, token: 'wood' });
  b.prop('spinner', { ds: -3, w: 7.2, h: 0.5, speed: 1.6, phase: 2.0 });
  b.flat(18, { width: 9, token: 'stone' });
  b.prop('boost', { ds: -9, w: 16, d: 6, accel: 20, maxSpeed: 15 });
  b.checkpoint();

  // Section 5: seesaw bridge, reverse disc, icy drop.
  b.flat(10, { width: 9, token: 'wood' });
  b.gap(7.5, { dy: 0 });
  b.seesaw({ ds: -3.75, len: 7.5, width: 7.5, period: 4.2, tilt: 0.19, phase: 1.1 });
  b.flat(14, { width: 9, token: 'stone' });
  b.disc({ ds: -7, r: 3.5, omega: -1.1, topOffset: 0.06 });
  b.ramp(20, -3.5, { width: 8.5, token: 'ice' });
  b.prop('ice', { ds: -10, w: 14, d: 7, grip: 0.35 });
  b.checkpoint();

  // Section 6: shortcut over the conveyor, then a hairpin with no wall.
  b.shortcutBegin({ side: -1, offset: 3.1, up: 1.1, width: 2 });
  b.flat(34, { width: 9, token: 'stone' });
  b.shortcutEnd();
  b.prop('conveyor', { ds: -17, w: 28, d: 8, speed: 2.8, angleOffset: Math.PI / 2 });
  b.flat(8, { width: 9, token: 'stone' });
  b.seg(34, { curve: -1.45, dy: -4, width: 8.5, bank: -0.16, token: 'wood' });
  b.flat(10, { width: 9, token: 'stone' });
  b.checkpoint();

  // Section 7: jump-pad leap, funnel, guarded spiral to the finish.
  b.flat(12, { width: 9.5, token: 'wood' });
  b.prop('jumpPad', { ds: -1.6, w: 3.2, d: 3.2, power: 8.5, vy: 11 });
  b.gap(6, { dy: -3 });
  b.funnel(26, { dy: -4, width: 11, sideRise: 2.2, token: 'stone' });
  b.seg(42, { curve: 5.2, dy: -6, width: 7, bank: 0.15, guard: true, token: 'wood' });
  b.finishHere();
  b.flat(18, { width: 9.5, token: 'stone' });

  return finalizeCourse(b);
}
