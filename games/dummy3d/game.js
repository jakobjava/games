import { clamp, round1, round2 } from '../../src/engine/math.js';
import { createCharacterState, moveCharacter } from '../../src/engine/mover3d.js';
import { raycast } from '../../src/engine/ray3d.js';
import { getWorld, SPAWN_POINTS } from './arena.js';
import { botInput } from './bot.js';
import { eyePos, lookDir, wishDir, yawToFace } from './kit.js';
import { buildScene3d, disposeScene3d, renderDummy3d } from './render.js';

const ROUND_SECONDS = 60;
const SPEED = 6;
const SHOT_COOLDOWN_TICKS = 15;
const SHOT_RANGE = 60;

/**
 * Send a tagged player back to its spawn point, standing still.
 * @param {object} player - The player entity to respawn.
 * @returns {void}
 */
function respawn(player) {
  player.pos = { x: player.spawnX, y: 0, z: player.spawnZ };
  player.vel = { x: 0, y: 0, z: 0 };
  player.grounded = false;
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

/**
 * The lag-compensation snapshot for a state: every player's feet position
 * by id, as a fresh plain object the simulation can keep for 60 ticks.
 * @param {object} state - The game state.
 * @returns {object} Positions by player id.
 */
function historyOf(state) {
  const positions = {};
  for (const player of state.players) {
    positions[player.id] = {
      x: round1(player.pos.x),
      y: round1(player.pos.y),
      z: round1(player.pos.z),
    };
  }
  return positions;
}

export default {
  id: 'dummy3d',
  title: 'Tag Arena 3D',
  tagline: 'Tag everyone in a blocky arena before time runs out.',
  modes: ['ffa'],
  players: { min: 1, max: 8 },
  roundSeconds: ROUND_SECONDS,
  kind: 'simple',
  dimension: '3d',
  camera: 'fixed',
  firstPerson: true,
  netRate: 30,
  lagCompensation: true,
  controls: [
    { input: 'move', label: 'Walk' },
    { input: 'aim', label: 'Look around' },
    { input: 'primary', label: 'Tag' },
    { input: 'jump', label: 'Jump' },
  ],
  showdown: false,
  onLeave: 'bot',
  entities: ['players'],

  /**
   * Place every player at a spawn point facing the arena center.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const players = ctx.players.map((player, index) => {
      const slot = typeof player.slot === 'number' ? player.slot : index;
      const spawn = SPAWN_POINTS[slot % SPAWN_POINTS.length];
      return {
        ...createCharacterState({ x: spawn.x, y: 0, z: spawn.z }),
        id: player.id,
        yaw: yawToFace(spawn, { x: 0, z: 0 }),
        pitch: 0,
        score: 0,
        nextShotTick: 0,
        spawnX: spawn.x,
        spawnZ: spawn.z,
      };
    });
    return { players, elapsed: 0 };
  },

  /**
   * Walk and jump every player with the character mover, keep bodies
   * apart, then resolve hitscan tags against where targets stood on the
   * shooter's screen (`ctx.historyAt(input.viewTick)`), blocked by walls.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    state.elapsed += ctx.dt;
    const world = getWorld();

    for (const player of state.players) {
      const input = inputs[player.id] || {};
      const moved = moveCharacter(player, wishDir(input), {
        world,
        jump: Boolean(input.pressed && input.pressed.jump),
      }, ctx.dt);
      player.pos = moved.pos;
      player.vel = moved.vel;
      player.grounded = moved.grounded;
      if (input.look) {
        player.yaw = input.look.yaw;
        player.pitch = input.look.pitch;
      }
    }

    // Keep bodies apart so players cannot stand inside each other (the
    // mover only collides with the arena, not with other players).
    const minDistance = 0.9;
    for (let first = 0; first < state.players.length; first += 1) {
      for (let second = first + 1; second < state.players.length; second += 1) {
        const a = state.players[first];
        const b = state.players[second];
        let dx = b.pos.x - a.pos.x;
        let dz = b.pos.z - a.pos.z;
        let distance = Math.hypot(dx, dz);
        if (distance >= minDistance) {
          continue;
        }
        if (distance < 1e-6) {
          dx = 1;
          dz = 0;
          distance = 1;
        }
        const push = (minDistance - distance) / 2;
        const unitX = dx / distance;
        const unitZ = dz / distance;
        a.pos.x -= unitX * push;
        a.pos.z -= unitZ * push;
        b.pos.x += unitX * push;
        b.pos.z += unitZ * push;
      }
    }
    for (const player of state.players) {
      player.pos.x = clamp(player.pos.x, -11.6, 11.6);
      player.pos.z = clamp(player.pos.z, -11.6, 11.6);
    }

    const nameOf = (id) => {
      const info = (ctx.players || []).find((entry) => entry.id === id);
      return info ? info.name : id;
    };
    for (const player of state.players) {
      const input = inputs[player.id] || {};
      const wantsShot = Boolean(
        (input.pressed && input.pressed.primary) || (input.down && input.down.primary),
      );
      if (!wantsShot || ctx.tick < player.nextShotTick) {
        continue;
      }
      player.nextShotTick = ctx.tick + SHOT_COOLDOWN_TICKS;
      const seenAt = typeof ctx.historyAt === 'function'
        ? (ctx.historyAt(input.viewTick ?? ctx.tick) ?? historyOf(state))
        : historyOf(state);
      const targets = state.players
        .filter((entry) => entry.id !== player.id)
        .map((entry) => ({
          kind: 'player',
          id: entry.id,
          pos: seenAt[entry.id] || entry.pos,
        }));
      const hit = raycast(eyePos(player), lookDir(player.yaw, player.pitch), {
        world,
        targets,
        maxDist: SHOT_RANGE,
      });
      if (!hit || (hit.kind !== 'body' && hit.kind !== 'head') || !hit.id) {
        continue;
      }
      const target = state.players.find((entry) => entry.id === hit.id);
      if (!target) {
        continue;
      }
      player.score += 1;
      ctx.emit('tag', { by: player.id, target: hit.id, kind: hit.kind });
      ctx.emit('feed', { text: `${nameOf(player.id)} tagged ${nameOf(hit.id)}.` });
      respawn(target);
    }
  },

  /**
   * Wander and tag visible opponents (see bot.js for the details).
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context, with per-bot memory.
   * @returns {object} A partial input with move, look and firing buttons.
   */
  bot(state, playerId, ctx) {
    return botInput(state, playerId, ctx);
  },

  /**
   * The round ends after 60 seconds.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when time is up.
   */
  isOver(state, ctx) {
    return ctx.time >= ROUND_SECONDS;
  },

  /**
   * Rank players by tags, ties grouped.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    const scoreById = new Map(state.players.map((player) => [player.id, player.score]));
    const output = {
      ranking: rankingFromScores(
        ctx.players.map((player) => ({ id: player.id, score: scoreById.get(player.id) || 0 })),
      ),
    };
    if (state.players.length > 0) {
      const top = state.players.slice().sort((a, b) => b.score - a.score)[0];
      const topInfo = ctx.players.find((player) => player.id === top.id);
      const topName = topInfo ? topInfo.name : top.id;
      if (top.score > 0) output.highlights = [`${topName} tagged the most players.`];
    }
    return output;
  },

  /**
   * The lag-compensation snapshot: feet positions by player id.
   * @param {object} state - The game state.
   * @returns {object} Positions by player id.
   */
  history(state) {
    return historyOf(state);
  },

  /**
   * Make a small snapshot with rounded coordinates and angles. Angles use
   * the *Angle field names so snapshot interpolation turns the short way.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    const scores = {};
    const players = state.players.map((player) => {
      scores[player.id] = player.score;
      return {
        id: player.id,
        x: round1(player.pos.x),
        y: round1(player.pos.y),
        z: round1(player.pos.z),
        yawAngle: round2(player.yaw),
        pitchAngle: round2(player.pitch),
        score: player.score,
      };
    });
    return {
      timeLeft: round1(Math.max(0, ROUND_SECONDS - state.elapsed)),
      scores,
      players,
    };
  },

  /**
   * Predict one tick of the local player's walk from its view entity.
   * Arena collisions stay with the host; the difference eases out.
   * @param {object} me - The local player's entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @returns {void}
   */
  predictSelf(me, input, dt) {
    if (!me) {
      return;
    }
    const wish = wishDir(input);
    me.x += wish.x * SPEED * dt;
    me.z += wish.z * SPEED * dt;
    if (input && input.look) {
      me.yawAngle = input.look.yaw || 0;
      me.pitchAngle = input.look.pitch || 0;
    }
  },

  /**
   * Build the block arena and avatars in the 3D scene.
   * @param {object} r3d - The framework 3D renderer kit.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  setup3d(r3d, ctx) {
    buildScene3d(r3d, ctx);
  },

  /**
   * Remove the arena and dispose avatar resources.
   * @returns {void}
   */
  dispose3d() {
    disposeScene3d();
  },

  /**
   * Pose the first-person camera and avatars, then draw the crosshair.
   * @param {object} r - The renderer drawing kit, with `r.r3d` attached.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderDummy3d(r, view, ctx);
  },
};
