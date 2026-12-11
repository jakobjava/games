# 014: Olympiad logic

Goal: the pure Olympiad engine (no UI): setup, game selection, scoring,
multipliers, showdown, and handling players who leave. Everything is tested in Node.

Read first: `AGENTS.md`, `docs/olympiad.md` (follow it exactly),
`docs/game-contract.md` (metadata and results), `src/engine/rng.js`.

## Files

Create: `src/olympiad/olympiad.js`, `tests/olympiad.test.mjs`. Nothing else.

## Requirements

All functions are pure, take plain data and return new plain data (JSON-safe), and
use `createRng` with the given seed.

1. `createOlympiad({ type, rounds, gameChoice, pickedGames, showdown, participants, teams, seed })`
   returns the state described in `docs/olympiad.md`. With `gameChoice: 'pick'`,
   `rounds = pickedGames.length`.
2. `eligibleGames(state, catalog)`: `catalog` is an array of game metadata objects
   (`id`, `modes`, `players`, `showdown`). It filters by type (ffa or teams mode) and
   by participant count (`players.min` and `players.max`, which count bots). It
   avoids repeats until every eligible game has been played once.
3. `nextGame(state, catalog)`: for pick, the next picked game; for random, a seeded
   draw from `eligibleGames`; for vote, it returns `{ vote: [three ids] }`.
   `resolveVote(state, votes)` returns the winner, with ties broken by the rng.
4. `roundPoints(state, results, participantsInRound)`: the solo and team formulas,
   ties, bonus, and the multiplier (last third ×1.5, last regular round ×2), exactly as
   in the doc. Points are rounded to integers.
5. `applyRound(state, gameId, results, participantsInRound)` returns the new state:
   updated totals, team totals, history and `current`.
6. `isRegularDone(state)`; `startShowdown(state)` (the top two players or teams, with
   the leader starting at 1-0, or null if the showdown is off); `applyShowdownGame(state,
   winnerSide)`; `isFinished(state)`; `finalStandings(state)` (the champion first,
   then by total, ties broken by round wins).
7. `removeParticipant(state, id)`: they keep their points, are marked as left, and are
   excluded from further rounds and from the showdown.
8. Tests cover every formula with the doc's numbers (8 players: 80/70/…/10; 2 teams of
   4: 80 and 40), ties, the bonus cap, the multipliers on the right rounds, no repeats
   before exhaustion, filtering by mode and player count, votes and tie-breaks, a full
   5-round solo run and a teams run including the showdown, and leaving mid-Olympiad.

## Checks

1. `node --test tests/` passes.
2. The `Math.random` and `console.log` greps print nothing.
