// The Beat Battle stage: beat-synced backdrop, side platforms and
// the dancing avatars. Dancers bounce on the song's beat (never a
// faster flash: the pulse is a smooth once-per-beat swell, and at
// the fastest song that is still under three swells a second), sway
// with a tilt, and dance bigger the better their player is doing:
// combo and recent grades feed a 0-to-1 energy that sets hop height,
// sway and squash. A fresh miss slumps the dance for a beat.

import { palette } from '../../src/gfx/palette.js';

const GRADE_MINI_COLORS = {
  perfect: palette.accent,
  great: palette.success,
  good: palette.water,
  hold: palette.success,
  miss: palette.danger,
};

/**
 * A deterministic pseudo-random unit value for backdrop decoration.
 * @param {number} index - Decoration index.
 * @param {number} salt - Per-field salt.
 * @returns {number} Value in [0, 1).
 */
function hashUnit(index, salt) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * How strongly the beat pulses right now: 1 on the beat, decaying
 * smoothly to 0 by the next beat (one swell per beat, always).
 * @param {number} elapsed - Song-clock seconds.
 * @param {number} bpm - Song tempo.
 * @returns {number} Pulse 0 to 1.
 */
export function beatPulse(elapsed, bpm) {
  const beatSec = 60 / Math.max(30, bpm || 120);
  const fraction = (elapsed / beatSec) % 1;
  const positive = fraction < 0 ? fraction + 1 : fraction;
  return 0.5 + 0.5 * Math.cos(positive * Math.PI * 2);
}

/**
 * How well a player is playing right now, as dance energy 0 to 1:
 * combos build it, a fresh miss knocks it flat for a moment.
 * @param {object} entry - The player's view entry.
 * @param {number} elapsed - Song-clock seconds.
 * @returns {number} Energy 0 to 1.
 */
export function danceEnergy(entry, elapsed) {
  if (!entry) return 0.2;
  if (entry.lastGrade === 'miss' && elapsed - (entry.lastAt ?? -10) < 0.8) return 0.1;
  let energy = 0.18 + 0.5 * Math.min(1, (entry.combo || 0) / 18);
  if (entry.lastGrade === 'perfect') energy += 0.18;
  else if (entry.lastGrade === 'great') energy += 0.12;
  else if (entry.lastGrade === 'good') energy += 0.05;
  return Math.max(0, Math.min(1, energy));
}

/**
 * The eight dancer spots: the back rows stand on the rear riser tops
 * and the front rows on the front riser tops (feet exactly on each
 * lit edge). The local player never dances on the highway: they take
 * a free front riser spot beside it (see localDancerSpot).
 */
export const STAGE_SPOTS = [
  { x: 105, y: 760, side: 1 },
  { x: 1815, y: 760, side: -1 },
  { x: 305, y: 760, side: 1 },
  { x: 1615, y: 760, side: -1 },
  // Front spots are staggered 110 px toward the centre from the back
  // columns, so a front dancer (and the local chevron) never sits
  // right under a back dancer's labels.
  { x: 295, y: 985, side: 1 },
  { x: 1625, y: 985, side: -1 },
  { x: 515, y: 985, side: 1 },
  { x: 1405, y: 985, side: -1 },
];

/** Top surface of the rear risers (also the back dancers' foot line). */
export const RISER_TOP_Y = 760;
/** Height of a rear riser: a low step, not a tall panel. */
export const RISER_HEIGHT = 72;
/** Top surface of the front risers (the front dancers' foot line). */
export const FRONT_RISER_TOP_Y = 985;
/** Height of a front riser, down to near the bottom of the screen. */
export const FRONT_RISER_HEIGHT = 86;

/**
 * The stage spot for the nth other player.
 * @param {number} index - Index among the other players.
 * @returns {{x: number, y: number, side: number}} The spot.
 */
export function stageSpot(index) {
  return STAGE_SPOTS[index % STAGE_SPOTS.length];
}

/**
 * The local player's own spot: a free front-riser spot beside the
 * highway (inner front spots first), so nothing of the local dancer
 * ever covers the highway or its key labels. With a full eight
 * players this is the one front spot the other seven leave free.
 * @param {number} otherCount - How many other players take spots first.
 * @returns {{x: number, y: number, side: number}} The local spot.
 */
export function localDancerSpot(otherCount) {
  const free = STAGE_SPOTS.slice(Math.min(Math.max(0, otherCount), STAGE_SPOTS.length));
  const preferred = free.find((spot) => spot.x === 1405 && spot.y > RISER_TOP_Y)
    || free.find((spot) => spot.x === 515 && spot.y > RISER_TOP_Y)
    || free.find((spot) => spot.y > RISER_TOP_Y)
    || free[0]
    || STAGE_SPOTS[7];
  return preferred;
}

/**
 * Draw the stage backdrop: back wall with light dots, two swaying
 * light beams, side glow spots that swell on the beat, stage floors
 * and platforms. Everything pulses smoothly once per beat.
 * @param {object} r - The renderer drawing kit.
 * @param {object} rect - The visible logical rectangle.
 * @param {number} elapsed - Song-clock seconds.
 * @param {number} bpm - Song tempo.
 * @param {object} [opts] - dim (0 to 1, finale settle) and floorY.
 * @returns {number} The current beat pulse.
 */
export function drawBackdrop(r, rect, elapsed, bpm, opts = {}) {
  const dim = typeof opts.dim === 'number' ? opts.dim : 0;
  const pulse = beatPulse(elapsed, bpm);
  const sway = Math.sin(elapsed * 0.6) * 90;
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, { fill: palette.night, outline: null, width: 0 });
  // Back-wall panels in two calm tones.
  const panelW = rect.w / 8;
  for (let i = 0; i < 8; i++) {
    r.shape.rect(rect.x + i * panelW, rect.y, panelW, 700, {
      fill: i % 2 ? palette.surface : palette.night,
      outline: null, width: 0, alpha: 0.55 - dim * 0.25,
    });
  }
  // Twinkling light dots on the back wall (slow individual phases).
  for (let i = 0; i < 26; i++) {
    const x = rect.x + hashUnit(i, 1) * rect.w;
    const y = rect.y + 40 + hashUnit(i, 2) * 560;
    const twinkle = 0.5 + 0.5 * Math.sin(elapsed * 1.3 + i * 1.7);
    r.shape.circle(x, y, 4 + hashUnit(i, 3) * 5, {
      fill: i % 3 ? palette.accent : palette.p7,
      outline: null, width: 0, alpha: (0.1 + 0.3 * twinkle) * (1 - dim * 0.5),
    });
  }
  // Two slow-swaying light beams from the top corners to the stage.
  const beamAlpha = (0.045 + 0.035 * pulse) * (1 - dim * 0.4);
  r.shape.polygon([
    { x: rect.x + 60, y: rect.y },
    { x: rect.x + 170, y: rect.y },
    { x: 430 + sway, y: 760 },
    { x: 250 + sway, y: 760 },
  ], { fill: palette.accent, outline: null, width: 0, alpha: beamAlpha });
  r.shape.polygon([
    { x: rect.x + rect.w - 170, y: rect.y },
    { x: rect.x + rect.w - 60, y: rect.y },
    { x: 1670 + sway, y: 760 },
    { x: 1490 + sway, y: 760 },
  ], { fill: palette.water, outline: null, width: 0, alpha: beamAlpha });
  // Glow pools behind the side stages, swelling on the beat.
  for (const spot of STAGE_SPOTS) {
    const radius = 172 * (1 + 0.07 * pulse);
    r.shape.circle(spot.x, spot.y - 168, radius, {
      fill: spot.side > 0 ? palette.accent : palette.water,
      outline: null, width: 0, alpha: (0.05 + 0.05 * pulse) * (1 - dim * 0.4),
    });
  }
  // Soft spotlight cones washing each riser from above.
  const coneAlpha = (0.055 + 0.035 * pulse) * (1 - dim * 0.4);
  for (const riserX of [64, 1372]) {
    const colour = riserX < 960 ? palette.p7 : palette.water;
    r.shape.polygon([
      { x: riserX + 202, y: 150 },
      { x: riserX + 282, y: 150 },
      { x: riserX + 456, y: RISER_TOP_Y },
      { x: riserX + 28, y: RISER_TOP_Y },
    ], { fill: colour, outline: null, width: 0, alpha: coneAlpha });
  }
  // Stage floor.
  r.shape.rect(rect.x, 880, rect.w, rect.h - 880 + rect.y, {
    fill: palette.surface, outline: null, width: 0, alpha: 1 - dim * 0.3,
  });
  r.shape.rect(rect.x, 880, rect.w, 7, {
    fill: palette.accent, outline: null, width: 0, alpha: (0.35 + 0.3 * pulse) * (1 - dim * 0.3),
  });
  // Low side risers the back dancers stand on: a lit top edge, a
  // shallow front face (their name/score sit on it), nothing more.
  const platformAlpha = 1 - dim * 0.3;
  for (const riserX of [64, 1372]) {
    r.shape.roundRect(riserX, RISER_TOP_Y, 484, RISER_HEIGHT, 10, {
      fill: palette.surface2, outline: null, width: 0, alpha: platformAlpha,
    });
    r.shape.rect(riserX + 10, RISER_TOP_Y, 464, 9, {
      fill: riserX < 960 ? palette.p7 : palette.water,
      outline: null, width: 0, alpha: (0.5 + 0.35 * pulse) * platformAlpha,
    });
    r.shape.rect(riserX + 10, RISER_TOP_Y + RISER_HEIGHT - 18, 464, 12, {
      fill: palette.ink, outline: null, width: 0, alpha: 0.22 * platformAlpha,
    });
  }
  // Front risers, same construction at floor level: the front row
  // stands on their lit top edges and their labels sit on the front
  // faces, so both rows read as one consistent stage.
  for (const riserX of [64, 1372]) {
    r.shape.roundRect(riserX, FRONT_RISER_TOP_Y, 484, FRONT_RISER_HEIGHT, 10, {
      fill: palette.surface2, outline: null, width: 0, alpha: platformAlpha,
    });
    r.shape.rect(riserX + 10, FRONT_RISER_TOP_Y, 464, 9, {
      fill: riserX < 960 ? palette.p7 : palette.water,
      outline: null, width: 0, alpha: (0.5 + 0.35 * pulse) * platformAlpha,
    });
    r.shape.rect(riserX + 10, FRONT_RISER_TOP_Y + FRONT_RISER_HEIGHT - 16, 464, 10, {
      fill: palette.ink, outline: null, width: 0, alpha: 0.22 * platformAlpha,
    });
  }
  return pulse;
}

/**
 * Draw one dancing avatar on its spot: beat hop and sway scaled by
 * how well its player is doing, name/score/combo beneath, and a
 * small grade word popping above a fresh judgment.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player (slot/team for colors).
 * @param {object} entry - The player's view entry (combo, grades).
 * @param {object} opts - x, y, elapsed, bpm, mode, mine, energy, scale.
 * @returns {{x: number, y: number}} The dancer's head-centre approx position.
 */
export function drawDancer(r, player, entry, opts = {}) {
  const x = opts.x ?? 300;
  const y = opts.y ?? 900;
  const elapsed = opts.elapsed ?? 0;
  const bpm = opts.bpm || 120;
  const scale = opts.scale || 1.32;
  const energy = typeof opts.energy === 'number' ? opts.energy : danceEnergy(entry, elapsed);
  const phase = (player.slot || 0) * 1.7 + (opts.phaseOffset || 0);
  const beatPhase = elapsed / (60 / Math.max(30, bpm)) + phase / Math.PI;
  const hopNorm = Math.abs(Math.sin(Math.PI * beatPhase));
  const hop = hopNorm * (3 + 13 * energy) * Math.min(1.7, Math.max(0.8, scale / 0.88));
  const tilt = Math.sin(Math.PI * 2 * beatPhase) * 0.1 * (0.4 + 0.6 * energy);
  const squash = 0.22 * energy * (1 - hopNorm) - 0.45 * energy * hopNorm;
  const recentMiss = entry && entry.lastGrade === 'miss' && elapsed - (entry.lastAt ?? -10) < 0.8;
  const expression = recentMiss
    ? 'hurt'
    : energy > 0.72 || (entry && entry.combo >= 15) ? 'happy'
      : entry && entry.combo === 0 && entry.miss > 4 ? 'determined' : 'normal';
  const facing = opts.facing ?? (x < 960 ? 0 : Math.PI);
  if (typeof r.shadow === 'function') {
    r.shadow(x, y + 8, 42 * scale * (1 - hopNorm * 0.25));
  }
  if (opts.mine && r.youMarker && typeof r.youMarker.ground === 'function') {
    // A tighter ring than the avatar scale, so its bottom edge stays
    // clear of the name label drawn below the feet.
    r.youMarker.ground(x, y + 10, { scale: scale * 0.66 });
  }
  r.avatar(x, y - hop, {
    player,
    mode: opts.mode || 'ffa',
    facing,
    expression,
    scale,
    squash,
    tilt,
    time: elapsed + phase,
  });
  if (opts.mine && r.youMarker && typeof r.youMarker.top === 'function') {
    r.youMarker.top(x, y + 10, { scale });
  }
  const name = player.name ?? player.id;
  r.text(name, x, y + 30 * scale, {
    size: 22, weight: 800, align: 'center', baseline: 'middle',
    color: opts.mine ? palette.accent : palette.text,
    maxWidth: 190, alpha: 0.95,
  });
  const scoreLine = entry
    ? (entry.combo >= 3 ? `${entry.score} · ${entry.combo} combo` : `${entry.score}`)
    : '';
  if (scoreLine) {
    r.text(scoreLine, x, y + 54 * scale, {
      size: 20, weight: 700, align: 'center', baseline: 'middle',
      color: entry.combo >= 3 ? palette.accent : palette.textMuted,
      alpha: 0.95,
    });
  }
  // A small grade word for a just-judged note (the local player gets
  // the big judgment word over the highway instead). Front-row
  // dancers skip it: above their heads sits the back row's labels,
  // and the word would land on them (their hit bursts still show).
  if (opts.showGradeWord !== false && !opts.mine && entry && entry.lastGrade
    && elapsed - (entry.lastAt ?? -10) < 0.55) {
    const age = Math.max(0, elapsed - (entry.lastAt ?? elapsed));
    const label = entry.lastGrade === 'hold' ? 'Hold!' : entry.lastGrade[0].toUpperCase() + entry.lastGrade.slice(1);
    // Just above the head: for front-row dancers this lands between
    // the riser behind them and their own head, clear of the labels
    // of the back row standing on that riser.
    r.text(label, x, y - hop - 96 * scale - 30, {
      size: 26, weight: 800, align: 'center', baseline: 'middle',
      color: GRADE_MINI_COLORS[entry.lastGrade] || palette.text,
      alpha: 1 - age / 0.55,
      outline: { color: palette.ink, width: 6 },
    });
  }
  return { x, y: y - hop - 90 * scale };
}
