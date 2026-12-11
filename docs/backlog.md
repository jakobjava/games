# Polish backlog

Things noticed in reviews, to fix in a polish pass.

- Home screen is clean but plain for "colorful and fun": add life (for example
  avatars idling or bouncing in the background).
- Avatar at alpha < 1: overlapping parts show through. Draw to an offscreen layer
  first, then composite with alpha.
- Brawl: name tags overlap when players bunch up (offset or fade overlapping tags).
- Golf: holes feel big and empty (meadow-1 at least); review hole layouts for more
  interesting play at this scale. The strokes panel overlaps the course's top-left
  corner.
- Version mismatch: browsers cache modules (GitHub Pages max-age 600), so players
  can run different versions after an update. Add a build version to the lobby
  profile and show "Please reload the page" on a mismatch (needed before online
  play is shared with friends).
- Online Olympiad: if the host leaves mid-run, the run is aborted. A new host
  should continue from the shared Olympiad state (as `olympiad.md` describes).
- Deploy step: bump `src/version.js` on every push that changes game code, so the
  lobby's version check catches stale caches.
- Golf holes (after 019b): better than before, but rooms are still wide and some
  features (bumpers) can be avoided in open space. Wait for the next playtest before
  another redesign.

## Finales for every game

After task 044, each game gets its own finale (contract "Ending: settle and finale")
in its next task: golf (the last putts roll in, then strokes count up), brawl (the last
knockout in slow motion), fuse (the final explosion and the survivor), tanks (the last
tank's victory lap), racing (the photo finish), blaster (the final kill cam and the
scoreboard reveal), marble (the finish line replay). Tower is done in 045.
