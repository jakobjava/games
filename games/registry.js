// Games are loaded lazily, so only their id and loader live here.
// Entry format: { id: 'golf', load: () => import('./golf/game.js') }
export const games = [
  { id: 'golf', load: () => import('./golf/game.js') },
  { id: 'brawl', load: () => import('./brawl/game.js') },
];
