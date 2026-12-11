# Dummy Coins

A tiny test game used to prove the simulation and checker pipeline. It is not
registered as a playable game.

## Goal

Collect more coins than everyone else before the round ends.

## Rules

- Players are circles in a fixed 1920 by 1080 arena.
- Five coins are on the arena at a time. Coins spawn at random positions.
- Walking into a coin scores one point for that player and spawns a new coin.
- The round ends after 20 seconds.
- Supports 1 to 8 players, in free-for-all or in two teams. Team score is the
  sum of its members' coin counts.

## Controls

- Move: WASD or the arrow keys.

## Scoring

Players are ranked by coins collected, with equal scores tied in one group.
In teams mode the team ranking uses the summed scores of each team, also with
ties grouped.

## Bot behavior

Bots walk to the nearest coin. Easy bots rethink every 0.6 seconds, aim with
large noise and move slower. Normal bots rethink every 0.25 seconds with
medium noise. Hard bots rethink almost every tick with small noise and full
speed.
