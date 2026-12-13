# 056: Playtest fixes: tanks, thruster, beat

## Playtest feedback (first session with 4+ friends, online)

Ricochet Tanks:
- Shells bounce too often: a shell disappears after its second bounce.
- Shells are drawn in the color of the player who fired them (keep the outline so they
  stay readable on any floor).
- Players thought they could hit themselves. Own shells must never hurt the shooter,
  and this must be obvious: e.g. own shells pass through the own tank visibly, and the
  controls/help line says "Your own shells can't hurt you."
- Mines: a longer cooldown between mines, and a mine explodes immediately when any
  tank (except within a short arming time for its owner) drives over it.
- Teleporters need a short cooldown per tank so you cannot bounce back and forth; show
  it (dimmed pad or ring) while it recharges.

Thruster Rush: players found it unintuitive. Make it learnable in seconds: a clear
one-line instruction on the start screen and in the first seconds of play, visible
feedback for each thrust (flame, sound), a short grace start, and a visible danger edge
showing where you get eliminated. Explain what you changed and why.

Beat: the music did not fit the notes at all, and some players heard no music. The
notes must be generated from the same beat grid the music plays on (same BPM, same
start time), and every client must start its own music locally, aligned to the shared
song start (host time offset), so all players hear it. Handle the browser autoplay
rule (resume the audio context on the player's first key press in the lobby or game)
and show a small "Press any key for sound" hint if audio is still blocked. Add a test
that note times sit on the music's beat grid.

Read first: `AGENTS.md`, `docs/game-contract.md` (incl. "Local judgment"),
`docs/style-guide.md` ("Fun and game feel", "Sound"), the READMEs of tanks, thruster
and beat, `docs/props.md`.

## Files

Change: `games/tanks/**`, `games/thruster/**`, `games/beat/**`, prop files for mines or
teleporters if those live in `src/props/` (and their 2D/3D draw code), tests for these.
Other shared files only if needed; list them and say why.

## Requirements

1. Update all three READMEs.
2. `node --test tests/` passes; check-game passes for tanks, thruster and beat.
3. Test Beat as a client as well as host if possible.
4. Screenshots: tanks with colored shells and a recharging teleporter, thruster start
   screen and first seconds, beat during play. Report with a fun-and-feel paragraph
   per game.
