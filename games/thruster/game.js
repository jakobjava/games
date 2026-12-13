import { clamp } from '../../src/engine/math.js';
import { pointInProp, stepProps } from '../../src/props/index.js';
import { CRUISE_SPEED, SHIP_R, START_GRACE_SECONDS, stepFlight } from './flight.js';
import {
  createCourse, ensureCourse, pruneCourse, triggerProps, updateMovingBlocks,
} from './course.js';
import { collideRects, collideRocks, collideShips } from './collisions.js';
import {
  advanceCamera, aliveCounts, leaderOf, nameOf, startFinale, stepFinale,
} from './flow.js';
import { buildView } from './view.js';
import { botInput } from './bot.js';
import { buildResults } from './results.js';
import { renderThruster, onThrusterEvent, drawThrusterIntroHint } from './render.js';

const ROUND_SECONDS = 150;
const SHIELD_PICKUP_R = 26;

/**
 * Create a fresh ship state at its spawn slot.
 * @param {object} info - The participant info from the simulation context.
 * @param {number} index - The participant index.
 * @returns {object} The ship state.
 */
function createShip(info, index) {
  return {
    id: info.id,
    team: info.team === undefined ? null : info.team,
    x: 240 + (index % 2) * 70,
    y: 260 + Math.floor(index / 2) * 175,
    vx: CRUISE_SPEED,
    vy: 0,
    angle: 0,
    thrustCd: 0,
    wasDown: false,
    bumpCd: 0,
    shield: false,
    boosting: false,
    out: false,
    outTick: -1,
    outTime: -1,
    lastHitBy: null,
    lastHitAt: -100,
    maxX: 240 + (index % 2) * 70,
    loopX: 0,
    loopY: 0,
    stats: { bumps: 0, pickups: 0, boosts: 0, teleports: 0 },
  };
}

/**
 * Explode a ship that left the left edge: mark it out and feed the line.
 * @param {object} state - The game state.
 * @param {object} ship - The ship leaving the screen.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function explodeShip(state, ship, ctx) {
  ship.out = true;
  ship.outTick = ctx.tick;
  ship.outTime = ctx.time;
  ship.shield = false;
  let creditedId = null;
  if (ship.lastHitBy && ship.lastHitBy !== ship.id
    && ctx.time - ship.lastHitAt <= 3) {
    creditedId = ship.lastHitBy;
  }
  ctx.emit('explode', {
    playerId: ship.id, byId: creditedId, x: ship.x, y: ship.y,
  });
  const victim = nameOf(ctx, ship.id);
  let text;
  if (creditedId) {
    text = ctx.rng.pick([
      `${nameOf(ctx, creditedId)} nudged ${victim} off the left edge.`,
      `${victim} flew off the left edge, courtesy of ${nameOf(ctx, creditedId)}.`,
    ]);
  } else {
    text = ctx.rng.pick([
      `${victim} fell off the left edge.`,
      `${victim} drifted behind and popped.`,
      `The screen left ${victim} behind.`,
    ]);
  }
  ctx.emit('feed', { text });

  const outCount = state.ships.filter((entry) => entry.out).length;
  if (state.halfOutAt === null && outCount * 2 >= state.ships.length) {
    state.halfOutAt = ctx.time;
  }
}

/**
 * Check shield pickups and boost-strip entry for one tick.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function applyPickups(state, ctx) {
  for (const ship of state.ships) {
    if (ship.out) {
      continue;
    }
    for (let index = state.pickups.length - 1; index >= 0; index -= 1) {
      const pickup = state.pickups[index];
      if (pickup.kind !== 'shield' || ship.shield) {
        continue;
      }
      const reach = SHIP_R + SHIELD_PICKUP_R;
      if (Math.hypot(ship.x - pickup.x, ship.y - pickup.y) <= reach) {
        ship.shield = true;
        ship.stats.pickups += 1;
        state.pickups.splice(index, 1);
        ctx.emit('pickup', {
          playerId: ship.id, kind: 'shield', x: pickup.x, y: pickup.y,
        });
      }
    }
    let insideBoost = false;
    for (const prop of state.props) {
      if (prop.type === 'boost'
        && pointInProp(prop, ship.x, ship.y, false, SHIP_R * 0.35)) {
        insideBoost = true;
        break;
      }
    }
    if (insideBoost && !ship.boosting) {
      ship.stats.boosts += 1;
      ctx.emit('boost', { playerId: ship.id, x: ship.x, y: ship.y });
    }
    ship.boosting = insideBoost;
  }
}

export default {
  id: 'thruster',
  title: 'Thruster Rush',
  tagline: 'Tap to thrust up. Stay right of the red edge.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: ROUND_SECONDS,
  kind: 'simple',
  dimension: '2d',
  camera: 'follow',
  controls: [
    { input: 'move', label: 'Lean to trim speed' },
    { input: 'primary', label: 'Tap thrust (click)' },
    { input: 'jump', label: 'Tap thrust (space)' },
  ],
  showdown: true,
  ownTimer: true,
  finale: true,
  settings: [],
  onLeave: 'bot',
  entities: ['ships'],

  /**
   * Set up the ships and the first course sections.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const course = createCourse(ctx.rng);
    return {
      ...course,
      time: 0,
      phase: 'play',
      endReason: null,
      finaleTime: 0,
      finaleAt: null,
      winnerId: null,
      loopId: null,
      halfOutAt: null,
      camX: 0,
      seed: ctx.rng.int(1, 1000000000),
      ships: ctx.players.map((info, index) => createShip(info, index)),
    };
  },

  /**
   * Advance one tick: flight, boost strips and wormholes from the props
   * library, bumps, the scrolling camera, eliminations and generation.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    state.time = ctx.time;
    if (state.phase === 'done') {
      return;
    }
    if (state.phase === 'finale') {
      stepFinale(state, ctx);
      return;
    }

    updateMovingBlocks(state, ctx.time, ctx.dt);

    for (const ship of state.ships) {
      if (ship.out) {
        continue;
      }
      ship.bumpCd = Math.max(0, (ship.bumpCd || 0) - ctx.dt);
      const thrust = stepFlight(ship, inputs[ship.id], ctx.dt, state.wells);
      if (thrust) {
        ctx.emit('thrust', { playerId: ship.id, x: ship.x, y: ship.y });
      }
      ship.maxX = Math.max(ship.maxX, ship.x);
    }

    const bodies = state.ships.filter((ship) => !ship.out);
    const beforeProps = new Map(bodies.map((ship) => [ship.id, { x: ship.x, y: ship.y }]));
    const propEvents = stepProps(triggerProps(state), ctx, bodies, { dimension: '2d' });
    for (const event of propEvents) {
      if (event.type === 'teleport' && event.bodyId) {
        const ship = state.ships.find((entry) => entry.id === event.bodyId);
        const before = beforeProps.get(event.bodyId);
        if (ship && before && event.x < before.x - 5) {
          // A ship that reaches a wormhole exit before its entry is not
          // flung backwards into the camera: it just flies through.
          ship.x = before.x;
          ship.y = before.y;
          continue;
        }
        if (ship) {
          ship.stats.teleports += 1;
          // Arrivals at the same exit point would stack on top of each
          // other; settle the ship at the nearest free spot around the
          // exit instead.
          const spots = [
            [0, 0], [0, -54], [0, 54], [-54, 0], [0, -108], [0, 108], [-108, 0], [54, -54], [54, 54],
          ];
          for (const [offX, offY] of spots) {
            const spotX = event.x + offX;
            const spotY = clamp(event.y + offY, 70, 1010);
            const blocked = state.ships.some((other) => other.id !== ship.id && !other.out
              && Math.hypot(other.x - spotX, other.y - spotY) < 48);
            if (!blocked) {
              ship.x = spotX;
              ship.y = spotY;
              break;
            }
          }
          ship.maxX = Math.max(ship.maxX, ship.x);
        }
      }
    }

    applyPickups(state, ctx);
    collideRocks(state, ctx);
    collideRects(state, ctx);
    collideShips(state, ctx);

    advanceCamera(state, ctx.dt, false);

    for (const ship of state.ships) {
      // Grace start: in the first seconds nobody is eliminated yet, so
      // fumbling the first taps cannot end a brand-new player's round.
      if (!ship.out && ctx.time >= START_GRACE_SECONDS && ship.x < state.camX - 4) {
        explodeShip(state, ship, ctx);
      }
    }

    const leader = leaderOf(state);
    if (leader) {
      ensureCourse(state, leader.x, ctx.rng);
    }
    pruneCourse(state, state.camX);

    const { alive, aliveTeams } = aliveCounts(state);
    if (ctx.time >= ROUND_SECONDS) {
      startFinale(state, ctx, 'time');
    } else if (state.ships.length > 1 && ctx.mode === 'teams') {
      if (aliveTeams <= 1 && (ctx.teams || []).length > 1) {
        startFinale(state, ctx, alive > 0 ? 'win' : 'out');
      }
    } else if (state.ships.length > 1 && alive <= 1) {
      startFinale(state, ctx, alive === 1 ? 'win' : 'out');
    }
  },

  /**
   * Produce a bot input for this game.
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context, with per-bot memory and rng.
   * @returns {object} A partial input.
   */
  bot(state, playerId, ctx) {
    return botInput(state, playerId, ctx);
  },

  /**
   * The round is over once its finale settle has finished.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    void ctx;
    return state.phase === 'done';
  },

  /**
   * Rank by survival: ships still flying by distance, then the fallen
   * by elimination tick, with survival bonuses.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact windowed snapshot for clients.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return buildView(state, ROUND_SECONDS);
  },

  /**
   * Draw the one-line instruction on the framework's intro card, so the
   * goal is understood before the countdown even starts.
   * @param {object} r - The renderer drawing kit.
   * @param {object} ctx - The intro context.
   * @returns {void}
   */
  drawIntroExtra(r, ctx) {
    void ctx;
    drawThrusterIntroHint(r);
  },

  /**
   * Draw the ship scene: backdrop, course, ships and HUD.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderThruster(r, view, ctx);
  },

  /**
   * React to thrust, bump, boost, teleport, pickup and explosion events.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onThrusterEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local ship's flight (no collisions).
   * @param {object} me - The local player's entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me || me.out) {
      return;
    }
    if (typeof me.thrustCd !== 'number') {
      me.thrustCd = typeof me.cd === 'number' ? me.cd : 0;
    }
    if (typeof me.wasDown !== 'boolean') {
      me.wasDown = false;
    }
    const wells = view && Array.isArray(view.wells)
      ? view.wells.map((row) => ({ x: row[0], y: row[1], r: row[2], strength: 640 }))
      : [];
    stepFlight(me, input, dt, wells);
  },
};
