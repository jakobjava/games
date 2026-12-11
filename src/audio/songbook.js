// The Beat Battle songbook data: four original songs as chord
// progressions, drum/bass/chord/arp patterns and hand-written lead
// hooks. songs.js parses and expands these into timed timelines;
// music.js plays them. Melodies below are the catchiest part of the
// project: each chorus hook is written to be hummed after one pass.

export const SONGS = [
  {
    id: 'chip-bounce',
    title: 'Chip Bounce',
    style: 'Bouncy chiptune',
    bpm: 124,
    leadType: 'square',
    bassType: 'square',
    padType: 'triangle',
    leadFilter: 4200,
    swing: 0,
    bassTarget: 41,
    voiceTarget: 62,
    bassGateSteps: 2,
    progression: ['C', 'G', 'Am', 'F'],
    drums: {
      basic: {
        kick: 'x.......x.......', snare: '....x.......x...',
        hat: '..x...x...x...x.', clap: '................',
      },
      drive: {
        kick: 'x...x...x...x...', snare: '....x.......x...',
        hat: '..x...x...x...x.', clap: '....x.......x...', openHat: '..............x.',
      },
      sparkle: {
        kick: 'x.......x.......', snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.', clap: '................',
      },
    },
    bassPatterns: {
      bounce: '1.1.8.1.5.1.8.5.',
      drive: '1.1.8.1.5.1.81..',
      hold: '1.......5.......',
    },
    chordPatterns: {
      half: 'x.......x.......',
      stab: '..x...x...x...x.',
    },
    arpPatterns: {
      sparkle: '1.3.5.8.5.3.1.3.',
    },
    melodies: {
      verse: [
        'C5 - E5 - G5 - E5 -',
        'D5 - G5 - B5 - G5 -',
        'A5 - G5 E5 - F5 - E5 -',
        'F5 - A5 - G5 - F5 E5',
      ],
      verseB: [
        'E5 - G5 - C6 - B5 -',
        'B5 - D6 - C6 - B5 -',
        'C6 - A5 - B5 - C6 -',
        'A5 - G5 - F5 - - -',
      ],
      chorus: [
        'E5 - - G5 - C6 - -',
        'D6 - - B5 - G5 - -',
        'C6 - B5 A5 - G5 - E5',
        'A5 - G5 F5 - E5 - D5',
      ],
      chorusB: [
        'E5 - G5 - A5 - G5 -',
        'B5 - D6 - B5 - G5 -',
        'A5 - C6 - B5 - A5 -',
        'G5 - A5 - G5 - E5 - -',
      ],
      brk: [
        'E5 - - - G5 - - -',
        'D5 - - - . - - -',
        'C5 - - - E5 - - -',
        'F5 - - - . - - -',
      ],
    },
    sections: [
      { name: 'intro', bars: 4, drums: 'basic', bass: 'bounce', chords: 'half', leads: ['verse'], energy: 0.45 },
      { name: 'verse', bars: 8, drums: 'basic', bass: 'bounce', chords: 'half', leads: ['verse', 'verseB'], energy: 0.65 },
      { name: 'chorus', bars: 8, drums: 'drive', bass: 'drive', chords: 'stab', arp: 'sparkle', leads: ['chorus', 'chorusB'], energy: 1 },
      { name: 'verse', bars: 8, drums: 'sparkle', bass: 'bounce', chords: 'half', leads: ['verseB', 'verse'], energy: 0.7 },
      { name: 'chorus', bars: 8, drums: 'drive', bass: 'drive', chords: 'stab', arp: 'sparkle', leads: ['chorusB', 'chorus'], energy: 1 },
      { name: 'break', bars: 4, drums: 'basic', bass: 'hold', chords: 'half', leads: ['brk'], energy: 0.35 },
      { name: 'chorus', bars: 8, drums: 'drive', bass: 'drive', chords: 'stab', arp: 'sparkle', leads: ['chorus', 'chorusB'], energy: 1 },
      { name: 'outro', bars: 4, drums: 'basic', bass: 'hold', chords: 'half', leads: ['verse'], energy: 0.4 },
    ],
  },
  {
    id: 'corner-funk',
    title: 'Corner Store Funk',
    style: 'Funky groove',
    bpm: 105,
    leadType: 'triangle',
    bassType: 'sawtooth',
    padType: 'triangle',
    leadFilter: 2600,
    swing: 0.12,
    bassTarget: 40,
    voiceTarget: 62,
    bassGateSteps: 2,
    progression: ['Em', 'G', 'Am', 'B7'],
    drums: {
      groove: {
        kick: 'x.....x.x.......', snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...',
      },
      light: {
        kick: 'x.......x.......', snare: '....x.......x...',
        hat: '..x...x...x...x.', clap: '................',
      },
      full: {
        kick: 'x.....x.x...x...', snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...', openHat: '..............x.',
      },
    },
    bassPatterns: {
      slap: '1..8..1.5..8..3.',
      chill: '1...1...8...5...',
      hold: '1.......5.......',
    },
    chordPatterns: {
      stab: '..x...x...x...x.',
      half: 'x.......x.......',
    },
    arpPatterns: {
      tick: '1.5.8.5.1.5.8.5.',
    },
    melodies: {
      verse: [
        '. . E5 - G5 . A5 .',
        '. . D5 . B4 . . .',
        '. . E5 . C5 . . .',
        '. . F#5 . B5 . - -',
      ],
      verseB: [
        '. . B4 . E5 . G5 .',
        '. . B5 . A5 . G5 .',
        '. . C6 . A5 . B5 .',
        '. . A5 G5 E5 - - .',
      ],
      chorus: [
        'E5 . G5 . B5 . A5 G5',
        'B5 . D6 . B5 . A5 .',
        'A5 . C6 . A5 . B5 .',
        'B5 . A5 G5 E5 . . .',
      ],
      chorusB: [
        'E5 . G5 . B5 . D6 .',
        'D6 . B5 . G5 . B4 .',
        'C6 . B5 . A5 . G5 .',
        'F#5 . G5 A5 B5 - - -',
      ],
      brk: [
        'E5 - - - . - - -',
        'D5 - - - . - - -',
        'C5 - - - . - - -',
        'B4 - - - . - - -',
      ],
    },
    sections: [
      { name: 'intro', bars: 4, drums: 'groove', bass: 'chill', chords: 'stab', leads: ['verse'], energy: 0.5 },
      { name: 'verse', bars: 8, drums: 'groove', bass: 'slap', chords: 'stab', leads: ['verse', 'verseB'], energy: 0.75 },
      { name: 'chorus', bars: 8, drums: 'full', bass: 'slap', chords: 'stab', arp: 'tick', leads: ['chorus', 'chorusB'], energy: 1 },
      { name: 'verse', bars: 8, drums: 'groove', bass: 'slap', chords: 'stab', leads: ['verseB', 'verse'], energy: 0.8 },
      { name: 'chorus', bars: 8, drums: 'full', bass: 'slap', chords: 'stab', arp: 'tick', leads: ['chorusB', 'chorus'], energy: 1 },
      { name: 'break', bars: 4, drums: 'light', bass: 'chill', chords: 'half', leads: ['brk'], energy: 0.4 },
      { name: 'chorus', bars: 8, drums: 'full', bass: 'slap', chords: 'stab', arp: 'tick', leads: ['chorus', 'chorusB'], energy: 1 },
    ],
  },
  {
    id: 'rush-hour',
    title: 'Rush Hour',
    style: 'Fast drum and bass',
    bpm: 174,
    leadType: 'square',
    bassType: 'sawtooth',
    padType: 'triangle',
    leadFilter: 3400,
    swing: 0,
    bassTarget: 38,
    voiceTarget: 62,
    bassGateSteps: 8,
    progression: ['Am', 'F', 'C', 'G'],
    drums: {
      intro: {
        kick: 'x...............', snare: '................',
        hat: '..x...x...x...x.', clap: '................',
      },
      verse: {
        kick: 'x.........x.....', snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.', clap: '................',
      },
      full: {
        kick: 'x.........x.....', snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...', openHat: '..............x.',
      },
      soft: {
        kick: 'x.......x.......', snare: '....x.......x...',
        hat: '..x...x...x...x.', clap: '................',
      },
    },
    bassPatterns: {
      reese: '1.......1.......',
      drive: '1...1...8...5...',
      sub: '1...............',
    },
    chordPatterns: {
      pad: 'x.......x.......',
      stab: 'x...x...x...x...',
    },
    arpPatterns: {
      rush: '1358135813581358',
    },
    melodies: {
      verse: [
        'A4 - - C5 - - E5 -',
        'F5 - - A5 - - G5 -',
        'E5 - - G5 - - C6 -',
        'D5 - - G5 - - B5 -',
      ],
      verseB: [
        'C5 - E5 - A5 - G5 -',
        'A5 - G5 F5 - E5 - -',
        'G5 - E5 - D5 - E5 -',
        'B5 - G5 - D5 - - -',
      ],
      chorus: [
        'E5 - A5 - C6 - B5 A5',
        'A5 - F5 - C6 - A5 -',
        'G5 - E5 - C6 - D6 E6',
        'D6 - B5 - G5 - B5 -',
      ],
      chorusB: [
        'A5 - C6 - E6 - - -',
        'F6 - - E6 - D6 - -',
        'C6 - E6 - G6 - E6 -',
        'D6 - B5 - G5 - - -',
      ],
      brk: [
        'E5 - - - . - - -',
        'F5 - - - . - - -',
        'D5 - - - . - - -',
        'B4 - - - . - - -',
      ],
    },
    sections: [
      { name: 'intro', bars: 8, drums: 'intro', bass: 'sub', chords: 'pad', energy: 0.3 },
      { name: 'verse', bars: 16, drums: 'verse', bass: 'drive', chords: 'pad', leads: ['verse', 'verseB', 'verse', 'verseB'], energy: 0.6 },
      { name: 'chorus', bars: 16, drums: 'full', bass: 'reese', chords: 'stab', arp: 'rush', leads: ['chorus', 'chorusB', 'chorus', 'chorusB'], energy: 1 },
      { name: 'break', bars: 8, drums: 'soft', bass: 'sub', chords: 'pad', leads: ['brk', 'brk'], energy: 0.35 },
      { name: 'chorus', bars: 16, drums: 'full', bass: 'reese', chords: 'stab', arp: 'rush', leads: ['chorus', 'chorusB', 'chorusB', 'chorus'], energy: 1 },
      { name: 'outro', bars: 8, drums: 'intro', bass: 'sub', chords: 'pad', leads: ['verse', 'verse'], energy: 0.3 },
    ],
  },
  {
    id: 'sunday-rain',
    title: 'Sunday Rain',
    style: 'Laid-back lo-fi',
    bpm: 88,
    leadType: 'triangle',
    bassType: 'sine',
    padType: 'triangle',
    leadFilter: 1800,
    swing: 0.3,
    bassTarget: 36,
    voiceTarget: 60,
    bassGateSteps: 4,
    progression: ['Dm9', 'Bbmaj7', 'F', 'C9'],
    drums: {
      dusty: {
        kick: 'x......x..x.....', snare: '....x.......x...',
        hat: 'x.x.x.x.x.x.x.x.', clap: '................',
      },
      soft: {
        kick: 'x.......x.......', snare: '....x.......x...',
        hat: '..x...x...x...x.', clap: '................',
      },
    },
    bassPatterns: {
      round: '1.......5.......',
      fifth: '1...5...1...5...',
    },
    chordPatterns: {
      warm: 'x...x...x...x...',
      half: 'x.......x.......',
    },
    arpPatterns: {},
    melodies: {
      verse: [
        'D5 - F5 - A5 - F5 -',
        'Bb4 - D5 - F5 - D5 -',
        'A4 - C5 - F5 - E5 -',
        'G5 - E5 - C5 - D5 -',
      ],
      verseB: [
        'F5 - A5 - G5 - F5 -',
        'D5 - F5 - G5 - F5 -',
        'E5 - F5 - A5 - G5 -',
        'E5 - D5 - C5 - - -',
      ],
      chorus: [
        'D5 - - F5 - A5 - G5',
        'F5 - - D5 - Bb4 - C5',
        'F5 - - A5 - C6 - A5',
        'G5 - E5 - A5 - G5 -',
      ],
      chorusB: [
        'A5 - - G5 - F5 - -',
        'G5 - - F5 - D5 - -',
        'E5 - - F5 - A5 - -',
        'G5 - - E5 - D5 - - -',
      ],
    },
    sections: [
      { name: 'intro', bars: 4, drums: 'soft', bass: 'round', chords: 'warm', leads: ['verse'], energy: 0.35 },
      { name: 'verse', bars: 8, drums: 'soft', bass: 'round', chords: 'warm', leads: ['verse', 'verseB'], energy: 0.55 },
      { name: 'chorus', bars: 8, drums: 'dusty', bass: 'fifth', chords: 'warm', leads: ['chorus', 'chorusB'], energy: 0.85 },
      { name: 'verse', bars: 8, drums: 'soft', bass: 'round', chords: 'warm', leads: ['verseB', 'verse'], energy: 0.6 },
      { name: 'chorus', bars: 8, drums: 'dusty', bass: 'fifth', chords: 'warm', leads: ['chorusB', 'chorus'], energy: 0.85 },
      { name: 'outro', bars: 2, drums: 'soft', bass: 'round', chords: 'half', leads: ['verse'], energy: 0.3 },
    ],
  },
];
