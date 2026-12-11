// Games are loaded lazily. Lobby metadata lives here so the lobby never has
// to load every game just to show its cards.
// Entry format: { id, title, tagline, modes, players, roundSeconds, settings, load }
export const games = [
  // Dev entry (temporary, not a real game): the dummy game from the test
  // pipeline, shown so the lobby has something to display.
  {
    id: 'dummy',
    title: 'Dummy',
    tagline: 'Walk into coins to score points.',
    modes: ['ffa', 'teams'],
    players: { min: 1, max: 8 },
    teams: { min: 2, max: 4 },
    roundSeconds: 20,
    settings: [],
    load: () => import('./dummy/game.js'),
  },
];
