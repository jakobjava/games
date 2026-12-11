import { round1, round2 } from '../../src/engine/math.js';
import {
  RADIUS, GRAVITY, applyMarbleInput,
} from './movement.js';
import { courseById, getCourseWorld, pickCourse } from './courses/index.js';
import { closestOnPath } from './courses/build.js';
import {
  ferryBlockAt, ferryDeltaAt, boostReady, capHorizontalSpeed,
} from './elements.js';
import { applyElements, collideMarbles } from './interactions.js';
import { respawnMarble, updateRace } from './race.js';
import { buildResults } from './results.js';
import { botInput } from './bot.js';
import {
  renderMarble, onMarbleEvent, setupMarble3d, disposeMarble3d,
} from './render/index.js';

const ROUND_SECONDS = 150;

/**
 * Decrease a timer field toward zero.
 * @param {object} marble - The marble to mutate.
 * @param {string} field - The timer field name.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
function tickDown(marble, field, dt) {
  if (typeof marble[field] === 'number' && marble[field] > 0) {
    marble[field] = Math.max(0, marble[field] - dt);
  }
}

/**
 * Create a marble at a spawn point in its lane.
 * @param {object} info - Participant info from the simulation context.
 * @param {number} index - Participant index (for lane rows).
 * @param {object} course - The course definition.
 * @returns {object} The marble state.
 */
function createMarble(info, index, course) {
  const slot = typeof info.slot === 'number' ? info.slot : index;
  const laneX = ((slot % 4) - 1.5) * 1.7;
  const laneZ = Math.floor(slot / 4) * 1.8;
  const start = course.startLine || course.checkpoints[0];
  const pos = {
    x: start.x + laneX,
    y: start.y + RADIUS + 0.12,
    z: start.z + 3.2 + laneZ,
  };
  const near = closestOnPath(course.path, course.cum, pos);
  return {
    id: info.id,
    slot,
    team: info.team === undefined ? null : info.team,
    laneX,
    laneZ,
    pos,
    vel: { x: 0, y: 0, z: 0 },
    grounded: false,
    yaw: 0,
    checkpoint: 0,
    progress: near.progress,
    pathIndex: near.index,
    sectionStart: 0,
    sectionTimes: [],
    finished: false,
    finishTime: 0,
    place: 0,
    falls: 0,
    dashCd: 0,
    boostCd: 0,
    hitCd: 0,
    bounceCd: 0,
    respawnTimer: 0,
    onMover: -1,
  };
}

export default {
  id: 'marble',
  title: 'Marble Run',
  tagline: 'Roll, bump and leap down a sky obstacle course.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: ROUND_SECONDS,
  kind: 'skill',
  dimension: '3d',
  camera: 'follow',
  firstPerson: true,
  netRate: 30,
  controls: [
    { input: 'move', label: 'Roll' },
    { input: 'look', label: 'Camera' },
    { input: 'jump', label: 'Hop' },
    { input: 'dash', label: 'Dash' },
  ],
  showdown: true,
  settings: [
    {
      key: 'course',
      label: 'Course',
      default: 'random',
      options: [
        { value: 'random', label: 'Random' },
        { value: 'candy-cliffs', label: 'Candy Cliffs' },
        { value: 'clockwork', label: 'Clockwork' },
        { value: 'sky-rails', label: 'Sky Rails' },
      ],
    },
  ],
  onLeave: 'bot',
  entities: ['marbles'],

  /**
   * Pick a course and place every marble in its start lane.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const course = pickCourse(ctx.settings || {}, ctx.rng);
    return {
      courseId: course.id,
      time: 0,
      timeLimit: ROUND_SECONDS,
      finishAt: 0,
      finishCount: 0,
      players: ctx.players.map((info, index) => createMarble(info, index, course)),
    };
  },

  /**
   * Roll every marble, run course elements and marble collisions, then
   * update progress, checkpoints, finishes and falls.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    state.time = ctx.time;
    const course = courseById(state.courseId);
    const world = getCourseWorld(course);
    const dynBlocks = course.movers.map((mover) => ferryBlockAt(mover, ctx.time));
    const moverDeltas = course.movers.map(
      (mover) => ferryDeltaAt(mover, ctx.time - ctx.dt, ctx.time),
    );

    for (const marble of state.players) {
      tickDown(marble, 'hitCd', ctx.dt);
      tickDown(marble, 'bounceCd', ctx.dt);
      if ((marble.respawnTimer || 0) > 0) {
        marble.respawnTimer = Math.max(0, marble.respawnTimer - ctx.dt);
        marble.vel.y = Math.max(-GRAVITY * 2, marble.vel.y - GRAVITY * ctx.dt);
        marble.pos.x += marble.vel.x * ctx.dt;
        marble.pos.y += marble.vel.y * ctx.dt;
        marble.pos.z += marble.vel.z * ctx.dt;
        if (marble.respawnTimer <= 0) {
          const point = respawnMarble(state, marble, course);
          marble.respawnTimer = 0;
          ctx.emit('respawn', {
            playerId: marble.id, x: point.x, y: point.y, z: point.z,
          });
        }
        continue;
      }

      const input = marble.finished
        ? { look: { yaw: marble.yaw, pitch: 0 } }
        : inputs[marble.id];
      const info = applyMarbleInput(marble, input, { world, dynBlocks, moverDeltas }, ctx.dt);
      if (info.dashed) {
        ctx.emit('dash', { playerId: marble.id, x: marble.pos.x, y: marble.pos.y, z: marble.pos.z });
      }
      if (info.jumped) {
        ctx.emit('jump', { playerId: marble.id, x: marble.pos.x, y: marble.pos.y, z: marble.pos.z });
      }
      if (info.landed > 7) {
        ctx.emit('land', {
          playerId: marble.id, strength: round1(info.landed),
          x: marble.pos.x, y: marble.pos.y, z: marble.pos.z,
        });
      }
      if (info.bounce > 3.5 && marble.bounceCd <= 0) {
        marble.bounceCd = 0.3;
        ctx.emit('bounce', {
          playerId: marble.id, strength: round1(info.bounce),
          x: marble.pos.x, y: marble.pos.y, z: marble.pos.z,
        });
      }
      applyElements(marble, course, ctx);
    }

    collideMarbles(state, ctx);

    for (const marble of state.players) {
      if ((marble.respawnTimer || 0) > 0) continue;
      updateRace(state, marble, course, ctx);
    }
  },

  /**
   * Produce a bot input (see bot.js for the steering details).
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context, with per-bot memory.
   * @returns {object} A partial input.
   */
  bot(state, playerId, ctx) {
    return botInput(state, playerId, ctx);
  },

  /**
   * The race ends at the time limit, or 25 seconds after the first finisher.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the race is over.
   */
  isOver(state, ctx) {
    const time = ctx && typeof ctx.time === 'number' ? ctx.time : state.time || 0;
    if (time >= (state.timeLimit || ROUND_SECONDS)) return true;
    return state.finishAt > 0 && time >= state.finishAt;
  },

  /**
   * Rank finishers by time and the rest by progress, teams by placement
   * points, with the fastest-section bonus.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact snapshot with rounded coordinates and angles.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    const scores = {};
    const marbles = state.players.map((marble) => {
      scores[marble.id] = Math.floor(marble.progress || 0);
      const entry = {
        id: marble.id,
        x: round1(marble.pos.x),
        y: round1(marble.pos.y),
        z: round1(marble.pos.z),
        vx: round1(marble.vel.x),
        vy: round1(marble.vel.y),
        vz: round1(marble.vel.z),
        yawAngle: round2(marble.yaw || 0),
        g: marble.grounded ? 1 : 0,
        prog: round1(marble.progress || 0),
        cp: marble.checkpoint || 0,
        fin: marble.place || 0,
      };
      if ((marble.dashCd || 0) > 0) entry.dash = round1(marble.dashCd);
      if ((marble.boostCd || 0) > 0) entry.bst = round1(marble.boostCd);
      if ((marble.respawnTimer || 0) > 0) entry.wait = round1(marble.respawnTimer);
      if ((marble.onMover || -1) >= 0) entry.mov = marble.onMover;
      if ((marble.falls || 0) > 0) entry.falls = marble.falls;
      return entry;
    });
    const deadline = state.finishAt > 0
      ? Math.min(state.finishAt, state.timeLimit || ROUND_SECONDS)
      : (state.timeLimit || ROUND_SECONDS);
    return {
      course: state.courseId,
      time: round1(state.time || 0),
      timeLeft: round1(Math.max(0, deadline - (state.time || 0))),
      scores,
      marbles,
    };
  },

  /**
   * React to race events with effects and sounds (placeholder for now).
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onMarbleEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local marble from its view entity, using the
   * same rolling move as the host step (boost strips included, marble and
   * spinner collisions left to the host).
   * @param {object} me - The local marble entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me || me.fin || me.wait) return;
    const course = courseById(view && view.course ? view.course : 'candy-cliffs');
    const world = getCourseWorld(course);
    const atTime = view && typeof view.time === 'number' ? view.time : 0;
    const dynBlocks = course.movers.map((mover) => ferryBlockAt(mover, atTime));
    const moverDeltas = course.movers.map(
      (mover) => ferryDeltaAt(mover, atTime - dt, atTime),
    );
    const temp = {
      pos: { x: me.x || 0, y: me.y || 0, z: me.z || 0 },
      vel: { x: me.vx || 0, y: me.vy || 0, z: me.vz || 0 },
      grounded: me.g === 1,
      yaw: me.yawAngle || 0,
      dashCd: me.dash || 0,
      boostCd: me.bst || 0,
      onMover: typeof me.mov === 'number' ? me.mov : -1,
    };
    applyMarbleInput(temp, input, { world, dynBlocks, moverDeltas }, dt);
    for (const strip of course.boosts) {
      if (!boostReady(temp, strip)) continue;
      temp.vel.x += strip.dirX * strip.power;
      temp.vel.z += strip.dirZ * strip.power;
      capHorizontalSpeed(temp, 20);
      temp.boostCd = 0.9;
      break;
    }
    me.x = temp.pos.x;
    me.y = temp.pos.y;
    me.z = temp.pos.z;
    me.vx = temp.vel.x;
    me.vy = temp.vel.y;
    me.vz = temp.vel.z;
    me.yawAngle = temp.yaw;
    me.g = temp.grounded ? 1 : 0;
    if (temp.dashCd > 0) me.dash = temp.dashCd;
    else delete me.dash;
    if (temp.onMover >= 0) me.mov = temp.onMover;
    else delete me.mov;
  },

  /**
   * Draw the 3D course and marbles with a chase camera, then the HUD.
   * @param {object} r - The renderer drawing kit, with an optional r3d.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderMarble(r, view, ctx);
  },

  /**
   * Build the 3D scene shell once per match. The course itself is built
   * on the first render, when the snapshot names it.
   * @param {object} r3d - The framework 3D renderer kit.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  setup3d(r3d, ctx) {
    setupMarble3d(r3d, ctx);
  },

  /**
   * Clean up the 3D scene when the framework tears it down.
   * @returns {void}
   */
  dispose3d() {
    disposeMarble3d();
  },
};
