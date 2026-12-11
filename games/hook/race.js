// Hook Rush race rules: setup and the race tick (hooks and steals,
// air bumps, props, checkpoints, falls, places and the finish clock).
// The photo-finish finale lives in finale.js, live ranking helpers in
// rank.js, the snapshot in view.js and results in results.js.

import { createProps, stepProps } from '../../src/props/index.js';
import {
  RACER_RADIUS, SPAWN_SPEED, stepFlight, stepRacerMovement,
} from './physics.js';
import { playerName } from './results.js';
import { detach, leaderId, refreshPlaces } from './rank.js';
import {
  FINALE_SECONDS, enterSettle, finishRacer, recordSection, stepSettle,
} from './finale.js';

export const TIME_LIMIT = 150;
export const FINISH_WINDOW = 20;
export const RESPAWN_DELAY = 1;

/**
 * Create the initial racer state for one participant at the start.
 * @param {object} course - The course definition.
 * @param {object} info - The participant info.
 * @param {number} index - Participant index.
 * @returns {object} The racer state.
 */
function createRacer(course, info, index) {
  const sections = course.gates.length;
  return {
    id: info.id,
    team: info.team === undefined ? null : info.team,
    slot: typeof info.slot === 'number' ? info.slot : index,
    x: course.start.x - index * 44,
    y: course.start.y - (index % 3) * 34,
    vx: SPAWN_SPEED,
    vy: 25 + (index % 3) * 15,
    facing: 0,
    anchor: -1,
    ropeLen: 0,
    grounded: false,
    ground: -1,
    hookCd: 0,
    bumpCd: 0,
    alive: true,
    respawnAt: -1,
    fellAt: -1,
    checkpoint: 0,
    nextSection: 0,
    sectionStart: 0,
    bestSections: new Array(sections).fill(null),
    bestX: course.start.x,
    place: index + 1,
    finished: false,
    finishTime: null,
    finishTick: -1,
    falls: 0,
    steals: 0,
    bumps: 0,
  };
}

/**
 * Bump a victim off a stolen anchor with a small shove away.
 * @param {object} victim - The racer losing the anchor.
 * @param {object} stealer - The racer taking it.
 * @returns {void}
 */
function bumpOff(victim, stealer) {
  const away = victim.x >= stealer.x ? 1 : -1;
  victim.vx += away * 150;
  victim.vy += 170;
  victim.hookCd = 0.45;
  detach(victim);
}

/**
 * Handle a fresh hook: steal the ring from anyone hanging on it.
 * @param {object} state - The game state.
 * @param {object} racer - The racer that just hooked.
 * @param {number} anchorIndex - The anchor hooked.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function resolveSteal(state, racer, anchorIndex, ctx) {
  for (const other of state.racers) {
    if (other.id === racer.id || other.anchor !== anchorIndex) continue;
    bumpOff(other, racer);
    racer.steals += 1;
    ctx.emit('steal', {
      playerId: racer.id, victimId: other.id, anchor: anchorIndex,
      x: Math.round(other.x), y: Math.round(other.y),
    });
    ctx.emit('feed', {
      text: `${playerName(ctx, racer.id)} stole ${playerName(ctx, other.id)}'s anchor.`,
    });
  }
}

/**
 * Push overlapping racers apart and bounce their air velocities.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function collideRacers(state, ctx) {
  const racers = state.racers;
  for (let i = 0; i < racers.length; i += 1) {
    for (let j = i + 1; j < racers.length; j += 1) {
      const a = racers[i];
      const b = racers[j];
      if (!a.alive || !b.alive || a.finished || b.finished) continue;
      let nx = b.x - a.x;
      let ny = b.y - a.y;
      let dist = Math.hypot(nx, ny);
      if (dist >= RACER_RADIUS * 2) continue;
      if (dist > 0.001) {
        nx /= dist;
        ny /= dist;
      } else {
        nx = 1;
        ny = 0;
        dist = 0;
      }
      const overlap = RACER_RADIUS * 2 - dist;
      a.x -= (nx * overlap) / 2;
      a.y -= (ny * overlap) / 2;
      b.x += (nx * overlap) / 2;
      b.y += (ny * overlap) / 2;
      const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (relative >= 0) continue;
      const impulse = (-(1 + 0.45) * relative) / 2;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;
      const impact = -relative;
      const faster = a.vx * nx + a.vy * ny > b.vx * nx + b.vy * ny ? a : b;
      faster.bumps += 1;
      if (impact > 190 && a.bumpCd <= 0 && b.bumpCd <= 0) {
        a.bumpCd = 0.4;
        b.bumpCd = 0.4;
        ctx.emit('bump', {
          playerId: faster.id,
          otherId: faster === a ? b.id : a.id,
          x: Math.round((a.x + b.x) / 2),
          y: Math.round((a.y + b.y) / 2),
          speed: Math.round(impact),
        });
      }
    }
  }
}

/**
 * Advance gates, checkpoints and the finish line for one racer.
 * @param {object} state - The game state.
 * @param {object} course - The course definition.
 * @param {object} racer - The racer to check.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function checkGates(state, course, racer, ctx) {
  while (racer.nextSection < course.gates.length) {
    const gateX = course.gates[racer.nextSection];
    if (!(racer.prevX < gateX && racer.x >= gateX)) break;
    const section = racer.nextSection;
    recordSection(racer, section, ctx);
    if (section >= course.gates.length - 1) {
      finishRacer(state, racer, ctx);
      break;
    }
    racer.checkpoint = section + 1;
    ctx.emit('checkpoint', {
      playerId: racer.id, checkpoint: racer.checkpoint,
      x: Math.round(racer.x), y: Math.round(racer.y),
    });
    if (racer.checkpoint === course.checkpoints.length - 1) {
      ctx.emit('feed', { text: `${playerName(ctx, racer.id)} is on the final stretch.` });
    }
  }
}

/**
 * Respawn a fallen racer at its last checkpoint, flying forward.
 * @param {object} course - The course definition.
 * @param {object} racer - The racer to respawn.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function respawnRacer(course, racer, ctx) {
  const checkpoint = course.checkpoints[racer.checkpoint] || course.checkpoints[0];
  racer.x = checkpoint.spawnX - racer.slot * 28;
  racer.y = checkpoint.spawnY;
  racer.vx = SPAWN_SPEED;
  racer.vy = 40;
  racer.facing = 0;
  detach(racer);
  racer.grounded = false;
  racer.ground = -1;
  racer.alive = true;
  racer.respawnAt = -1;
  racer.sectionStart = racer.fellAt >= 0 ? racer.fellAt : ctx.time;
  racer.nextSection = racer.checkpoint;
  ctx.emit('respawn', {
    playerId: racer.id, checkpoint: racer.checkpoint,
    x: Math.round(racer.x), y: Math.round(racer.y),
  });
}

/**
 * Set up a race on the chosen course.
 * @param {object} ctx - The simulation context.
 * @param {object} course - The course definition.
 * @returns {object} The initial state.
 */
export function setupRound(ctx, course) {
  const state = {
    courseId: course.id,
    time: 0,
    phase: 'race',
    finaleTime: 0,
    raceEndAt: null,
    leaderFinishAt: null,
    leaderId: null,
    finishCount: 0,
    props: createProps(course.propDefs || [], { dimension: '2d' }),
    racers: (ctx.players || []).map((info, index) => createRacer(course, info, index)),
    lastLeadId: null,
    lastLeadFeedAt: -10,
  };
  refreshPlaces(state);
  return state;
}

/**
 * Advance the whole race by one tick.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} course - The course definition.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepRound(state, inputs, course, ctx) {
  state.time = ctx.time;
  if (state.phase === 'done') return;
  if (state.phase === 'reveal') {
    state.finaleTime += ctx.dt;
    if (state.finaleTime >= FINALE_SECONDS) state.phase = 'done';
    return;
  }
  if (state.phase === 'settle') {
    stepSettle(state, course, ctx);
    return;
  }

  for (const racer of state.racers) {
    racer.prevX = racer.x;
    racer.prevY = racer.y;
    racer.hookCd = Math.max(0, racer.hookCd - ctx.dt);
    racer.bumpCd = Math.max(0, racer.bumpCd - ctx.dt);
    if (!racer.alive) {
      if (ctx.time >= racer.respawnAt) respawnRacer(course, racer, ctx);
      continue;
    }
    if (racer.finished) {
      stepFlight(racer, ctx.dt);
      const damp = Math.exp(-1.1 * ctx.dt);
      racer.vx *= damp;
      racer.vy *= damp;
      if (racer.y > course.killY + 60) {
        racer.y = course.killY + 60;
        racer.vy = 0;
      }
      if (racer.x > racer.bestX) racer.bestX = racer.x;
      continue;
    }
    const input = inputs ? inputs[racer.id] : null;
    const outcome = stepRacerMovement(racer, input, course, ctx.time, ctx.dt);
    if (outcome.attached >= 0) {
      const pos = course.anchors[outcome.attached];
      ctx.emit('hook', {
        playerId: racer.id, anchor: outcome.attached,
        x: Math.round(racer.x), y: Math.round(racer.y),
        anchorX: Math.round(pos.x), anchorY: Math.round(pos.y),
      });
      resolveSteal(state, racer, outcome.attached, ctx);
    }
    if (outcome.released) {
      ctx.emit('release', {
        playerId: racer.id,
        x: Math.round(racer.x), y: Math.round(racer.y),
        vx: Math.round(racer.vx), vy: Math.round(racer.vy),
      });
    }
    if (outcome.landed) {
      ctx.emit('land', {
        playerId: racer.id, x: Math.round(racer.x), y: Math.round(racer.y),
      });
    }
  }

  collideRacers(state, ctx);

  const bodies = state.racers.filter((racer) => racer.alive && !racer.finished);
  stepProps(state.props, ctx, bodies, { dimension: '2d' });
  for (const racer of state.racers) {
    if (racer.grounded && racer.vy < -80) {
      racer.grounded = false;
      racer.ground = -1;
    }
  }
  collideRacers(state, ctx);

  for (const racer of state.racers) {
    if (!racer.alive || racer.finished) continue;
    if (racer.x > racer.bestX) racer.bestX = racer.x;
    checkGates(state, course, racer, ctx);
    if (racer.finished) continue;
    if (racer.y - RACER_RADIUS > course.killY) {
      racer.alive = false;
      racer.falls += 1;
      racer.fellAt = ctx.time;
      racer.respawnAt = ctx.time + RESPAWN_DELAY;
      detach(racer);
      racer.grounded = false;
      racer.ground = -1;
      ctx.emit('fall', {
        playerId: racer.id, x: Math.round(racer.x), y: Math.round(racer.y),
      });
    }
  }

  refreshPlaces(state);
  const leader = leaderId(state);
  if (leader && leader !== state.lastLeadId && ctx.time > 6
    && ctx.time - state.lastLeadFeedAt >= 6) {
    state.lastLeadId = leader;
    state.lastLeadFeedAt = ctx.time;
    ctx.emit('feed', { text: `${playerName(ctx, leader)} took the lead.` });
  } else if (leader) {
    state.lastLeadId = leader;
  }

  const allFinished = state.racers.length > 0
    && state.racers.every((racer) => racer.finished);
  const windowClosed = state.leaderFinishAt !== null
    && ctx.time - state.leaderFinishAt >= FINISH_WINDOW;
  if (allFinished || windowClosed || ctx.time >= TIME_LIMIT) {
    enterSettle(state, ctx);
  }
}

/**
 * Whether the race is fully over, finale included.
 * @param {object} state - The game state.
 * @returns {boolean} True when the finale is done.
 */
export function isRaceOver(state) {
  return state.phase === 'done';
}
