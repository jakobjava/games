import { createBuilder, finalizeCourse } from './build.js';

// Candy Cliffs: the wide, friendly course. Big platforms, gentle slopes,
// small hops, one half-pipe and a raised beam shortcut over a boost run.

/**
 * Build the Candy Cliffs course.
 * @returns {object} The finalized course definition.
 */
export function buildCandyCliffs() {
  const b = createBuilder('candy-cliffs', 'Candy Cliffs', { lengthScale: 1.6 });
  b.begin({ width: 12, color: 'sand' });

  // Section 1: a friendly downhill start.
  b.flat(18, { width: 11, color: 'sand' });
  b.ramp(14, -2, { width: 11, color: 'grass' });
  b.flat(16, { width: 11, color: 'sand' });
  b.checkpoint();

  // Section 2: climb, then hop a small gap.
  b.flat(12, { width: 10, color: 'grass' });
  b.ramp(12, 2, { width: 10, color: 'wood' });
  b.gap(3, { drop: 0.8 });
  b.flat(16, { width: 10, color: 'sand' });
  b.checkpoint();

  // Section 3: half-pipe.
  b.flat(10, { width: 10, color: 'sand' });
  b.halfPipe(26, { color: 'sand', sideColor: 'water', wallColor: 'grass' });
  b.flat(12, { width: 10, color: 'grass' });
  b.checkpoint();

  // Section 4: bumper slalom into a boost run.
  const slalom = b.flat(14, { width: 10, color: 'sand' });
  b.bumper({ x: slalom.startX + 2.6, z: slalom.cz, topY: slalom.topY, color: 'lava' });
  b.bumper({ x: slalom.startX - 2.6, z: slalom.cz - 4, topY: slalom.topY, color: 'lava' });
  b.boostFlat(20, { width: 10, color: 'grass', power: 9 });
  b.flat(12, { width: 10, color: 'sand' });
  b.checkpoint();

  // Section 5: raised beam shortcut over a long straight.
  b.shortcutBeam(34, { side: 1, offset: 3, up: 0.8, color: 'wood', rampColor: 'grass', power: 9 });
  b.flat(14, { width: 11, color: 'sand' });
  b.flat(20, { width: 11, color: 'sand' });
  b.boostFlat(12, { width: 10, color: 'grass', power: 8.5 });
  b.checkpoint();

  // Section 6: gaps and a downhill.
  b.flat(12, { width: 10, color: 'grass' });
  b.gap(3.4, { drop: 1 });
  b.ramp(16, -3, { width: 10, color: 'sand' });
  b.flat(14, { width: 10, color: 'grass' });
  b.gap(3, { drop: 0.8 });
  b.flat(12, { width: 10, color: 'sand' });
  b.checkpoint();

  // Section 7: climb, boost, finish straight.
  b.flat(10, { width: 10, color: 'sand' });
  b.ramp(12, 2, { width: 10, color: 'wood' });
  b.boostFlat(16, { width: 10, color: 'grass', power: 9 });
  b.finishHere();
  b.flat(18, { width: 11, color: 'sand' });

  return finalizeCourse(b);
}
