# 015: Olympiad flow and standings (offline and solo first)

Goal: start an Olympiad from the lobby and play it through: vote or announce each
round, play the matches, see standings between rounds, then the showdown and the
podium. Offline and solo for now. Online follows the same flow once 009 part 2 lands,
so keep all decisions in the host-side flow and pass plain data to the screens.

Read first: `AGENTS.md`, `docs/olympiad.md` (all of it), `docs/style-guide.md`,
`src/olympiad/olympiad.js` (use it; do not duplicate logic), `src/app/flow.js`,
`src/scenes/lobby.js`, `src/scenes/match.js`, `src/gfx/*.js`, `src/audio/sfx.js`,
`games/registry.js`.

## Files

Create: `src/scenes/standings.js`, `src/scenes/vote.js`, `src/olympiad/run.js` (the
flow: which scene comes next, with plain data in and out), and
`tests/olympiad-run.test.mjs`.
Change: `src/app/flow.js` (implement `startOlympiad`), `src/main.js` (register the
new scenes).

## Requirements

1. **`run.js`**: drives the Olympiad with `olympiad.js`. It runs the next game (vote
   or announce, then match), applies the results, shows the standings, and goes on
   until the regular rounds are done. Then the showdown (best of 3, the leader at 1-0;
   solo uses games with `showdown: true`, teams uses teams-mode games with only the two
   teams), then the final podium, then back to the lobby. A participant who leaves is
   handled with `removeParticipant`. The run logic is pure where possible and tested
   with a fake "play match" function.
2. **Vote scene**: three game cards (title, tagline, mode badges) and a 10 s
   countdown bar. Click to vote; the votes are visible as small avatar chips on the
   cards. Bots do not vote. In solo, the local vote decides immediately when made.
3. **Standings scene** (canvas, about 8 s, or Space to continue):
   - Title "Round N of M", plus the multiplier banner for the next round if any.
   - Bars per player (or per team in teams mode) with avatar, name and total. The
     last round's points slide in with an ease, and when someone overtakes, the rows
     animate to their new positions.
   - The last round's highlights (up to 3 lines), and the next game's name, or "Vote
     next" for vote mode.
   - Players who left are shown greyed out.
4. **Final screen**: a podium with the top three avatars (`happy` for 1st,
   `determined` for 2nd and 3rd), confetti and the `win` sound, the champion's name
   large, then the full table. Space or a click returns to the lobby.
5. **Showdown intro**: a short card "Final showdown: A vs B, first to 2" with the
   current score before each showdown game.

## Checks

1. `node --test tests/` passes.
2. The color, `Math.random` and `console.log` greps print nothing.
3. A dev shortcut `index.html#solo-olympiad` starts a Short (5 rounds) solo Olympiad
   with 3 bots and the Random game choice. Take screenshots (with timeouts) of a
   standings screen and the final podium. A dev flag
   `#solo-olympiad&autoplay=1`, where matches are resolved instantly by simulating
   with bots headless, makes this possible. Look at them critically and fix what looks
   off.
