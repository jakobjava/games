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

/** The eight dancer spots: back and front rows on both side stages. */
export const STAGE_SPOTS = [
  { x: 185, y: 712, side: 1 },
  { x: 1735, y: 712, side: -1 },
  { x: 405, y: 712, side: 1 },
  { x: 1515, y: 712, side: -1 },
  { x: 185, y: 985, side: 1 },
  { x: 1735, y: 985, side: -1 },
  { x: 405, y: 985, side: 1 },
  { x: 1515, y: 985, side: -1 },
];

/**
 * The stage spot for the nth other player.
 * @param {number} index - Index among the other players.
 * @returns {{x: number, y: number, side: number}} The spot.
 */
export function stageSpot(index) {
  return STAGE_SPOTS[index % STAGE_SPOTS.length];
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
    const radius = 150 * (1 + 0.07 * pulse);
    r.shape.circle(spot.x, spot.y - 130, radius, {
      fill: spot.side > 0 ? palette.accent : palette.water,
      outline: null, width: 0, alpha: (0.05 + 0.05 * pulse) * (1 - dim * 0.4),
    });
  }
  // Stage floor and the two raised side platforms.
  r.shape.rect(rect.x, 880, rect.w, rect.h - 880 + rect.y, {
    fill: palette.surface, outline: null, width: 0, alpha: 1 - dim * 0.3,
  });
  r.shape.rect(rect.x, 880, rect.w, 7, {
    fill: palette.accent, outline: null, width: 0, alpha: (0.35 + 0.3 * pulse) * (1 - dim * 0.3),
  });
  const platformAlpha = 1 - dim * 0.3;
  r.shape.roundRect(64, 700, 484, 330, 18, {
    fill: palette.surface2, outline: null, width: 0, alpha: platformAlpha,
  });
  r.shape.roundRect(1372, 700, 484, 330, 18, {
    fill: palette.surface2, outline: null, width: 0, alpha: platformAlpha,
  });
  r.shape.rect(64, 700, 484, 8, {
    fill: palette.p7, outline: null, width: 0, alpha: (0.4 + 0.3 * pulse) * platformAlpha,
  });
  r.shape.rect(1372, 700, 484, 8, {
    fill: palette.water, outline: null, width: 0, alpha: (0.4 + 0.3 * pulse) * platformAlpha,
  });
  // Speaker stacks on the platform fronts, throbbing faintly on the beat.
  for (const platformX of [64, 1372]) {
    for (const offset of [86, 398]) {
      const cx = platformX + offset;
      r.shape.circle(cx, 918, 52 * (1 + 0.03 * pulse), {
        fill: palette.stone, outline: null, width: 0, alpha: 0.5 * platformAlpha,
      });
      r.shape.circle(cx, 918, 30, {
        fill: palette.surface, outline: null, width: 0, alpha: 0.85 * platformAlpha,
      });
      r.shape.circle(cx, 918, 13 * (1 + 0.08 * pulse), {
        fill: palette.accent, outline: null, width: 0, alpha: 0.35 * platformAlpha,
      });
    }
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
  const scale = opts.scale || 0.88;
  const energy = typeof opts.energy === 'number' ? opts.energy : danceEnergy(entry, elapsed);
  const phase = (player.slot || 0) * 1.7 + (opts.phaseOffset || 0);
  const beatPhase = elapsed / (60 / Math.max(30, bpm)) + phase / Math.PI;
  const hopNorm = Math.abs(Math.sin(Math.PI * beatPhase));
  const hop = hopNorm * (3 + 13 * energy);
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
    r.youMarker.ground(x, y + 10, { scale });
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
  r.text(opts.mine ? `${name} (you)` : name, x, y + 34, {
    size: 23, weight: 800, align: 'center', baseline: 'middle',
    color: opts.mine ? palette.accent : palette.text,
    maxWidth: 210, alpha: 0.95,
  });
  const scoreLine = entry
    ? (entry.combo >= 3 ? `${entry.score} · ${entry.combo} combo` : `${entry.score}`)
    : '';
  if (scoreLine) {
    r.text(scoreLine, x, y + 62, {
      size: 21, weight: 700, align: 'center', baseline: 'middle',
      color: entry.combo >= 3 ? palette.accent : palette.textMuted,
      alpha: 0.95,
    });
  }
  // A small grade word for a just-judged note (the local player gets
  // the big judgment word over the highway instead).
  if (!opts.mine && entry && entry.lastGrade && elapsed - (entry.lastAt ?? -10) < 0.55) {
    const age = Math.max(0, elapsed - (entry.lastAt ?? elapsed));
    const label = entry.lastGrade === 'hold' ? 'Hold!' : entry.lastGrade[0].toUpperCase() + entry.lastGrade.slice(1);
    r.text(label, x, y - hop - 150 * scale, {
      size: 26, weight: 800, align: 'center', baseline: 'middle',
      color: GRADE_MINI_COLORS[entry.lastGrade] || palette.text,
      alpha: 1 - age / 0.55,
      outline: { color: palette.ink, width: 6 },
    });
  }
  return { x, y: y - hop - 90 * scale };
}
