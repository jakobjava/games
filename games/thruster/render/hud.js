// Screen-space HUD: flying count and distance top-left, the round
// timer top-center, the local shield status bottom-center, and the
// left-edge danger glow. No name tags (fast action): ships are told
// apart by colour and symbol, with dots in the panel for the field.

import { alpha, colorFor, palette } from '../../../src/gfx/palette.js';

const SCREEN_W = 1920;
const SCREEN_H = 1080;
const DANGER_RANGE = 420;

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: SCREEN_W, h: SCREEN_H };
}

/**
 * Measure text width with the kit when available.
 * @param {object} r - The renderer drawing kit.
 * @param {string} text - The text.
 * @param {number} size - The font size.
 * @returns {number} The width in pixels.
 */
function measure(r, text, size) {
  if (r.text && typeof r.text.measure === 'function') {
    return r.text.measure(text, { size, weight: 800 });
  }
  return text.length * size * 0.55;
}

/**
 * Format seconds as M:SS for the round timer.
 * @param {number} seconds - Seconds remaining.
 * @returns {string} The formatted time.
 */
function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds || 0));
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

/**
 * Find a participant info object by id.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @returns {?object} The participant, or null.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || null;
}

/** Seconds of play the one-line start hint stays up. */
export const START_HINT_SECONDS = 4.5;

/**
 * The one-line instruction, trusted verbatim on the intro card, in the
 * first seconds of play and in the README.
 * @returns {string} The instruction line.
 */
export function thrusterInstruction() {
  return 'Tap to thrust up. Stay right of the red edge.';
}

/**
 * Draw the pulsing danger edge at the left of the screen: the exact line
 * where a ship is eliminated. A calm baseline line is always there (so
 * new players learn where the edge is before they are near it); the glow
 * and chevrons grow as the local ship approaches it.
 * @param {object} r - The renderer drawing kit.
 * @param {?object} mine - The local ship screen info, or null.
 * @param {number} time - The render clock in seconds.
 * @returns {void}
 */
export function drawDangerEdge(r, mine, time) {
  const rect = visibleRect(r);
  const near = Boolean(mine && mine.gap < DANGER_RANGE);
  const strength = near ? 1 - Math.max(0, mine.gap) / DANGER_RANGE : 0;
  const pulse = 0.8 + 0.2 * Math.sin(time * 7);
  // Always-on baseline: a thin danger line with small teeth pointing
  // into the safe side, marking the elimination edge at all times.
  r.shape.rect(rect.x, rect.y, 4, rect.h, {
    fill: alpha(palette.danger, 0.4 + 0.35 * strength), outline: null, width: 0,
  });
  for (let y = rect.y + 30; y < rect.y + rect.h - 20; y += 92) {
    r.shape.polygon([
      { x: rect.x + 4, y }, { x: rect.x + 18, y: y + 9 }, { x: rect.x + 4, y: y + 18 },
    ], { fill: alpha(palette.danger, 0.35 + 0.3 * strength), outline: null, width: 0 });
  }
  if (!near) {
    return;
  }
  const width = 26 + strength * 84;
  r.shape.rect(rect.x, rect.y, width, rect.h, {
    fill: alpha(palette.danger, 0.2 * strength * pulse), outline: null, width: 0,
  });
  r.shape.rect(rect.x, rect.y, 2 + strength * 5, rect.h, {
    fill: alpha(palette.danger, 0.65 * strength * pulse), outline: null, width: 0,
  });
  // Three chevrons pointing away from the edge, breathing with the pulse.
  const chevronAlpha = 0.35 + 0.5 * strength * pulse;
  for (let index = 0; index < 3; index += 1) {
    const baseX = rect.x + width + 14 + index * 34;
    const midY = rect.y + rect.h / 2;
    for (const offsetY of [-190, 0, 190]) {
      const y = midY + offsetY + Math.sin(time * 7 + index * 0.7) * 4;
      r.shape.line([
        { x: baseX, y: y - 17 }, { x: baseX + 17, y }, { x: baseX, y: y + 17 },
      ], { fill: null, outline: alpha(palette.danger, chevronAlpha), width: 6 });
    }
  }
}

/**
 * Draw the one-line instruction for the first seconds of play, fading
 * out as the round settles. Nothing is drawn later in the round.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render clock in seconds.
 * @returns {void}
 */
export function drawStartHint(r, view, time) {
  void time;
  const t = view && typeof view.time === 'number' ? view.time : 0;
  if (t < 0 || t > START_HINT_SECONDS || !view || view.phase !== 'play') {
    return;
  }
  const rect = visibleRect(r);
  const fade = t < START_HINT_SECONDS - 1 ? 1 : Math.max(0, (START_HINT_SECONDS - t));
  const cx = rect.x + rect.w / 2;
  const y = rect.y + 150;
  const text = thrusterInstruction();
  const width = measure(r, text, 40) + 72;
  r.shape.roundRect(cx - width / 2, y - 36, width, 72, 16, {
    fill: alpha(palette.surface, 0.82 * fade), outline: null, width: 0,
  });
  r.text(text, cx, y + 2, {
    font: 'display', size: 40, weight: 700, align: 'center', baseline: 'middle',
    color: palette.text, alpha: fade,
  });
}

/**
 * Draw the one-line instruction on the framework's intro card.
 * @param {object} r - The renderer drawing kit.
 * @returns {void}
 */
export function drawThrusterIntroHint(r) {
  if (!r || !r.text) {
    return;
  }
  const rect = visibleRect(r);
  r.text(thrusterInstruction(), rect.x + rect.w / 2, rect.y + rect.h - 64, {
    size: 30, weight: 800, align: 'center', baseline: 'middle',
    color: palette.accent,
  });
}

/**
 * Draw the in-play HUD panels (not during the finale).
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {?object} mine - The local ship screen info, or null.
 * @returns {void}
 */
export function drawHud(r, view, ctx, mine, time = 0) {
  const rect = visibleRect(r);
  const mode = (ctx && ctx.mode) || 'ffa';
  drawStartHint(r, view, time);

  // Top-left: ships still flying and the leader distance, with a dot
  // per ship still in the race.
  const flyingText = `${view.alive || 0} flying`;
  const distText = `${view.dist || 0} m`;
  const panelW = Math.max(Math.max(measure(r, flyingText, 34), measure(r, distText, 26)) + 96, 384);
  r.shape.roundRect(rect.x + 28, rect.y + 24, panelW, 104, 16, {
    fill: alpha(palette.surface, 0.82), outline: null, width: 0,
  });
  r.text(flyingText, rect.x + 52, rect.y + 62, {
    font: 'display', size: 34, weight: 700, align: 'left', baseline: 'middle',
    color: palette.text,
  });
  r.text(distText, rect.x + 52, rect.y + 100, {
    size: 26, weight: 800, align: 'left', baseline: 'middle',
    color: palette.textMuted,
  });
  const ships = view.ships || [];
  ships.forEach((ship, index) => {
    const info = infoOf(ctx, ship.id);
    const color = info ? colorFor(info, mode) : palette.accent;
    const dotX = rect.x + panelW - 24 - (ships.length - 1 - index) * 24;
    r.shape.circle(dotX, rect.y + 100, 7, {
      fill: ship.out ? alpha(palette.textMuted, 0.3) : color,
      outline: ship.id === (ctx && ctx.myId) ? palette.accent : palette.ink,
      width: ship.id === (ctx && ctx.myId) ? 3 : 2,
    });
  });

  // Top-center: the round timer (the game draws its own).
  const timeText = formatTime(view.timeLeft || 0);
  const urgent = (view.timeLeft || 0) <= 10 && view.phase === 'play';
  r.text(timeText, rect.x + rect.w / 2, rect.y + 58, {
    font: 'display', size: 52, weight: 700, align: 'center', baseline: 'middle',
    color: urgent ? palette.danger : palette.text,
    outline: { color: palette.ink, width: 11 },
  });

  // Bottom-center: the local ship's shield status.
  if (mine && mine.ship) {
    const shieldUp = Boolean(mine.ship.sh);
    const label = shieldUp ? 'Shield up' : 'No shield';
    const chipW = measure(r, label, 27) + 86;
    const chipX = rect.x + rect.w / 2 - chipW / 2;
    const chipY = rect.y + rect.h - 78;
    r.shape.roundRect(chipX, chipY, chipW, 52, 16, {
      fill: alpha(palette.surface, 0.82), outline: null, width: 0,
    });
    const glyphX = chipX + 34;
    const glyphY = chipY + 26;
    r.shape.polygon([
      { x: glyphX, y: glyphY - 14 }, { x: glyphX + 11, y: glyphY - 8 },
      { x: glyphX + 11, y: glyphY + 2 }, { x: glyphX, y: glyphY + 15 },
      { x: glyphX - 11, y: glyphY + 2 }, { x: glyphX - 11, y: glyphY - 8 },
    ], {
      fill: shieldUp ? palette.success : alpha(palette.surface2, 0.9),
      outline: shieldUp ? palette.ink : palette.textMuted,
      width: 3,
    });
    r.text(label, glyphX + 22, chipY + 27, {
      size: 27, weight: 800, align: 'left', baseline: 'middle',
      color: shieldUp ? palette.success : palette.textMuted,
    });
  }
}
