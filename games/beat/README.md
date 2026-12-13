# Beat Battle

A rhythm game for everyone at once: notes fall down four lanes and
you hit them exactly on the beat. The song is the round, and the
most accurate player wins.

## Goal

Score more than everyone else by hitting the falling notes in time.
The ranking is by score; ties go to whoever landed more perfects.

## Rules

- The song and chart difficulty are lobby settings (song: random or
  one of the four; chart: easy, normal or hard). The chart is
  generated deterministically from the song seed, so every machine
  has the same notes.
- Press the lane key as the note crosses the hit line. Long notes
  are held: keep the key down until the tail reaches the line.
- Timing windows: perfect within 35 ms, great within 70 ms, good
  within 110 ms, anything later is a miss.
- Combos multiply points: every ten notes in a row raises the
  multiplier by one, up to 4x. A miss resets the combo. Hold tails
  score 150 times the multiplier and keep the combo alive.
- Judgment is local (see below), so network latency never decides
  accuracy. Bonus: +5 for a full combo, +1 per ten perfects,
  capped at 20.

## Controls

- D, F, J, K: hit lanes 1 to 4 (hold for long notes).
- C on the intro card: calibrate your timing offset.

## The songs

All music is original and generated in code by the step sequencer in
`src/audio/music.js` from the songbook in `src/audio/songs.js`
(drums, bass, chords, arpeggios and a lead synth). Every song is
about 100 to 110 seconds.

| Song | Style | Tempo | Feel |
|---|---|---|---|
| Chip Bounce | Bouncy chiptune | 124 BPM | Square-wave lead over a I-V-vi-IV bounce; the hook climbs and falls back twice per chorus. |
| Corner Store Funk | Funky groove | 105 BPM | Syncopated slap bass and offbeat chord stabs; call-and-response lead with plenty of rests. |
| Rush Hour | Fast drum and bass | 174 BPM | Rolling two-step drums, long saw bass and a bright arp; the chart is the fastest of the four. |
| Sunday Rain | Laid-back lo-fi | 88 BPM | Warm seventh chords, swung dusty drums and a soft triangle lead; the calm chart. |

Charts are built from the same timeline you hear: melody notes
carry the lanes (pitch maps across the highway), drum hits fill
the beats, and genuinely long melody notes become holds. Easy
keeps to the quarter-note backbone, normal adds eighth notes and
offbeat hats, hard adds sixteenth sparkle, eighth-note hats and the
occasional two-note chord.

Notes are generated from the song's beat grid itself, not from a
separate timing pass: `gridTimeForStep` in `src/audio/songs.js`
(sixteenth steps at the song's BPM, swing included) times both the
music timeline that `src/audio/music.js` plays and every chart note
and hold tail in `chart.js`. A test checks that every note head and
tail sits on that grid and on a time the music actually plays, so a
note can only be where the beat is.

## Local judgment and calibration

The simulation stamps a shared song start on the host clock. Each
machine starts its own music locally at that moment (the host clock
offset comes from the synced clock, and a client waits for its first
clock sample before starting, so the offset can never bake in wrong),
judges its own player's presses against the chart with the synced
clock minus the player's saved audio offset, and sends the judgments
to the host as input hits (`[noteIndex, offsetMs]`). The host
validates them in `step`: the note must exist, must not have been
judged twice, and the offset must be inside the window. Bots are
judged through the same path.

Browsers keep a fresh audio context suspended until a gesture, which
used to leave some players with no music at all. Any first key press
(or click) on the intro card or in the game now resumes the context
(`music.unlock()` in `src/audio/music.js`); if the song was blocked,
it restarts aligned to the same shared start from the current song
position instead of playing late against the chart. While audio is
still blocked, a small "Press any key for sound" hint shows on the
intro card and in play.

Pressing C on the intro card opens the calibration screen: tap
D/F/J/K along with a click track (about eight taps) and the median
error is saved in the browser as your audio offset.

## Look and finale

The highway is big in the centre: four lanes in four colours, and
the notes are chunky gems shaped per lane (circle, triangle,
square, diamond), so lanes read by shape too. Scrolling beat and
bar lines help aim taps, holds have striped bodies with a tail cap,
and hits burst into stars with a judgment word (Perfect, Great,
Good, Hold, Miss) over the hit line. The other players dance on
the side stages: they hop and sway on the beat, bigger the better
they are playing (long combos dance high; a fresh miss slumps for
a beat), with their score and combo underneath. Your own avatar
dances front and centre under the highway, marked as you. The
backdrop light swells once per beat only (a smooth pulse, never a
faster flash). The HUD shows your score, combo multiplier and
accuracy (top left), the song title with progress and time left
(top centre), and your current place against the leader (top
right).

When the song ends, the final chord rings out through a short
settle, the "Time!" banner pops, and the places are revealed last
to first with scores counting up. The winner then gets a spotlight,
confetti and a solo-dance moment in the centre of the stage. In
teams the reveal shows team average accuracy instead.

## Scoring

- Perfect 300, great 200, good 100, miss 0, times the combo
  multiplier (1x to 4x). A completed hold tail adds 150 times the
  multiplier.
- Free-for-all: higher score ranks first; ties by perfects.
- Teams: the team with the higher average accuracy ranks first
  (accuracy weights perfect 1, great 0.7, good 0.4).
- Olympiad bonus: +5 for never missing (heads and tails), +1 per
  ten perfects, capped at 20.

## Bots

Bots read only the public chart. Each note gets a timing error
from a difficulty-shaped distribution (the spread grows from hard
to easy) and a drop chance that rises in dense passages and inside
a reaction window after the previous note. Easy bots therefore
mishandle fast streams the way a beginner would; hard bots land
nearly everything close to the beat.
