import { applyMovement } from './movement.js';
import { updateFalls, updateHealth } from './rules.js';
import { updateProjectiles } from './weapons.js';
import { buildResults } from './results.js';
import { applyPropsTick } from './props-step.js';
import { platformsForTick, updateMovingBlocks } from './prop-platforms.js';

// The ending simulation (see docs/game-contract.md): at the score
// limit or time up the round freezes its race, settles for a slowed
// kill cam, then freezes the measured ranking for the reveal.
// Seven seconds in all; inputs are ignored throughout.

/** Kill cam length in seconds (the world settles during it). */
export const FINALE_KILLCAM_SECONDS = 2.2;
/** Reveal length in seconds. */
export const FINALE_REVEAL_SECONDS = 4.8;
/** Whole finale length in seconds. */
export const FINALE_TOTAL_SECONDS = FINALE_KILLCAM_SECONDS + FINALE_REVEAL_SECONDS;

/**
 * Begin the finale: freeze the score race as it stands, keep the last
 * knockout for the kill cam, and let the world settle under slowed
 * replay before the reveal. Inputs are ignored from here on.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function startFinale(state, ctx) {
  const timeUp = ctx.time >= (state.timeLimit || Infinity);
  state.finale = {
    phase: 'killcam',
    startTime: ctx.time,
    startTick: ctx.tick,
    variant: timeUp ? 'time' : 'knockout',
    ko: state.lastKo ? { ...state.lastKo } : null,
    ranking: null,
    teamRanking: null,
  };
}

/**
 * One finale tick. Kill cam (first seconds): players keep their
 * heading and settle under gravity, thrown pads and props finish
 * their work, but nobody shoots, respawns or picks loadouts. Reveal:
 * the ranking is frozen and only movement settlers and moving
 * platforms keep time, so the measured result cannot change under
 * the reveal.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {object} map - The map definition.
 * @param {object} world - The collision world.
 * @returns {void}
 */
export function stepFinale(state, ctx, map, world) {
  const finale = state.finale;
  const elapsed = ctx.time - finale.startTime;
  updateProjectiles(state, ctx, world);
  const pads = state.pads.map((pad) => ({
    x: pad.x, y: pad.y, z: pad.z, yaw: pad.yaw, id: pad.id,
  }));
  const platforms = platformsForTick(state, ctx.time);
  for (const player of state.players) {
    if (!player.alive) continue;
    const hold = {
      move: { x: 0, y: 0 },
      look: { yaw: player.yaw || 0, pitch: player.pitch || 0 },
      down: {},
      pressed: {},
    };
    applyMovement(player, hold, world, ctx.dt, pads, platforms);
  }
  updateHealth(state, ctx);
  updateFalls(state, ctx, map.killY);
  if (elapsed < FINALE_KILLCAM_SECONDS) {
    finale.phase = 'killcam';
    applyPropsTick(state, ctx);
    return;
  }
  if (!finale.ranking) {
    const measured = buildResults(state, ctx);
    finale.ranking = measured.ranking;
    finale.teamRanking = measured.teamRanking || null;
  }
  updateMovingBlocks(state, ctx.time);
  finale.phase = elapsed >= FINALE_TOTAL_SECONDS ? 'done' : 'reveal';
}

