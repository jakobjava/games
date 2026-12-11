import { round1, round2 } from '../../src/engine/math.js';
import { createProps, propsView } from '../../src/props/index.js';
import { RADIUS, GRAVITY, applyMarbleInput } from './movement.js';
import { courseById, pickCourse } from './courses/index.js';
import { moverCenterAt } from './elements.js';
import { profileHeight } from './track.js';
import { applyElements, collideMarbles } from './interactions.js';
import { respawnMarble, updateRace } from './race.js';
import { buildResults, rankingOf } from './results.js';
import { botInput } from './bot.js';
import {
  renderMarble, onMarbleEvent, setupMarble3d, disposeMarble3d, overviewMarbleCamera,
} from './render/index.js';

const ROUND_SECONDS = 150;
/** Finale length in seconds: 2 s settle, then the reveal to the winner. */
export const FINALE_SECONDS = 6;

// Prediction prop clones, one per course: stepped with the same library
// calls as the host (stateless for the moving marble), so predicted boost,
// pad, bumper and spinner effects match the authoritative step.
const predictPropsCache = new Map();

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
 * Create a marble at a spawn point in its lane on the start platform.
 * @param {object} info - Participant info from the simulation context.
 * @param {number} index - Participant index (for lane rows).
 * @param {object} course - The course definition.
 * @returns {object} The marble state.
 */
function createMarble(info, index, course) {
  const slot = typeof info.slot === 'number' ? info.slot : index;
  const laneX = ((slot % 4) - 1.5) * 1.7;
  const laneRow = Math.floor(slot / 4) * 1.8;
  const sample = course.samples[0];
  const pos = {
    x: sample.x + sample.rx * laneX - sample.hx * (1 + laneRow),
    y: sample.y + profileHeight(sample, laneX) + RADIUS + 0.15,
    z: sample.z + sample.rz * laneX - sample.hz * (1 + laneRow),
  };
  return {
    id: info.id,
    slot,
    team: info.team === undefined ? null : info.team,
    laneX,
    laneRow,
    radius: RADIUS,
    pos,
    vel: { x: 0, y: 0, z: 0 },
    grounded: false,
    // Course-true heading: the marble (and camera) face down the course from
    // the first frame; mouse movement applies as deltas from this anchor.
    yaw: sample.yaw || 0,
    lastLookYaw: null,
    lookAnchorPending: true,
    checkpoint: 0,
    progress: 0,
    pathIndex: 0,
    trackId: 0,
    trackIndex: 0,
    mainIndex: 0,
    surfKind: 'track',
    surfId: -1,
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

/**
 * Creation of the prediction prop clone for a course (cached).
 * @param {object} course - The course definition.
 * @returns {Array<object>} Cloned live props.
 */
function predictPropsFor(course) {
  let props = predictPropsCache.get(course.id);
  if (!props) {
    props = JSON.parse(JSON.stringify(course.propsTemplate));
    predictPropsCache.set(course.id, props);
  }
  return props;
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
  finale: true,
  settings: [
    {
      key: 'course',
      label: 'Course',
      default: 'random',
      options: [
        { value: 'random', label: 'Random' },
        { value: 'candy-cliffs', label: 'Candy Cliffs' },
        { value: 'clockwork-tower', label: 'Clockwork Tower' },
        { value: 'sky-rails', label: 'Sky Rails' },
        { value: 'pinball-plunge', label: 'Pinball Plunge' },
      ],
    },
  ],
  onLeave: 'bot',
  entities: ['marbles'],

  /**
   * Pick a course, create its props state and place every marble.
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
      finaleAt: 0,
      finaleWinner: null,
      props: createProps(course.propDefs, { dimension: '3d' }),
      players: ctx.players.map((info, index) => createMarble(info, index, course)),
    };
  },

  /**
   * Roll every marble, run props and marble collisions, then update
   * progress, checkpoints, finishes and falls.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    state.time = ctx.time;
    const course = courseById(state.courseId);
    // Keep moving-block snapshot positions current (pure time functions).
    for (const prop of state.props || []) {
      if (prop.type !== 'movingBlock') continue;
      const centre = moverCenterAt(prop, ctx.time);
      prop.x = centre.x;
      prop.y = centre.y;
      prop.z = centre.z;
    }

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

      const inFinale = state.finaleAt > 0;
      if (marble.finished) {
        // Finished marbles settle on the finish straight instead of
        // coasting off the end of the course at racing speed.
        const settle = Math.exp(-3 * ctx.dt);
        marble.vel.x *= settle;
        marble.vel.y *= settle;
        marble.vel.z *= settle;
      }
      if (marble.finished || inFinale) {
        // Keep the mouse baseline glued to the marble yaw so the synthetic
        // look input below never spins the marble during the settle.
        marble.lastLookYaw = marble.yaw;
      }
      const input = (marble.finished || inFinale)
        ? { look: { yaw: marble.yaw, pitch: 0 } }
        : inputs[marble.id];
      const info = applyMarbleInput(marble, input, {
        course,
        props: state.props,
        time: ctx.time,
        prevTime: ctx.time - ctx.dt,
      }, ctx.dt);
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
    }

    applyElements(state, course, ctx);
    collideMarbles(state, ctx);

    if (state.finaleAt > 0) {
      // Finale settle: marbles coast on friction, race state is frozen so
      // the measured result cannot change while the reveal plays.
      return;
    }
    for (const marble of state.players) {
      if ((marble.respawnTimer || 0) > 0) continue;
      updateRace(state, marble, course, ctx);
    }

    const deadline = state.timeLimit || ROUND_SECONDS;
    if (ctx.time >= deadline || (state.finishAt > 0 && ctx.time >= state.finishAt)) {
      state.finaleAt = ctx.time;
      const ranking = rankingOf(state.players);
      state.finaleWinner = ranking.length > 0 && ranking[0].length > 0 ? ranking[0][0] : null;
      const winner = state.players.find((player) => player.id === state.finaleWinner);
      ctx.emit('finaleStart', {
        playerId: state.finaleWinner,
        x: winner ? winner.pos.x : 0,
        y: winner ? winner.pos.y : 0,
        z: winner ? winner.pos.z : 0,
      });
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
    if (state.finaleAt > 0) return time >= state.finaleAt + FINALE_SECONDS;
    return false;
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
   * Make a compact snapshot with rounded coordinates and angles. Positions
   * and velocities are rounded finer than the old 0.1 m grid, whose steps
   * made interpolated motion judder at non-60 Hz refresh rates.
   * @param {object} state - The game state.
   * @param {object} ctx - Unused (kept for the contract signature).
   * @returns {object} The snapshot for clients.
   */
  view(state, ctx) {
    void ctx;
    const scores = {};
    const marbles = state.players.map((marble) => {
      scores[marble.id] = Math.floor(marble.progress || 0);
      const entry = {
        id: marble.id,
        x: round2(marble.pos.x),
        y: round2(marble.pos.y),
        z: round2(marble.pos.z),
        vx: round1(marble.vel.x),
        vy: round1(marble.vel.y),
        vz: round1(marble.vel.z),
        yawAngle: round2(marble.yaw || 0),
        g: marble.grounded ? 1 : 0,
        prog: round1(marble.progress || 0),
        cp: marble.checkpoint || 0,
        fin: marble.place || 0,
        mi: marble.mainIndex || 0,
      };
      if ((marble.trackId || 0) > 0) {
        entry.tk = marble.trackId;
        entry.ti = marble.trackIndex || 0;
      }
      // Mouse-anchor baseline for prediction (relative yaw, see movement.js).
      if (typeof marble.lastLookYaw === 'number') entry.ly = round2(marble.lastLookYaw);
      if (marble.lookAnchorPending) entry.la = 1;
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
    const out = {
      course: state.courseId,
      time: round1(state.time || 0),
      timeLeft: round1(Math.max(0, deadline - (state.time || 0))),
      scores,
      marbles,
      props: propsView(state.props || []),
    };
    if (state.finaleAt > 0) {
      out.finaleT = round1((state.time || 0) - state.finaleAt);
      if (state.finaleWinner) out.win = state.finaleWinner;
    }
    return out;
  },

  /**
   * React to race events with effects and sounds.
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
   * same rolling move and props steps as the host. The replay clock rides
   * on the entity (`predTime`) because the client replays pending inputs
   * from the newest snapshot each frame.
   * @param {object} me - The local marble entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me || me.fin || me.wait || (view && typeof view.finaleT === 'number')) return;
    const course = courseById(view && view.course ? view.course : 'candy-cliffs');
    if (typeof me.predTime !== 'number' || !Number.isFinite(me.predTime)) {
      me.predTime = view && typeof view.time === 'number' ? view.time : 0;
    }
    const atTime = me.predTime;
    const temp = {
      id: me.id,
      radius: RADIUS,
      pos: { x: me.x || 0, y: me.y || 0, z: me.z || 0 },
      vel: { x: me.vx || 0, y: me.vy || 0, z: me.vz || 0 },
      grounded: me.g === 1,
      yaw: me.yawAngle || 0,
      lastLookYaw: typeof me.ly === 'number' ? me.ly : null,
      lookAnchorPending: me.la === 1,
      dashCd: me.dash || 0,
      boostCd: me.bst || 0,
      onMover: typeof me.mov === 'number' ? me.mov : -1,
      surfKind: typeof me.mov === 'number' ? 'mover' : 'track',
      surfId: typeof me.mov === 'number' ? me.mov : -1,
      trackId: typeof me.tk === 'number' ? me.tk : 0,
      trackIndex: typeof me.ti === 'number' ? me.ti : -1,
      mainIndex: typeof me.mi === 'number' ? me.mi : -1,
      progress: me.prog || 0,
      respawnTimer: 0,
    };
    applyMarbleInput(temp, input, {
      course,
      props: course.propsTemplate,
      time: atTime,
      prevTime: atTime - dt,
    }, dt);
    // Props (boosts, pads, bumpers, spinners) with the library's own rules.
    const predictCtx = {
      time: atTime,
      dt,
      emit(type, data) {
        if (type === 'jumpLaunch') temp.grounded = false;
        if (type === 'boost') temp.boostCd = 0.9;
        void data;
      },
    };
    applyElements({ players: [temp], props: predictPropsFor(course) }, course, predictCtx);
    me.predTime = atTime + dt;
    me.x = temp.pos.x;
    me.y = temp.pos.y;
    me.z = temp.pos.z;
    me.vx = temp.vel.x;
    me.vy = temp.vel.y;
    me.vz = temp.vel.z;
    me.yawAngle = temp.yaw;
    if (typeof temp.lastLookYaw === 'number') me.ly = round2(temp.lastLookYaw);
    if (temp.lookAnchorPending) me.la = 1;
    else delete me.la;
    me.g = temp.grounded ? 1 : 0;
    me.prog = temp.progress || 0;
    if (typeof temp.mainIndex === 'number') me.mi = temp.mainIndex;
    if ((temp.trackId || 0) > 0) {
      me.tk = temp.trackId;
      me.ti = temp.trackIndex;
    } else {
      delete me.tk;
      if (typeof temp.trackIndex === 'number') me.ti = temp.trackIndex;
    }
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
   * Pose the high oblique overview camera (dev preview camera=overview).
   * @param {object} r3d - The framework 3D renderer kit.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  overviewCamera(r3d, view) {
    overviewMarbleCamera(r3d, view);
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
