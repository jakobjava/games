// The track minimap for Drift Derby: the circuit outline with every
// kart as a colored dot, the local kart larger inside an accent ring.
// It sits at the top right, just below the framework event feed area so
// feed lines never cover it.

import { alpha, colorFor, palette } from '../../../src/gfx/palette.js';
import { strokePoints } from './paint.js';
import { surfaceColor, themeForTrack } from './track.js';

const PANEL_W = 336;
const PANEL_H = 210;
const PANEL_Y = 198;
const PANEL_PAD = 18;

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
 * Participant info for a kart id, with a slot 0 fallback.
 * @param {object} ctx - The render context.
 * @param {string} id - The kart id.
 * @returns {object} The player info.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || { id, slot: 0, team: null };
}

/**
 * Draw the minimap panel in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} track - The runtime track.
 * @param {object} extras - The track extras.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawMinimap(r, view, ctx, track, extras, now) {
  if (!r || !view || !track || !extras) return;
  const draw = () => {
    const theme = themeForTrack(track);
    const rect = visibleRect(r);
    const panelX = rect.x + rect.w - PANEL_W - 24;
    const panelY = rect.y + PANEL_Y;
    r.shape.roundRect(panelX + 4, panelY + 6, PANEL_W, PANEL_H, 16, {
      fill: palette.ink, outline: null, width: 0, alpha: 0.3,
    });
    r.shape.roundRect(panelX, panelY, PANEL_W, PANEL_H, 16, {
      fill: alpha(palette.surface, 0.94), outline: null, width: 0,
    });

    const innerW = PANEL_W - PANEL_PAD * 2;
    const innerH = PANEL_H - PANEL_PAD * 2;
    const scale = Math.min(innerW / track.bounds.width, innerH / track.bounds.height);
    const mapW = track.bounds.width * scale;
    const mapH = track.bounds.height * scale;
    const mapX = panelX + PANEL_PAD + (innerW - mapW) / 2;
    const mapY = panelY + PANEL_PAD + (innerH - mapH) / 2;
    const toMapX = (x) => mapX + (x - track.bounds.minX) * scale;
    const toMapY = (y) => mapY + (y - track.bounds.minY) * scale;

    const ctx2d = r.ctx;
    ctx2d.save();
    ctx2d.translate(mapX - track.bounds.minX * scale, mapY - track.bounds.minY * scale);
    ctx2d.scale(scale, scale);
    const roadWidth = 340;
    strokePoints(ctx2d, extras.center, roadWidth * 1.22, palette.ink, { close: true, alpha: 0.9 });
    strokePoints(ctx2d, extras.center, roadWidth, theme.road, { close: true });
    for (const shortcut of extras.shortcuts) {
      strokePoints(ctx2d, shortcut.points, shortcut.w * 1.7, surfaceColor(shortcut.surface), { alpha: 0.95 });
    }
    // Raised sections read as a distinct band over the ground road:
    // pale parapet with a dashed accent centre, so both levels of a
    // crossing stay tellable apart at minimap size.
    for (const segment of extras.elevatedSegments || []) {
      strokePoints(ctx2d, segment.points, 500, palette.ink, { alpha: 0.9 });
      strokePoints(ctx2d, segment.points, 420, theme.wallLight, { alpha: 0.95 });
      strokePoints(ctx2d, segment.points, 90, palette.accent, { dash: [110, 70], alpha: 0.9 });
    }
    const start = extras.start;
    strokePoints(ctx2d, [
      { x: start.x - start.nx * start.half * 0.62, y: start.y - start.ny * start.half * 0.62 },
      { x: start.x + start.nx * start.half * 0.62, y: start.y + start.ny * start.half * 0.62 },
    ], 55, palette.accent);
    ctx2d.restore();

    const karts = view.karts || [];
    const ordered = karts
      .filter((kart) => !ctx || kart.id !== ctx.myId)
      .concat(karts.filter((kart) => ctx && kart.id === ctx.myId));
    for (const kart of ordered) {
      const info = infoOf(ctx, kart.id);
      const isMine = Boolean(ctx && kart.id === ctx.myId);
      const dotX = toMapX(kart.x);
      const dotY = toMapY(kart.y);
      const raised = Math.round(typeof kart.lvl === 'number' ? kart.lvl : 0) > 0;
      if (raised) {
        r.shape.circle(dotX, dotY, 11, {
          fill: null, outline: palette.text, width: 3.5, alpha: 0.95,
        });
      }
      if (isMine) {
        const pulse = 0.75 + 0.25 * Math.sin(now * 4);
        r.shape.circle(dotX, dotY, 13, {
          fill: null, outline: palette.accent, width: 3, alpha: pulse,
        });
      }
      r.shape.circle(dotX, dotY, isMine ? 8.5 : 6, {
        fill: colorFor(info, ctx.mode), outline: palette.ink, width: 2,
      });
      if (kart.fin) {
        r.shape.circle(dotX, dotY, 2.4, { fill: palette.text, outline: null, width: 0 });
      }
    }
  };
  if (typeof r.screenSpace === 'function') r.screenSpace(draw);
  else draw();
}
