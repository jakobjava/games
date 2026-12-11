# Drift Derby (working title)

Top-down kart racing. Each player's camera follows their own kart, so tracks can be
much bigger than the screen. Drifting charges a boost. Bumping is allowed. Kind:
**skill**. Dimension: **2d**.

- id `racing`; modes `ffa`, `teams`; players 1-8; `roundSeconds: 150`;
  camera follow; `showdown: true`; `entities: ['karts']`; it provides `predictSelf`
  (own kart movement)

## Controls

| Input | Action |
|---|---|
| move | W / S throttle and brake (reverse when stopped), A / D steer |
| dash (Shift, hold) | drift: tighter turn with a slide; releasing after 0.6 s / 1.2 s / 1.8 s of drifting gives a small, medium or big boost |
| jump (Space) | a small hop (cancels a drift, lets you start one mid-air) |

## Rules

1. 3 laps (setting: 2, 3 or 5). Checkpoints along the track must be passed in order.
2. Karts collide with each other (bumps, no damage) and with track walls (bounce and
   lose speed). Off-track surfaces (grass, sand) slow you down.
3. Boost pads on the track, and shortcuts that are faster but risky (narrow, with
   hazards).
4. After the leader finishes, the others have 20 s to finish. Unfinished karts are
   ranked by progress.
5. **Teams**: the team score is the sum of placement points of its members.
6. Bonus (Olympiad): +3 for the best lap time, capped at 20.

## Tracks

Three tracks, each about 4-6 screens large, built from centerline splines with a
width per point. Themes: Meadow Loop (a simple warm-up oval with a hairpin), Dune
Run (sand, jumps, a risky shortcut), Ice Rink (slippery corners). A minimap in a
corner shows all karts as colored dots.

## Look

- Karts are small chunky cartoon karts in the player color with the driver avatar
  (half size) on top. Drift sparks in the boost level's color. Skid marks fade out.
- The local kart gets the "you" marker (ring) and the follow camera.
- Readability first: position ("2nd"), lap counter, minimap and a small boost meter.
  No name tags.

## Bots

They follow the racing line (a precomputed path along the track) with steering noise,
drift in corners whose angle is large enough, take shortcuts on hard, and brake for
hairpins. Difficulty sets top speed use, line accuracy and drift timing.
