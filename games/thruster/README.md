# Thruster Rush

Little spaceships race right through an endless asteroid field. Tap for
a burst of thrust, ride the ups and downs of gravity, and do not fall
off the left edge of the screen. The camera follows the leader and
never stops scrolling, so falling behind is fatal. Last ship flying
wins.

## Goal

Be the last ship (or the last team) still flying when the screen
explodes everyone else, or be the farthest ship when the 150 s timer
runs out.

## Learning it in seconds (playtest clarity pass)

Playtesters found the tap-to-thrust rule unintuitive, so the first
seconds now teach it instead of assuming it. What changed, and why:

- **One clear line, twice**: "Tap to thrust up. Stay right of the red
  edge." is the tagline and a drawn line on the intro card, then the
  same line in a pill for the first 4.5 s of play. Why: the goal and
  the one button are understood before the first tap is needed, and
  repeated in the moment they are needed.
- **A visible danger edge**: the elimination line at the left of the
  screen is now always drawn (a danger line with teeth pointing into
  the safe side), not only when you are about to cross it; the glow
  and chevrons still grow as you approach. Why: players learn where
  the edge is while they are safe, instead of meeting it as a surprise.
- **A grace start**: for the first 2.5 s the camera scrolls gently
  (easing from 150 px/s up to the normal floor) and no ship is
  eliminated off the left edge. Why: fumbling the first taps while
  reading the hint cannot end a new player's round.
- **Feedback for every tap**: each thrust lights a longer, bigger
  flame plus a short expanding ring, kicks up a bigger burst, and
  plays your own putt clearly (other ships stay quiet, per the sound
  rules). The flame is lit by the thrust event itself, the same
  instant the tap fires. Why: tap, see flame, feel the climb — the
  cause and effect lands in one frame, on screen and in sound.

## Rules

- Ships fly right at a cruise speed of 445 px/s. Gravity pulls down at
  1050 px/s^2. Each tap fires a thrust burst: -365 px/s vertical and
  +42 px/s forward, with a 0.12 s cooldown. Holding the button does
  not refire; every burst is its own tap.
- Leaning with move left/right trims the cruise target by up to
  -135/+135 px/s (lean back to slow down, forward to push).
- The camera follows the leader (840 px behind the leading ship),
  never moves backward, and scrolls at a minimum speed that starts at
  315 px/s and rises by 1.9 px/s every second, capped at 560 px/s.
  The first 2.5 s are a grace start: the minimum speed eases up from
  150 px/s and no ship is eliminated yet. The chase itself is
  rate-capped, so boosts and wormholes never snap the view. A ship
  whose centre leaves the left edge (the always-visible danger line)
  explodes and is out.
- The top and bottom edges are soft force fields: they push back
  harder the deeper a ship strays in, and clamp at the very edge.
  They never kill.
- Hitting an asteroid, a wall, a drifting rock or another ship bounces
  the ship and costs speed (15% off the bounce, plus a forward
  penalty). Bumps never kill directly: they make you slow down, and
  slowing down is how the left edge gets you.
- Pickups and hazards along the course:
  - **Boost rings** (boost strip props): crossing one accelerates the
    ship toward 980 px/s while inside.
  - **Shield bubbles**: one free bump. The shield pops on the next
    counted bump and that bump costs no speed.
  - **Gravity wells**: while inside a well's 250 px radius, ships are
    pulled toward its centre; the pull is strongest in the middle.
  - **Wormholes** (teleporter props): fly into a vortex and exit its
    paired vortex 380 px ahead in the same lane, keeping speed, with
    a short per-ship cooldown so you cannot bounce straight back. The
    jump stays inside the camera's leader offset, so it gains ground
    without sweeping the screen past the rest of the field.
- The course is generated endlessly from the round seed in readable
  sections: **gates** (a wall pair with one gap), **tunnels** (a
  stepped band whose gap drifts), **open fields** (scattered rocks,
  drifting moving-block rocks, maybe a well or a shield), **wormhole
  splits** (two lanes with paired vortices skipping a rocky middle
  road) and **boost runs** (a lane of boost rings). Gaps narrow and
  rocks grow slightly the farther the race goes.
- Ending: when one ship (or one team) remains, or at 150 s, the game
  enters its finale: inputs stop mattering, the winning ship flies a
  victory loop while the others cruise, and the round ends after
  about 3.4 s. At the time limit, ships still flying rank by
  distance.
- Ranking is the order of elimination reversed (later is better);
  ships still flying rank by distance first, and ships eliminated on
  the same tick share a place. Team ranking uses when each team lost
  its last member, with surviving teams ranked by their leading ship.
- Bonus: +1 per 10 s survived after half the field is out, capped at
  20.

## Modes

- `ffa`: every ship for itself.
- `teams`: last team flying wins. Teammates still bump each other.
  A team is out when all its members are out.

## Controls

| Input | Action |
|---|---|
| primary (click, tap) or Space (tap) | Thrust burst: up and slightly forward, 0.12 s cooldown. Tap again for another burst; holding does not refire. |
| move left / right | Lean to trim forward speed: lean back to slow down, lean forward to push. |

## Scoring

Placement decides the ranking above. The Olympiad bonus is +1 per
10 s survived after half the field is out, capped at 20. Bump credit:
a ship eliminated within 3 s of a ship-ship bump credits the bumper
in the feed line.

## Bots

Bots plan a lane through the next obstacle field with a ghost
simulation of the burst physics: they test candidate altitudes,
fly each one under the same tap-hold rule they use for real, and
score collisions, near misses, gravity wells, nearby ships and
goodies on the lane (shield bubbles, boost rings and wormhole
entries, increasingly on harder difficulties). Between plans they
tap whenever the predicted fall would sink them below the planned
lane, lean forward when the camera edge gets close or the leader
pulls away, and steer off other ships. Timing noise, reaction time
and lane mistakes scale with difficulty.

| Difficulty | Reaction | Lane noise | Notes |
|---|---|---|---|
| easy | 0.5 s | +/-95 px, late taps | Short lookahead, sometimes ignores the safest lane, leans forward only now and then. |
| normal | 0.3 s | +/-45 px | Full lookahead, grabs nearby goodies, modest ship avoidance. |
| hard | 0.17 s | +/-16 px | Longest lookahead, reliable pickups and wormholes, keeps clear of other ships. |

Bots re-plan on their reaction timer and fly the stored plan in
between, so the delay is real.

## Implementation notes

- `flight.js`: the shared flight step (thrust taps, gravity, trim,
  gravity wells, soft fields, tilt) used by `step` and `predictSelf`,
  plus the rising camera minimum speed with its 2.5 s grace ramp
  (`START_GRACE_SECONDS`, `GRACE_CAMERA_SPEED`).
- `course.js`: endless section generation (gates, tunnels, open
  fields, wormhole splits, boost runs) from the seeded rng, window
  pruning behind the camera, moving-block drift updates, and the
  trigger-prop slice for the props library.
- `collisions.js`: rock, wall, drifting-block and ship-ship bumps,
  shield pops and speed costs.
- `bot.js`: ghost-lookahead planning and tap timing by difficulty.
- `results.js`: elimination/distance ranking, team ranking, bonuses
  and highlights.
- `flow.js`: the scrolling leader camera, elimination helpers and the
  finale settle (victory loop).
- `view.js`: the windowed snapshot builder.
- `render.js` and `render/`: the full look. `backdrop.js` paints the
  parallax starfield, soft stepped nebulae and dim banded planets;
  `course.js` draws chunky seamed walls with highlighted gap edges,
  faceted cratered asteroids, the shared props library drawers for
  boost strips, wormholes and drifting blocks, swirling gravity wells
  and shield bubbles; `ships.js` draws rounded rockets in player or
  team colour with the pilot's shared avatar face in the cockpit
  glass, a hull slot symbol, tap flames with exhaust trails and a
  pulse ring per tap, impact squash, shield bubbles and the
  you-marker; `hud.js` shows ships flying and distance top-left
  (with a dot per ship), the timer top-center, the one-line start
  hint for the first seconds, the shield status bottom-center, and
  the always-visible left-edge danger line (pulsing glow and
  chevrons when near); `finale.js` layers the finale kit (banner,
  spotlight on the looping ship, seeded fireworks in the winner's
  colour, a distance count-up on timeout, winner banner and
  confetti); `effects.js` maps events to particles, shake and sounds
  under the Sound rules (your own bursts clear, other ships' routine
  sounds quiet, nearby only and throttled). The simulation camera
  (`view.camX`) owns the left edge exactly, so the render translates
  by it rather than adding a second smoothing follow.
- The view stays windowed around the camera: ships in full, course
  pieces as compact rounded arrays (rocks, walls, props, pickups,
  wells), distances as scores. Props from the shared library appear
  as compact rows by kind: 0 boost strip, 1 teleporter, 2 moving
  block.
