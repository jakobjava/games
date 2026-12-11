# Beat Battle

A rhythm game for everyone at once: notes fall in four lanes; hit them on the beat.
The most accurate player wins. Kind: **skill**. Dimension: **2d**.

- id `beat`; modes `ffa`, `teams` (team average accuracy); players 1-8; the song
  length is the round (about 90 to 120 s); `showdown: true`; `localJudge: true` (see
  the contract's "Local judgment" section)

## Controls

| Input | Action |
|---|---|
| D, F, J, K | hit the note in lane 1, 2, 3, 4 (hold for long notes) |

## Rules

1. The song is chosen in the lobby (or random) with a difficulty (easy, normal,
   hard). Its note chart is generated deterministically from the song's seed and
   structure, so every machine has the same chart.
2. Timing windows: perfect (within 35 ms), great (70 ms), good (110 ms), else a miss.
   Long notes need the key held until the end. Combos multiply points (up to 4x).
3. Judgment happens on each player's own machine against the shared song clock (see
   the contract), so network latency never affects accuracy. An audio offset
   calibration (tap along to a beat, saved per browser) keeps it fair.
4. The ranking is by score (accuracy times combo); ties by the number of perfects.
   Bonus: +5 for a full combo, +1 per 10 perfects, capped at 20.

## Music

Original songs generated in code: a small synthesizer and step sequencer
(`src/audio/music.js`) with drums, bass, chords and a lead. At least 4 songs in
different styles and tempos (for example a bouncy chiptune at 120 BPM, a funky
groove at 105 BPM, a fast drum and bass at 170 BPM, a laid-back lo-fi at 90 BPM).
No outside music or samples.

## Look and readability

Your note highway is big in the center: four lanes in four distinct colors (with
lane shapes too, not only color), notes as chunky gems, a clear hit line, juicy hit
effects (a burst and the judgment word). Around it, the other players as small
dancing avatars on a stage, each dancing better the better they play, with their score
and combo. A beat-synced pulse in the background (no flashing faster than 3 per
second).

**Finale**: the final chord, the scores count up, the winner's avatar does a solo
dance in the spotlight.

## Bots

Bots hit notes with a timing error drawn from a distribution by difficulty (hard is
mostly perfect, easy misses fast sections), decided from the chart only.
