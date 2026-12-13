import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTRO_MAX_SECONDS, INTRO_START_DELAY_MS, RESULTS_SECONDS,
  SCORE_SKIP_AFTER_SECONDS, STANDINGS_SECONDS, resultsDurationFor,
  scoreScreenCanSkip, shouldSkipResultsCard, transitionBreakdown,
} from '../src/match/transitions.js';
import { COUNTDOWN_SECONDS } from '../src/match/cards.js';
import {
  allHumansContinued, allHumansIntroReady, noteIntroReady,
} from '../src/scenes/match-net.js';
import { applyRound, createOlympiad } from '../src/olympiad/olympiad.js';
import { buildStandings } from '../src/olympiad/run-data.js';

test('intro waits up to 15 s and the shared start delay covers it plus countdown', () => {
  assert.equal(INTRO_MAX_SECONDS, 15);
  assert.equal(
    INTRO_START_DELAY_MS,
    Math.round((INTRO_MAX_SECONDS + COUNTDOWN_SECONDS) * 1000),
  );
});

test('score screens stay at least 8 s and skip only after 3 s of reading', () => {
  assert.equal(RESULTS_SECONDS, 8, 'quick play score card minimum');
  assert.equal(STANDINGS_SECONDS, 8, 'merged Olympiad score screen minimum');
  assert.equal(SCORE_SKIP_AFTER_SECONDS, 3);
  assert.equal(scoreScreenCanSkip(0), false);
  assert.equal(scoreScreenCanSkip(2.9), false);
  assert.equal(scoreScreenCanSkip(3), true);
  assert.equal(scoreScreenCanSkip(7.9), true);
  assert.equal(scoreScreenCanSkip(Number.NaN), false);
});

test('exactly one score screen per game in both modes', () => {
  // Quick play: the game results card is the one score screen (8 s).
  assert.equal(shouldSkipResultsCard({}), false);
  assert.equal(resultsDurationFor({}), RESULTS_SECONDS);
  assert.ok(resultsDurationFor({}) >= 8);
  // Olympiad: the per-game card is replaced by the merged standings
  // screen, which itself stays up at least 8 s — never both in a row.
  assert.equal(shouldSkipResultsCard({ olympiad: true, skipResults: true }), true);
  assert.equal(resultsDurationFor({ olympiad: true, skipResults: true }), 0);
  assert.ok(STANDINGS_SECONDS >= 8);
  const breakdown = transitionBreakdown();
  assert.equal(breakdown.standings, STANDINGS_SECONDS);
  assert.equal(breakdown.withinBudget, true);
});

test('intro ready tracking waits for every human and ignores bots', () => {
  const session = {
    participants: [
      { id: 'p1', isBot: false },
      { id: 'p2', isBot: false },
      { id: 'bot-1', isBot: true },
    ],
    introReadyIds: new Set(),
  };
  assert.equal(allHumansIntroReady(session), false);
  assert.equal(noteIntroReady(session, 'bot-1'), false, 'a bot id does not count');
  assert.equal(noteIntroReady(session, 'p1'), false);
  assert.equal(allHumansIntroReady(session), false);
  assert.equal(noteIntroReady(session, 'p2'), true);
  assert.equal(allHumansIntroReady(session), true);
  assert.equal(allHumansIntroReady({ participants: [], introReadyIds: new Set() }), false);
  assert.equal(noteIntroReady(session, 'nobody'), false);
});

test('results continue tracking still completes only with every human', () => {
  const session = {
    participants: [
      { id: 'p1', isBot: false },
      { id: 'bot-1', isBot: true },
    ],
    continueIds: new Set(),
  };
  assert.equal(allHumansContinued(session), false);
  session.continueIds.add('p1');
  assert.equal(allHumansContinued(session), true);
});

test('applyRound stores the round ranking in history', () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  let state = createOlympiad({ participants: ids, seed: 1 });
  state = applyRound(state, 'brawl', {
    ranking: [['p2'], ['p1', 'p3'], ['p4']],
    highlights: ['Nice run.'],
  }, ids);
  assert.deepEqual(state.history[0].ranking, [['p2'], ['p1', 'p3'], ['p4']]);
});

test('buildStandings rows carry this round place and points (solo)', () => {
  const participants = [
    { id: 'p1', name: 'One', slot: 0, team: null, isBot: false },
    { id: 'p2', name: 'Two', slot: 1, team: null, isBot: false },
    { id: 'p3', name: 'Three', slot: 2, team: null, isBot: false },
    { id: 'p4', name: 'Four', slot: 3, team: null, isBot: false },
  ];
  const state = {
    type: 'solo',
    totals: { p1: 100, p2: 140, p3: 100, p4: 10 },
    history: [{
      gameId: 'brawl',
      points: { p1: 60, p2: 80, p3: 60, p4: 10 },
      ranking: [['p2'], ['p1', 'p3'], ['p4']],
      highlights: [],
    }],
    settings: { left: [], roundWins: {} },
  };
  const rows = buildStandings(state, participants, []);
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(byId.p2.roundPlace, 1);
  assert.equal(byId.p2.roundPoints, 80);
  assert.equal(byId.p1.roundPlace, 2, 'a tied group shares its place');
  assert.equal(byId.p3.roundPlace, 2);
  assert.equal(byId.p3.roundPoints, 60);
  assert.equal(byId.p4.roundPlace, 4);
  assert.equal(byId.p2.rank, 1, 'total order still drives the totals list');
});

test('buildStandings rows carry this round place and points (teams)', () => {
  const participants = [
    { id: 'p1', name: 'One', slot: 0, team: 't0', isBot: false },
    { id: 'p2', name: 'Two', slot: 1, team: 't0', isBot: false },
    { id: 'p3', name: 'Three', slot: 2, team: 't1', isBot: false },
    { id: 'p4', name: 'Four', slot: 3, team: 't1', isBot: false },
  ];
  const teams = [
    { id: 't0', name: 'Team 1', members: ['p1', 'p2'] },
    { id: 't1', name: 'Team 2', members: ['p3', 'p4'] },
  ];
  const state = {
    type: 'teams',
    totals: {},
    teamTotals: { t0: 100, t1: 160 },
    history: [{
      gameId: 'brawl',
      points: { p1: 50, p2: 50, p3: 80, p4: 80 },
      ranking: [['t1'], ['t0']],
      highlights: [],
    }],
    settings: { left: [], teamRoundWins: {} },
  };
  const rows = buildStandings(state, participants, teams);
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(byId.t1.roundPlace, 1);
  assert.equal(byId.t1.roundPoints, 160);
  assert.equal(byId.t0.roundPlace, 2);
  assert.equal(byId.t0.roundPoints, 100);
});
