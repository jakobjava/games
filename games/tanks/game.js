import { round1, round2 } from '../../src/engine/math.js';
import {
  createProps, propsAtPoint, propsView, stepProps, surfaceAt, takePedestal,
} from '../../src/props/index.js';
import { buildArena } from './arenas.js';
import {
  applyMovement, MAX_TANK_HP, resolveTankPairs, resolveTankShapes,
} from './movement.js';
import { advanceShells, handleActions, shellCountFor } from './shells.js';
import {
  invulnerableLeft, mineCountFor, MINE_ARM_SECONDS, processPropEvents,
  spawnShieldLeft, updateMineTouches,
} from './combat.js';
import {
  createMatchState, ROUND_TIME_LIMIT, safeRectAt, updateRoundPhase, updateShrink,
} from './rounds.js';
import {
  applyPowerUp, isPowerup, MISSILE_LOCK_SECONDS, powerSpeedMul, powerTimers,
} from './powerups.js';
import { buildResults } from './results.js';
import { botInput } from './bot.js';
import { renderTanks } from './render/draw.js';
import { onTanksEvent } from './render/effects.js';

const ROUND_SECONDS = 180;

let cachedPredictKey = null;
let cachedPredictLayout = null;

/**
 * Arena layout for prediction, rebuilt and cached per snapshot arena key.
 * @param {object} view - The latest snapshot.
 * @returns {object} The layout {walls, lowWalls, diagWalls, circleWalls, props}.
 */
function predictLayout(view) {
  const arena = view && Array.isArray(view.arena) ? view.arena : null;
  const key = arena ? arena.join(':') : 'crossroads:0:0';
  if (key !== cachedPredictKey || !cachedPredictLayout) {
    const layout = buildArena(
      arena ? arena[0] : 'crossroads',
      arena ? arena[1] : 0,
      arena ? Boolean(arena[2]) : false,
      arena && typeof arena[3] === 'number' ? arena[3] : 1,
    );
    cachedPredictKey = key;
    cachedPredictLayout = {
      walls: layout.walls,
      lowWalls: layout.lowWalls,
      diagWalls: layout.diagWalls,
      circleWalls: layout.circleWalls,
      props: createProps(layout.propDefs, { dimension: '2d' }),
    };
  }
  return cachedPredictLayout;
}

/**
 * Belt velocity at a point from any conveyor props under it, as ground
 * drift added to the drive desire (the library's own velocity blend in
 * stepProps then reinforces the same direction).
 * @param {Array<object>} props - The arena props.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {{x: number, y: number}} The drift velocity.
 */
function beltDriftAt(props, x, y) {
  let driftX = 0;
  let driftY = 0;
  for (const prop of propsAtPoint(props, x, y, { dimension: '2d' })) {
    if (prop.type !== 'conveyor') {
      continue;
    }
    const angle = prop.angle || 0;
    const speed = prop.speed || 0;
    driftX += Math.cos(angle) * speed;
    driftY += Math.sin(angle) * speed;
  }
  return { x: driftX, y: driftY };
}

/**
 * Scores per player for the scoreboard: personal wins, or the team's
 * wins for each member in teams mode.
 * @param {object} state - The game state.
 * @param {object} info - The participant info.
 * @returns {number} The score value.
 */
function scoreFor(state, info) {
  if (info.team !== null && info.team !== undefined && state.winnerTeam !== undefined
    && Object.prototype.hasOwnProperty.call(state.teamWins || {}, info.team)) {
    return state.teamWins[info.team] || 0;
  }
  const stats = state.stats ? state.stats[info.id] : null;
  return stats ? stats.wins : 0;
}

export default {
  id: 'tanks',
  title: 'Ricochet Tanks',
  tagline: 'Bounce shells around corners. Your own shells can\'t hurt you.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: ROUND_SECONDS,
  kind: 'skill',
  dimension: '2d',
  camera: 'fixed',
  controls: [
    { input: 'move', label: 'Drive' },
    { input: 'aim', label: 'Turret' },
    { input: 'primary', label: 'Fire' },
    { input: 'secondary', label: 'Mine' },
  ],
  showdown: true,
  ownTimer: true,
  // No lobby settings yet: games/registry.js mirrors this metadata and
  // its entry is out of this task's scope. Rounds already honour a
  // ctx.settings.arena when one is offered (see rounds.js).
  settings: [],
  onLeave: 'bot',
  entities: ['tanks', 'shells'],

  /**
   * Set up the match state and the first maze round.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    return createMatchState(ctx);
  },

  /**
   * Advance driving, firing, shells, mines and round structure one tick.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    if (state.phase === 'over') {
      return;
    }
    if (state.phase === 'between') {
      updateRoundPhase(state, ctx);
      return;
    }

    state.roundTime += ctx.dt;
    state.roundTick += 1;

    const tankRects = (state.walls || []).concat(state.lowWalls || []);
    for (const tank of state.tanks) {
      if (!tank.alive) {
        continue;
      }
      const surface = surfaceAt(state.props, tank.x, tank.y, { dimension: '2d' });
      const mul = powerSpeedMul(tank, state.roundTime) * (surface ? surface.speedMul : 1);
      const drift = beltDriftAt(state.props, tank.x, tank.y);
      applyMovement(tank, inputs[tank.id], ctx.dt, tankRects, mul, drift);
    }
    resolveTankPairs(state.tanks);
    for (const tank of state.tanks) {
      if (tank.alive) {
        resolveTankShapes(tank, state);
      }
    }

    handleActions(state, inputs, ctx);
    advanceShells(state, ctx);

    // Props after movement and shells: conveyors, teleporters, switches,
    // bumpers and solid props (crates, barrels, gates, mirrors) act on
    // the tanks, and barrel fuses run out here.
    const bodies = state.tanks.filter((tank) => tank.alive);
    const propEvents = stepProps(state.props, ctx, bodies, { dimension: '2d' });
    processPropEvents(state, propEvents, ctx);
    for (const tank of state.tanks) {
      if (tank.alive) {
        resolveTankShapes(tank, state);
      }
    }

    // Pickup pedestals: driving over a ready pedestal takes its item.
    for (const tank of state.tanks) {
      if (!tank.alive) {
        continue;
      }
      for (const prop of state.props || []) {
        if (prop.type !== 'pedestal' || !prop.ready) {
          continue;
        }
        const reach = (tank.r || 26) + (prop.r || 44) * 0.55;
        if (Math.hypot(tank.x - prop.x, tank.y - prop.y) <= reach) {
          const item = takePedestal(state.props, ctx, prop, { bodyId: tank.id });
          if (item && isPowerup(item)) {
            applyPowerUp(state, tank, item, ctx);
          }
        }
      }
    }

    updateMineTouches(state, ctx);
    updateShrink(state, ctx);
    updateRoundPhase(state, ctx);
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
   * The match ends when the round structure declares it over.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the match is over.
   */
  isOver(state, ctx) {
    void ctx;
    return state.phase === 'over';
  },

  /**
   * Rank the whole match by round wins, knockouts, then fewer deaths.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact snapshot: arena key, prop rows, tanks, shells, mines
   * and scores. Clients rebuild the static arena from the key.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    const scores = {};
    for (const tank of state.tanks) {
      scores[tank.id] = scoreFor(state, tank);
    }
    const zoneRect = state.shrinkStarted ? safeRectAt(state, state.roundTime) : null;
    const view = {
      phase: state.phase,
      round: state.round,
      timeLeft: round1(Math.max(0, state.phase === 'play'
        ? ROUND_TIME_LIMIT - state.roundTime
        : state.phaseLeft)),
      arena: [state.arenaId, state.arenaVariant || 0, state.arenaFlip ? 1 : 0,
        typeof state.arenaScale === 'number' ? state.arenaScale : 1],
      props: propsView(state.props),
      zone: zoneRect
        ? [round1(zoneRect.x), round1(zoneRect.y), round1(zoneRect.w), round1(zoneRect.h)]
        : null,
      sudden: Boolean(state.shrinkWarned),
      scores,
      winners: (state.winners || []).slice(),
      tanks: state.tanks.map((tank) => {
        const timers = powerTimers(tank, state.roundTime || 0);
        const entry = {
          id: tank.id,
          x: round1(tank.x),
          y: round1(tank.y),
          vx: round1(tank.vx),
          vy: round1(tank.vy),
          hull: round2(tank.hull),
          turret: round2(tank.turret),
          out: !tank.alive,
          cd: round2(tank.fireCd || 0),
          own: shellCountFor(state, tank.id),
          hp: typeof tank.hp === 'number' ? tank.hp : MAX_TANK_HP,
          mines: mineCountFor(state, tank.id),
        };
        // ss is the spawn shield and inv the post-hit blink, seconds
        // left, only while they run.
        const spawnLeft = spawnShieldLeft(tank, state.roundTime || 0);
        if (spawnLeft > 0) entry.ss = round2(spawnLeft);
        const invLeft = invulnerableLeft(tank, state.roundTime || 0);
        if (invLeft > 0) entry.inv = round2(invLeft);
        // own counts this tank's live shells against its cap, and
        // power timers ride along only while active, under short names
        // (sh shield, tr triple, bo speed boost, hm homing charge,
        // sp speed multiplier for prediction) to hold the view budget.
        if (timers.shield > 0) entry.sh = timers.shield;
        if (timers.triple > 0) entry.tr = timers.triple;
        if (timers.boost > 0) entry.bo = timers.boost;
        if (timers.homing) entry.hm = 1;
        const spd = powerSpeedMul(tank, state.roundTime || 0);
        if (spd !== 1) entry.sp = round2(spd);
        return entry;
      }),
      shells: state.shells.map((shell) => {
        const entry = {
          id: shell.id,
          x: round1(shell.x),
          y: round1(shell.y),
          ownerId: shell.ownerId,
        };
        if (shell.kind === 'missile') {
          const age = (state.roundTime || 0) - (shell.bornAt || 0);
          entry.missile = 1;
          entry.targetId = shell.targetId || null;
          entry.lock = round2(Math.max(0, Math.min(1, age / MISSILE_LOCK_SECONDS)));
        }
        return entry;
      }),
      mines: state.mines.map((mine) => ({
        id: mine.id,
        x: round1(mine.x),
        y: round1(mine.y),
        armed: state.roundTime - mine.bornAt >= MINE_ARM_SECONDS,
      })),
    };
    const teamIds = Object.keys(state.teamWins || {});
    if (teamIds.length > 0) {
      view.teamWins = {};
      for (const teamId of teamIds) {
        view.teamWins[teamId] = state.teamWins[teamId];
      }
      view.winnerTeam = state.winnerTeam;
    }
    return view;
  },

  /**
   * Draw the maze, tanks, shells, mines and HUD.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderTanks(r, view, ctx);
  },

  /**
   * React to fire, bounce, knockout, mine and round events with sound,
   * particles and camera shake.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onTanksEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local tank from its view entity.
   * @param {object} me - The local player's entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me) {
      return;
    }
    if (typeof me.fireCd !== 'number') {
      me.fireCd = typeof me.cd === 'number' ? me.cd : 0;
    }
    if (typeof me.mineCd !== 'number') {
      me.mineCd = 0;
    }
    if (me.out) {
      me.alive = false;
    }
    const layout = predictLayout(view);
    const surface = surfaceAt(layout.props, me.x, me.y, { dimension: '2d' });
    const mul = (typeof me.sp === 'number' ? me.sp : 1) * (surface ? surface.speedMul : 1);
    applyMovement(me, input, dt, layout.walls.concat(layout.lowWalls), mul, beltDriftAt(layout.props, me.x, me.y));
    resolveTankShapes(me, layout);
  },
};
