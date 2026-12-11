import { clamp, round1, round2 } from '../../src/engine/math.js';
import {
  CENTER_X, CENTER_Y, ROUND_LIMIT, advanceTiles, createTiles, isPointOverGround,
  ringRadiusForCount, scheduleForRing, spawnRadiusForRing,
} from './island.js';
import { applyMovement } from './movement.js';
import { LAST_HIT_WINDOW, resolveDashHits, updatePunchState } from './combat.js';
import { botInput } from './bot.js';
import { renderBrawl } from './render/draw.js';
import { onBrawlEvent } from './render/effects.js';
import { buildResults, playerName } from './results.js';

const ROUND_SECONDS = 90;
const FALL_KO_TIME = 0.5;

/**
 * Create a fresh player state at a spawn point around the center.
 * @param {object} info - The participant info from the simulation context.
 * @param {number} index - The participant index.
 * @param {number} count - The participant count.
 * @param {number} ringRadius - The island ring radius for this round.
 * @returns {object} The player state.
 */
function createPlayer(info, index, count, ringRadius) {
  const slot = typeof info.slot === 'number' ? info.slot : index;
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / Math.max(1, count);
  const radius = spawnRadiusForRing(ringRadius);
  const x = CENTER_X + Math.cos(angle) * radius;
  const y = CENTER_Y + Math.sin(angle) * radius;
  return {
    id: info.id,
    team: info.team === undefined ? null : info.team,
    x,
    y,
    vx: 0,
    vy: 0,
    facing: Math.atan2(CENTER_Y - y, CENTER_X - x),
    damage: 0,
    chargeTime: 0,
    charging: false,
    blocking: false,
    blockMeter: 1,
    stunTime: 0,
    hurtTime: 0,
    attackCooldown: 0,
    dashTime: 0,
    dashCooldown: 0,
    dashDx: Math.cos(angle + Math.PI),
    dashDy: Math.sin(angle + Math.PI),
    dashHitDone: false,
    gloveTimer: 0,
    gloveDuration: 0,
    falling: false,
    fallTime: 0,
    fallTick: -1,
    out: false,
    outTick: -1,
    lastHitBy: null,
    lastHitAt: -100,
    kos: 0,
  };
}

/**
 * Knock a falling player out: credit the last hitter and feed the event.
 * @param {object} state - The game state.
 * @param {object} player - The player who fell.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function knockOut(state, player, ctx) {
  player.out = true;
  player.outTick = ctx.tick;
  player.falling = false;
  player.charging = false;
  player.blocking = false;

  let creditedId = null;
  if (player.lastHitBy && player.lastHitBy !== player.id
    && ctx.time - player.lastHitAt <= LAST_HIT_WINDOW) {
    creditedId = player.lastHitBy;
    const credited = state.players.find((entry) => entry.id === creditedId);
    if (credited) {
      credited.kos += 1;
    }
  }

  ctx.emit('ko', { playerId: player.id, byId: creditedId, x: player.x, y: player.y });
  const victimName = playerName(ctx, player.id);
  let text;
  if (creditedId) {
    const attackerName = playerName(ctx, creditedId);
    text = ctx.rng.pick([
      `${attackerName} sent ${victimName} into orbit.`,
      `${attackerName} knocked ${victimName} off the island.`,
      `${victimName} flew out courtesy of ${attackerName}.`,
    ]);
  } else {
    text = ctx.rng.pick([
      `${victimName} tripped over nothing.`,
      `${victimName} fell off on their own.`,
      `Gravity was not kind to ${victimName}.`,
    ]);
  }
  ctx.emit('feed', { text });
}

export default {
  id: 'brawl',
  title: 'Brawl Ring',
  tagline: 'Punch your friends off a shrinking platform.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: ROUND_SECONDS,
  kind: 'skill',
  dimension: '2d',
  camera: 'fixed',
  controls: [
    { input: 'move', label: 'Move' },
    { input: 'aim', label: 'Aim' },
    { input: 'primary', label: 'Punch' },
    { input: 'secondary', label: 'Block' },
    { input: 'dash', label: 'Dash' },
  ],
  showdown: true,
  ownTimer: true,
  onLeave: 'bot',
  entities: ['players'],

  /**
   * Set up the island and place players around its center.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const ringRadius = ringRadiusForCount(ctx.players.length);
    const schedule = scheduleForRing(ringRadius);
    return {
      time: 0,
      ringRadius,
      schedule,
      players: ctx.players.map(
        (info, index) => createPlayer(info, index, ctx.players.length, ringRadius),
      ),
      tiles: createTiles(ringRadius),
      nextCrackAt: schedule.firstCrackAt,
      nextSuddenAt: schedule.suddenDeathAt,
      suddenStarted: false,
    };
  },

  /**
   * Advance tiles, punches, movement, dash hits and falls by one tick.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    state.time = ctx.time;
    advanceTiles(state, ctx.dt, ctx);

    for (const player of state.players) {
      if (player.out) {
        continue;
      }
      updatePunchState(state, player, inputs[player.id], ctx.dt, ctx);
    }

    for (const player of state.players) {
      const outcome = applyMovement(player, inputs[player.id], ctx.dt);
      if (outcome.startedDash) {
        ctx.emit('dash', { playerId: player.id, x: player.x, y: player.y, facing: player.facing });
      }
    }

    resolveDashHits(state, ctx);

    for (const player of state.players) {
      if (player.out) {
        continue;
      }
      if (player.falling) {
        player.fallTime += ctx.dt;
        if (player.fallTime >= FALL_KO_TIME) {
          knockOut(state, player, ctx);
        }
      } else if (!isPointOverGround(state.tiles, player.x, player.y)) {
        player.falling = true;
        player.fallTime = 0;
        player.fallTick = ctx.tick;
        player.charging = false;
        player.blocking = false;
        player.chargeTime = 0;
        ctx.emit('fall', { playerId: player.id, x: player.x, y: player.y });
      }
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
   * The round ends at the time limit or when one side remains.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    if (ctx.time >= ROUND_LIMIT) {
      return true;
    }
    if (ctx.mode === 'teams') {
      const aliveTeams = new Set();
      for (const player of state.players) {
        if (!player.out) {
          aliveTeams.add(player.team);
        }
      }
      return aliveTeams.size <= 1;
    }
    return state.players.filter((player) => !player.out).length <= 1;
  },

  /**
   * Rank survivors by damage, then falling and out players by when they fell.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results, with team ranking and KO bonuses in teams.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact snapshot with rounded values and a tile state string.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return {
      timeLeft: round1(Math.max(0, ROUND_LIMIT - state.time)),
      // The ring radius follows from the tile count (see island.js), so
      // the render can recover it without spending snapshot bytes.
      tiles: state.tiles.map((tile) => tile.state).join(''),
      players: state.players.map((player) => {
        const glovePhase = player.gloveDuration > 0 && player.gloveTimer > 0
          ? clamp(1 - player.gloveTimer / player.gloveDuration, 0, 1)
          : 0;
        return {
          id: player.id,
          x: round1(player.x),
          y: round1(player.y),
          vx: round1(player.vx),
          vy: round1(player.vy),
          facing: round2(player.facing),
          damage: Math.round(player.damage),
          charging: Boolean(player.charging),
          charge: round2(player.chargeTime || 0),
          blocking: Boolean(player.blocking),
          block: round2(player.blockMeter ?? 1),
          stunned: (player.stunTime || 0) > 0,
          dashing: (player.dashTime || 0) > 0,
          dash: round2(player.dashTime || 0),
          dashCd: round2(player.dashCooldown || 0),
          falling: Boolean(player.falling),
          out: Boolean(player.out),
          glovePhase: round2(glovePhase),
        };
      }),
    };
  },

  /**
   * Draw the island, the players and the HUD.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderBrawl(r, view, ctx);
  },

  /**
   * React to punch, block, dash, tile and knockout events with sound,
   * particles and camera shake.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onBrawlEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local player's movement from its view entity.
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
    if (typeof me.stunTime !== 'number') {
      me.stunTime = typeof me.stun === 'number' ? me.stun : (me.stunned ? 0.25 : 0);
    }
    if (typeof me.dashTime !== 'number') {
      me.dashTime = typeof me.dash === 'number' ? me.dash : (me.dashing ? 0.1 : 0);
    }
    if (typeof me.dashCooldown !== 'number') {
      me.dashCooldown = typeof me.dashCd === 'number' ? me.dashCd : 0;
    }
    const down = input && input.down ? input.down : (input && input.buttons ? input.buttons : {});
    const canAct = !me.out && !me.falling && !(me.stunTime > 0);
    if (!canAct) {
      me.charging = false;
      me.blocking = false;
    } else if (down.secondary === true && down.primary !== true) {
      me.blocking = true;
      me.charging = false;
    } else {
      me.blocking = false;
      me.charging = down.primary === true;
    }
    applyMovement(me, input, dt);
  },
};
