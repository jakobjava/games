// Hook Rush live ranking helpers: order racers by finish time or by
// furthest progress, keep place numbers fresh, and detach ropes.

/**
 * Rank racers: finishers by finish time, then the rest by best progress.
 * @param {Array<object>} racers - The racer states.
 * @returns {Array<object>} Racers best first.
 */
export function rankedRacers(racers) {
  return racers.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (b.bestX !== a.bestX) return b.bestX - a.bestX;
    if (a.falls !== b.falls) return a.falls - b.falls;
    return a.id < b.id ? -1 : 1;
  });
}

/**
 * Refresh live place numbers from the current ranking.
 * @param {object} state - The game state.
 * @returns {void}
 */
export function refreshPlaces(state) {
  rankedRacers(state.racers).forEach((racer, index) => {
    racer.place = index + 1;
  });
}

/**
 * The current leader's id, or null before anyone moves.
 * @param {object} state - The game state.
 * @returns {?string} The leader id.
 */
export function leaderId(state) {
  let best = null;
  for (const racer of state.racers) {
    if (!best || racer.place < best.place) best = racer;
  }
  return best ? best.id : null;
}

/**
 * Detach a racer from its anchor, keeping its velocity.
 * @param {object} racer - The racer to detach.
 * @returns {void}
 */
export function detach(racer) {
  racer.anchor = -1;
  racer.ropeLen = 0;
}
