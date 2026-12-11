// Host-side Olympiad driver: decides which scene comes next (vote,
// match, standings, showdown intro, final podium) and applies results
// with olympiad.js. All decisions stay here; the injected callbacks
// (playMatch, vote, showStandings, ...) only present the plain step
// data they are handed, so the same flow can run offline now and be
// driven by shared room state online later.

import {
  applyRound,
  applyShowdownGame,
  createOlympiad,
  finalStandings,
  isFinished,
  isRegularDone,
  removeParticipant as removeParticipantFromState,
  startShowdown,
} from './olympiad.js';
import {
  buildStandings,
  copyParticipants,
  copyTeams,
  lastHighlights,
  nextPreview,
  planNextRound,
  roundParticipants,
  showdownGameId,
  showdownParticipants,
  showdownPending,
  showdownWinner,
  teamDefinitions,
  voteWinner,
} from './run-data.js';

import { transitionBreakdown } from '../match/transitions.js';

export { transitionBreakdown };
export {
  buildStandings,
  lastHighlights,
  planNextRound,
  showdownGameId,
  showdownParticipants,
  showdownWinner,
} from './run-data.js';
export {
  OLYMPIAD_TRANSITION_BUDGET_SECONDS,
  RESULTS_SECONDS,
  SHOWDOWN_SECONDS,
  STANDINGS_SECONDS,
  VOTE_SECONDS,
} from '../match/transitions.js';

const MAX_SHOWDOWN_GAMES = 12;

/**
 * Create the Olympiad driver. Inject `playMatch(step)` plus optional
 * `vote(step)`, `showStandings(step)`, `showShowdown(step)` and
 * `showFinal(step)` presenters; each receives one plain step object
 * and is awaited, so scenes and fakes in tests can drive the flow.
 * @param {object} options - State or creation options, catalog, participants,
 *   teams, and the presenter callbacks described above.
 * @returns {object} The run: run(), getState() and removeParticipant(id).
 */
export function createOlympiadRun(options = {}) {
  const catalog = options.catalog || options.games || [];
  const participants = copyParticipants(options.participants || []);
  const teams = copyTeams(options.teams || []);
  let state = options.state
    || createOlympiad(options.olympiadOptions || options.initial || {});
  const notify = () => {
    if (typeof options.onState === 'function') options.onState(state);
    if (typeof options.onOlympiadState === 'function') options.onOlympiadState(state);
  };
  const mode = () => (state.type === 'teams' ? 'teams' : 'ffa');
  const seedFor = (label) => `${state.settings?.seed ?? 0}:${label}`;
  const findEntry = (gameId) => catalog.find((entry) => entry && entry.id === gameId) || null;

  async function playRegularRound() {
    const plan = planNextRound(state, catalog);
    if (plan.type === 'done') return false;
    const roundPlayers = roundParticipants(state, participants);
    let gameId = plan.gameId;
    if (plan.type === 'vote') {
      const step = {
        type: 'vote', state, round: plan.round, rounds: plan.rounds,
        multiplier: plan.multiplier, options: plan.options,
        transition: transitionBreakdown({ vote: true }),
        games: plan.options.map((id) => findEntry(id) || { id }).filter(Boolean),
        participants: roundPlayers, teams: copyTeams(teams),
      };
      const votes = typeof options.vote === 'function' ? await options.vote(step) : {};
      gameId = voteWinner(state, plan.options, votes);
    }
    if (!gameId) return false;
    const roundTeams = state.type === 'teams'
      ? copyTeams(teams, new Set(roundPlayers.map((p) => String(p.id))))
      : [];
    const results = await options.playMatch({
      type: 'match', state, gameId, game: findEntry(gameId), mode: mode(),
      round: plan.round, rounds: plan.rounds, multiplier: plan.multiplier,
      participants: roundPlayers, teams: roundTeams, seed: seedFor(`${plan.round}:${gameId}`),
    });
    if (!results) return false;
    const previousState = state;
    state = applyRound(state, gameId, results, roundPlayers.map((p) => String(p.id)));
    notify();
    if (!isRegularDone(state) || showdownPending(state)) {
      const preview = nextPreview(state, catalog);
      const present = typeof options.showStandings === 'function'
        ? options.showStandings.bind(null)
        : null;
      if (present) {
        await present({
          type: 'standings', state, previousState, round: previousState.current + 1,
          rounds: state.rounds, participants: copyParticipants(participants),
          teams: copyTeams(teamDefinitions(state, teams)),
          rows: buildStandings(state, participants, teams),
          previousRows: buildStandings(previousState, participants, teams),
          highlights: lastHighlights(state), ...preview,
          transition: transitionBreakdown({
            vote: Boolean(preview.isVote), showdown: showdownPending(state),
          }),
        });
      }
    }
    return true;
  }

  async function playShowdown() {
    if (!showdownPending(state)) return;
    state = startShowdown(state);
    notify();
    let attempts = 0;
    while (state.showdown && !isFinished(state) && attempts < MAX_SHOWDOWN_GAMES) {
      attempts += 1;
      const info = showdownParticipants(state, participants, teams);
      const gameId = showdownGameId(state, catalog, participants, teams);
      if (!info.a || !gameId) return;
      if (typeof options.showShowdown === 'function') {
        await options.showShowdown({
          type: 'showdown', state, a: info.a, b: info.b, aName: info.aName, bName: info.bName,
          wins: { ...(state.showdown.wins || {}) }, gameId, game: findEntry(gameId),
          participants: info.players, teams: info.teams,
        });
      }
      const results = await options.playMatch({
        type: 'showdown-match', state, gameId, game: findEntry(gameId), mode: mode(),
        participants: info.players, teams: info.teams, seed: seedFor(`showdown:${attempts}:${gameId}`),
      });
      if (!results) return;
      const winner = showdownWinner(state, results, teams);
      if (!winner) continue;
      state = applyShowdownGame(state, winner);
      notify();
    }
  }

  return {
    /**
     * Play the whole Olympiad through to the final podium step.
     * @returns {Promise<object>} The final Olympiad state.
     */
    async run() {
      notify();
      let guard = 0;
      while (!isRegularDone(state) && guard <= (state.rounds || 0) + 2) {
        guard += 1;
        const played = await playRegularRound();
        if (!played) break;
      }
      await playShowdown();
      if (typeof options.showFinal === 'function') {
        await options.showFinal({
          type: 'final', state, standings: finalStandings(state),
          participants: copyParticipants(participants),
          teams: copyTeams(teamDefinitions(state, teams)),
          rows: buildStandings(state, participants, teams),
        });
      }
      return state;
    },
    /**
     * Current Olympiad state (plain data).
     * @returns {object} The state so far.
     */
    getState() {
      return state;
    },
    /**
     * Mark a participant as left; they keep points and standings.
     * @param {string} id - The participant that left.
     * @returns {object} The new Olympiad state.
     */
    removeParticipant(id) {
      state = removeParticipantFromState(state, id);
      notify();
      return state;
    },
  };
}
