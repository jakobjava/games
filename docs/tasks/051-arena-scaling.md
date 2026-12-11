# 051: Arenas that scale with the player count

## Playtest feedback

"Many of the games have a scaling problem: with more players the map does not get
larger (tanks, football, brawl, etc.)."

Read first: `AGENTS.md`, `docs/game-contract.md` (the new "Space per player"
section), `docs/style-guide.md` ("Readability first"), and the simulation and render
code of `games/football/`, `games/brawl/`, `games/fuse/`, `games/golf/`, `src/gfx/camera.js`.

## Files

Change: `games/football/**`, `games/brawl/**`, `games/fuse/**`, `games/golf/**` (only if
its holes feel crowded with 8), `src/gfx/camera.js` (a shared "fit this rectangle"
helper if needed), tests. Not tanks (another agent works on it; it follows later).

## Requirements

1. For each game, measure the space per player at 2, 4 and 8 participants today and
   pick a scaling rule (state it in the game's README):
   - **Football**: the pitch grows with the team size (for example 1v1 and 2v2 on a
     compact pitch, 3v3 medium, 4v4 large; goals scale too). The camera fits the
     pitch.
   - **Brawl**: the ring's starting radius scales with the player count (the
     shrinking schedule adapts so rounds keep their length).
   - **Hot Fuse**: the arena grows with the player count; obstacles scale and are
     placed by layout variants per size.
   - **Golf**: check whether 8 balls crowd the holes; if so, widen tees and key areas
     for 5 or more players.
2. Fixed cameras fit the arena with `r.view`; avatars, the ball, and text never get
   smaller than readable (state the minimum on-screen avatar height you keep, at least
   about 48 px at 1920x1080). If the largest size would shrink them further, keep
   the size and let the camera follow the action smoothly instead (football: a gentle
   camera that keeps the ball and your player in view).
3. Bots, spawns, kickoff formations and props adapt to every size.
4. Rounds keep a good length and pace at every size (measure: average round length
   and, for football, goals per match at 2, 4 and 8 players).

## Checks

`node --test tests/` passes; the four games pass `check-game.mjs`; the color,
`Math.random` and `console.log` greps print nothing; screenshots of each game at 2 and
8 players (delete profiles), looked at critically.
