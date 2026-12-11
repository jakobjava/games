import { createBuilder, finalizeCourse } from './build.js';

// Clockwork: spinners, a ferry platform, bumpers and tighter drops on
// medium-width track. The spinner sections flag their spline risky so
// bots slow down and keep to the lane beside the pole.

/**
 * Place bumpers along a segment, alternating sides.
 * @param {object} builder - The course builder.
 * @param {object} seg - Segment record from flat().
 * @param {Array<number>} offsets - Centre-x offsets for the bumpers.
 * @param {string} color - Bumper base colour token.
 * @returns {void}
 */
function bumpersOn(builder, seg, offsets, color) {
  const span = Math.abs(seg.endZ - seg.startZ);
  offsets.forEach((offset, index) => {
    const frac = (index + 1) / (offsets.length + 1);
    builder.bumper({
      x: seg.startX + offset,
      z: seg.startZ - span * frac,
      topY: seg.topY,
      color,
    });
  });
}

/**
 * Build the Clockwork course.
 * @returns {object} The finalized course definition.
 */
export function buildClockwork() {
  const b = createBuilder('clockwork', 'Clockwork', { lengthScale: 1.45 });
  b.begin({ width: 11, color: 'stone' });

  // Section 1: downhill into a bumper slalom.
  b.flat(16, { width: 9, color: 'stone' });
  b.ramp(14, -2, { width: 9, color: 'wood' });
  const slalom = b.flat(18, { width: 9, color: 'stone' });
  bumpersOn(b, slalom, [2.2, -2.2], 'lava');
  b.checkpoint();

  // Section 2: first spinner; the spline keeps to the left lane.
  b.flat(12, { width: 9, color: 'wood' });
  const spin1 = b.flat(24, { width: 9, color: 'stone', lane: -2.4, risk: 1 });
  b.spinner({
    x: spin1.startX, z: spin1.cz, topY: spin1.topY, halfLen: 3.4, speed: 1.15, phase: 0.6, color: 'lava',
  });
  b.flat(10, { width: 9, color: 'wood' });
  b.checkpoint();

  // Section 3: ferry across to the shifted track, then a climb.
  b.flat(12, { width: 9, color: 'stone' });
  b.ferry(10, 7, { width: 5.2, color: 'wood', speed: 0.72, phase: 0.4 });
  b.flat(14, { width: 9, color: 'stone' });
  b.ramp(12, 2, { width: 9, color: 'wood' });
  b.checkpoint();

  // Section 4: hops and a drop.
  b.flat(10, { width: 9, color: 'wood' });
  b.gap(3, { drop: 1 });
  b.ramp(16, -3, { width: 9, color: 'stone' });
  b.flat(12, { width: 9, color: 'wood' });
  b.gap(2.6, { drop: 0.6 });
  b.flat(10, { width: 9, color: 'stone' });
  b.checkpoint();

  // Section 5: faster spinner, then a boost away.
  b.flat(10, { width: 9, color: 'stone' });
  const spin2 = b.flat(24, { width: 9, color: 'wood', lane: 2.4, risk: 1 });
  b.spinner({
    x: spin2.startX, z: spin2.cz, topY: spin2.topY, halfLen: 3.6, speed: 1.5, phase: 2.1, color: 'danger',
  });
  b.boostFlat(16, { width: 9, color: 'stone', power: 9 });
  b.flat(10, { width: 9, color: 'wood' });
  b.checkpoint();

  // Section 6: half-pipe, bumpers, downhill.
  b.halfPipe(24, { color: 'stone', sideColor: 'water', wallColor: 'wood' });
  const late = b.flat(14, { width: 9, color: 'wood' });
  bumpersOn(b, late, [-2.4, 2.4], 'lava');
  b.ramp(12, -2, { width: 9, color: 'stone' });
  b.checkpoint();

  // Section 7: short climb, boost, finish.
  b.flat(12, { width: 9, color: 'stone' });
  b.ramp(10, 1.5, { width: 9, color: 'wood' });
  b.boostFlat(18, { width: 9, color: 'stone', power: 9 });
  b.finishHere();
  b.flat(20, { width: 10, color: 'wood' });

  return finalizeCourse(b);
}
