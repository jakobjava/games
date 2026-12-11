# Style guide

Colorful, playful, funny and consistent. Every game should look like it comes from
the same studio. Consistency beats cleverness: when unsure, reuse what exists.

## Readability first

Games must be easy to read at a glance, even in 8-player chaos. Everything on screen
has to earn its place.

- Show only what helps a player decide what to do. Leave out the rest, or show it
  only when it matters (for example health bars only when damaged).
- No name tags in fast action games. Players are told apart by color and symbol;
  names appear in the HUD lists, the feed and the results.
- **Your own character is always easy to find**: every game marks the local player
  with the same "you" marker (an `accent` ring on the ground under the avatar plus a
  small `accent` chevron above it), drawn by the shared `r.youMarker(x, y, opts)`.
- Effects are short and small. They never cover players or the goal for long.
- Important shapes (goals, openings, hazards) must read clearly from their outline
  and color alone.

## Look: bold cartoon

- Bright, saturated colors on darker, calmer backgrounds, so the action pops.
- Chunky outlines in the ink color on characters, objects and pickups. Floors,
  backgrounds and large surfaces have no outlines.
- Simple, rounded shapes. No realistic textures, gradients only very subtle (a soft
  top highlight at most).
- Soft ground shadow under every object that stands or moves (`r.shadow`).
- Every color comes from `src/gfx/palette.js`.

### Line widths (logical 1920x1080 pixels)

| Thing | Outline |
|---|---|
| Avatars, large objects | 5 |
| Small objects, projectiles, pickups | 3 |
| UI panels drawn on canvas | 0 (no outline, use contrast) |

### Palette (tokens in `palette.js`)

| Token | Hex | Use |
|---|---|---|
| `ink` | `#1E1A2E` | outlines, dark text on light |
| `night` | `#221F36` | app background |
| `surface` | `#2E2A47` | panels, arena floor (dark) |
| `surface2` | `#3D3860` | raised panels, hover |
| `text` | `#FFF7EA` | main text |
| `textMuted` | `#B4AED3` | secondary text |
| `accent` | `#FFC93C` | primary buttons, highlights, the local player marker |
| `danger` | `#FF4D5E` | damage, warnings, out of bounds |
| `success` | `#3DDC97` | success, ready |

Environment tokens for arenas:

| Token | Hex | Token | Hex |
|---|---|---|---|
| `grass` | `#5BC46A` | `sand` | `#F2CF8A` |
| `stone` | `#8C88A8` | `water` | `#3FA7E0` |
| `wood` | `#B9784A` | `lava` | `#FF6B2D` |
| `ice` | `#BFE9FF` | `void` | `#14111F` |

Shades come from the helpers (`shade(token, 0.2)` darkens, `tint(token, 0.2)`
lightens). Do not invent new hex values. If a game truly needs a new color, ask the
orchestrator to add a token.

### Player slots

Each of the 8 slots has a color and a symbol. The symbol keeps players apart for
colorblind friends and in team games, where players share their team's color.

| Slot | Color token | Hex | Symbol |
|---|---|---|---|
| 0 | `p0` red | `#FF5A5F` | circle |
| 1 | `p1` blue | `#4F7CFF` | triangle |
| 2 | `p2` yellow | `#FFD23F` | square |
| 3 | `p3` green | `#3DDC84` | diamond |
| 4 | `p4` orange | `#FF9F1C` | star |
| 5 | `p5` purple | `#A66CFF` | cross |
| 6 | `p6` cyan | `#2EC4D6` | hexagon |
| 7 | `p7` pink | `#FF7EB6` | ring |

Team colors are `team0` red `#FF5A5F`, `team1` blue `#4F7CFF`, `team2` yellow
`#FFD23F` and `team3` green `#3DDC84`. In team mode, avatars use the team color and keep
their slot symbol.

## The avatar

One character for every game (`src/gfx/avatar.js`): a round, slightly squashy bean
body in the player color, ink outline, big white eyes with ink pupils that look toward
`facing`, and the slot symbol on the belly. It has expressions: `normal`, `happy`,
`hurt`, `dizzy`, `ko`, `determined`. Movement uses squash and stretch: stretch when
dashing or jumping, squash when landing or hit. Games may add held items (sword, paint
roller, car around the avatar) drawn in the same outlined style. They never replace the
body.

## Motion and effects

- Everything that appears or disappears eases in or out (100 to 250 ms). Nothing pops.
- Hits feel punchy: a short squash, a small particle burst and a light camera shake.
  Big moments (knockouts, goals) get a bigger shake, kept short (under 300 ms).
- Particles are simple shapes (circles, stars, sparks) in palette colors, few and
  short-lived. No screen-filling effects.
- No flashing at more than 3 times per second.

## Typography

- Headings, titles and big numbers: **Fredoka** (rounded, bold, friendly).
- Body text and UI labels: **Nunito**.
- Both are self-hosted in `assets/fonts/` (SIL Open Font License).
- Canvas sizes: title 96, heading 56, big number 72, body 32, small 24.
- DOM UI uses the same fonts and the same scale, divided by two.

## UI

- Clean and calm. The game is the show, the UI frames it.
- Panels are rounded rectangles (radius 16) in `surface`/`surface2`. No glassmorphism,
  no glows, no gradients on panels.
- One primary button per screen (accent color). Everything else is secondary.
- Keycaps (for controls) are small rounded rectangles with the key label, drawn the
  same everywhere through `src/gfx/ui.js`.

### HUD layout during play

| Place | What |
|---|---|
| top center | round timer or the round's main goal ("First to 5") |
| top left | scores or team scores |
| top right | kill feed / event feed (max 4 lines, fades out) |
| bottom center | the local player's own status (health, ability cooldown) |
| above avatars | name tags (the local player's tag in accent color) |

## Tone of voice

- Short, playful, a little dry. Jokes are welcome: in results highlights, bot names,
  knockout messages, loading lines.
- Funny comes from understatement, not from shouting. "Player 3 left the arena
  faster than planned." beats "LOL REKT!!!".
- Sentence case everywhere. At most one exclamation mark per screen.
- No emojis. No internet slang, no memes, no references to real people or brands.
- Instructions are always plain and clear. Jokes never replace information.

## Sound

Short, soft, synthesized sound effects (`src/audio/sfx.js`): click, hit, knockout,
pickup, countdown tick, start, win. Nothing harsh or loud, one shared volume setting.

- Sounds that repeat often (shots, footsteps, engine, bounces) are the quietest, low
  to mid pitched, with a soft attack, and vary slightly in pitch each time so they
  never drill. Nothing above about 4 kHz carries the main energy of a repeating sound.
- Rare, important sounds (knockout, goal, win) may stand out more.
- **Other players' routine actions are not your sounds.** You hear your own boosts,
  pickups, jumps and shots. Other players' routine sounds play only when they are
  near you (or on screen in a fixed-camera game), much quieter, and limited so the
  same sound never repeats more than about 3 times per second in total. Only big
  shared moments (a knockout near you, an explosion, a goal, a lead change, the final
  lap) play for everyone.
- Every game is played for minutes: listen for fatigue, not only for the first shot.

## Fun and game feel

Every game must feel engaging and fun from the first second, with friends shouting at
the screen. "It works" is not enough. Check each game against this list:

1. **Clear goal, instant start**: a new player understands what to do within seconds
   of the intro card. Controls respond on the same frame.
2. **Feedback for everything**: every action has a visible and audible answer (a hit
   marker, a squash, a spark, a sound). Hits, knockouts and scores feel satisfying.
3. **Skill matters, luck is small**: outcomes come from decisions and aim, not dice.
   Randomness only creates situations (maps, spawns), never decides a duel.
4. **Moments**: the game creates stories (a last-second save, a chain explosion, a
   trick shot, an overtake on the line). Design for them and make them visible.
5. **Close until the end**: no runaway leaders; the end is tense (a final lap, an
   overtime, a shrinking arena, a double-points finale), but nothing feels unfair.
6. **Variety and choices**: interesting decisions every few seconds (risk or safe,
   which route, which weapon, when to use the ability).
7. **Rounds stay short**: about 2 to 4 minutes per game; nobody waits long while
   knocked out.
8. **Bots are good company**: they play like people (mistakes on easy, sharp on hard),
   never cheat, never get stuck, and never walk through walls.

When a task touches gameplay, the report says which points of this list it improved
and how.
