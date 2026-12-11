import { round1 } from '../../src/engine/math.js';
import { colorFor } from '../../src/gfx/palette.js';

const WIDTH = 1920;
const HEIGHT = 1080;
const MARGIN = 70;
const PLAYER_RADIUS = 28;
const COIN_RADIUS = 18;
const COIN_COUNT = 5;
const PLAYER_SPEED = 430;
const ROUND_SECONDS = 20;

const BOT_SETTINGS = {
  easy: { delayTicks: 36, noise: 100, speed: 0.72 },
  normal: { delayTicks: 15, noise: 40, speed: 0.9 },
  hard: { delayTicks: 4, noise: 10, speed: 1 },
};

/**
 * Create one coin at a random spot inside the arena.
 * @param {object} ctx - The simulation context.
 * @param {number} number - The coin number, used for its id.
 * @returns {{id: string, x: number, y: number}} The coin.
 */
function createCoin(ctx, number) {
  return {
    id: `c${number}`,
    x: ctx.rng.range(MARGIN, WIDTH - MARGIN),
    y: ctx.rng.range(MARGIN, HEIGHT - MARGIN),
  };
}

/**
 * Move one player entity by one tick, clamped to the arena.
 * Shared by `step` and `predictSelf` so prediction matches the host.
 * @param {object} player - The player entity to move.
 * @param {object} input - The tick input for this tick.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
function movePlayer(player, input, dt) {
  const move = input && input.move ? input.move : { x: 0, y: 0 };
  const moveX = typeof move.x === 'number' && Number.isFinite(move.x) ? move.x : 0;
  const moveY = typeof move.y === 'number' && Number.isFinite(move.y) ? move.y : 0;
  player.x += moveX * PLAYER_SPEED * dt;
  player.y += moveY * PLAYER_SPEED * dt;
  player.x = Math.min(WIDTH - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, player.x));
  player.y = Math.min(HEIGHT - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, player.y));
}

/**
 * Group ids by descending score, best first.
 * @param {Array<{id: string, score: number}>} entries - Ids with scores, in participant order.
 * @returns {Array<Array<string>>} Ranking groups with ties together.
 */
function rankingFromScores(entries) {
  const sorted = entries.slice().sort((a, b) => b.score - a.score);
  const ranking = [];
  for (const entry of sorted) {
    const last = ranking[ranking.length - 1];
    if (last && last.score === entry.score) {
      last.ids.push(entry.id);
    } else {
      ranking.push({ score: entry.score, ids: [entry.id] });
    }
  }
  return ranking.map((group) => group.ids);
}

export default {
  id: 'dummy',
  title: 'Dummy Coins',
  tagline: 'Walk into coins to score points.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: ROUND_SECONDS,
  kind: 'simple',
  dimension: '2d',
  camera: 'fixed',
  controls: [
    { input: 'move', label: 'Move' },
  ],
  showdown: false,
  onLeave: 'bot',
  entities: ['players', 'coins'],

  /**
   * Set up players around the arena and spawn the first coins.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const players = ctx.players.map((player, index) => {
      const slot = typeof player.slot === 'number' ? player.slot : index;
      return {
        id: player.id,
        x: 360 + (slot % 4) * 400,
        y: slot < 4 ? 300 : 780,
        score: 0,
      };
    });
    const coins = [];
    for (let number = 1; number <= COIN_COUNT; number += 1) {
      coins.push(createCoin(ctx, number));
    }
    return { players, coins, nextCoinId: COIN_COUNT + 1 };
  },

  /**
   * Move every player, score coin pickups and spawn replacements.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    for (const player of state.players) {
      movePlayer(player, inputs[player.id], ctx.dt);
    }

    const pickedIds = new Set();
    for (const player of state.players) {
      for (const coin of state.coins) {
        if (pickedIds.has(coin.id)) {
          continue;
        }
        const dx = coin.x - player.x;
        const dy = coin.y - player.y;
        if (dx * dx + dy * dy <= (PLAYER_RADIUS + COIN_RADIUS) ** 2) {
          pickedIds.add(coin.id);
          player.score += 1;
          ctx.emit('coin', { playerId: player.id, coinId: coin.id, score: player.score });
        }
      }
    }

    if (pickedIds.size > 0) {
      state.coins = state.coins.filter((coin) => !pickedIds.has(coin.id));
      while (state.coins.length < COIN_COUNT) {
        state.coins.push(createCoin(ctx, state.nextCoinId));
        state.nextCoinId += 1;
      }
    }
  },

  /**
   * Walk to the nearest coin, rethinking only after a difficulty-based delay.
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context, with per-bot memory and rng.
   * @returns {object} A partial input with move and aim.
   */
  bot(state, playerId, ctx) {
    const me = state.players.find((player) => player.id === playerId);
    if (!me || state.coins.length === 0) {
      return { move: { x: 0, y: 0 } };
    }

    const info = ctx.players.find((player) => player.id === playerId);
    const settings = BOT_SETTINGS[info ? info.difficulty : null] || BOT_SETTINGS.normal;
    const memory = ctx.memory;

    if (memory.targetId === undefined || ctx.tick >= memory.nextThinkTick) {
      let nearest = null;
      let nearestDistanceSq = Infinity;
      for (const coin of state.coins) {
        const dx = coin.x - me.x;
        const dy = coin.y - me.y;
        const distanceSq = dx * dx + dy * dy;
        if (distanceSq < nearestDistanceSq) {
          nearestDistanceSq = distanceSq;
          nearest = coin;
        }
      }
      memory.targetId = nearest.id;
      memory.targetX = nearest.x + ctx.rng.range(-settings.noise, settings.noise);
      memory.targetY = nearest.y + ctx.rng.range(-settings.noise, settings.noise);
      memory.nextThinkTick = ctx.tick + settings.delayTicks;
    }

    const dx = memory.targetX - me.x;
    const dy = memory.targetY - me.y;
    const distance = Math.hypot(dx, dy);
    const move = distance > 4
      ? { x: (dx / distance) * settings.speed, y: (dy / distance) * settings.speed }
      : { x: 0, y: 0 };
    return { move, aim: { x: memory.targetX, y: memory.targetY } };
  },

  /**
   * The round ends after 20 seconds.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when time is up.
   */
  isOver(state, ctx) {
    return ctx.time >= ROUND_SECONDS;
  },

  /**
   * Rank players by coins, and teams by their summed coins in teams mode.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    const scoreById = new Map(state.players.map((player) => [player.id, player.score]));
    const ranking = rankingFromScores(
      ctx.players.map((player) => ({ id: player.id, score: scoreById.get(player.id) || 0 })),
    );
    const output = { ranking };

    if (ctx.mode === 'teams') {
      const teamScores = ctx.teams.map((team) => ({
        id: team.id,
        score: team.members.reduce((total, memberId) => total + (scoreById.get(memberId) || 0), 0),
      }));
      output.teamRanking = rankingFromScores(teamScores);
    }

    if (state.players.length > 0) {
      const top = state.players.slice().sort((a, b) => b.score - a.score)[0];
      const topInfo = ctx.players.find((player) => player.id === top.id);
      const topName = topInfo ? topInfo.name : top.id;
      if (top.score > 0) output.highlights = [`${topName} collected the most coins.`];
    }
    return output;
  },

  /**
   * Make a small snapshot with rounded coordinates.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return {
      players: state.players.map((player) => ({
        id: player.id,
        x: round1(player.x),
        y: round1(player.y),
        score: player.score,
      })),
      coins: state.coins.map((coin) => ({
        id: coin.id,
        x: round1(coin.x),
        y: round1(coin.y),
      })),
    };
  },

  /**
   * Predict one tick of the local player's movement from its view entity.
   * @param {object} me - The local player's entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot (unused; coin pickups are
   *   left to the host so prediction never invents a score).
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me) {
      return;
    }
    movePlayer(me, input, dt);
  },

  /**
   * Draw the arena floor, coins and player circles.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    r.shape.rect(0, 0, WIDTH, HEIGHT, { fill: r.palette.surface, outline: null, width: 0 });
    for (const coin of view.coins || []) {
      r.shape.circle(coin.x, coin.y, COIN_RADIUS, { fill: r.palette.accent, width: 3 });
    }
    for (const player of view.players || []) {
      const info = (ctx.players || []).find((entry) => entry.id === player.id);
      const fill = info ? colorFor(info, ctx.mode) : r.palette.accent;
      r.shape.circle(player.x, player.y, PLAYER_RADIUS, { fill, width: 5 });
    }
  },
};
