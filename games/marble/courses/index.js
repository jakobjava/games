import { createWorld } from '../../../src/engine/world3d.js';
import { buildCandyCliffs } from './candy-cliffs.js';
import { buildClockwork } from './clockwork.js';
import { buildSkyRails } from './sky-rails.js';

export { closestOnPath, pathLengths } from './build.js';

/** All three courses, in lobby order. */
export const COURSES = [buildCandyCliffs(), buildClockwork(), buildSkyRails()];

const worldCache = new Map();

/**
 * Look up a course definition by id.
 * @param {string} id - Course id such as 'clockwork'.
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

/**
 * Get the cached collision world for a course (kept outside the state).
 * @param {object|string} course - Course definition or id.
 * @returns {object} The world3d world.
 */
export function getCourseWorld(course) {
  const def = typeof course === 'string' ? courseById(course) : course;
  let world = worldCache.get(def.id);
  if (!world) {
    world = createWorld(def.blocks);
    worldCache.set(def.id, world);
  }
  return world;
}
