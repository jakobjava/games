import { createBuilder, finalizeCourse } from './build.js';

// Sky Rails: narrow track, beam sections as the main route, a long raised
// shortcut, big drops and a ferry. Falls are the main hazard.

// Place one bumper on a segment.
/**
 * Place a bumper along a segment.
 * @param {object} builder - The course builder.
 * @param {object} seg - Segment record from flat().
 * @param {number} offsetX - Centre-x offset.
 * @param {number} frac - Fraction along the segment (0 near, 1 far).
 * @param {string} color - Bumper base colour token.
 * @returns {void}
 */
function bumperOn(builder, seg, offsetX, frac, color) {
  const span = Math.abs(seg.endZ - seg.startZ);
  builder.bumper({
    x: seg.startX + offsetX, z: seg.startZ - span * frac, topY: seg.topY, color,
  });
}

/**
 * Build the Sky Rails course.
 * @returns {object} The finalized course definition.
 */
export function buildSkyRails() {
  const b = createBuilder('sky-rails', 'Sky Rails', { lengthScale: 1.4 });
  b.begin({ width: 11, color: 'ice' });

  // Section 1: narrow start, a beam stretch, a drop.
  b.flat(14, { width: 7, color: 'ice' });
  b.beam(10, { width: 1.6, color: 'wood' });
  b.flat(12, { width: 7, color: 'ice' });
  b.ramp(14, -2.5, { width: 7, color: 'stone' });
  b.checkpoint();

  // Section 2: the big raised shortcut over a narrow straight.
  b.shortcutBeam(38, { side: -1, offset: 2.2, up: 1.0, width: 1.5, color: 'wood', rampColor: 'ice', power: 9 });
  b.flat(14, { width: 7, color: 'stone' });
  b.flat(14, { width: 7, color: 'ice' });
  b.flat(10, { width: 7, color: 'stone' });
  b.gap(2.8, { drop: 1.2 });
  b.flat(12, { width: 7, color: 'ice' });
  b.checkpoint();

  // Section 3: a long beam between wider rests, then a climb.
  b.flat(10, { width: 7, color: 'ice' });
  b.beam(18, { width: 1.6, color: 'wood' });
  b.flat(10, { width: 7, color: 'stone' });
  b.ramp(10, 1.5, { width: 7, color: 'ice' });
  b.checkpoint();

  // Section 4: drops onto beams and short rests.
  b.flat(10, { width: 7, color: 'stone' });
  b.gap(3.2, { drop: 1.5 });
  b.beam(12, { width: 1.6, color: 'wood' });
  b.flat(8, { width: 7, color: 'ice' });
  const slalom = b.flat(14, { width: 7, color: 'stone' });
  bumperOn(b, slalom, 1.8, 0.5, 'lava');
  b.checkpoint();

  // Section 5: ferry back across, with a bumper guard on the far side.
  b.flat(12, { width: 7, color: 'ice' });
  b.ferry(9, -6, { width: 5.0, color: 'wood', speed: 0.78, phase: 1.2 });
  const farSide = b.flat(12, { width: 7, color: 'stone' });
  bumperOn(b, farSide, -1.8, 0.6, 'lava');
  b.checkpoint();

  // Section 6: half-pipe breather, then a beam hop.
  b.halfPipe(22, { color: 'ice', sideColor: 'water', wallColor: 'stone', rise: 1.4 });
  b.flat(10, { width: 7, color: 'stone' });
  b.beam(8, { width: 1.5, color: 'wood' });
  b.flat(10, { width: 7, color: 'ice' });
  b.checkpoint();

  // Section 7: boost, drop, finish.
  b.boostFlat(16, { width: 7, color: 'ice', power: 9.5 });
  b.ramp(16, -3, { width: 7, color: 'stone' });
  b.finishHere();
  b.flat(18, { width: 8, color: 'ice' });

  return finalizeCourse(b);
}
