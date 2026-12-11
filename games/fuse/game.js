import { round1, round2 } from '../../src/engine/math.js';
import {
  CENTER_X, CENTER_Y, arenaForCount, arenaOf, clampToArena, getObstacles, layouts,
} from './arena.js';
import {
  applyMovement, separatePlayers, PLAYER_RADIUS,
} from './movement.js';
import { createBombs, dangerLevel, updateBombs } from './bombs.js';
import { botInput } from './bot.js';
import { buildResults } from './results.js';
import { renderFuse } from './render/draw.js';
import { onFuseEvent } from './render/effects.js';

const ROUND_SECONDS = 120;

/**
 * Create a fresh player state at a spawn point around the center.
 * @param {object} info - The participant info from the simulation context.
 * @param {number} index - The participant index.
 * @param {number} count - The participant count.
 * @param {object} arena - The arena rectangle for this round.
 * @returns {object} The player state.
 */
function createPlayer(info, index, count, arena) {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / Math.max(1, count);
  const spawnRadius = Math.min(340, arena.width * 0.36, arena.height * 0.36);
  const x = CENTER_X + Math.cos(angle) * spawnRadius;
  const y = CENTER_Y + Math.sin(angle) * spawnRadius;
  return {
    id: info.id,
    team: null,
    x,
    y,
    vx: 0,
    vy: 0,
    facing: Math.atan2(CENTER_Y - y, CENTER_X - x),
    dashTime: 0,
    dashCooldown: 0,
    dashDx: Math.cos(angle + Math.PI),
    dashDy: Math.sin(angle + Math.PI),
    freezeTime: 0,
    carrier: false,
    out: false,
    outTick: -1,
    passes: 0,
    latePasses: 0,
  };
}

export default {
  id: 'fuse',
  title: 'Hot Fuse',
  tagline: 'Pass the bomb before the fuse runs out.',
  modes: ['ffa'],
  players: { min: 2, max: 8 },
  roundSeconds: ROUND_SECONDS,
  kind: 'simple',
  dimension: '2d',
  camera: 'fixed',
  controls: [
    { input: 'move', label: 'Run' },
    { input: 'dash', label: 'Dash' },
  ],
  showdown: true,
  onLeave: 'bot',
  entities: ['players'],

  /**
   * Set up the arena, place players around its center and light the
   * starting bomb or bombs.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const layout = ctx.rng.int(0, layouts().length - 1);
    const arena = arenaForCount(ctx.players.length);
    const obstacles = getObstacles(layout, arena);
    const players = ctx.players.map((info, index) => {
      const player = createPlayer(info, index, ctx.players.length, arena);
      const point = clampToArena(player.x, player.y, PLAYER_RADIUS, arena);
      player.x = point.x;
      player.y = point.y;
      for (const obstacle of obstacles) {
        const reach = obstacle.r + PLAYER_RADIUS;
        const dx = player.x - obstacle.x;
        const dy = player.y - obstacle.y;
        const dist = Math.hypot(dx, dy);
        if (dist < reach && dist > 0.001) {
          player.x = obstacle.x + (dx / dist) * reach;
          player.y = obstacle.y + (dy / dist) * reach;
        }
      }
      return player;
    });
    const state = {
      time: 0, layout, arena, players, bombs: [],
    };
    state.bombs = createBombs(state, ctx);
    return state;
  },

  /**
   * Advance movement, body separation and every bomb by one tick.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    state.time = ctx.time;
    const arena = arenaOf(state.arena);
    const obstacles = getObstacles(state.layout, arena);
    for (const player of state.players) {
      if (player.out) {
        continue;
      }
      const outcome = applyMovement(player, inputs[player.id], ctx.dt, obstacles, arena);
      if (outcome.startedDash) {
        ctx.emit('dash', {
          playerId: player.id, x: player.x, y: player.y, facing: player.facing,
        });
      }
    }
    separatePlayers(state, obstacles, arena);
    updateBombs(state, ctx);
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
   * The round ends when one player remains or the time limit passes.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    if (ctx.time >= ROUND_SECONDS) {
      return true;
    }
    return state.players.filter((player) => !player.out).length <= 1;
  },

  /**
   * Rank survivors first, then players by when they were knocked out.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results, with last-second-pass bonuses.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact snapshot. Bombs carry only their public danger tier;
   * the exact fuse end never leaves the host.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return {
      timeLeft: round1(Math.max(0, ROUND_SECONDS - state.time)),
      layout: state.layout,
      arena: arenaOf(state.arena),
      bombs: state.bombs.map((bomb) => (bomb.carrierId ? {
        id: bomb.id,
        carrierId: bomb.carrierId,
        danger: dangerLevel(bomb, state.time),
      } : {
        id: bomb.id,
        carrierId: null,
        danger: 0,
        break: round1(Math.max(0, bomb.breakEnd - state.time)),
      })),
      players: state.players.map((player) => ({
        id: player.id,
        x: round1(player.x),
        y: round1(player.y),
        vx: round1(player.vx),
        vy: round1(player.vy),
        facing: round2(player.facing),
        dash: round2(player.dashTime || 0),
        dashCd: round2(player.dashCooldown || 0),
        freeze: round2(player.freezeTime || 0),
        carrier: Boolean(player.carrier),
        out: Boolean(player.out),
      })),
    };
  },

  /**
   * Draw the arena, the players with their bombs and the HUD.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderFuse(r, view, ctx);
  },

  /**
   * React to dash, pass, urgent, fuse-start and explosion events with
   * particles, sound and camera shake.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onFuseEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local player's movement from its view entity.
   * Player-to-player separation is left out, as the contract allows.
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
    if (typeof me.dashTime !== 'number') {
      me.dashTime = typeof me.dash === 'number' ? me.dash : 0;
    }
    if (typeof me.dashCooldown !== 'number') {
      me.dashCooldown = typeof me.dashCd === 'number' ? me.dashCd : 0;
    }
    if (typeof me.freezeTime !== 'number') {
      me.freezeTime = typeof me.freeze === 'number' ? me.freeze : 0;
    }
    if (typeof me.carrier !== 'boolean' && view && Array.isArray(view.bombs)) {
      me.carrier = view.bombs.some((bomb) => bomb.carrierId === me.id);
    }
    const arena = arenaOf(view && view.arena);
    const obstacles = getObstacles(view ? view.layout : 0, arena);
    applyMovement(me, input, dt, obstacles, arena);
  },
};
