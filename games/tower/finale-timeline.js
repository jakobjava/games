// Junk Tower finale timeline: the settle budget and the measuring
// schedule shared by the simulation (which decides when the finale
// ends) and the renderer (which draws the tape each lane in turn).
// Pure data and maths only, so both sides agree exactly.

/** Longest the world settles after time up, in seconds. */
export const SETTLE_MAX_SECONDS = 3;
/** Shortest settle, so the "Time!" banner lands before measuring. */
export const SETTLE_MIN_SECONDS = 0.8;
/** How long an object must be calm to count as settled for measuring. */
export const SETTLE_REST_SECONDS = 0.3;

const WINNER_HOLD_SECONDS = 1.15;
const REVEAL_PITCH_TARGET = 3.1;
const MIN_PITCH_SECONDS = 0.52;
const MAX_PITCH_SECONDS = 1.15;

/**
 * Group measure positions (0 = lowest tower, count-1 = winner) into
 * batches: singles first, then pairs, with the runner-up and the
 * winner measured alone at the end for suspense.
 * @param {number} count - How many lanes are measured.
 * @returns {Array<Array<number>>} Batches of measure positions.
 */
export function measureBatches(count) {
  const total = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  if (total === 1) return [[0]];
  const headCount = total - 2;
  const batches = [];
  let position = 0;
  // First half of the head lanes one at a time, the rest in pairs.
  const singleCount = Math.ceil(headCount / 2);
  while (position < singleCount) {
    batches.push([position]);
    position += 1;
  }
  while (position < headCount) {
    batches.push([position, position + 1].filter((entry) => entry < headCount));
    position += 2;
  }
  batches.push([total - 2]);
  batches.push([total - 1]);
  return batches;
}

/**
 * The full reveal schedule for a lane count: when each lane's tape
 * starts, how long a tape run takes, when the winner lands and when
 * the whole reveal is done. Always finishes within about 5 seconds.
 * @param {number} count - How many lanes are measured.
 * @returns {object} The schedule with batches, starts and totals.
 */
export function finaleSchedule(count) {
  const batches = measureBatches(count);
  const pitch = Math.min(
    MAX_PITCH_SECONDS,
    Math.max(MIN_PITCH_SECONDS, REVEAL_PITCH_TARGET / batches.length),
  );
  const tapeSeconds = pitch * 0.8;
  const batchStarts = batches.map((batch, index) => index * pitch);
  const laneStarts = [];
  for (let position = 0; position < Math.max(1, Math.floor(count) || 1); position += 1) {
    const batchIndex = batches.findIndex((batch) => batch.includes(position));
    laneStarts[position] = batchIndex < 0 ? 0 : batchStarts[batchIndex];
  }
  const lastStart = batchStarts[batchStarts.length - 1] || 0;
  const winnerAt = lastStart + tapeSeconds;
  return {
    batches,
    pitch,
    tapeSeconds,
    batchStarts,
    laneStarts,
    winnerAt,
    totalSeconds: winnerAt + WINNER_HOLD_SECONDS,
  };
}

/**
 * Where a lane sits in the measure order, or -1 when not listed.
 * @param {Array<string>} order - Player ids from lowest to highest.
 * @param {string} playerId - The player id to find.
 * @returns {number} The measure position, or -1.
 */
export function measurePosition(order, playerId) {
  if (!Array.isArray(order)) return -1;
  return order.indexOf(playerId);
}
