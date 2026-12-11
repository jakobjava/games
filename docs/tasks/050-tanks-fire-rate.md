# 050: Ricochet Tanks: a real reload

## Playtest feedback

"You can fire way too rapidly in the tank game, making the games with bots super
short because they just spam; there needs to be quite a cooldown."

Read first: `AGENTS.md`, `docs/games/tanks.md` (controls updated), `docs/style-guide.md`
("Fun and game feel"), all of `games/tanks/`.

## Files

Change: `games/tanks/**`, `tests/tanks*.test.mjs`.

## Requirements

1. Fire rate: a reload of about 1.0 s between shots (tune 0.8 to 1.2 s), and at most
   2 of your own shells alive at once. The triple-shot power-up fires its three shells
   in one reload and stays special. Mines keep their own limit.
2. Make the reload readable and satisfying: the turret recoils, the barrel shows a
   small reload ring or glow that fills, a soft "ready" click when loaded (your own
   only, per the Sound rules); the HUD fire bar matches.
3. Bots must play well with the reload: they only fire when a shot (direct or banked)
   has a real chance or to force a dodge, never spam, and they use the reload time to
   reposition and dodge. Difficulty sets shot quality and patience.
4. Rounds with 8 bots should last about 30 to 70 s on average (measure across all
   arenas, 10 seeds each) instead of ending in a spam burst; report before and after.
   Sudden death and the shrinking arena still end long rounds.

## Checks

1. `node --test tests/` passes; tanks passes `check-game.mjs`.
2. The color, `Math.random` and `console.log` greps print nothing.
3. A screenshot showing the reload indicator. Delete profiles. Report against the
   "Fun and game feel" checklist.
