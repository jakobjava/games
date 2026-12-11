import { closestOnPath } from './courses/build.js';
import { RADIUS } from './movement.js';

// Race bookkeeping: progress along the spline, checkpoint splits, the
// finish order and falls. Fed lines stay short and dry (style guide).

/** Seconds from the first finisher until the race ends. */
export const FINISH_WINDOW = 25;
/** How far below the course surface counts as falling off. */
export const FALL_DEPTH = 7;

const FALL_LINES = [
  (name) => `${name} fell off the course.`,
  (name) => `${name} took the shortcut down.`,
  (name) => `${name} found the edge.`,
  (name) => `${name} left the course early.`,
];

/**
 * Ordinal label for a finishing place.
 * @param {number} place - Finishing place, 1-based.
 * @returns {string} Such as '1st' or '4th'.
 */
export function ordinal(place) {
  if (place === 1) return '1st';
  if (place === 2) return '2nd';
  if (place === 3) return '3rd';
  return `${place}th`;
}

/**
 * Display name for a player id.
 * @param {object} ctx - The simulation context.
 * @param {string} id - The player id.
 * @returns {string} The name, or the id when unknown.
 */
export function playerName(ctx, id) {
  const info = (ctx.players || []).find((player) => player.id === id);
  return info ? info.name : id;
}

/**
 * Put a marble back at its last checkpoint, standing still in its lane.
 * @param {object} state - The game state.
 * @param {object} marble - The marble to respawn.
 * @param {object} course - The course definition.
 * @returns {object} The respawn point {x, y, z}.
 */
export function respawnPoint(state, marble, course) {
  void state;
  const point = course.checkpoints[marble.checkpoint] || course.checkpoints[0];
  return {
    x: point.x + (marble.laneX || 0),
    y: point.y + RADIUS + 0.15,
    z: point.z - 1.2,
  };
}

/**
 * Teleport a marble to its respawn point with no velocity.
 * @param {object} state - The game state.
 * @param {object} marble - The marble to respawn.
 * @param {object} course - The course definition.
 * @returns {object} The respawn point {x, y, z}.
 */
export function respawnMarble(state, marble, course) {
  const point = respawnPoint(state, marble, course);
  marble.pos = { x: point.x, y: point.y, z: point.z };
  marble.vel = { x: 0, y: 0, z: 0 };
  marble.grounded = false;
  marble.onMover = -1;
  marble.respawnTimer = 0;
  const near = closestOnPath(course.path, course.cum, marble.pos, marble.pathIndex);
  marble.pathIndex = near.index;
  marble.progress = Math.max(near.progress, 0);
  return point;
}

/**
 * Advance one marble's race state after movement: progress, checkpoint
 * splits, finishing and falling. Emits events and feed lines via ctx.
 * @param {object} state - The game state.
 * @param {object} marble - The marble that moved.
 * @param {object} course - The course definition.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateRace(state, marble, course, ctx) {
  const near = closestOnPath(course.path, course.cum, marble.pos, marble.pathIndex);
  marble.pathIndex = near.index;
  marble.progress = near.progress;
  if (marble.finished) return;

  while (marble.checkpoint + 1 < course.checkpoints.length
    && marble.progress >= course.checkpoints[marble.checkpoint + 1].progress) {
    marble.checkpoint += 1;
    const split = ctx.time - marble.sectionStart;
    marble.sectionTimes.push(split);
    marble.sectionStart = ctx.time;
    ctx.emit('checkpoint', {
      playerId: marble.id,
      index: marble.checkpoint,
      x: marble.pos.x,
      y: marble.pos.y,
      z: marble.pos.z,
    });
    ctx.emit('feed', {
      text: `${playerName(ctx, marble.id)} reached checkpoint ${marble.checkpoint}.`,
    });
  }

  if (marble.progress >= course.finishProgress) {
    marble.finished = true;
    marble.finishTime = ctx.time;
    marble.place = state.finishCount + 1;
    state.finishCount = marble.place;
    marble.sectionTimes.push(ctx.time - marble.sectionStart);
    marble.sectionStart = ctx.time;
    ctx.emit('finish', {
      playerId: marble.id,
      place: marble.place,
      time: ctx.time,
      x: marble.pos.x,
      y: marble.pos.y,
      z: marble.pos.z,
    });
    const name = playerName(ctx, marble.id);
    if (marble.place === 1) {
      state.finishAt = ctx.time + FINISH_WINDOW;
      ctx.emit('feed', { text: `${name} finished first. The race ends in 25 seconds.` });
    } else {
      ctx.emit('feed', { text: `${name} finished ${ordinal(marble.place)}.` });
    }
    return;
  }

  if (marble.pos.y < near.surfaceY - FALL_DEPTH) {
    marble.falls += 1;
    marble.respawnTimer = 1;
    ctx.emit('fall', {
      playerId: marble.id,
      checkpoint: marble.checkpoint,
      x: marble.pos.x,
      y: marble.pos.y,
      z: marble.pos.z,
    });
    const line = FALL_LINES[(marble.falls - 1) % FALL_LINES.length];
    ctx.emit('feed', { text: line(playerName(ctx, marble.id)) });
  }
}
