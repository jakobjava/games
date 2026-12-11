// Shared epic-ending kit: the "Time!" banner, a spotlight, rank badges,
// a number count-up, a winner banner, confetti and avatar reactions for
// the settle-and-reveal finale every game ends with (see the game
// contract, "Ending: settle and finale"). Every drawing function is a
// pure function of an elapsed time in seconds, so every machine draws
// the same finale frame for the same moment, with no state kept here.
//
// @example
// // Inside a game's own finale (the game runs its settle phase in step()
// // with inputs ignored, then reveals the result in render):
// import {
//   drawFinaleBanner, drawSpotlight, drawWinnerBanner, drawConfetti,
// } from '../../src/gfx/finale.js';
// drawSpotlight(r, { x: winner.x, y: winner.y, elapsed: state.finaleTime });
// drawFinaleBanner(r, { variant: 'time', elapsed: state.finaleTime });
// if (state.finaleTime > 2) {
//   drawWinnerBanner(r, { player, mode, elapsed: state.finaleTime - 2 });
//   drawConfetti(r, { elapsed: state.finaleTime - 2 });
// }
// A game with its own finale sets `finale: true` in its metadata, so the
// framework skips the generic finale (see drawGenericFinale below).

import { palette, colorFor, teamColor } from './palette.js';
import { clamp, ease } from '../engine/math.js';
import { createRng } from '../engine/rng.js';

/** Total length of the framework's generic finale, in seconds. */
export const GENERIC_FINALE_SECONDS = 4;
/** When the generic finale's banner has faded out, in seconds. */
export const GENERIC_BANNER_SECONDS = 0.9;
/** When the generic finale starts revealing places, in seconds. */
export const GENERIC_REVEAL_START_SECONDS = 0.85;
/** When the generic finale crowns the winner, in seconds. */
export const GENERIC_WINNER_SECONDS = 3;

/** The banner texts for each ending variant. */
export const FINALE_BANNER_TEXTS = Object.freeze({
  time: 'Time!',
  finish: 'Finish!',
  knockout: 'Knockout!',
});

/**
 * Read a finite number, falling back when the value is not usable.
 * @param {*} value - The raw value.
 * @param {number} fallback - The value to use instead.
 * @returns {number} The finite number.
 */
function finiteOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * The elapsed seconds carried by drawing options (`elapsed` or `time`).
 * @param {object} opts - The drawing options.
 * @returns {number} Seconds since the finale moment started, never negative.
 */
function timeOf(opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  return Math.max(0, finiteOr(options.elapsed ?? options.time, 0));
}

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: (r && r.width) || 1920, h: (r && r.height) || 1080 };
}

/**
 * The ordinal text for a place: 1st, 2nd, 3rd, 4th (11th, 12th, 13th).
 * @param {number} place - The 1-based place.
 * @returns {string} The ordinal text.
 */
export function ordinal(place) {
  const n = Math.max(1, Math.floor(finiteOr(place, 1)));
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

/**
 * The finale facial expression for a place: the winner is happy, the
 * next two are determined, everyone else is sad about it.
 * @param {number} place - The 1-based place.
 * @returns {string} An avatar expression name.
 */
export function finaleExpression(place) {
  const n = Math.max(1, Math.floor(finiteOr(place, 1)));
  if (n === 1) return 'happy';
  if (n <= 3) return 'determined';
  return 'sad';
}

/**
 * The eased value of a number count-up at a moment in time.
 * @param {number} from - The starting value.
 * @param {number} to - The ending value.
 * @param {number} elapsed - Seconds since the count-up started.
 * @param {number} [duration=1.2] - Count-up length in seconds.
 * @returns {number} The value to show now.
 */
export function countUpValue(from, to, elapsed, duration = 1.2) {
  const start = finiteOr(from, 0);
  const end = finiteOr(to, start);
  const span = Math.max(0.01, finiteOr(duration, 1.2));
  const progress = ease.outCubic(clamp(finiteOr(elapsed, 0) / span, 0, 1));
  return start + (end - start) * progress;
}

/**
 * Which count-up tick the display is on, for playing the tick sound:
 * 0 at the start value, rising by one per integer step shown.
 * @param {number} from - The starting value.
 * @param {number} to - The ending value.
 * @param {number} elapsed - Seconds since the count-up started.
 * @param {number} [duration=1.2] - Count-up length in seconds.
 * @returns {number} The tick index to compare against the last frame's.
 */
export function countUpTickIndex(from, to, elapsed, duration = 1.2) {
  const start = Math.round(finiteOr(from, 0));
  const steps = Math.abs(Math.round(finiteOr(to, start)) - start);
  if (steps === 0) return 0;
  const span = Math.max(0.01, finiteOr(duration, 1.2));
  const progress = ease.outCubic(clamp(finiteOr(elapsed, 0) / span, 0, 1));
  return Math.min(steps, Math.floor(progress * steps));
}

/**
 * Whether a game runs its own finale inside its simulation (so the
 * framework must not add the generic one on top). A game opts in with
 * `finale: true` (or `hasFinale: true`) in its metadata, or by exposing
 * a finale phase on its view.
 * @param {object} game - The game module metadata.
 * @param {object} [view] - The game's latest snapshot, when known.
 * @returns {boolean} True when the game owns its finale.
 */
export function gameHasOwnFinale(game, view) {
  if (game && (game.finale === true || game.hasFinale === true)) return true;
  if (view && (view.finale === true || view.phase === 'finale'
    || view.phase === 'settle')) {
    return true;
  }
  return false;
}

/**
 * When one reveal lands in the generic finale: reveals run from the last
 * place to the first, and the winning group lands at the winner moment.
 * @param {number} revealIndex - 0 for the last place, counting up to first.
 * @param {number} [groupCount=1] - How many ranking groups there are.
 * @returns {number} Seconds since the generic finale started.
 */
export function genericRevealTime(revealIndex, groupCount = 1) {
  const groups = Math.max(1, Math.floor(finiteOr(groupCount, 1)));
  if (groups === 1) return GENERIC_REVEAL_START_SECONDS;
  const index = clamp(Math.floor(finiteOr(revealIndex, 0)), 0, groups - 1);
  const step = (GENERIC_WINNER_SECONDS - GENERIC_REVEAL_START_SECONDS) / (groups - 1);
  return GENERIC_REVEAL_START_SECONDS + index * step;
}

/**
 * The generic finale's state at a moment: which phase it is in and how
 * many places (from last upwards) have been revealed.
 * @param {number} elapsed - Seconds since the generic finale started.
 * @param {number} [groupCount=1] - How many ranking groups there are.
 * @returns {{elapsed: number, duration: number, phase: string, revealedCount: number, winnerVisible: boolean, finished: boolean}} The finale state.
 */
export function genericFinaleState(elapsed, groupCount = 1) {
  const t = Math.max(0, finiteOr(elapsed, 0));
  const groups = Math.max(1, Math.floor(finiteOr(groupCount, 1)));
  let revealedCount = 0;
  for (let index = 0; index < groups; index += 1) {
    if (genericRevealTime(index, groups) <= t) revealedCount += 1;
  }
  const winnerVisible = t >= GENERIC_WINNER_SECONDS;
  const finished = t >= GENERIC_FINALE_SECONDS;
  return {
    elapsed: t,
    duration: GENERIC_FINALE_SECONDS,
    phase: finished ? 'done' : winnerVisible ? 'winner' : revealedCount > 0 ? 'reveal' : 'banner',
    revealedCount,
    winnerVisible,
    finished,
  };
}

/**
 * The finale sound cues crossed between two moments, in order: the
 * drumroll at the start, a tick per reveal, the reveal hit when the
 * winner lands. Pass the previous elapsed as -1 on the first frame.
 * @param {number} previousElapsed - The elapsed seconds last frame.
 * @param {number} elapsed - The elapsed seconds this frame.
 * @param {number} [groupCount=1] - How many ranking groups there are.
 * @returns {Array<string>} Sound names to play now (see src/audio/sfx.js).
 */
export function finaleSoundCues(previousElapsed, elapsed, groupCount = 1) {
  const cues = [];
  const from = finiteOr(previousElapsed, 0);
  const to = finiteOr(elapsed, from);
  if (to < from) return cues;
  const crossed = (moment) => from < moment && to >= moment;
  if (crossed(0)) cues.push('drumroll');
  const groups = Math.max(1, Math.floor(finiteOr(groupCount, 1)));
  for (let index = 0; index < groups - 1; index += 1) {
    if (crossed(genericRevealTime(index, groups))) cues.push('tick');
  }
  if (crossed(GENERIC_WINNER_SECONDS)) cues.push('revealHit');
  return cues;
}

/**
 * Draw the big ending banner ("Time!", "Finish!" or "Knockout!"): a
 * pill panel with huge outlined display text that pops in, holds, then
 * fades out over its last stretch.
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - variant or text, x, y, elapsed or time, duration, size and alpha.
 * @returns {void}
 */
export function drawFinaleBanner(r, opts = {}) {
  if (!r || !r.text || !r.shape) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const rect = visibleRect(r);
  const x = finiteOr(options.x, rect.x + rect.w / 2);
  const y = finiteOr(options.y, rect.y + 230);
  const t = timeOf(options);
  const duration = Math.max(0.3, finiteOr(options.duration, GENERIC_BANNER_SECONDS));
  const fadeOut = duration < 5 ? clamp((duration - t) / 0.25, 0, 1) : 1;
  const alpha = clamp(t / 0.15, 0, 1) * fadeOut * clamp(finiteOr(options.alpha, 1), 0, 1);
  if (alpha <= 0) return;
  const text = options.text
    || FINALE_BANNER_TEXTS[options.variant] || FINALE_BANNER_TEXTS.time;
  const size = finiteOr(options.size, 150);
  const pop = ease.outBack(clamp(t / 0.28, 0, 1));
  const scaleValue = 0.75 + 0.25 * pop;
  const textWidth = typeof r.text.measure === 'function'
    ? r.text.measure(text, { font: 'display', size, weight: 700 })
    : text.length * size * 0.55;
  const pillWidth = textWidth + 130;
  const pillHeight = size + 74;
  if (typeof r.ctx?.save === 'function' && typeof r.ctx.restore === 'function') {
    r.ctx.save();
    r.ctx.translate(x, y);
    r.ctx.scale(scaleValue, scaleValue);
    r.shape.roundRect(-pillWidth / 2, -pillHeight / 2, pillWidth, pillHeight, 24, {
      fill: palette.surface, outline: null, width: 0, alpha: alpha * 0.94,
    });
    r.text(text, 0, 2, {
      font: 'display', size, weight: 700, align: 'center', baseline: 'middle',
      color: palette.accent, alpha, outline: { color: palette.ink, width: 14 },
    });
    r.ctx.restore();
    return;
  }
  r.shape.roundRect(x - (pillWidth * scaleValue) / 2, y - (pillHeight * scaleValue) / 2,
    pillWidth * scaleValue, pillHeight * scaleValue, 24, {
      fill: palette.surface, outline: null, width: 0, alpha: alpha * 0.94,
    });
  r.text(text, x, y + 2, {
    font: 'display', size, weight: 700, align: 'center', baseline: 'middle',
    color: palette.accent, alpha, outline: { color: palette.ink, width: 14 },
  });
}

/**
 * Draw a spotlight on a point or a vertical lane: everything outside is
 * dimmed, a soft light cone and an accent ring mark the spot.
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - x and y (or laneX and laneWidth), radius, elapsed or time and alpha.
 * @returns {void}
 */
export function drawSpotlight(r, opts = {}) {
  if (!r || !r.shape) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const rect = visibleRect(r);
  const t = timeOf(options);
  const alpha = clamp(t / 0.3, 0, 1) * clamp(finiteOr(options.alpha, 1), 0, 1);
  if (alpha <= 0) return;
  const dim = { fill: palette.ink, outline: null, width: 0, alpha: alpha * 0.34 };
  const lane = options.lane && typeof options.lane === 'object' ? options.lane : null;
  const laneX = finiteOr(options.laneX ?? lane?.x, NaN);
  if (Number.isFinite(laneX)) {
    const laneWidth = Math.max(20, finiteOr(options.laneWidth ?? lane?.width, 280));
    r.shape.rect(rect.x, rect.y, laneX - rect.x - laneWidth / 2, rect.h, dim);
    r.shape.rect(laneX + laneWidth / 2, rect.y,
      rect.x + rect.w - laneX - laneWidth / 2, rect.h, dim);
    r.shape.rect(laneX - laneWidth / 2, rect.y, laneWidth, rect.h, {
      fill: palette.accent, outline: null, width: 0, alpha: alpha * 0.1,
    });
    r.shape.line([
      { x: laneX - laneWidth / 2, y: rect.y },
      { x: laneX - laneWidth / 2, y: rect.y + rect.h },
    ], { fill: null, outline: palette.accent, width: 5, alpha });
    r.shape.line([
      { x: laneX + laneWidth / 2, y: rect.y },
      { x: laneX + laneWidth / 2, y: rect.y + rect.h },
    ], { fill: null, outline: palette.accent, width: 5, alpha });
    return;
  }
  const x = finiteOr(options.x, rect.x + rect.w / 2);
  const y = finiteOr(options.y, rect.y + rect.h / 2);
  const radius = Math.max(40, finiteOr(options.radius, 270));
  r.shape.rect(rect.x, rect.y, rect.w, Math.max(0, y - radius - rect.y), dim);
  r.shape.rect(rect.x, y + radius, rect.w, Math.max(0, rect.y + rect.h - y - radius), dim);
  r.shape.rect(rect.x, y - radius, Math.max(0, x - radius - rect.x), radius * 2, dim);
  r.shape.rect(x + radius, y - radius,
    Math.max(0, rect.x + rect.w - x - radius), radius * 2, dim);
  r.shape.polygon([
    { x: x - radius * 0.45, y: rect.y },
    { x: x + radius * 0.45, y: rect.y },
    { x: x + radius * 0.8, y },
    { x: x - radius * 0.8, y },
  ], { fill: palette.accent, outline: null, width: 0, alpha: alpha * 0.08 });
  for (let ring = 3; ring >= 1; ring -= 1) {
    r.shape.circle(x, y, (radius * ring) / 3, {
      fill: palette.accent, outline: null, width: 0, alpha: alpha * 0.06,
    });
  }
  const pulse = 1 + Math.sin(t * 2.2) * 0.03;
  r.shape.circle(x, y, radius * pulse, {
    fill: null, outline: palette.accent, width: 6, alpha: alpha * 0.9,
  });
}

/**
 * Draw a rank badge (1st, 2nd, ...) that drops in with a small bounce
 * and stays. First place is accent-filled; the rest sit on surface2.
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - place or rank, x, y, elapsed or time, delay, radius, color and alpha.
 * @returns {void}
 */
export function drawRankBadge(r, opts = {}) {
  if (!r || !r.shape || !r.text) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const place = Math.max(1, Math.floor(finiteOr(options.place ?? options.rank, 1)));
  const x = finiteOr(options.x, (r && r.width ? r.width / 2 : 960));
  const y = finiteOr(options.y, (r && r.height ? r.height / 2 : 540));
  const local = timeOf(options) - Math.max(0, finiteOr(options.delay, 0));
  if (local < 0) return;
  const progress = clamp(local / Math.max(0.05, finiteOr(options.duration, 0.4)), 0, 1);
  const alpha = clamp(local / 0.12, 0, 1) * clamp(finiteOr(options.alpha, 1), 0, 1);
  if (alpha <= 0) return;
  const drop = ease.outBack(progress);
  const badgeY = y + (drop - 1) * 100;
  const radius = Math.max(14, finiteOr(options.radius, 44));
  const isFirst = place === 1;
  const fill = options.color || (isFirst ? palette.accent : palette.surface2);
  r.shape.circle(x, badgeY, radius, {
    fill, outline: palette.ink, width: 5, alpha,
  });
  r.text(ordinal(place), x, badgeY + 2, {
    font: 'display', size: finiteOr(options.size, Math.round(radius * 0.82)),
    weight: 700, align: 'center', baseline: 'middle',
    color: isFirst && !options.color ? palette.ink : palette.text, alpha,
  });
}

/**
 * Draw a counting number (with an optional small label above it). The
 * value eases out from `from` to `to`; compare countUpTickIndex between
 * frames to play the tick sound as the digits change.
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - from, to, x, y, elapsed or time, duration, size, color, suffix, label and alpha.
 * @returns {void}
 */
export function drawCountUp(r, opts = {}) {
  if (!r || !r.text) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const rect = visibleRect(r);
  const x = finiteOr(options.x, rect.x + rect.w / 2);
  const y = finiteOr(options.y, rect.y + rect.h / 2);
  const alpha = clamp(finiteOr(options.alpha, 1), 0, 1);
  if (alpha <= 0) return;
  const size = finiteOr(options.size, 72);
  if (options.label) {
    r.text(options.label, x, y - size * 0.85, {
      size: 26, weight: 800, align: 'center', baseline: 'middle',
      color: palette.textMuted, alpha,
    });
  }
  const value = Math.round(countUpValue(
    finiteOr(options.from, 0), finiteOr(options.to, 0),
    timeOf(options), finiteOr(options.duration, 1.2),
  ));
  r.text(`${value}${options.suffix || ''}`, x, y, {
    font: 'display', size, weight: 700, align: 'center', baseline: 'middle',
    color: options.color || palette.text, alpha,
    outline: { color: palette.ink, width: Math.max(3, size / 10) },
  });
}

const CONFETTI_COLORS = [
  palette.p0, palette.p1, palette.p2, palette.p3,
  palette.p4, palette.p5, palette.p6, palette.p7,
  palette.accent, palette.success,
];

/**
 * Draw falling confetti in player colors. The pieces are seeded, so the
 * same elapsed time always draws the same confetti on every machine.
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - elapsed or time, seed, count, colors, area, alpha and y.
 * @returns {void}
 */
export function drawConfetti(r, opts = {}) {
  if (!r || !r.ctx) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const area = options.area && typeof options.area === 'object'
    ? options.area : visibleRect(r);
  const areaX = finiteOr(area.x, 0);
  const areaY = finiteOr(area.y, 0);
  const areaW = Math.max(1, finiteOr(area.w ?? area.width, 1920));
  const areaH = Math.max(1, finiteOr(area.h ?? area.height, 1080));
  const t = timeOf(options);
  const alpha = clamp(finiteOr(options.alpha, 1), 0, 1);
  if (alpha <= 0) return;
  const colors = Array.isArray(options.colors) && options.colors.length > 0
    ? options.colors : CONFETTI_COLORS;
  const count = clamp(Math.floor(finiteOr(options.count, 70)), 0, 240);
  const rng = createRng(options.seed ?? 7);
  const startY = finiteOr(options.y, areaY - 24);
  const fallHeight = areaH + 120;
  const ctx = r.ctx;
  for (let index = 0; index < count; index += 1) {
    const baseX = areaX + rng.range(0, areaW);
    const delay = rng.range(0, 0.8);
    const fallDuration = rng.range(1.1, 2.1);
    const size = rng.range(7, 13);
    const drift = rng.range(10, 36);
    const swaySpeed = rng.range(2, 5);
    const phase = rng.range(0, Math.PI * 2);
    const spin = rng.range(3, 8);
    const color = rng.pick(colors);
    const local = t - delay;
    if (local < 0) continue;
    const progress = local / fallDuration;
    if (progress > 1) continue;
    const x = baseX + Math.sin(local * swaySpeed + phase) * drift;
    const y = startY + fallHeight * (progress * 0.72 + progress * progress * 0.28);
    const flutter = 0.35 + 0.65 * Math.abs(Math.sin(local * spin + phase));
    const fade = clamp(local / 0.1, 0, 1) * (progress > 0.82 ? (1 - progress) / 0.18 : 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(phase + local * spin);
    ctx.globalAlpha = alpha * fade;
    ctx.fillStyle = color;
    ctx.fillRect(-size / 2, (-size * flutter) / 2, size, size * flutter);
    ctx.restore();
  }
}

/**
 * Draw one player for a finale with the reaction for their place (happy
 * winner, determined runners-up, sad rest). The winner hops gently.
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - player, mode, x, y, place, expression, scale, elapsed or time and alpha.
 * @returns {void}
 */
export function drawFinaleAvatar(r, opts = {}) {
  if (!r || !r.avatar || !opts.player) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const place = Math.max(1, Math.floor(finiteOr(options.place, 1)));
  const scale = Math.max(0.1, finiteOr(options.scale, 1));
  const time = timeOf(options);
  const hop = place === 1 ? Math.abs(Math.sin(time * 3)) * 8 * scale : 0;
  const x = finiteOr(options.x, 960);
  const y = finiteOr(options.y, 540);
  if (typeof r.shadow === 'function') {
    r.shadow(x, y + 6 * scale, 36 * scale);
  }
  r.avatar(x, y - hop, {
    player: options.player,
    mode: options.mode || 'ffa',
    expression: options.expression || finaleExpression(place),
    scale,
    alpha: clamp(finiteOr(options.alpha, 1), 0, 1),
    time,
  });
}

/**
 * Draw the winner banner: a pill with the winner's avatar (happy,
 * scarfed in their color underneath) and their name. Pops in with an
 * ease. In teams mode pass the team name (and a member as `player`).
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - player, name, color, mode, x, y, elapsed or time and alpha.
 * @returns {void}
 */
export function drawWinnerBanner(r, opts = {}) {
  if (!r || !r.text || !r.shape) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const rect = visibleRect(r);
  const x = finiteOr(options.x, rect.x + rect.w / 2);
  const y = finiteOr(options.y, rect.y + rect.h / 2);
  const t = timeOf(options);
  const alpha = clamp(t / 0.18, 0, 1) * clamp(finiteOr(options.alpha, 1), 0, 1);
  if (alpha <= 0) return;
  const player = options.player || options.winner || null;
  const mode = options.mode || 'ffa';
  const name = options.name
    || (player && (player.name ?? player.id)) || 'Winner';
  const color = options.color
    || (player ? colorFor(player, mode) : palette.accent);
  const nameSize = finiteOr(options.nameSize, 60);
  const nameWidth = typeof r.text.measure === 'function'
    ? r.text.measure(name, { font: 'display', size: nameSize, weight: 700 })
    : String(name).length * nameSize * 0.55;
  const pillWidth = Math.max(480, nameWidth + 260);
  const pillHeight = 150;
  const pop = ease.outBack(clamp(t / 0.35, 0, 1));
  const scaleValue = 0.8 + 0.2 * pop;
  const drawPill = (centreX, centreY, scaleFactor) => {
    const width = pillWidth * scaleFactor;
    const height = pillHeight * scaleFactor;
    r.shape.roundRect(centreX - width / 2, centreY - height / 2, width, height, 24, {
      fill: palette.surface2, outline: null, width: 0, alpha: alpha * 0.97,
    });
    r.shape.roundRect(centreX - width / 2 + 20 * scaleFactor,
      centreY + height / 2 - 24 * scaleFactor, width - 40 * scaleFactor,
      10 * scaleFactor, 5, {
        fill: color, outline: null, width: 0, alpha,
      });
    const avatarX = centreX - width / 2 + 96 * scaleFactor;
    const groundY = centreY + 52 * scaleFactor;
    if (player) {
      drawFinaleAvatar(r, {
        player, mode, place: 1, x: avatarX, y: groundY,
        scale: scaleFactor, elapsed: t, alpha,
      });
    } else {
      r.shape.circle(avatarX, centreY, 40 * scaleFactor, {
        fill: color, outline: palette.ink, width: 5, alpha,
      });
    }
    const nameX = centreX - width / 2 + 176 * scaleFactor;
    r.text(name, nameX, centreY - 16 * scaleFactor, {
      font: 'display', size: nameSize * scaleFactor, weight: 700,
      align: 'left', baseline: 'middle', color: palette.text, alpha,
      maxWidth: width - 210 * scaleFactor,
    });
    r.text('Winner', nameX, centreY + 36 * scaleFactor, {
      size: 27 * scaleFactor, weight: 800, align: 'left', baseline: 'middle',
      color: palette.accent, alpha,
    });
  };
  if (typeof r.ctx?.save === 'function' && typeof r.ctx.translate === 'function'
    && typeof r.ctx.scale === 'function' && typeof r.ctx.restore === 'function') {
    r.ctx.save();
    r.ctx.translate(x, y);
    r.ctx.scale(scaleValue, scaleValue);
    drawPill(0, 0, 1);
    r.ctx.restore();
    return;
  }
  drawPill(x, y, scaleValue);
}

/**
 * Build the reveal entries (one per ranking group) for the generic
 * finale, best group first, with cumulative places.
 * @param {object} opts - Results, participants or players, teams and mode.
 * @returns {Array<object>} Entries with ids, place, name, color and player.
 */
function finaleEntries(opts) {
  const mode = opts.mode || 'ffa';
  const results = opts.results || {};
  const participants = opts.participants || opts.players || [];
  const teams = opts.teams || [];
  const byId = new Map(participants.map((player) => [String(player.id), player]));
  const teamById = new Map(teams.map((team) => [String(team.id), team]));
  const useTeams = mode === 'teams' && Array.isArray(results.teamRanking)
    && results.teamRanking.length > 0;
  const groups = useTeams ? results.teamRanking : (results.ranking || []);
  const entries = [];
  let place = 1;
  for (const group of groups) {
    const ids = (Array.isArray(group) ? group : [group]).map(String);
    if (ids.length === 0) continue;
    if (useTeams) {
      const team = teamById.get(ids[0]);
      const colorIndex = team && typeof team.colorIndex === 'number'
        ? team.colorIndex
        : Number.parseInt(ids[0].replace(/^t/, ''), 10);
      const members = team && Array.isArray(team.members)
        ? team.members.map((id) => byId.get(String(id))).filter(Boolean)
        : [];
      entries.push({
        ids, place, groupIndex: entries.length,
        name: (team && (team.name ?? team.id)) || ids.join(', '),
        color: teamColor(colorIndex) || palette.stone,
        player: members[0] || byId.get(ids[0]) || null,
        players: members,
      });
    } else {
      const players = ids.map((id) => byId.get(id)).filter(Boolean);
      entries.push({
        ids, place, groupIndex: entries.length,
        name: players.map((player) => player.name ?? player.id).join(', ') || ids.join(', '),
        color: players[0] ? colorFor(players[0], mode) : palette.stone,
        player: players[0] || null,
        players,
      });
    }
    place += ids.length;
  }
  return entries;
}

/**
 * Draw the framework's generic finale for games without their own one:
 * the ending banner, then the ranking revealed from last place to
 * first (rows placed by rank, so the reveal fills the list from the
 * bottom up), finishing with the winner banner and confetti.
 * About four seconds in total (see GENERIC_FINALE_SECONDS).
 * @param {object} r - The renderer drawing kit.
 * @param {object} [opts] - Results, participants or players, teams, mode, elapsed or time, variant and seed.
 * @returns {void}
 */
export function drawGenericFinale(r, opts = {}) {
  if (!r || !r.shape || !r.text) return;
  const options = opts && typeof opts === 'object' ? opts : {};
  const mode = options.mode || 'ffa';
  const t = timeOf(options);
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const entries = finaleEntries({ ...options, mode });
  const state = genericFinaleState(t, Math.max(1, entries.length));

  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.42,
  });
  drawFinaleBanner(r, {
    variant: options.variant || options.banner || 'time',
    x: centreX, y: rect.y + 196, elapsed: t,
    duration: GENERIC_BANNER_SECONDS,
  });

  const groups = entries.length;
  const rowHeight = groups <= 4 ? 76 : groups <= 6 ? 64 : 56;
  const panelWidth = 920;
  const panelX = centreX - panelWidth / 2;
  const panelTop = rect.y + 452;
  // Rows sit by rank (1st at the top, last at the bottom) while the
  // reveal fills them from the bottom up, last place first.
  entries.forEach((entry) => {
    const revealIndex = groups - 1 - entry.groupIndex;
    const delay = genericRevealTime(revealIndex, Math.max(1, groups));
    const local = t - delay;
    if (local < 0) return;
    const pop = ease.outBack(clamp(local / 0.3, 0, 1));
    const alpha = clamp(local / 0.15, 0, 1)
      * (state.winnerVisible && entry.groupIndex > 0 ? 0.8 : 1);
    const rowY = panelTop + entry.groupIndex * rowHeight;
    const rowCentreY = rowY + rowHeight / 2;
    const scaleValue = 0.92 + 0.08 * pop;
    r.shape.roundRect(panelX, rowY + 4, panelWidth, rowHeight - 8, 16, {
      fill: entry.groupIndex === 0 ? palette.surface2 : palette.surface,
      outline: null, width: 0, alpha: alpha * 0.96,
    });
    drawRankBadge(r, {
      place: entry.place, x: panelX + 56, y: rowCentreY,
      elapsed: 10, radius: Math.min(30, rowHeight * 0.38), alpha,
    });
    let nameX = panelX + 112;
    if (mode === 'teams' && entry.groupIndex !== undefined && entry.players.length === 0
      && !entry.player) {
      r.shape.circle(panelX + 128, rowCentreY, 20, {
        fill: entry.color, outline: palette.ink, width: 4, alpha,
      });
      nameX = panelX + 168;
    } else if (entry.players && entry.players.length > 0) {
      const shown = entry.players.slice(0, 3);
      const spacing = 58;
      shown.forEach((player, avatarIndex) => {
        drawFinaleAvatar(r, {
          player, mode, place: entry.place,
          x: panelX + 128 + avatarIndex * spacing,
          y: rowY + rowHeight - 14, scale: 0.58 * scaleValue,
          elapsed: t, alpha,
        });
      });
      nameX = panelX + 128 + shown.length * spacing + 8;
      if (entry.players.length > shown.length) {
        r.text(`+${entry.players.length - shown.length}`, nameX, rowCentreY, {
          size: 24, weight: 800, align: 'left', baseline: 'middle',
          color: palette.textMuted, alpha,
        });
        nameX += 52;
      }
    } else if (entry.player) {
      drawFinaleAvatar(r, {
        player: entry.player, mode, place: entry.place,
        x: panelX + 128, y: rowY + rowHeight - 14, scale: 0.58 * scaleValue,
        elapsed: t, alpha,
      });
      nameX = panelX + 196;
    }
    r.text(entry.name, nameX, rowCentreY, {
      size: 30, weight: 700, align: 'left', baseline: 'middle',
      color: entry.groupIndex === 0 ? palette.accent : palette.text, alpha,
      maxWidth: panelX + panelWidth - nameX - 28,
    });
  });

  if (state.winnerVisible && entries.length > 0) {
    const winner = entries[0];
    drawConfetti(r, {
      elapsed: t - GENERIC_WINNER_SECONDS, seed: options.seed ?? 11, area: rect,
    });
    drawWinnerBanner(r, {
      player: winner.player, name: winner.name, color: winner.color,
      mode, x: centreX, y: rect.y + 336,
      elapsed: t - GENERIC_WINNER_SECONDS,
    });
  }
}
