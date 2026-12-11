// Games are loaded lazily. Lobby metadata lives here so the lobby never has
// to load every game just to show its cards. tests/lobby.test.mjs checks that
// it matches each game module.
// Entry format: { id, title, tagline, modes, players, teams, roundSeconds, kind, dimension, settings, load }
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
          }
        ]
      }
    ],
    load: () => import('./blaster/game.js'),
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
    roundSeconds: 150,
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
            value: 'meadow-loop',
            label: 'Meadow Loop'
          },
          {
            value: 'dune-run',
            label: 'Dune Run'
          },
          {
            value: 'ice-rink',
            label: 'Ice Rink'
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
  },
];
