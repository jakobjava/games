// Shared transition timings between scenes: how long the intro card
// waits for ready players, how long the (single) score screen stays up
// after a game, and how long Olympiad standings and the vote last.
// Keeping the numbers here means the match, standings and vote scenes
// (and the headless timing test) all measure the same budgets. These
// readable-screen minimums replace the older short-transition budget in
// docs/olympiad.md (task 057b): a finale's end to the next intro card is
// the merged score screen plus an optional showdown card, plus the vote
// when there is one.

import { clamp } from '../engine/math.js';
import { GENERIC_FINALE_SECONDS } from '../gfx/finale.js';
import { COUNTDOWN_SECONDS } from './cards.js';

export { GENERIC_FINALE_SECONDS } from '../gfx/finale.js';

/** Seconds the intro card waits for every human to ready up (max). */
export const INTRO_MAX_SECONDS = 15;
/** Milliseconds from match start to play: full intro wait plus countdown. */
export const INTRO_START_DELAY_MS = Math.round(
  (INTRO_MAX_SECONDS + COUNTDOWN_SECONDS) * 1000,
);
/** Seconds the framework results (score) card stays up in quick play. */
export const RESULTS_SECONDS = 8;
/** Seconds the merged Olympiad score screen stays up between rounds. */
export const STANDINGS_SECONDS = 8;
/** Seconds a score screen must be seen before continue/skip works. */
export const SCORE_SKIP_AFTER_SECONDS = 3;
/** Seconds the final-showdown card stays up before each duel. */
export const SHOWDOWN_SECONDS = 3.5;
/** Seconds a vote for the next game lasts (ends early when all voted). */
export const VOTE_SECONDS = 8;
/** Budget from a finale's end to the next intro card, excluding a vote. */
export const OLYMPIAD_TRANSITION_BUDGET_SECONDS = 12;

/**
 * Whether a score screen may be skipped yet: everyone must have had a
 * few seconds to read it first (task 057b).
 * @param {number} elapsed - Seconds the score screen has been showing.
 * @returns {boolean} True once the minimum viewing time has passed.
 */
export function scoreScreenCanSkip(elapsed) {
  return Number.isFinite(elapsed) && elapsed >= SCORE_SKIP_AFTER_SECONDS;
}

/**
 * Fraction of a timed screen already shown, for its countdown bar.
 * @param {number} elapsed - Seconds since the screen appeared.
 * @param {number} duration - The screen's full duration in seconds.
 * @returns {number} The fraction 0 to 1 (1 when the duration is unusable).
 */
export function progressFraction(elapsed, duration) {
  if (!(duration > 0) || !Number.isFinite(duration)) return 1;
  return clamp(elapsed / duration, 0, 1);
}

/**
 * Whether match scene parameters describe an Olympiad round (so the
 * results card is skipped and standings follow the finale directly).
 * Accepts the flags the flow can pass today or pass later.
 * @param {object} [params={}] - The match scene parameters.
 * @returns {boolean} True for an Olympiad match.
 */
export function isOlympiadMatchParams(params = {}) {
  if (!params || typeof params !== 'object') return false;
  if (params.olympiad === true || params.inOlympiad === true) return true;
  if (params.skipResults === true || params.skipResultsCard === true) return true;
  const kind = String(params.context || params.series || '').toLowerCase();
  return kind === 'olympiad';
}

/**
 * Whether the framework results card should be skipped for these
 * parameters (Olympiad rounds go straight to the standings).
 * @param {object} [params={}] - The match scene parameters.
 * @returns {boolean} True when the results card is skipped.
 */
export function shouldSkipResultsCard(params = {}) {
  if (params && typeof params === 'object'
    && (params.skipResultsCard === false || params.skipResults === false)) {
    return false;
  }
  return isOlympiadMatchParams(params);
}

/**
 * How long the results card shows for these parameters: zero when it is
 * skipped, otherwise the shared results duration.
 * @param {object} [params={}] - The match scene parameters.
 * @returns {number} Results card seconds.
 */
export function resultsDurationFor(params = {}) {
  return shouldSkipResultsCard(params) ? 0 : RESULTS_SECONDS;
}

/**
 * Whether every human participant has cast a vote, so a vote can end
 * early instead of running out its countdown.
 * @param {Array<object>} participants - The round's participants.
 * @param {object} [votes={}] - Ballots by player id.
 * @returns {boolean} True when at least one human plays and all voted.
 */
export function allHumansVoted(participants, votes = {}) {
  const humans = (Array.isArray(participants) ? participants : [])
    .filter((player) => player && !player.isBot && player.id !== null
      && player.id !== undefined);
  if (humans.length === 0) return false;
  const ballots = votes && typeof votes === 'object' ? votes : {};
  return humans.every((player) => ballots[String(player.id)] !== undefined
    || ballots[player.id] !== undefined);
}

/**
 * The seconds between a game's finale ending and the next game's intro
 * card, for the screens in between: standings, an optional vote and an
 * optional showdown card. The generic finale itself runs before that
 * moment, so it is reported separately and not counted in the budget.
 * @param {object} [opts={}] - vote and showdown flags for this transition.
 * @returns {{standings: number, vote: number, showdown: number, genericFinale: number, total: number, totalWithoutVote: number, budget: number, withinBudget: boolean}} The measured transition.
 */
export function transitionBreakdown(opts = {}) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const standings = options.standings === false ? 0 : STANDINGS_SECONDS;
  const vote = options.vote ? VOTE_SECONDS : 0;
  const showdown = options.showdown ? SHOWDOWN_SECONDS : 0;
  const genericFinale = options.genericFinale ? GENERIC_FINALE_SECONDS : 0;
  const totalWithoutVote = standings + showdown;
  return {
    standings,
    vote,
    showdown,
    genericFinale,
    total: totalWithoutVote + vote,
    totalWithoutVote,
    budget: OLYMPIAD_TRANSITION_BUDGET_SECONDS,
    withinBudget: totalWithoutVote <= OLYMPIAD_TRANSITION_BUDGET_SECONDS,
  };
}
