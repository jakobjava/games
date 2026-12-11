# Bean Football

Top-down team football with beans. Fast, physical, readable: dribble,
pass, charge a shot, bend it with aftertouch, and win the ball with a
dashing tackle. The ball never leaves play — walls bounce it back,
so the game never stops for throw-ins.

## Goal

Score more goals than the other team in 3 minutes. After each goal
both teams reset for kickoff. A ball in flight at the whistle still
counts if it goes in before it stops or within 2 seconds. A draw
goes to golden goal overtime (next goal wins, up to 60 seconds),
then stays a draw.

## Rules

- **Dribbling**: running into the ball knocks it ahead — close
  control at low speed, looser touches at full speed. A ball that
  hits a standing player bounces off softly. A player close to the
  ball (within kick range) can kick it.
- **Curve**: after a charged shot, moving sideways for the next
  0.3 s bends the ball (aftertouch). Harder charges bend more.
- **Tackles**: dashing into the ball carrier (a player close to the
  ball) knocks the ball loose toward your dash and stuns the carrier
  for 0.4 s. A dash that hits a player without the ball, or whiffs
  entirely, stuns the tackler for 0.6 s — no free fouls. Dash
  cooldown is 2 s.
- **Pitch**: about 1700 × 900 with rounded corners and solid walls.
  Goals are 240 wide with posts that bounce the ball (spin-free) and
  a net that catches it. Kickoff after a goal: both teams reset to
  their halves, about 1.2 s of goal celebration, then a 0.8 s
  kickoff freeze.
- **Time**: 3 minutes, plus the goal/kickoff pauses. At the whistle,
  play enters a settle of at most 2 s (inputs ignored, ball still
  live). Level scores go to golden goal for up to 60 s; a settle goal
  that levels the score also triggers golden goal. The finale
  reveal runs 4 s after play settles.
- **Assists**: a pass that reaches a teammate sets up that teammate;
  if they go on to score (or their shot is deflected in), the passer
  gets the assist. An opponent's touch cancels it. A shot deflected
  in within 2 s still credits the shooter; a pure own goal credits
  nobody.

## Pitches

Lobby setting `pitch`: Classic (clean), Bumper Park, Ice Rink or
Random (the default).

- **Classic** — empty pitch.
- **Bumper Park** — shared props: bumpers in the corners and on the
  halfway line, boost strips on the top and bottom wings pushing
  toward the centre. Bumpers bounce players and ball alike.
- **Ice Rink** — an ice surface over the whole pitch (shared ice
  prop): players slide with little grip and the ball runs far.

## Controls

| Input | Action |
|---|---|
| move | Run with quick acceleration and a little slide when turning (max 375 px/s). |
| aim | Where kicks go (mouse position). |
| primary (hold, release) | Charge and shoot toward the mouse. Hold 0.15–1.0 s; longer is harder (560–1180 px/s). Moving sideways in the 0.3 s after a charged shot bends the ball. You run at 55% speed while charging. |
| secondary | Quick pass toward the teammate nearest the aim line (the ray through the mouse), leading their run. With no teammate, a short nudge toward the aim. |
| dash (Shift) | A 0.18 s burst at 880 px/s toward your move direction (or facing). Into the ball carrier it is a tackle; otherwise it stuns you. 2 s cooldown. |

Touch, pass and shot speeds are deliberately different: dribble
touches reach about 620 px/s at full sprint, passes run
520–820 px/s by distance, and a full-power shot hits 1180 px/s.

## Scoring

- Team ranking: more goals wins; equal goals is a tied ranking.
- Player ranking: the winning team's players rank first, then the
  losers'. Inside a team: goals, then assists, then tackles. Equal
  numbers share a place; in a draw everyone ranks together.
- Olympiad bonus: +3 per goal, +1 per assist, capped at 20.

## Bots

Roles come from the kickoff formation. With 3 or more players a
team one bot is the keeper: it holds an arc in front of its goal,
pulled toward the ball, and comes out when the ball threatens and
it is the closest teammate. Others press the carrier (the closest
teammate), support from open lanes, and hold shifted formation
spots the rest of the time.

With the ball, bots dribble at the goal and veer away from the
nearest opponent, pass to the most open teammate under pressure,
and shoot at the far corner from the keeper when in range.
Charged shots get a curved follow-through on harder difficulties.
Bots tackle by dashing at the carrier on a timer when in range,
steer around bumpers, intercept loose balls leading them by
difficulty, and clear defensively when pressed near their own goal.

| Difficulty | Reaction | Aim error | Shot range | Notes |
|---|---|---|---|---|
| easy | 0.45 s | ±14° | 330 px | 82% speed, late tackles, weak leads. |
| normal | 0.27 s | ±6° | 410 px | 93% speed, solid passing and pressing. |
| hard | 0.15 s | ±2.5° | 500 px | Full speed, far-corner shots, curved follow-through. |

Bots re-plan on their reaction timer and act on that snapshot in
between, so the delay is real. They only use what is visible on the
fixed-camera pitch.

## Implementation notes

- `pitch.js`: pitch geometry, posts, nets, the three pitch variants
  as shared-props map data, and kickoff formations.
- `movement.js`: running, dash and stun movement plus pitch
  clamping, shared by `step` and `predictSelf`.
- `ball.js`: ball rolling drag (low on ice), sub-stepped wall, post
  and net collisions, dribble/block body touches, kick records and
  the assist chain, and the curve stretch.
- `actions.js`: charge state, charged shots, quick passes, and dash
  tackle resolution with the stun rules.
- `phases.js`: goals, kickoff resets, the whistle settle, golden
  goal and the finale reveal sequencing.
- `match.js`: one tick of open play and of the settle.
- `bot.js`, `bot-plan.js`, `bot-aim.js`: steering, per-role plans
  (pressing, support, keeper play, pass and shot choices, tackles)
  and aim/target helpers.
- `results.js`: ranking, bonuses and highlights.
- `render.js` and `pitch-render.js`: striped pitch with hatched,
  bulging nets; avatars
  with stud-shadows, movement squash and the you-marker; a big
  pentagon ball with a short trail at speed; a carrier ring under
  the player on the ball; the growing charge arc (red at full
  charge); the local dotted aim line; the score and timer together
  in one dark pill at the top centre; and a render-only goal
  slow-motion (`slowmo.js`: the first moments of a goal replay
  from a short view history at reduced speed, then blend back to
  live play).
- `stadium.js`: the arena around the pitch in the full window —
  stands with a cached crowd of tiny beans in both team colours
  (a live subset bobs idly and jumps when the crowd cheers),
  funny brand-free ad boards along the long sides, and corner
  flags. Nothing is drawn over the pitch.
- `celebration.js`: the goal celebration ("Goal!" with scorer and
  assist, celebrating avatars) and the finale reveal built on the
  shared kit — full-time banner, score count-up, man-of-the-match
  spotlight, winner banner or draw pill, confetti, and jumping
  winning-team avatars.
- `effects.js`: event particles, camera shake and sounds. Your own
  kicks, dashes and tackles are clear; other players' routine
  sounds are distance-attenuated, panned and rate limited; goals,
  posts, the whistle and golden goal play for everyone.
- `thumb.js`: the lobby thumbnail (striker, diving keeper, ball
  trail, confetti and score bug).
- The view carries the phase and clock state, the score, the pitch
  id, compact prop rows, per-player movement and charge/dash/stun
  timers plus goals/assists/tackles when nonzero, and the ball as a
  one-entry entity array. Snapshots stay well under the 2 KB budget
  with 8 players.
