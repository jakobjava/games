// The weigh-in: everyone's jar fills with what they ate, all at the same
// speed. A jar that is done stops and gets its place, so the places come in
// from last to first and the last jar still filling is the winner's.
import { clamp, ease } from '../../../src/engine/math.js';
import { createRng } from '../../../src/engine/rng.js';
import {
  drawConfetti, drawFinaleBanner, drawRankBadge, drawSpotlight, drawWinnerBanner, finaleExpression,
} from '../../../src/gfx/finale.js';
import { alpha, colorFor, tint } from '../../../src/gfx/palette.js';
import { drawSceneryModel } from '../../../src/gfx/props/index.js';
import { sfx } from '../../../src/audio/sfx.js';
import { SETTLE_SECONDS } from '../rules.js';

/** Seconds the jars need to fill. */
const FILL_SECONDS = 3.7;
/** When the winner is crowned, in finale time. */
export const WINNER_AT = SETTLE_SECONDS + FILL_SECONDS + 0.15;
const COLUMNS = 4;
const ROWS = 9;

/**
 * How full jars are at a moment, 0 to 1 of the winner's points: quick at
 * first, slower toward the top, where it gets close.
 * @param {number} t - Finale time.
 * @returns {number} The level.
 */
export function fillLevel(t) {
  const k = clamp((t - SETTLE_SECONDS) / FILL_SECONDS, 0, 1);
  return 1 - (1 - k) ** 1.7;
}

/**
 * The pieces that fill one jar, bottom to top: the player's own menu in
 * proportion, small things first, shuffled a little.
 * @param {Array<Array>} menu - [model, count] pairs.
 * @param {string} seed - Seed text.
 * @returns {Array<string>} One model per slot.
 */
function jarPieces(menu, seed) {
  const rng = createRng(seed);
  const total = COLUMNS * ROWS;
  const pairs = menu && menu.length > 0 ? menu : [['cone', 1]];
  return Array.from({ length: total }, () => rng.pick(pairs)[0]);
}

/**
 * Create the weigh-in state for a match.
 * @returns {object} The state.
 */
export function createFinale() {
  return { last: -1, pieces: new Map(), full: new Map(), done: new Map(), ticks: 0 };
}

/**
 * Draw the finale and play its sounds.
 * @param {object} r - The renderer kit.
 * @param {object} view - The snapshot with finaleT, jars and ranking.
 * @param {object} ctx - Render context.
 * @param {object} finale - From createFinale().
 * @param {object} rect - Visible rectangle.
 * @returns {void}
 */
export function drawFinale(r, view, ctx, finale, rect) {
  const t = view.finaleT;
  if (t < SETTLE_SECONDS) {
    drawFinaleBanner(r, { variant: 'time', elapsed: t, duration: SETTLE_SECONDS });
    finale.last = t;
    return;
  }
  const since = t - SETTLE_SECONDS;
  const enter = ease.outCubic(clamp(since / 0.35, 0, 1));
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: alpha(r.palette.night, 0.8 * enter), outline: null, width: 0,
  });
  const cx = rect.x + rect.w / 2;
  r.text('The weigh-in', cx, rect.y + 86, {
    font: 'display', size: 64, weight: 700, align: 'center', baseline: 'middle', alpha: enter * clamp((WINNER_AT - t) / 0.2, 0, 1),
  });

  const places = {};
  let place = 1;
  for (const group of view.ranking) {
    for (const id of group) places[id] = place;
    place += group.length;
  }
  const best = Math.max(1, ...view.holes.map((hole) => hole.p));
  const level = fillLevel(t);
  const count = view.holes.length;
  const gap = Math.min(290, (Math.min(rect.w, 1880) - 60) / count);
  const jarW = Math.min(190, gap - 30);
  const cell = jarW / COLUMNS;
  const jarH = cell * ROWS * 0.86 + 16;
  const floor = 875 + (1 - enter) * 60;
  if (finale.last < SETTLE_SECONDS) sfx.play('drumroll', { volume: 0.7 });

  // The light goes under the jars, so nobody's score is dimmed by it.
  const first = view.holes.findIndex((hole) => places[hole.id] === 1);
  if (t >= WINNER_AT && first >= 0) {
    drawSpotlight(r, { x: cx + (first - (count - 1) / 2) * gap, y: floor + 60, elapsed: t - WINNER_AT });
  }
  let filling = false;
  view.holes.forEach((hole, index) => {
    const player = ctx.players.find((entry) => entry.id === hole.id) || { slot: index, name: '' };
    const color = colorFor(player, ctx.mode);
    const x = cx + (index - (count - 1) / 2) * gap;
    const share = hole.p / best;
    const full = Math.min(level, share);
    const done = level >= share - 1e-6;
    const winner = places[hole.id] === 1;
    if (!done) filling = true;
    // Jar: glass back, pieces, glass front with a shine.
    const [left, top] = [x - jarW / 2, floor - jarH];
    r.shape.roundRect(left - 8, top - 14, jarW + 16, jarH + 22, 24, {
      fill: alpha(r.palette.ice, 0.13), outline: winner && t >= WINNER_AT ? r.palette.accent : tint(color, 0.1), width: 5,
    });
    if (!finale.pieces.has(hole.id)) {
      finale.pieces.set(hole.id, jarPieces(view.jars && view.jars[hole.id], `${hole.id}-${view.town[0]}`));
    }
    const pieces = finale.pieces.get(hole.id);
    // A jar that is full lets its last piece land instead of holding it in the air.
    if (done && !finale.full.has(hole.id)) finale.full.set(hole.id, t);
    const landed = done ? clamp((t - finale.full.get(hole.id)) / 0.25, 0, 1) : 0;
    const amount = full * pieces.length;
    for (let i = 0; i < Math.ceil(amount); i += 1) {
      const row = Math.floor(i / COLUMNS);
      const column = row % 2 ? COLUMNS - 1 - (i % COLUMNS) : i % COLUMNS;
      const drop = clamp((amount - i) / 2.4 + landed, 0, 1);
      const fall = (1 - ease.outCubic(drop)) * 120;
      const nudge = Math.sin(i * 12.9 + index) * 0.1;
      drawSceneryModel(r, pieces[i], left + (column + 0.5 + nudge) * cell, floor - row * cell * 0.86 - fall, {
        size: cell * 1.06, shadow: false, angle: nudge * 3, outline: 2,
      });
    }
    r.shape.roundRect(left + 8, top, 9, jarH - 26, 5, { fill: alpha(r.palette.text, 0.2), outline: null, width: 0 });
    // Points count along with the jar.
    r.text(String(Math.round(done ? hole.p : full * best)), x, top - 44, {
      font: 'display', size: Math.min(46, gap * 0.26), weight: 700, align: 'center', baseline: 'middle',
      color: done ? r.palette.accent : r.palette.text,
    });
    const shown = done && since > 0.3;
    const crowned = winner ? t >= WINNER_AT : shown;
    r.avatar(x, floor + 108, {
      player,
      expression: crowned ? finaleExpression(places[hole.id]) : 'determined',
      scale: Math.min(1.05, gap / 170) * (winner && crowned ? 1 + Math.abs(Math.sin(t * 7)) * 0.08 : 1),
    });
    if (crowned) {
      if (!finale.done.has(hole.id)) {
        finale.done.set(hole.id, t);
        if (!winner) sfx.play('tick', { volume: 0.8, pitch: 1.3 - places[hole.id] * 0.06 });
      }
      drawRankBadge(r, {
        place: places[hole.id], x: x + jarW / 2 - 6, y: top - 10, elapsed: t - finale.done.get(hole.id), radius: 26,
      });
    }
  });
  if (filling && Math.floor(t * 9) !== finale.ticks) {
    finale.ticks = Math.floor(t * 9);
    sfx.play('gulp', { volume: 0.35, pitch: 0.8 + level * 0.9 });
  }
  if (t >= WINNER_AT) {
    if (finale.last < WINNER_AT) {
      sfx.play('revealHit');
      sfx.play('win', { volume: 0.8 });
    }
    drawConfetti(r, { elapsed: t - WINNER_AT });
    const winners = view.ranking[0];
    const player = ctx.players.find((entry) => entry.id === winners[0]);
    if (ctx.mode === 'teams') {
      const totals = (ctx.teams || []).map((team) => ({
        team, sum: view.holes.filter((hole) => team.members.includes(hole.id)).reduce((sum, hole) => sum + hole.p, 0),
      })).sort((a, b) => b.sum - a.sum);
      if (totals[0]) {
        drawWinnerBanner(r, {
          y: rect.y + 130, name: totals[0].team.name, color: r.palette[`team${totals[0].team.colorIndex}`], elapsed: t - WINNER_AT,
        });
      }
    } else if (player) {
      drawWinnerBanner(r, {
        player, mode: ctx.mode, y: rect.y + 130, elapsed: t - WINNER_AT,
      });
    }
  }
  finale.last = t;
}
