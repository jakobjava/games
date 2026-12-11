// Hook Rush snapshot: rounded racer fields, live places as scores,
// the race phase and clock, and compact dynamic prop rows. Static
// prop layout is rebuilt by clients from the course definition.

import { round1, round2 } from '../../src/engine/math.js';
import { propsView } from '../../src/props/index.js';
import { getCourse } from './courses.js';
import { findTarget } from './physics.js';
import { FINISH_WINDOW, TIME_LIMIT } from './race.js';

// Only spinners move between snapshots (their angle); every other
// prop is static layout, and pad or bumper flashes ride on events.
const DYNAMIC_PROP_TYPES = new Set(['spinner']);

/**
 * The seconds shown on the race clock: the finish window once the
 * leader is in, the hard time limit before that.
 * @param {object} state - The game state.
 * @returns {number} Seconds left, never negative.
 */
export function timeLeftOf(state) {
  if (state.leaderFinishAt !== null) {
    return Math.max(0, FINISH_WINDOW - (state.time - state.leaderFinishAt));
  }
  return Math.max(0, TIME_LIMIT - state.time);
}

/**
 * Make the compact client snapshot.
 * @param {object} state - The game state.
 * @returns {object} The snapshot for clients.
 */
export function makeView(state) {
  const course = getCourse(state.courseId);
  const scores = {};
  for (const racer of state.racers) {
    scores[racer.id] = racer.place;
  }
  const rows = (state.props || []).map((prop) => (
    DYNAMIC_PROP_TYPES.has(prop.type) ? propsView([prop])[0] : null
  ));
  return {
    courseId: state.courseId,
    time: round2(state.time),
    phase: state.phase === 'done' ? 'reveal' : state.phase,
    finaleTime: round2(state.finaleTime),
    timeLeft: round1(timeLeftOf(state)),
    scores,
    props: rows,
    racers: state.racers.map((racer) => {
      let target = -1;
      if (racer.alive && !racer.finished && racer.anchor < 0
        && state.phase === 'race' && racer.hookCd <= 0) {
        target = findTarget(course, racer.x, racer.y, state.time);
      }
      return {
        id: racer.id,
        x: round1(racer.x),
        y: round1(racer.y),
        vx: round1(racer.vx),
        vy: round1(racer.vy),
        facing: round2(racer.facing),
        a: Math.round(racer.anchor),
        rl: round1(racer.ropeLen),
        gp: racer.grounded ? racer.ground : -1,
        wait: racer.alive ? 0 : round2(Math.max(0, racer.respawnAt - state.time)),
        tgt: target,
        cp: racer.checkpoint,
        prog: round1(Math.max(racer.bestX, racer.x)),
        pos: racer.place,
        fin: Boolean(racer.finished),
      };
    }),
  };
}
