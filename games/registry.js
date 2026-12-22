// Games are loaded lazily. Lobby metadata lives here so the lobby never has
// to load every game just to show its cards. tests/lobby.test.mjs checks that
// it matches each game module.
// Entry format: { id, title, tagline, modes, players, teams, roundSeconds, kind, dimension, settings, hidden?, load, thumb }
export const games = [
  {
    id: 'golf',
    title: 'Chaos Golf',
    tagline: 'Everyone putts at once, so every ball is in the way.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 1,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 150,
    kind: 'simple',
    dimension: '2d',
    ownTimer: true,
    settings: [
      {
        key: 'course',
        label: 'Course',
        default: 'random',
        options: [
          {
            value: 'meadow',
            label: 'Meadow'
          },
          {
            value: 'desert',
            label: 'Desert'
          },
          {
            value: 'glacier',
            label: 'Glacier'
          },
          {
            value: 'random',
            label: 'Random'
          }
        ]
      },
      {
        key: 'holes',
        label: 'Holes',
        default: 3,
        options: [
          {
            value: 3,
            label: '3 holes'
          },
          {
            value: 6,
            label: '6 holes'
          },
          {
            value: 9,
            label: '9 holes'
          }
        ]
      }
    ],
    load: () => import('./golf/game.js'),
    thumb: () => import('./golf/thumb.js'),
  },
  {
    id: 'brawl',
    title: 'Brawl Ring',
    tagline: 'Punch your friends off a shrinking platform.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 2,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 90,
    kind: 'skill',
    dimension: '2d',
    ownTimer: true,
    settings: [],
    load: () => import('./brawl/game.js'),
    thumb: () => import('./brawl/thumb.js'),
  },
  {
    id: 'blaster',
    title: 'Blaster Arena',
    tagline: 'Pop your rivals in fast first-person blaster fights.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 2,
      max: 8
    },
    teams: {
      min: 2,
      max: 2
    },
    roundSeconds: 360,
    kind: 'skill',
    dimension: '3d',
    ownTimer: true,
    settings: [
      {
        key: 'map',
        label: 'Map',
        default: 'random',
        options: [
          {
            value: 'random',
            label: 'Random'
          },
          {
            value: 'rooftops',
            label: 'Rooftops'
          },
          {
            value: 'toy-factory',
            label: 'Toy Factory'
          },
          {
            value: 'frost-yard',
            label: 'Frost Yard'
          },
          {
            value: 'pocket-yard',
            label: 'Pocket Yard (2-4 players)'
          }
        ]
      }
    ],
    load: () => import('./blaster/game.js'),
    thumb: () => import('./blaster/thumb.js'),
  },
  {
    id: 'racing',
    title: 'Drift Derby',
    tagline: 'Drift the corners, grab the boost, beat your friends to the line.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 1,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 200,
    kind: 'skill',
    dimension: '2d',
    ownTimer: true,
    settings: [
      {
        key: 'track',
        label: 'Track',
        default: 'random',
        options: [
          {
            value: 'random',
            label: 'Random'
          },
          {
            value: 'backyard-rally',
            label: 'Backyard Rally'
          },
          {
            value: 'construction-site',
            label: 'Construction Site'
          },
          {
            value: 'neon-city',
            label: 'Neon City'
          },
          {
            value: 'glacier-pass',
            label: 'Glacier Pass'
          },
          {
            value: 'lava-foundry',
            label: 'Lava Foundry'
          },
          {
            value: 'pinball-park',
            label: 'Pinball Park'
          }
        ]
      },
      {
        key: 'laps',
        label: 'Laps',
        default: 3,
        options: [
          {
            value: 2,
            label: '2 laps'
          },
          {
            value: 3,
            label: '3 laps'
          },
          {
            value: 5,
            label: '5 laps'
          }
        ]
      }
    ],
    load: () => import('./racing/game.js'),
    thumb: () => import('./racing/thumb.js'),
  },
  {
    id: 'tower',
    title: 'Junk Tower',
    tagline: 'Drop junk from cranes and build the tallest tower.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 1,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 60,
    kind: 'simple',
    dimension: '2d',
    settings: [
      {
        key: 'roundLength',
        label: 'Round length',
        default: 60,
        options: [
          {
            value: 45,
            label: '45 seconds'
          },
          {
            value: 60,
            label: '60 seconds'
          },
          {
            value: 90,
            label: '90 seconds'
          }
        ]
      }
    ],
    load: () => import('./tower/game.js'),
    thumb: () => import('./tower/thumb.js'),
  },
  {
    id: 'fuse',
    title: 'Hot Fuse',
    tagline: 'Pass the bomb before the fuse runs out.',
    modes: [
      'ffa'
    ],
    players: {
      min: 2,
      max: 8
    },
    roundSeconds: 120,
    kind: 'simple',
    dimension: '2d',
    settings: [],
    load: () => import('./fuse/game.js'),
    thumb: () => import('./fuse/thumb.js'),
  },
  {
    id: 'tanks',
    title: 'Ricochet Tanks',
    tagline: 'Bounce shells around corners. Your own shells can\'t hurt you.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 2,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 180,
    kind: 'skill',
    dimension: '2d',
    ownTimer: true,
    settings: [],
    load: () => import('./tanks/game.js'),
    thumb: () => import('./tanks/thumb.js'),
  },
  {
    id: 'bottomless',
    title: 'Bottomless',
    tagline: 'You are a hole. Eat the town, grow, then eat your friends.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 2,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 130,
    kind: 'simple',
    dimension: '3d',
    settings: [],
    thumb: () => import('./bottomless/thumb.js'),
    load: () => import('./bottomless/game.js'),
  },
  {
    id: 'marble',
    title: 'Marble Run',
    tagline: 'Roll, bump and leap down a sky obstacle course.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 1,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 150,
    kind: 'skill',
    dimension: '3d',
    settings: [
      {
        key: 'course',
        label: 'Course',
        default: 'random',
        options: [
          {
            value: 'random',
            label: 'Random'
          },
          {
            value: 'candy-cliffs',
            label: 'Candy Cliffs'
          },
          {
            value: 'clockwork-tower',
            label: 'Clockwork Tower'
          },
          {
            value: 'sky-rails',
            label: 'Sky Rails'
          },
          {
            value: 'pinball-plunge',
            label: 'Pinball Plunge'
          }
        ]
      }
    ],
    thumb: () => import('./marble/thumb.js'),
    load: () => import('./marble/game.js'),
  },
  {
    id: 'thruster',
    title: 'Thruster Rush',
    tagline: 'Tap to thrust up. Stay right of the red edge.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 1,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 150,
    kind: 'simple',
    dimension: '2d',
    ownTimer: true,
    settings: [],
    load: () => import('./thruster/game.js'),
    thumb: () => import('./thruster/thumb.js'),
  },
  {
    id: 'football',
    title: 'Bean Football',
    tagline: 'Dribble, pass and bend shots into the corner.',
    modes: [
      'teams'
    ],
    players: {
      min: 4,
      max: 8
    },
    teams: {
      min: 2,
      max: 2
    },
    roundSeconds: 180,
    kind: 'skill',
    dimension: '2d',
    ownTimer: true,
    settings: [
      {
        key: 'pitch',
        label: 'Pitch',
        default: 'random',
        options: [
          {
            value: 'random',
            label: 'Random'
          },
          {
            value: 'classic',
            label: 'Classic'
          },
          {
            value: 'bumper',
            label: 'Bumper Park'
          },
          {
            value: 'ice',
            label: 'Ice Rink'
          }
        ]
      }
    ],
    load: () => import('./football/game.js'),
    thumb: () => import('./football/thumb.js'),
  },
  {
    id: 'beat',
    title: 'Beat Battle',
    tagline: 'Hit the notes on the beat. Most accurate wins.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 1,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 110,
    kind: 'skill',
    dimension: '2d',
    ownTimer: true,
    settings: [
      {
        key: 'song',
        label: 'Song',
        default: 'random',
        options: [
          {
            value: 'random',
            label: 'Random song'
          },
          {
            value: 'chip-bounce',
            label: 'Chip Bounce (124 BPM)'
          },
          {
            value: 'corner-funk',
            label: 'Corner Store Funk (105 BPM)'
          },
          {
            value: 'rush-hour',
            label: 'Rush Hour (174 BPM)'
          },
          {
            value: 'sunday-rain',
            label: 'Sunday Rain (88 BPM)'
          }
        ]
      },
      {
        key: 'difficulty',
        label: 'Chart',
        default: 'normal',
        options: [
          {
            value: 'easy',
            label: 'Easy chart'
          },
          {
            value: 'normal',
            label: 'Normal chart'
          },
          {
            value: 'hard',
            label: 'Hard chart'
          }
        ]
      }
    ],
    load: () => import('./beat/game.js'),
    thumb: () => import('./beat/thumb.js'),
  },
  {
    id: 'hook',
    title: 'Hook Rush',
    tagline: 'Swing the ropes, fly the gaps, beat everyone to the line.',
    modes: [
      'ffa',
      'teams'
    ],
    players: {
      min: 1,
      max: 8
    },
    teams: {
      min: 2,
      max: 4
    },
    roundSeconds: 150,
    kind: 'skill',
    dimension: '2d',
    ownTimer: true,
    settings: [
      {
        key: 'course',
        label: 'Course',
        default: 'random',
        options: [
          {
            value: 'random',
            label: 'Random'
          },
          {
            value: 'jungle',
            label: 'Jungle Vines'
          },
          {
            value: 'clocktower',
            label: 'Clocktower'
          },
          {
            value: 'neon',
            label: 'Neon Skyline'
          }
        ]
      }
    ],
    load: () => import('./hook/game.js'),
    thumb: () => import('./hook/thumb.js'),
  },
];

/**
 * The games to list or draw from: entries with `hidden: true` only
 * appear when dev mode is on. Dev pages and checks use the full
 * registry instead, so hidden games stay loadable there.
 * @param {Array<object>} registry - Registry entries.
 * @param {object|boolean} [options] - `{ dev: true }` (or true) to include hidden games.
 * @returns {Array<object>} The visible entries, in registry order.
 */
export function visibleGames(registry, options = {}) {
  const dev = options === true || Boolean(options && options.dev);
  return (Array.isArray(registry) ? registry : [])
    .filter((entry) => entry && (dev || !entry.hidden));
}

/**
 * Whether a URL search and/or hash carries `dev=1` (for example
 * `?dev=1` or `#room-code&dev=1`).
 * @param {string} [search] - The URL search string, with or without '?'.
 * @param {string} [hash] - The URL hash, with or without '#'.
 * @returns {boolean} True when dev mode is requested.
 */
export function hasDevFlag(search = '', hash = '') {
  const text = `${search || ''}&${hash || ''}`.replace(/[?#]/g, '&');
  return new URLSearchParams(text).get('dev') === '1';
}
