import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERIC_FINALE_SECONDS,
  GENERIC_WINNER_SECONDS,
  countUpTickIndex,
  countUpValue,
  drawConfetti,
  drawCountUp,
  drawFinaleBanner,
  drawGenericFinale,
  drawRankBadge,
  drawSpotlight,
  drawWinnerBanner,
  finaleExpression,
  finaleSoundCues,
  gameHasOwnFinale,
  genericFinaleState,
  genericRevealTime,
  ordinal,
} from '../src/gfx/finale.js';
import {
  OLYMPIAD_TRANSITION_BUDGET_SECONDS,
  RESULTS_SECONDS,
  SHOWDOWN_SECONDS,
  STANDINGS_SECONDS,
  VOTE_SECONDS,
  allHumansVoted,
  isOlympiadMatchParams,
  progressFraction,
  resultsDurationFor,
  shouldSkipResultsCard,
  transitionBreakdown,
} from '../src/match/transitions.js';
import {
  allHumansContinued, noteContinue, receiveResults,
} from '../src/scenes/match-net.js';
import { createOlympiadRun, transitionBreakdown as runTransition } from '../src/olympiad/run.js';
import { createOlympiad } from '../src/olympiad/olympiad.js';
import { palette } from '../src/gfx/palette.js';

/**
 * Build a recording fake renderer for finale drawing tests.
 * @returns {{r: object, calls: object}} The fake kit and its call log.
 */
function fakeRenderer() {
  const calls = {
    texts: [], textCalls: [], avatarCalls: [], shapes: 0, avatars: 0, shadows: 0, ctxCalls: {},
  };
  const ctx = new Proxy({}, {
    get: (target, prop) => (...args) => {
      const key = String(prop);
      calls.ctxCalls[key] = (calls.ctxCalls[key] || 0) + 1;
      return undefined;
    },
    set: () => true,
  });
  const text = (str, x, y, opts) => {
    calls.texts.push(String(str));
    calls.textCalls.push({ str: String(str), x, y, opts });
  };
  text.measure = (str, opts = {}) => String(str).length * (opts.size || 24) * 0.52;
  const shape = {};
  for (const name of ['circle', 'rect', 'roundRect', 'polygon', 'line']) {
    shape[name] = () => { calls.shapes += 1; };
  }
  const r = {
    ctx,
    palette,
    width: 1920,
    height: 1080,
    shape,
    text,
    avatar: (x, y, opts) => { calls.avatars += 1; calls.avatarCalls.push({ x, y, opts }); },
    shadow: () => { calls.shadows += 1; },
  };
  return { r, calls };
}

/**
 * Eight fake participants in slot order.
 * @returns {Array<object>} The participants.
 */
function eightPlayers() {
  const names = ['Maya', 'Leo', 'Priya', 'Sam', 'Ana', 'Tom', 'Uma', 'Kit'];
  return names.map((name, slot) => ({
    id: `p${slot + 1}`, name, slot, team: null, isBot: slot > 0, difficulty: slot === 0 ? null : 'normal',
  }));
}

test('ordinal spells places with the 11 to 13 exception', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 9, 10, 11, 12, 13, 21, 22, 23, 24].map(ordinal),
    ['1st', '2nd', '3rd', '4th', '9th', '10th', '11th', '12th', '13th', '21st', '22nd', '23rd', '24th'],
  );
});

test('finale expressions: happy winner, determined podium, sad rest', () => {
  assert.equal(finaleExpression(1), 'happy');
  assert.equal(finaleExpression(2), 'determined');
  assert.equal(finaleExpression(3), 'determined');
  assert.equal(finaleExpression(4), 'sad');
  assert.equal(finaleExpression(8), 'sad');
});

test('count-up eases from start to end and ticks per integer step', () => {
  assert.equal(countUpValue(0, 250, 0, 2), 0);
  assert.equal(countUpValue(0, 250, 2, 2), 250);
  assert.equal(countUpValue(0, 250, 99, 2), 250);
  let previous = -1;
  for (let t = 0; t <= 2.001; t += 0.1) {
    const value = countUpValue(0, 250, t, 2);
    assert.ok(value >= previous, `value went backwards at ${t}`);
    previous = value;
  }
  assert.equal(countUpTickIndex(0, 10, 0, 1), 0);
  assert.equal(countUpTickIndex(0, 10, 1, 1), 10);
  assert.equal(countUpTickIndex(10, 0, 1, 1), 10);
});

test('gameHasOwnFinale reads the metadata flag and the view phase', () => {
  assert.equal(gameHasOwnFinale({ finale: true }), true);
  assert.equal(gameHasOwnFinale({ hasFinale: true }), true);
  assert.equal(gameHasOwnFinale({}, { phase: 'finale' }), true);
  assert.equal(gameHasOwnFinale({}, { phase: 'settle' }), true);
  assert.equal(gameHasOwnFinale({}, { phase: 'play' }), false);
  assert.equal(gameHasOwnFinale({}), false);
  assert.equal(gameHasOwnFinale(null, null), false);
});

test('generic finale timeline: banner, last-to-first reveal, winner at 3 s, done at 4 s', () => {
  assert.equal(GENERIC_FINALE_SECONDS, 4);
  const groups = 8;
  assert.ok(Math.abs(genericRevealTime(groups - 1, groups) - GENERIC_WINNER_SECONDS) < 1e-9);
  assert.ok(genericRevealTime(0, groups) < genericRevealTime(1, groups));

  const atStart = genericFinaleState(0, groups);
  assert.equal(atStart.phase, 'banner');
  assert.equal(atStart.revealedCount, 0);
  assert.equal(atStart.winnerVisible, false);

  const midway = genericFinaleState(2, groups);
  assert.equal(midway.phase, 'reveal');
  assert.ok(midway.revealedCount >= 3 && midway.revealedCount < groups);

  const atWinner = genericFinaleState(GENERIC_WINNER_SECONDS, groups);
  assert.equal(atWinner.winnerVisible, true);
  assert.equal(atWinner.revealedCount, groups);

  assert.equal(genericFinaleState(GENERIC_FINALE_SECONDS, groups).finished, true);
  assert.equal(genericFinaleState(GENERIC_FINALE_SECONDS, groups).phase, 'done');
});

test('finale sound cues cross the drumroll, ticks and reveal hit in order', () => {
  assert.deepEqual(finaleSoundCues(-1, 0.05, 8), ['drumroll']);
  assert.deepEqual(finaleSoundCues(0.5, 0.6, 8), []);
  const ticks = finaleSoundCues(1, 2, 8);
  assert.ok(ticks.length >= 2 && ticks.every((cue) => cue === 'tick'), ticks.join(','));
  assert.deepEqual(finaleSoundCues(2.9, 3.1, 8), ['revealHit']);
  assert.deepEqual(finaleSoundCues(3.1, 2.9, 8), []);
});

test('banner variants draw their texts', () => {
  const { r, calls } = fakeRenderer();
  drawFinaleBanner(r, { variant: 'time', elapsed: 0.4 });
  drawFinaleBanner(r, { variant: 'finish', elapsed: 0.4 });
  drawFinaleBanner(r, { variant: 'knockout', elapsed: 0.4 });
  assert.ok(calls.texts.includes('Time!'));
  assert.ok(calls.texts.includes('Finish!'));
  assert.ok(calls.texts.includes('Knockout!'));
});

test('spotlight draws for a point and for a lane', () => {
  const { r, calls } = fakeRenderer();
  drawSpotlight(r, { x: 960, y: 540, elapsed: 1 });
  const afterPoint = calls.shapes;
  assert.ok(afterPoint > 0);
  drawSpotlight(r, { laneX: 960, laneWidth: 300, elapsed: 1 });
  assert.ok(calls.shapes > afterPoint);
});

test('rank badge waits for its delay, then draws its ordinal', () => {
  const { r, calls } = fakeRenderer();
  drawRankBadge(r, { place: 2, x: 100, y: 100, elapsed: 0.2, delay: 1 });
  assert.equal(calls.shapes, 0);
  drawRankBadge(r, { place: 2, x: 100, y: 100, elapsed: 1.5, delay: 1 });
  assert.ok(calls.shapes > 0);
  assert.ok(calls.texts.includes('2nd'));
});

test('count-up drawing ends on the target value', () => {
  const { r, calls } = fakeRenderer();
  drawCountUp(r, { from: 0, to: 250, elapsed: 5, duration: 2, suffix: '' });
  assert.ok(calls.texts.includes('250'));
  drawCountUp(r, { from: 0, to: 250, elapsed: 0, duration: 2 });
  assert.ok(calls.texts.includes('0'));
});

test('confetti is deterministic for the same elapsed time', () => {
  const first = fakeRenderer();
  drawConfetti(first.r, { elapsed: 0.9, seed: 5 });
  const second = fakeRenderer();
  drawConfetti(second.r, { elapsed: 0.9, seed: 5 });
  const firstCount = first.calls.ctxCalls.fillRect || 0;
  const secondCount = second.calls.ctxCalls.fillRect || 0;
  assert.ok(firstCount > 0);
  assert.equal(firstCount, secondCount);
});

test('winner banner draws the winner name with a happy avatar', () => {
  const { r, calls } = fakeRenderer();
  const player = eightPlayers()[0];
  drawWinnerBanner(r, { player, name: player.name, elapsed: 1 });
  assert.ok(calls.texts.includes('Maya'));
  assert.ok(calls.texts.includes('Winner'));
  assert.ok(calls.avatars >= 1);
});

test('generic finale draws banner, reveal rows and the winner moment', () => {
  const players = eightPlayers();
  const order = ['p3', 'p1', 'p6', 'p2', 'p8', 'p4', 'p7', 'p5'];
  const results = { ranking: order.map((id) => [id]) };
  const { r, calls } = fakeRenderer();

  drawGenericFinale(r, { results, participants: players, elapsed: 0.3 });
  assert.ok(calls.texts.includes('Time!'));
  assert.equal(calls.texts.filter((text) => text === 'Winner').length, 0);

  drawGenericFinale(r, { results, participants: players, elapsed: 2 });
  // Last place is revealed first: p5 is the last row of the ranking.
  assert.ok(calls.texts.includes('Kit'), calls.texts.join('|'));

  // Early on, only the bottom row (last place, p5 Ana) has filled in.
  const early = fakeRenderer();
  drawGenericFinale(early.r, { results, participants: players, elapsed: 1 });
  assert.ok(early.calls.texts.includes('Ana'));
  assert.ok(early.calls.texts.includes('8th'));
  assert.ok(!early.calls.texts.includes('Priya'), 'winner row not revealed yet');
  assert.ok(!early.calls.texts.includes('1st'), 'top row not revealed yet');

  const late = fakeRenderer();
  drawGenericFinale(late.r, { results, participants: players, elapsed: 3.5 });
  assert.ok(late.calls.texts.includes('Winner'));
  assert.ok(late.calls.texts.some((text) => text.includes('Priya')));
  assert.ok((late.calls.ctxCalls.fillRect || 0) > 0, 'confetti at the winner moment');
  assert.ok(late.calls.avatars > 0, 'avatars in the reveal rows');
  // Rows sit by rank: 1st at the top, last place at the bottom.
  const badgeY = (label) => late.calls.textCalls.find((call) => call.str === label)?.y;
  assert.ok(badgeY('1st') < badgeY('8th'),
    `1st badge y ${badgeY('1st')} should be above 8th badge y ${badgeY('8th')}`);
  // Row avatars react: the winner happy, last place sad.
  const expressionFor = (id) => late.calls.avatarCalls
    .find((call) => call.opts?.player?.id === id)?.opts?.expression;
  assert.equal(expressionFor('p3'), 'happy');
  assert.equal(expressionFor('p5'), 'sad');
});

test('transition constants match the readable-screen budgets', () => {
  assert.equal(RESULTS_SECONDS, 8);
  assert.equal(STANDINGS_SECONDS, 8);
  assert.equal(VOTE_SECONDS, 8);
  assert.equal(OLYMPIAD_TRANSITION_BUDGET_SECONDS, 12);

  const plain = transitionBreakdown();
  assert.equal(plain.totalWithoutVote, 8);
  assert.equal(plain.withinBudget, true);

  const withShowdown = transitionBreakdown({ showdown: true });
  assert.equal(withShowdown.totalWithoutVote, STANDINGS_SECONDS + SHOWDOWN_SECONDS);
  assert.ok(withShowdown.totalWithoutVote <= OLYMPIAD_TRANSITION_BUDGET_SECONDS);

  const withVote = transitionBreakdown({ vote: true });
  assert.equal(withVote.total, STANDINGS_SECONDS + VOTE_SECONDS);
  assert.equal(withVote.totalWithoutVote, 8, 'the vote sits outside the budget');
  assert.equal(runTransition, transitionBreakdown);
});

test('headless Olympiad run reports a transition inside the budget', async () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  const people = eightPlayers().slice(0, 4);
  const catalog = [
    { id: 'alpha', title: 'Alpha', modes: ['ffa'], players: { min: 2, max: 8 }, showdown: false },
    { id: 'beta', title: 'Beta', modes: ['ffa'], players: { min: 2, max: 8 }, showdown: false },
  ];
  const seen = [];
  const run = createOlympiadRun({
    state: createOlympiad({ gameChoice: 'vote', rounds: 2, showdown: false, participants: ids, seed: 3 }),
    catalog,
    participants: people,
    vote: async (step) => {
      seen.push(step.transition);
      return { p1: step.options[0] };
    },
    playMatch: async (step) => ({
      ranking: step.participants.map((player) => [player.id]),
    }),
    showStandings: async (step) => { seen.push(step.transition); },
  });
  await run.run();
  // Vote, standings, vote (no standings after the final round).
  assert.equal(seen.length, 3);
  for (const transition of seen) {
    assert.ok(transition.withinBudget, JSON.stringify(transition));
    // Finale end to next intro: standings (plus an 8 s vote when voting).
    assert.ok(transition.totalWithoutVote <= OLYMPIAD_TRANSITION_BUDGET_SECONDS);
  }
  assert.equal(seen[0].vote, VOTE_SECONDS);
  // The standings step announces the vote that follows it.
  assert.equal(seen[1].vote, VOTE_SECONDS);
  assert.equal(seen[1].standings, STANDINGS_SECONDS);
  assert.equal(seen[1].total, STANDINGS_SECONDS + VOTE_SECONDS);
  assert.equal(seen[2].vote, VOTE_SECONDS);
});

test('results card is short in quick play and skipped in the Olympiad', () => {
  assert.equal(isOlympiadMatchParams({}), false);
  assert.equal(isOlympiadMatchParams({ olympiad: true }), true);
  assert.equal(isOlympiadMatchParams({ inOlympiad: true }), true);
  assert.equal(shouldSkipResultsCard({}), false);
  assert.equal(shouldSkipResultsCard({ olympiad: true }), true);
  assert.equal(shouldSkipResultsCard({ skipResults: true }), true);
  assert.equal(shouldSkipResultsCard({ olympiad: true, skipResultsCard: false }), false);
  assert.equal(resultsDurationFor({}), RESULTS_SECONDS);
  assert.equal(resultsDurationFor({ olympiad: true }), 0);
  assert.equal(progressFraction(2, 4), 0.5);
  assert.equal(progressFraction(9, 4), 1);
  assert.equal(progressFraction(1, Infinity), 1);
});

test('allHumansVoted ignores bots and needs every human ballot', () => {
  const people = eightPlayers().slice(0, 4);
  people[1] = { ...people[1], isBot: false };
  // p1 and p2 are human here; p3 and p4 stay bots.
  assert.equal(allHumansVoted(people, { p1: 'alpha' }), false);
  assert.equal(allHumansVoted(people, { p1: 'alpha', p2: 'beta' }), true);
  assert.equal(allHumansVoted(people, {}), false);
  assert.equal(allHumansVoted([], {}), false);
  assert.equal(allHumansVoted(people.map((p) => ({ ...p, isBot: true })), {}), false);
});

test('results continue is complete only when every human continued', () => {
  const session = { participants: eightPlayers().slice(0, 3) };
  // p1 is the only human in eightPlayers(); make p2 human too.
  session.participants[1] = { ...session.participants[1], isBot: false };
  assert.equal(allHumansContinued(session), false);
  assert.equal(noteContinue(session, 'p3'), false, 'a bot id does not count');
  assert.equal(noteContinue(session, 'p1'), false);
  assert.equal(noteContinue(session, 'p2'), true);
  assert.equal(allHumansContinued(session), true);
});

test('receiveResults enters the generic finale only when the host flags it', () => {
  const played = [];
  const session = {
    destroyed: false,
    done: false,
    phase: 'play',
    phaseTime: 0,
    myId: 'p1',
    isParticipant: true,
    mode: 'ffa',
    sfx: { play: (name) => { played.push(name); return true; } },
    resultsData: null,
    resultsSoundPlayed: false,
    continueIds: new Set(),
  };
  receiveResults(session, { ranking: [['p1']], finale: 'generic' });
  assert.equal(session.phase, 'finale');
  assert.deepEqual(played, ['drumroll']);

  const playedSolo = [];
  const own = { ...session, phase: 'play', resultsSoundPlayed: false };
  own.sfx = { play: (name) => { playedSolo.push(name); return true; } };
  receiveResults(own, { ranking: [['p2'], ['p1']] });
  assert.equal(own.phase, 'results');
  assert.deepEqual(playedSolo, ['lose']);
});
