# Bean Football

Top-down team football with beans. Fast, physical, readable: dribble, pass, charge a
shot, tackle. Kind: **skill**. Dimension: **2d**.

- id `football`; modes `teams` (two teams); players 1-8 (bots fill each team to at
  least 2, so a solo player plays 2v2); `roundSeconds: 180`; camera fixed (the whole
  pitch is visible); `showdown: true` (1v1 works); `entities: ['players', 'ball']`;
  `predictSelf` for movement; `onLeave: 'bot'`; `netRate: 30`

## Controls

| Input | Action |
|---|---|
| move | run (quick acceleration, a little slide when turning) |
| aim (mouse) | where kicks go |
| primary (hold, release) | charge and shoot toward the mouse; longer hold = harder (0.15-1.0 s) |
| secondary | quick pass toward the teammate nearest to the aim line |
| dash (Shift) | a short burst; running into the ball carrier with it is a tackle; 2 s cooldown |

## Rules

1. **Dribbling**: running into the ball pushes it ahead softly (close control at low
   speed, loose touches at full speed), so dribbling is a skill. A player close to the
   ball can kick it.
2. **Curve**: after a charged shot, moving sideways for the next 0.3 s bends the ball
   slightly (aftertouch), for curved shots around defenders.
3. **Tackles**: a dash into the ball carrier knocks the ball loose and stuns the
   carrier for 0.4 s. A dash that misses or hits a player without the ball stuns the
   tackler for 0.6 s (no free fouls).
4. **Pitch**: about 1700 × 900 with rounded corners and solid walls (no throw-ins: the
   ball bounces, so the game never stops). Goals are 240 wide, with a net that catches
   the ball. Kickoff after a goal: both teams reset to their halves; 2 s to kickoff.
5. **Time**: 3 minutes. A ball in flight at the whistle still counts if it goes in
   before it stops or within 2 s (the finale's settle). A draw goes to golden goal
   overtime (up to 60 s), then stays a draw (a tied ranking).
6. **Ranking**: the team with more goals wins. Players inside a team rank by goals,
   then assists, then tackles. Bonus: +3 per goal, +1 per assist, capped at 20.
7. **Pitches** (lobby setting): Classic (clean), Bumper Park (props: bumpers in the
   corners and at the halfway line, boost strips on the wings), Ice Rink (props: ice
   over the whole pitch; slippery, the ball runs far), Random.

## Look and readability

A bright striped pitch with clear white lines; goals with a net and a team-colored
frame. Players are the shared avatars in their team color with a small stud-shadow,
the you-marker for yourself, no name tags. The ball is big, white with ink pentagons,
with a soft shadow and a short trail at high speed. The charge shows as a growing
arc in front of your avatar; the aim as a short dotted line. The HUD: the score in big
team colors at the top center with the timer, and nothing else.

**Goal**: a short slow motion (0.5 s), the net bulges, the camera nudges, confetti in
the scoring team's color, "Goal!" with the scorer's name, the scorer's avatar
celebrates; the crowd sound (soft) rises.

**Finale**: the final whistle, settle, then the score counts up, the winning team's
avatars jump, the man of the match (most goals and assists) gets the spotlight.

## Bots

Roles by position: one bot stays back as a keeper-like defender when its team has 3
or more players; others press, support and make runs. Bots dribble around opponents,
pass to open teammates, shoot at the far corner when in range, and tackle with
timing. Difficulty sets reaction, pass and shot accuracy, and positioning.
