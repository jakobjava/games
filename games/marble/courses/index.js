import { buildCandyCliffs } from './candy-cliffs.js';
import { buildClockworkTower } from './clockwork-tower.js';
import { buildSkyRails } from './sky-rails.js';
import { buildPinballPlunge } from './pinball-plunge.js';

export { closestOnPath, pathLengths } from './build.js';

/** All four courses, in lobby order. */
export const COURSES = [
  buildCandyCliffs(),
  buildClockworkTower(),
  buildSkyRails(),
  buildPinballPlunge(),
];

/**
 * Look up a course definition by id.
 * @param {string} id - Course id such as 'sky-rails'.
 * @returns {object} The course definition, or the first for an unknown id.
 */
export function courseById(id) {
  return COURSES.find((course) => course.id === id) || COURSES[0];
}

/**
 * Pick the course for a round from lobby settings.
 * @param {object} settings - Lobby settings, possibly {}.
 * @param {object} rng - The seeded simulation rng.
 * @returns {object} The chosen course definition.
 */
export function pickCourse(settings, rng) {
  const wanted = settings && settings.course;
  if (wanted && wanted !== 'random') {
    const found = COURSES.find((course) => course.id === wanted);
    if (found) return found;
  }
  return rng.pick(COURSES);
}
