# Olympiad mode

A series of minigames played back to back. Points add up across rounds, and a final
showdown decides the champion. It works with 1 to 8 humans, plus bots to fill.

## Setup (host, in the lobby)

| Setting | Options | Default |
|---|---|---|
| Type | Solo (everyone for themselves) or Teams | Solo |
| Teams | 2, 3 or 4 (Teams only); auto-balanced, host can swap players | 2 |
| Game choice | Pick, Random or Vote | Random |
| Length | Short (5 rounds), Standard (8), Long (12); Random and Vote only | Standard |
| Game filter: dimension | 2D only, 3D only, Both (Random and Vote) | Both |
| Game filter: kind | Simple only, Skill only, Both (Random and Vote) | Both |
| Final showdown | On or off | On |
| Bots | fill up to 2-8 participants, difficulty easy/normal/hard | fill to 4, normal |

- A **Solo Olympiad** only uses games with `ffa` mode. A **Teams Olympiad** only uses
  games with `teams` mode.
- No game repeats before every eligible game has been played once.
- The Random draw prefers alternating: when Both is set, it avoids playing two games
  of the same kind (simple or skill) or the same dimension (2D or 3D) in a row, if an
  eligible game of the other kind or dimension is available.
- Games whose `players.min` is higher than the participant count are skipped.
  `players.min` counts bots.

## Game choice

- **Pick:** the host ticks the games to play and puts them in order (drag, or a
  "shuffle" button). The number of rounds is the number of picked games. A game may
  be picked more than once.
- **Random:** the games are drawn from all eligible games, following the rules above.
- **Vote:** see below.

## Voting

Before each round, three eligible games are offered. Every human has 8 seconds to
vote. The most votes win, and ties are broken randomly. Bots do not vote. With
"Random", the next game is simply drawn.

## Points per round

Let `N` be the number of participants in the round, bots included, and `place` the
1-based position of the player's ranking group.

**Solo rounds:** `points = 10 * (N - place + 1)`. With 8 players, first place gets 80
and last place gets 10. A tie gives everyone in the group the points of that group's
place.

**Team rounds:** with `T` teams, every member of the team in place `p` gets
`round(10 * N * (T - p + 1) / T)`. With 8 players and 2 teams, the winning team's
members get 80 each and the losing team's members get 40 each. A team's score is the
sum of its members' points.

**Bonus:** games may add 0 to 20 bonus points per player (`results.bonus`), for
example for knockouts.

**Multiplier:** rounds in the last third of the Olympiad count 1.5x. The last regular
round counts 2x. The standings screen announces the multiplier before the round
starts.

## Final showdown

After the last regular round, the top two play a best of 3:
- **Solo:** the top two players play a duel game, which is a game with
  `showdown: true` in its metadata.
- **Teams:** the members of the top two teams play a game with `teams` mode. Only
  those two teams take part.

The points leader starts with a 1-0 lead. Whoever wins the showdown is the champion. All
other places follow total points.

If the showdown is off, the highest total wins, and ties are broken by the number of
round wins.

## Standings screen

It is the single score screen of each Olympiad round (the per-game results card is
skipped). It stays at least 8 seconds with a visible timer; after 3 seconds the host's
Space skips it, and it ends early once every human pressed continue. The next intro
card waits until every human is ready (Space) or 15 seconds, so players can read the
controls. The vote takes 8 seconds, ending early once everyone has voted. The
standings screen shows:
- This round: places and points gained.
- Animated bars: last round's points slide onto the totals, and players overtaking
  each other swap places visibly.
- The round's highlights (from `results.highlights`).
- The next round: the game or the voting, plus the multiplier if any.
- At the end: a podium with the top three avatars (expressions: `happy` for first,
  `determined` for second and third), then the full table.

## Disconnects and host changes

- A player who leaves keeps their points and drops out of further rounds. They stay in
  the standings in gray.
- If the host leaves, the new host continues from the shared Olympiad state. The
  interrupted round is replayed with a new game.
- The Olympiad state lives in `room.sharedState('app').olympiad`:

```js
{
  type: 'solo' | 'teams',
  rounds: 8,
  current: 3,                       // index of the round in progress or next
  played: ['brawl', 'stack', ...],  // game ids, in order
  totals: { [playerId]: points },
  teamTotals: { [teamId]: points },
  history: [ { gameId, points: {...}, highlights: [...] } ],
  showdown: null | { a, b, wins: { a: 1, b: 0 } },
  settings: { ... },
}
```
