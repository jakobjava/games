# Bottomless

You are a hole in a toy town. Move under things and they fall in; every bite
makes you grow, and a bigger hole eats bigger things: first cones and flowers,
then trees, cars and houses, in the end the clock tower. Bigger holes also
swallow smaller ones.

## Goal

Have the most points after 120 seconds. In teams, the points of the members are
added up. Equal points share a place.

## Controls

| Input | Action |
|---|---|
| WASD | Move |
| Hold left mouse | Steer toward the pointer (analog) |
| Shift or Space | Lunge: a short burst, 4 s cooldown. To catch, or to get away |

## Rules

- **Sizes 1 to 10.** Points raise the size, the size sets the radius and the menu
  (`rules.js`, `MENU`). The bar at the bottom shows the way to the next size and what
  it unlocks. An item falls once its centre hangs over the edge.
- **Combo**: bites within 1.7 s of each other count more and more, up to x2. Planning a
  route without gaps is the main skill.
- **Swallowing**: a hole at least one size larger swallows a smaller one. The number
  over a rival is red when it can eat you and green when you can eat it. The victim
  loses 25% of its points, is out for 2.6 s and returns far away with a 2.5 s shield.
  The winner gets those points plus a bonus for the victim's best size. Teammates are
  safe from each other.
- **Barrels** (the explosive barrel of the props library) give indigestion: 8% of the
  points are gone and the hole is slow for 2 s.
- **Golden duck**: lands at 25, 58 and 92 s, far from the leader, marked on the map. Any
  size can eat it. It is worth 15% of the leader's points, so it helps those behind.
- **Last 20 seconds**: everything counts double.
- Small things (up to size 4) grow back after 24 s when no hole is near.

## Town

`town.js` builds the town from a seed: 3x3 to 6x6 blocks for 2 to 8 players. The clock
tower plaza is in the middle; parks, suburbs, downtown, farms, markets, building sites
and fairs surround it (`blocks.js`), with traffic on the roads and a beach around it.
Host and clients build the same town from the seed. Snapshots carry only which items are
eaten, six flags per character. Traffic is a pure function of time.

## Rendering

- `render/cut.js`: ground pixels inside a hole are not drawn, so holes are real. Tall
  buildings that the local hole cannot eat turn see-through when they cover it.
- `render/items.js`: one instanced mesh per model and variant. Clients work out who ate
  what from the eaten flags and play the lean, tip and fall themselves.
- `render/holes.js`: the shaft, the rim and the bean peeking over the far edge.
- `render/finale.js`: the weigh-in. All jars fill with what their owner ate, at the same
  speed; each stops at its points, so the places come in from last to first.

The models are the scenery family of the props library (`docs/props.md`).

## Bots

Bots see about half a screen around them. They walk to the food with the most points per
second, run from bigger holes, and hunt smaller ones.

| | Easy | Normal | Hard |
|---|---|---|---|
| Thinks every | 0.62 s | 0.36 s | 0.18 s |
| Misjudges food by | up to 60% | up to 25% | up to 6% |
| Hunts | never | sometimes | whenever it pays |
| Lunges | never | half the time | always when useful |
| Avoids barrels | no | yes | yes |
