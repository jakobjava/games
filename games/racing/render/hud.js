// Screen-space HUD for Drift Derby: the big position and lap panel at
// the top left, the race clock at the top center, the boost meter at
// the bottom center and event banners below the clock. No name tags:
// karts are told apart by color and symbol.

import { clamp, ease } from '../../../src/engine/math.js';
import { alpha, palette } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { BOOST_DURATIONS, DRIFT_BOOST_THRESHOLDS, driftBoostLevel } from '../kart.js';
import { focusKart } from './karts.js';
import { activeBanner, ordinal, showBanner } from './effects.js';
import { ITEM_COLORS, ITEM_LABELS } from './pads.js';
import { boostLevelColor } from './track.js';

const lapMemory = { trackId: null, id: null, lap: 0 };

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
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

/**
 * Forget the final-lap detection memory.
 * @returns {void}
 */
export function resetHudMemory() {
  lapMemory.trackId = null;
  lapMemory.id = null;
  lapMemory.lap = 0;
}

/**
 * Format seconds as m:ss.
 * @param {number} seconds - Seconds left.
 * @returns {string} The formatted time.
 */
function formatTime(seconds) {
  const whole = Math.max(0, Math.ceil(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Format a lap time as m:ss.t, the way racing games show it.
 * @param {number} seconds - Seconds, or null for no time yet.
 * @returns {string} The formatted lap time, or a dash.
 */
export function formatLapTime(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '--:--.-';
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const secs = Math.floor((tenths % 600) / 10);
  return `${minutes}:${String(secs).padStart(2, '0')}.${tenths % 10}`;
}

/**
 * A dark HUD panel with its soft shadow.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The panel x.
 * @param {number} y - The panel y.
 * @param {number} width - The panel width.
 * @param {number} height - The panel height.
 * @returns {void}
 */
function drawPanel(r, x, y, width, height) {
  r.shape.roundRect(x + 4, y + 6, width, height, 16, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.3,
  });
  r.shape.roundRect(x, y, width, height, 16, {
    fill: alpha(palette.surface, 0.94), outline: null, width: 0,
  });
}

/**
 * Show the final lap banner when the focus kart starts its last lap.
 * @param {object} focus - The focus kart, or null.
 * @param {object} view - The interpolated snapshot.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function noteFinalLap(focus, view, now) {
  if (!focus) return;
  if (lapMemory.trackId !== view.trackId || lapMemory.id !== focus.id) {
    lapMemory.trackId = view.trackId;
    lapMemory.id = focus.id;
    lapMemory.lap = focus.lap || 0;
    return;
  }
  const laps = view.laps || 3;
  if (!focus.fin && laps > 1 && (focus.lap || 0) >= laps && lapMemory.lap < laps) {
    showBanner('Final lap', `Lap ${laps} of ${laps}`, palette.accent, now);
    sfx.play('go', { volume: 0.5, pitch: 1.05 });
  }
  lapMemory.lap = focus.lap || 0;
}

/**
 * The gap behind the leader in whole metres, from progress values.
 * @param {object} view - The interpolated snapshot.
 * @param {object} focus - The focus kart.
 * @returns {?number} The gap, or null when leading or finished.
 */
function gapBehind(view, focus) {
  if (!focus || focus.fin || (focus.pos || 99) <= 1) return null;
  let leaderProg = focus.prog || 0;
  for (const kart of view.karts || []) {
    leaderProg = Math.max(leaderProg, kart.prog || 0);
  }
  const gap = Math.round((leaderProg - (focus.prog || 0)) / 10);
  return gap > 0 ? gap : null;
}

/**
 * Draw the position and lap panel at the top left.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} focus - The focus kart, or null.
 * @returns {void}
 */
function drawPositionPanel(r, view, focus) {
  const rect = visibleRect(r);
  const panelX = rect.x + 24;
  const panelY = rect.y + 24;
  const panelW = 380;
  const panelH = 152;
  drawPanel(r, panelX, panelY, panelW, panelH);
  if (!focus) return;
  const place = clamp(Math.round(focus.pos || 1), 1, 8);
  const placeText = ordinal(place);
  const count = (view.karts || []).length || place;
  const placeColor = place === 1 ? palette.accent : palette.text;
  r.text(placeText, panelX + 26, panelY + panelH / 2 + 2, {
    size: 62, font: 'display', weight: 700, align: 'left', baseline: 'middle', color: placeColor,
  });
  let suffixX = panelX + 26 + 118;
  if (r.text && typeof r.text.measure === 'function') {
    suffixX = panelX + 26 + r.text.measure(placeText, { size: 62, font: 'display', weight: 700 }) + 8;
  }
  r.text(`/ ${count}`, suffixX, panelY + panelH / 2 + 14, {
    size: 28, font: 'display', weight: 700, align: 'left', baseline: 'middle', color: palette.textMuted,
  });

  const dividerX = panelX + 196;
  r.shape.line([
    { x: dividerX, y: panelY + 18 },
    { x: dividerX, y: panelY + panelH - 18 },
  ], { outline: palette.surface2, width: 4 });

  const laps = view.laps || 3;
  const lapText = focus.fin ? 'Finished' : `Lap ${focus.lap || 1}/${laps}`;
  r.text(lapText, dividerX + 22, panelY + 38, {
    size: 30, font: 'display', weight: 700, align: 'left', baseline: 'middle', color: palette.text,
    maxWidth: panelW - 218,
  });
  const gap = gapBehind(view, focus);
  let subText = null;
  let subColor = palette.textMuted;
  if (focus.fin) subText = 'Race complete';
  else if (place === 1) {
    subText = 'Leading';
    subColor = palette.success;
  } else if (gap !== null) subText = `${gap} m behind`;
  if (subText) {
    r.text(subText, dividerX + 22, panelY + 70, {
      size: 21, weight: 800, align: 'left', baseline: 'middle', color: subColor,
      maxWidth: panelW - 218,
    });
  }

  // Current and best lap times, so a driver can chase the bots' pace.
  r.shape.line([
    { x: dividerX + 22, y: panelY + 88 },
    { x: panelX + panelW - 22, y: panelY + 88 },
  ], { outline: palette.surface2, width: 3 });
  if (focus.fin) {
    r.text(`Best lap ${formatLapTime(focus.best)}`, dividerX + 22, panelY + 118, {
      size: 23, weight: 800, align: 'left', baseline: 'middle', color: palette.accent,
      maxWidth: panelW - 218,
    });
  } else {
    r.text(`Lap ${formatLapTime(focus.lt)}`, dividerX + 22, panelY + 108, {
      size: 23, weight: 800, align: 'left', baseline: 'middle', color: palette.text,
      maxWidth: panelW - 218,
    });
    r.text(`Best ${formatLapTime(focus.best)}`, dividerX + 22, panelY + 134, {
      size: 21, weight: 800, align: 'left', baseline: 'middle', color: palette.textMuted,
      maxWidth: panelW - 218,
    });
  }
}

/**
 * Draw the race clock panel at the top center.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} track - The runtime track.
 * @param {object} focus - The focus kart, or null.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawClockPanel(r, view, track, focus, now) {
  const anyFinished = (view.karts || []).some((kart) => kart.fin);
  const timeText = formatTime(view.timeLeft);
  const subText = anyFinished ? (focus && focus.fin ? 'Finished' : 'Finish window') : track.name;
  let timeW = timeText.length * 24;
  let subW = subText.length * 11;
  if (r.text && typeof r.text.measure === 'function') {
    timeW = r.text.measure(timeText, { size: 42, font: 'display', weight: 700 });
    subW = r.text.measure(subText, { size: 19, weight: 800 });
  }
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const panelW = clamp(Math.max(timeW, subW) + 64, 230, 460);
  const panelH = 84;
  const panelX = centreX - panelW / 2;
  drawPanel(r, panelX, rect.y + 24, panelW, panelH);
  const urgent = anyFinished && !focus?.fin && (view.timeLeft || 0) <= 20;
  let timeAlpha = 1;
  if (urgent && (view.timeLeft || 0) <= 10) timeAlpha = 0.8 + 0.2 * Math.sin(now * 5);
  r.text(subText, centreX, rect.y + 46, {
    size: 19, weight: 800, align: 'center', baseline: 'middle', color: palette.textMuted,
    maxWidth: panelW - 32, alpha: timeAlpha,
  });
  r.text(timeText, centreX, rect.y + 80, {
    size: 42, font: 'display', weight: 700, align: 'center', baseline: 'middle',
    color: urgent ? palette.danger : palette.text, alpha: timeAlpha,
  });
}

/**
 * Draw the active event banner under the clock, when one is showing.
 * @param {object} r - The renderer drawing kit.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawBanner(r, now) {
  const current = activeBanner(now);
  if (!current) return;
  const fadeIn = ease.outCubic(clamp(current.age / 0.2, 0, 1));
  const fadeOut = current.age > 2.3 ? clamp((2.8 - current.age) / 0.5, 0, 1) : 1;
  const bannerAlpha = fadeIn * fadeOut;
  if (bannerAlpha <= 0) return;
  let titleW = current.text.length * 28;
  let subW = current.sub.length * 13;
  if (r.text && typeof r.text.measure === 'function') {
    titleW = r.text.measure(current.text, { size: 54, font: 'display', weight: 700 });
    if (current.sub) subW = r.text.measure(current.sub, { size: 24, weight: 800 });
  }
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const panelW = clamp(Math.max(titleW, subW) + 110, 380, 760);
  const panelH = current.sub ? 118 : 96;
  const panelX = centreX - panelW / 2;
  const panelY = rect.y + 126;
  const pop = ease.outBack(clamp(current.age / 0.28, 0, 1));
  const scaleValue = 0.92 + 0.08 * pop;
  r.ctx.save();
  r.ctx.translate(centreX, panelY + panelH / 2);
  r.ctx.scale(scaleValue, scaleValue);
  r.ctx.translate(-centreX, -(panelY + panelH / 2));
  r.shape.roundRect(panelX + 4, panelY + 6, panelW, panelH, 18, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.35 * bannerAlpha,
  });
  r.shape.roundRect(panelX, panelY, panelW, panelH, 18, {
    fill: alpha(palette.surface, 0.96), outline: null, width: 0, alpha: bannerAlpha,
  });
  r.shape.roundRect(panelX + 14, panelY + 16, 10, panelH - 32, 5, {
    fill: current.color, outline: null, width: 0, alpha: bannerAlpha,
  });
  const titleY = current.sub ? panelY + 48 : panelY + panelH / 2 + 2;
  r.text(current.text, centreX, titleY, {
    size: 54, font: 'display', weight: 700, align: 'center', baseline: 'middle',
    color: current.color, alpha: bannerAlpha, maxWidth: panelW - 80,
  });
  if (current.sub) {
    r.text(current.sub, centreX, panelY + 92, {
      size: 24, weight: 800, align: 'center', baseline: 'middle',
      color: palette.textMuted, alpha: bannerAlpha, maxWidth: panelW - 80,
    });
  }
  r.ctx.restore();
}

/**
 * Draw the boost meter at the bottom center: drift charge with segment
 * ticks at each boost threshold while drifting, draining while boosting.
 * @param {object} r - The renderer drawing kit.
 * @param {object} focus - The focus kart, or null.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawBoostMeter(r, focus, now) {
  if (!focus) return;
  const rect = visibleRect(r);
  const panelW = 410;
  const panelH = 48;
  const panelX = rect.x + rect.w / 2 - panelW / 2;
  const panelY = rect.y + rect.h - 72;
  drawPanel(r, panelX, panelY, panelW, panelH);
  r.text('Boost', panelX + 20, panelY + panelH / 2 + 1, {
    size: 22, weight: 800, align: 'left', baseline: 'middle', color: palette.textMuted,
  });
  const barX = panelX + 96;
  const barW = panelW - 96 - 20;
  const barH = 18;
  const barY = panelY + (panelH - barH) / 2;
  r.shape.roundRect(barX, barY, barW, barH, 9, {
    fill: palette.void, outline: null, width: 0, alpha: 0.55,
  });

  let fraction = 0;
  let color = palette.accent;
  let fillAlpha = 1;
  if (focus.drift) {
    const charge = clamp((focus.d || 0) / DRIFT_BOOST_THRESHOLDS[2], 0, 1);
    fraction = charge;
    const level = driftBoostLevel(focus.d || 0);
    color = level > 0 ? boostLevelColor(level) : palette.accent;
    fillAlpha = level > 0 ? 1 : 0.55;
    if (level >= 3) fillAlpha = 0.85 + 0.15 * Math.sin(now * 6);
  } else if ((focus.b || 0) > 0) {
    const level = clamp(Math.round(focus.bl || 1), 1, 3);
    const duration = BOOST_DURATIONS[level] || 1;
    fraction = clamp((focus.b || 0) / duration, 0, 1);
    color = boostLevelColor(level);
  } else if ((focus.ss || 0) > 0.02) {
    // Slipstream charge: an ice bar that fills while drafting.
    fraction = clamp(focus.ss, 0, 1);
    color = palette.ice;
  }
  if (fraction > 0.01) {
    r.shape.roundRect(barX + 3, barY + 3, Math.max(12, (barW - 6) * fraction), barH - 6, 6, {
      fill: color, outline: null, width: 0, alpha: fillAlpha,
    });
  }
  for (const tickFraction of [1 / 3, 2 / 3]) {
    const tickX = barX + barW * tickFraction;
    r.shape.line([
      { x: tickX, y: barY + 2 },
      { x: tickX, y: barY + barH - 2 },
    ], { outline: palette.textMuted, width: 3, alpha: 0.55 });
  }
  drawItemPanel(r, focus, panelX + panelW + 14, panelY, 196, panelH);
}

/**
 * The item slot beside the boost meter: what is held, the key that
 * uses it, or the shield/magnet timer already running.
 * @param {object} r - The renderer drawing kit.
 * @param {object} focus - The focus kart, or null.
 * @param {number} x - Panel x.
 * @param {number} y - Panel y.
 * @param {number} width - Panel width.
 * @param {number} height - Panel height.
 * @returns {void}
 */
function drawItemPanel(r, focus, x, y, width, height) {
  drawPanel(r, x, y, width, height);
  const midY = y + height / 2 + 1;
  const code = focus && typeof focus.it === 'string' ? focus.it : null;
  if (code && ITEM_LABELS[code]) {
    r.shape.roundRect(x + 16, midY - 13, 26, 26, 8, {
      fill: ITEM_COLORS[code] || palette.accent, outline: palette.ink, width: 3,
    });
    r.text(ITEM_LABELS[code].charAt(0), x + 29, midY + 1, {
      size: 17, font: 'display', weight: 700, align: 'center', baseline: 'middle',
      color: palette.ink,
    });
    r.text(ITEM_LABELS[code], x + 52, midY, {
      size: 21, weight: 800, align: 'left', baseline: 'middle', color: palette.text,
      maxWidth: width - 96,
    });
    r.text('E', x + width - 16, midY + 1, {
      size: 20, font: 'display', weight: 700, align: 'right', baseline: 'middle',
      color: palette.accent,
    });
    return;
  }
  let label = 'No item';
  let color = palette.textMuted;
  if (focus && (focus.sh || 0) > 0) {
    label = `Shield ${Math.ceil(focus.sh)}s`;
    color = palette.p6;
  } else if (focus && (focus.mg || 0) > 0) {
    label = `Magnet ${Math.ceil(focus.mg)}s`;
    color = palette.danger;
  } else if (focus && (focus.ss || 0) > 0.02) {
    label = 'Drafting';
    color = palette.ice;
  }
  r.text(label, x + 18, midY, {
    size: 21, weight: 800, align: 'left', baseline: 'middle', color,
    maxWidth: width - 36,
  });
}

/**
 * Draw the whole Drift Derby HUD in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} track - The runtime track.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawHud(r, view, ctx, track, now) {
  const focus = focusKart(view, ctx);
  noteFinalLap(focus, view, now);
  const draw = () => {
    drawPositionPanel(r, view, focus);
    drawClockPanel(r, view, track, focus, now);
    drawBoostMeter(r, focus, now);
    drawBanner(r, now);
  };
  if (typeof r.screenSpace === 'function') r.screenSpace(draw);
  else draw();
}
