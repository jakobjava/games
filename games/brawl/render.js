import { colorFor } from '../../src/gfx/palette.js';
import { CENTER_X, CENTER_Y, TILE_SIZE, createTiles, tileCenter } from './island.js';

const WIDTH = 1920;
const HEIGHT = 1080;
const tileLayout = createTiles();

/**
 * Points of a pointy-top hexagon tile.
 * @param {number} cx - Center x.
 * @param {number} cy - Center y.
 * @param {number} size - Hexagon size.
 * @returns {Array<{x: number, y: number}>} Corner points in order.
 */
function hexPoints(cx, cy, size) {
  const points = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 3;
    points.push({ x: cx + Math.cos(angle) * size, y: cy + Math.sin(angle) * size });
  }
  return points;
}

/**
 * Draw the placeholder arena: hex tiles, simple player discs and damage text.
 * The real graphics arrive in the follow-up render task.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderPlaceholder(r, view, ctx) {
  r.shape.rect(0, 0, WIDTH, HEIGHT, { fill: r.palette.void, outline: null, width: 0 });
  const states = typeof view.tiles === 'string' ? view.tiles : '';

  for (let i = 0; i < tileLayout.length; i += 1) {
    const tile = tileLayout[i];
    const stateChar = states[i] || 'i';
    if (stateChar === 'g') {
      continue;
    }
    const center = tileCenter(tile.q, tile.r);
    const size = stateChar === 'f' ? TILE_SIZE * 0.7 : TILE_SIZE - 2;
    const fill = stateChar === 'c'
      ? r.palette.danger
      : ((tile.q + tile.r) % 2 === 0 ? r.palette.stone : r.palette.grass);
    const opts = stateChar === 'f'
      ? { fill, outline: null, width: 0, alpha: 0.55 }
      : { fill, outline: null, width: 0 };
    r.shape.polygon(hexPoints(center.x, center.y, size), opts);
  }

  const infoById = new Map();
  for (const info of ctx.players || []) {
    infoById.set(info.id, info);
  }

  for (const player of view.players || []) {
    if (player.out) {
      continue;
    }
    const info = infoById.get(player.id);
    const fill = info ? colorFor(info, ctx.mode) : r.palette.accent;
    const radius = player.falling ? 18 : 28;
    if (typeof r.shadow === 'function') {
      r.shadow(player.x, player.y, radius);
    }
    r.shape.circle(player.x, player.y, radius, { fill, width: 5 });
    const noseX = player.x + Math.cos(player.facing) * radius;
    const noseY = player.y + Math.sin(player.facing) * radius;
    r.shape.circle(noseX, noseY, 6, { fill: r.palette.text, width: 3 });
    const damageText = `${Math.round(player.damage)}%`;
    const damageColor = player.damage > 100 ? r.palette.danger : r.palette.text;
    r.text(damageText, player.x, player.y - radius - 14, {
      size: 24, weight: 700, align: 'center', color: damageColor,
    });
    if (info && typeof r.nameTag === 'function') {
      r.nameTag(player.x, player.y - radius - 44, info);
    } else if (info) {
      r.text(info.name, player.x, player.y - radius - 44, {
        size: 24, weight: 700, align: 'center', color: r.palette.text,
      });
    }
  }

  if (typeof view.timeLeft === 'number') {
    r.text(`${Math.ceil(view.timeLeft)}`, CENTER_X, 52, {
      size: 36, weight: 700, align: 'center', color: r.palette.text,
    });
  }
}
