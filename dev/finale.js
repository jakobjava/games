import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { palette } from '../src/gfx/palette.js';
import {
  drawConfetti,
  drawCountUp,
  drawFinaleAvatar,
  drawFinaleBanner,
  drawGenericFinale,
  drawRankBadge,
  drawSpotlight,
  drawWinnerBanner,
} from '../src/gfx/finale.js';
import { sfx } from '../src/audio/sfx.js';

// Preview timeline (16 s loop):
//   0.0-4.5   the generic finale with 8 bots (banner, reveal, winner)
//   4.5-16.0  every kit element on its own
// Add ?t=<seconds> to start at a moment and &hold=1 to freeze there
// (for screenshots), e.g. finale.html?t=3.2&hold=1. Click cycles the
// finale sounds; keys 1 and 2 jump to the two halves of the loop.
const LOOP_SECONDS = 16;
const GENERIC_END = 4.5;
const SOUND_CYCLE = ['drumroll', 'revealHit', 'win', 'tick'];

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);

const players = [
  { id: 'p1', name: 'Maya', slot: 0, team: null, isBot: true, difficulty: 'normal' },
  { id: 'p2', name: 'Leo', slot: 1, team: null, isBot: true, difficulty: 'normal' },
  { id: 'p3', name: 'Priya', slot: 2, team: null, isBot: true, difficulty: 'normal' },
  { id: 'p4', name: 'Sam', slot: 3, team: null, isBot: true, difficulty: 'normal' },
  { id: 'p5', name: 'Ana', slot: 4, team: null, isBot: true, difficulty: 'normal' },
  { id: 'p6', name: 'Tom', slot: 5, team: null, isBot: true, difficulty: 'normal' },
  { id: 'p7', name: 'Uma', slot: 6, team: null, isBot: true, difficulty: 'normal' },
  { id: 'p8', name: 'Kit', slot: 7, team: null, isBot: true, difficulty: 'normal' },
];
// A fixed finishing order (best first) so the reveal is the same every visit.
const results = {
  ranking: [['p3'], ['p6'], ['p1'], ['p8'], ['p2'], ['p4'], ['p7'], ['p5']],
  highlights: ['Priya held the tower together at the end.'],
};

// Each bot's finishing place, for its reaction in the backdrop row.
const placeById = new Map();
{
  let place = 1;
  for (const group of results.ranking) {
    for (const id of group) placeById.set(id, place);
    place += group.length;
  }
}

const params = new URLSearchParams(window.location.search);
const startAt = Math.min(LOOP_SECONDS, Math.max(0, Number.parseFloat(params.get('t') || '0') || 0));
const frozen = params.has('hold');
let elapsed = startAt;
let lastTimestamp = null;
let soundIndex = 0;

/**
 * Draw the arena backdrop behind the generic finale: the eight bots in
 * a row at the bottom, reacting to their result (the winner happy and
 * bouncing, the podium places determined, the rest sad).
 * @param {number} time - The loop time in seconds, for idle bounces.
 * @returns {void}
 */
function drawBackdrop(time) {
  renderer.shape.rect(0, 900, 1920, 180, {
    fill: palette.surface, outline: null, width: 0,
  });
  players.forEach((player, index) => {
    const x = 240 + index * 206;
    drawFinaleAvatar(renderer, {
      player, place: placeById.get(player.id) ?? 4, x, y: 1002, scale: 1.25, time,
    });
  });
}

/**
 * Draw every kit element once, labelled, on the second half of the loop.
 * @param {number} e - Seconds since the elements segment started.
 * @returns {void}
 */
function drawElements(e) {
  // Spotlights first: the lane dims everything behind it, so the other
  // elements must draw after it to stay readable in this preview.
  drawSpotlight(renderer, { x: 300, y: 470, radius: 155, elapsed: e });
  drawSpotlight(renderer, { laneX: 700, laneWidth: 300, elapsed: e });
  drawFinaleAvatar(renderer, { player: players[0], place: 1, x: 300, y: 560, scale: 1.5, time: e });
  drawFinaleAvatar(renderer, { player: players[1], place: 2, x: 700, y: 560, scale: 1.5, time: e });

  // Banner variants across the top.
  drawFinaleBanner(renderer, { variant: 'time', x: 330, y: 150, elapsed: e, duration: 999, size: 80 });
  drawFinaleBanner(renderer, { variant: 'finish', x: 960, y: 150, elapsed: e, duration: 999, size: 80 });
  drawFinaleBanner(renderer, { variant: 'knockout', x: 1590, y: 150, elapsed: e, duration: 999, size: 80 });

  // Rank badges dropping in one after another.
  for (let place = 1; place <= 4; place += 1) {
    drawRankBadge(renderer, {
      place, x: 1020 + (place - 1) * 155, y: 420, elapsed: e, delay: (place - 1) * 0.45,
    });
  }

  // The number count-up (loops its count every four seconds).
  drawCountUp(renderer, {
    from: 0, to: 250, x: 1720, y: 480, elapsed: e % 4, duration: 3, label: 'Points',
  });

  // The winner banner, and periodic confetti over the whole screen.
  drawWinnerBanner(renderer, {
    player: players[2], name: players[2].name, x: 700, y: 850, elapsed: e,
  });
  if (e > 1.5) {
    drawConfetti(renderer, { elapsed: (e - 1.5) % 4, seed: 5 });
  }

  // Avatar reactions for the first four places.
  for (let place = 1; place <= 4; place += 1) {
    drawFinaleAvatar(renderer, {
      player: players[place - 1], place,
      x: 1300 + (place - 1) * 170, y: 920, scale: 1.2, time: e,
    });
  }

  // Labels last, so nothing covers them.
  const label = (text, x, y) => renderer.text(text, x, y, {
    size: 24, weight: 700, align: 'center', baseline: 'top', color: palette.textMuted,
  });
  label('Spotlight', 300, 640);
  label('Lane spotlight', 700, 640);
  label('Rank badges', 1252, 640);
  label('Count-up', 1720, 640);
  label('Winner banner', 700, 960);
  label('Reactions: happy, determined, determined, sad', 1555, 960);
}

/**
 * Draw one frame of the preview loop.
 * @param {number} time - Seconds into the 16 s loop.
 * @returns {void}
 */
function drawFrame(time) {
  renderer.begin();
  renderer.screenSpace(() => {
    renderer.shape.rect(0, 0, 1920, 1080, {
      fill: palette.night, outline: null, width: 0,
    });
    renderer.text('Finale kit preview', 48, 36, {
      font: 'display', size: 52, weight: 700, baseline: 'top', color: palette.text,
    });
    const generic = time < GENERIC_END;
    renderer.text(generic ? 'Generic finale (8 bots)' : 'Kit elements', 1872, 52, {
      size: 26, weight: 800, align: 'right', baseline: 'top', color: palette.accent,
    });
    if (generic) {
      drawBackdrop(time);
      drawGenericFinale(renderer, {
        results, participants: players, mode: 'ffa', elapsed: time,
      });
    } else {
      drawElements(time - GENERIC_END);
    }
    renderer.shape.roundRect(390, 1024, 1140, 44, 22, {
      fill: palette.surface, outline: null, width: 0, alpha: 0.9,
    });
    renderer.text('1 generic finale · 2 kit elements · Click: play a finale sound', 960, 1046, {
      size: 23, weight: 700, align: 'center', baseline: 'middle', color: palette.text,
    });
  });
  renderer.end();
}

/**
 * Run the animation loop (or hold one frame when ?hold=1 is present).
 * @param {number} timestamp - The requestAnimationFrame timestamp in milliseconds.
 * @returns {void}
 */
function animate(timestamp) {
  const now = timestamp / 1000;
  const dt = lastTimestamp === null ? 0 : Math.min(0.05, now - lastTimestamp);
  lastTimestamp = now;
  if (!frozen) {
    elapsed = (elapsed + dt) % LOOP_SECONDS;
  }
  drawFrame(elapsed);
  requestAnimationFrame(animate);
}

window.addEventListener('pointerdown', () => {
  sfx.play(SOUND_CYCLE[soundIndex % SOUND_CYCLE.length]);
  soundIndex += 1;
});

window.addEventListener('keydown', (event) => {
  if (event.key === '1') {
    elapsed = 0;
  } else if (event.key === '2') {
    elapsed = GENERIC_END;
  }
});

loadFonts().then(() => {
  drawFrame(elapsed);
  lastTimestamp = null;
  requestAnimationFrame(animate);
});
