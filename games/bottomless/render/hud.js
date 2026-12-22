// The 2D layer over the town: size chips above the beans, point popups,
// the leaderboard, the growth bar with what is next on the menu, the
// minimap and the short banners.
import { clamp, ease } from '../../../src/engine/math.js';
import { alpha, colorFor, mix } from '../../../src/gfx/palette.js';
import { drawSceneryModel } from '../../../src/gfx/props/index.js';
import { BLOCKS } from '../blocks.js';
import {
  comboMultiplier, LUNGE_COOLDOWN, MAX_SIZE, MENU, SIZE_POINTS,
} from '../rules.js';
import { BLOCK } from '../town.js';
import { GROUND_COLORS } from './ground.js';

/** Icons shown as the next unlocks, a few per size, most tempting first. */
const TEASERS = {
  2: ['bin', 'mailbox', 'parcels'],
  3: ['sheep', 'hay', 'picnic'],
  4: ['tree', 'snackCart', 'parasol'],
  5: ['car', 'tractor', 'statue'],
  6: ['iceCreamVan', 'digger', 'fountain'],
  7: ['bus', 'greenhouse'],
  8: ['house', 'windmill', 'waterTower'],
  9: ['barn', 'shop', 'crane'],
  10: ['ferrisWheel', 'tower', 'clockTower'],
};

/**
 * Create the HUD state carried between frames.
 * @returns {object} Popups and banners.
 */
export function createHud() {
  return { popups: [], banner: null, shown: 0 };
}

/**
 * Show a banner in the upper middle.
 * @param {object} hud - HUD state.
 * @param {object} banner - text, sub, color, seconds, icons.
 * @param {number} time - Now.
 * @returns {void}
 */
export function showBanner(hud, banner, time) {
  hud.banner = { seconds: 1.8, ...banner, start: time };
}

/**
 * Add a "+12" over the local hole. Quick bites are merged into one number,
 * so a feast reads as one growing sum instead of a cloud of digits.
 * @param {object} hud - HUD state.
 * @param {number} points - Points gained (negative for a loss).
 * @param {number} combo - Current combo count.
 * @param {number} time - Now.
 * @returns {void}
 */
export function addPoints(hud, points, combo, time) {
  const last = hud.popups[hud.popups.length - 1];
  if (last && time - last.touched < 0.4 && last.points > 0 === points > 0 && time - last.start < 1.6) {
    last.points += points;
    last.touched = time;
    last.combo = combo;
    return;
  }
  hud.popups.push({ points, combo, start: time, touched: time });
  if (hud.popups.length > 4) hud.popups.shift();
}

function panel(r, x, y, w, h, a = 0.86) {
  r.shape.roundRect(x, y, w, h, 16, { fill: r.palette.surface, outline: null, width: 0, alpha: a });
}

function drawLeaderboard(r, view, ctx, rect) {
  const teams = ctx.mode === 'teams' ? ctx.teams || [] : [];
  let rows;
  if (teams.length > 0) {
    rows = teams.map((team) => ({
      name: team.name,
      color: r.palette[`team${team.colorIndex}`],
      points: view.holes.filter((hole) => team.members.includes(hole.id)).reduce((sum, hole) => sum + hole.p, 0),
      me: team.members.includes(ctx.myId),
    }));
  } else {
    rows = view.holes.map((hole) => {
      const player = ctx.players.find((entry) => entry.id === hole.id);
      return {
        name: player ? player.name : '', color: colorFor(player || { slot: 0 }, ctx.mode), points: hole.p, me: hole.id === ctx.myId,
      };
    });
  }
  rows.sort((a, b) => b.points - a.points);
  rows.forEach((row, index) => { row.place = index + 1; });
  const mine = rows.find((row) => row.me);
  const shown = rows.slice(0, 5);
  if (mine && !shown.includes(mine)) shown[4] = mine;
  const [x, y, w] = [rect.x + 32, rect.y + 32, 330];
  panel(r, x, y, w, 20 + shown.length * 40);
  shown.forEach((row, index) => {
    const cy = y + 30 + index * 40;
    if (row.me) {
      r.shape.roundRect(x + 8, cy - 19, w - 16, 38, 10, { fill: r.palette.surface2, outline: null, width: 0 });
    }
    r.text(String(row.place), x + 30, cy, {
      size: 22, weight: 700, align: 'center', baseline: 'middle', color: r.palette.textMuted,
    });
    r.shape.circle(x + 60, cy, 11, { fill: row.color, outline: r.palette.ink, width: 3 });
    r.text(row.name.length > 14 ? `${row.name.slice(0, 13)}…` : row.name, x + 82, cy, {
      size: 23, weight: 700, align: 'left', baseline: 'middle', color: row.me ? r.palette.accent : r.palette.text,
    });
    r.text(String(Math.round(row.points)), x + w - 22, cy, {
      font: 'display', size: 25, weight: 700, align: 'right', baseline: 'middle', color: r.palette.text,
    });
  });
}

function drawGrowth(r, hole, hud, rect) {
  const size = Math.round(hole.z);
  const [w, h] = [620, 104];
  const x = rect.x + rect.w / 2 - w / 2;
  const y = rect.y + rect.h - h - 28;
  panel(r, x, y, w, h);
  // Size badge.
  r.shape.circle(x + 58, y + h / 2, 38, { fill: r.palette.accent, outline: r.palette.ink, width: 4 });
  r.text(String(size), x + 58, y + h / 2 + 2, {
    font: 'display', size: 44, weight: 700, align: 'center', baseline: 'middle', color: r.palette.ink,
  });
  const top = size >= MAX_SIZE;
  const from = SIZE_POINTS[size - 1];
  const to = top ? from : SIZE_POINTS[size];
  const goal = top ? 1 : clamp((hole.p - from) / (to - from), 0, 1);
  hud.shown += (goal - hud.shown) * (goal < hud.shown ? 1 : 0.22);
  const [bx, bw] = [x + 116, top ? w - 146 : 290];
  r.text(top ? 'Everything is on the menu' : `${Math.max(0, Math.ceil(to - hole.p))} to size ${size + 1}`, bx, y + 30, {
    size: 23, weight: 700, align: 'left', baseline: 'middle', color: r.palette.text,
  });
  r.shape.roundRect(bx, y + 48, bw, 20, 10, { fill: r.palette.surface2, outline: null, width: 0 });
  r.shape.roundRect(bx, y + 48, Math.max(20, bw * hud.shown), 20, 10, { fill: r.palette.accent, outline: null, width: 0 });
  // Lunge readiness: a slim bar that fills up again.
  const ready = 1 - clamp((hole.cool || 0) / LUNGE_COOLDOWN, 0, 1);
  r.shape.roundRect(bx, y + 78, bw, 8, 4, { fill: r.palette.surface2, outline: null, width: 0 });
  r.shape.roundRect(bx, y + 78, Math.max(8, bw * ready), 8, 4, {
    fill: ready >= 1 ? r.palette.success : r.palette.textMuted, outline: null, width: 0,
  });
  if (!top) {
    const icons = TEASERS[size + 1] || [];
    r.text('Next', x + 442, y + 24, {
      size: 19, weight: 700, align: 'left', baseline: 'middle', color: r.palette.textMuted,
    });
    icons.slice(0, 3).forEach((model, index) => {
      drawSceneryModel(r, model, x + 452 + index * 58 + (3 - icons.length) * 20, y + 88, { size: 50, shadow: false });
    });
  }
}

function drawMinimap(r, view, ctx, town, rect, time) {
  const w = 220;
  const [x, y] = [rect.x + rect.w - w - 32, rect.y + rect.h - w - 32];
  const k = w / (town.edge * 2);
  const at = (px, py) => [x + (px + town.edge) * k, y + (py + town.edge) * k];
  r.shape.roundRect(x - 6, y - 6, w + 12, w + 12, 16, { fill: r.palette.surface, outline: null, width: 0, alpha: 0.86 });
  r.shape.roundRect(x, y, w, w, 12, { fill: mix(r.palette.stone, r.palette.surface2, 0.58), outline: null, width: 0 });
  for (const cell of town.cells) {
    const [cx, cy] = at(cell.x - BLOCK / 2, cell.y - BLOCK / 2);
    r.shape.roundRect(cx, cy, BLOCK * k, BLOCK * k, 3, {
      fill: GROUND_COLORS[BLOCKS[cell.kind].ground][0], outline: null, width: 0, alpha: 0.8,
    });
  }
  for (const hole of view.holes.slice().sort((a, b) => b.r - a.r)) {
    if (hole.out > 0) continue;
    const player = ctx.players.find((entry) => entry.id === hole.id);
    const [hx, hy] = at(hole.x, hole.y);
    r.shape.circle(clamp(hx, x + 6, x + w - 6), clamp(hy, y + 6, y + w - 6), Math.max(5, hole.r * k * 1.25), {
      fill: colorFor(player || { slot: 0 }, ctx.mode), outline: hole.id === ctx.myId ? r.palette.accent : r.palette.ink, width: 3,
    });
  }
  if (view.duck) {
    const [dx, dy] = at(view.duck[0], view.duck[1]);
    r.shape.circle(dx, dy, 10 + (time % 1) * 12, { fill: null, outline: alpha(r.palette.accent, 1 - (time % 1)), width: 3 });
    r.shape.circle(dx, dy, 7, { fill: r.palette.accent, outline: r.palette.ink, width: 3 });
  }
}

function drawPopups(r, hud, anchor, time) {
  hud.popups = hud.popups.filter((popup) => time - popup.touched < 0.95);
  if (!anchor) return;
  hud.popups.forEach((popup, index) => {
    const age = time - popup.touched;
    const born = clamp((time - popup.start) / 0.14, 0, 1);
    const fade = clamp((0.95 - age) / 0.35, 0, 1);
    const lift = (hud.popups.length - 1 - index) * 46 + age * 36;
    const loss = popup.points < 0;
    const size = 34 + Math.min(26, Math.abs(popup.points) / 12);
    r.text(`${loss ? '' : '+'}${Math.round(popup.points)}`, anchor.x, anchor.y - lift, {
      font: 'display',
      size: size * (0.7 + 0.3 * ease.outBack(born)) * (1 + Math.max(0, 0.12 - age) * 1.5),
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: loss ? r.palette.danger : r.palette.text,
      outline: r.palette.ink,
      alpha: fade,
    });
    const factor = comboMultiplier(popup.combo);
    if (!loss && factor > 1 && index === hud.popups.length - 1) {
      r.text(`x${factor}`, anchor.x + size * 1.15 + 26, anchor.y - lift - 14, {
        font: 'display', size: 28, weight: 700, align: 'center', baseline: 'middle', color: r.palette.accent, outline: r.palette.ink, alpha: fade,
      });
    }
  });
}

function drawBanner(r, hud, rect, time) {
  const { banner } = hud;
  if (!banner) return;
  const age = time - banner.start;
  if (age > banner.seconds) {
    hud.banner = null;
    return;
  }
  const show = clamp(age / 0.16, 0, 1) * clamp((banner.seconds - age) / 0.25, 0, 1);
  const icons = banner.icons || [];
  const textW = r.text.measure(banner.text, { font: 'display', size: 50, weight: 700 });
  const subW = banner.sub ? r.text.measure(banner.sub, { size: 25, weight: 700 }) : 0;
  const w = Math.max(textW, subW) + 80 + icons.length * 78;
  const h = banner.sub ? 116 : 84;
  const [cx, y] = [rect.x + rect.w / 2, rect.y + 104 - (1 - ease.outBack(clamp(age / 0.22, 0, 1))) * 30];
  const tx = cx - (icons.length * 78) / 2;
  r.ctx.save();
  r.ctx.globalAlpha *= show;
  panel(r, cx - w / 2, y, w, h, 0.9);
  r.text(banner.text, tx, y + 44, {
    font: 'display', size: 50, weight: 700, align: 'center', baseline: 'middle', color: banner.color || r.palette.accent,
  });
  if (banner.sub) {
    r.text(banner.sub, tx, y + 88, {
      size: 25, weight: 700, align: 'center', baseline: 'middle', color: r.palette.text,
    });
  }
  // What the new size can eat, right next to the text.
  icons.forEach((model, index) => {
    drawSceneryModel(r, model, cx + w / 2 - 58 - (icons.length - 1 - index) * 78, y + h - 14, { size: 62, shadow: false });
  });
  r.ctx.restore();
}

/**
 * Draw the size chips above the beans: red can eat you, green is food.
 * @param {object} r - The renderer kit.
 * @param {object} view - The snapshot.
 * @param {object} ctx - Render context.
 * @param {Function} project - World to screen.
 * @param {Map} records - Hole records.
 * @returns {void}
 */
function drawChips(r, view, ctx, project, records) {
  const me = view.holes.find((hole) => hole.id === ctx.myId);
  const mine = me && ctx.players.find((player) => player.id === ctx.myId);
  for (const hole of view.holes) {
    const record = records.get(hole.id);
    if (!record || hole.out > 0 || hole.id === ctx.myId) continue;
    const spot = project(record.x, record.top, record.y - record.r * 0.74);
    if (!spot) continue;
    const ally = mine && mine.team && mine.team === record.player.team;
    let color = r.palette.text;
    if (me && !ally && hole.z > me.z) color = r.palette.danger;
    else if (me && !ally && hole.z < me.z) color = r.palette.success;
    r.shape.roundRect(spot.x - 25, spot.y - 46, 50, 38, 12, { fill: r.palette.ink, outline: null, width: 0, alpha: 0.82 });
    r.text(String(Math.round(hole.z)), spot.x, spot.y - 26, {
      font: 'display', size: 28, weight: 700, align: 'center', baseline: 'middle', color,
    });
  }
}

/**
 * Draw the whole HUD during play.
 * @param {object} r - The renderer kit.
 * @param {object} view - The snapshot.
 * @param {object} ctx - Render context.
 * @param {object} info - hud, town, rect, time, project, records.
 * @returns {void}
 */
export function drawHud(r, view, ctx, info) {
  const {
    hud, town, rect, time, project, records,
  } = info;
  drawChips(r, view, ctx, project, records);
  const me = view.holes.find((hole) => hole.id === ctx.myId);
  if (me) {
    const record = records.get(me.id);
    const head = record && !(me.out > 0) ? project(record.x, record.top, record.y - record.r * 0.74) : null;
    if (head) r.youMarker.top(head.x, head.y + 58, { time });
    drawPopups(r, hud, head ? { x: head.x, y: head.y - 96 } : null, time);
    drawGrowth(r, me, hud, rect);
    if (me.out > 0) {
      const eater = ctx.players.find((player) => player.id === me.by);
      r.text(`Swallowed by ${eater ? eater.name : 'something'}`, rect.x + rect.w / 2, rect.y + rect.h * 0.4, {
        font: 'display', size: 60, weight: 700, align: 'center', baseline: 'middle', outline: r.palette.ink,
      });
      r.text(`Back in ${Math.ceil(me.out)}`, rect.x + rect.w / 2, rect.y + rect.h * 0.4 + 62, {
        size: 34, weight: 700, align: 'center', baseline: 'middle', color: r.palette.accent, outline: r.palette.ink,
      });
    }
  }
  drawLeaderboard(r, view, ctx, rect);
  drawMinimap(r, view, ctx, town, rect, time);
  drawBanner(r, hud, rect, time);
}

/**
 * The banner for reaching a size.
 * @param {number} size - The new size.
 * @returns {object} Banner options.
 */
export function sizeBanner(size) {
  const icons = (TEASERS[size] || []).filter((model) => MENU[model]);
  return { text: `Size ${size}`, icons, seconds: 1.7 };
}
