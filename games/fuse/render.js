// Placeholder renderer for Hot Fuse (part A). The real look lands in part
// B; this only draws the arena, obstacles, avatars and a bomb marker with
// palette colors so the game is playable headless and in preview.

import { getLayout } from './arena.js';

/**
 * Draw one placeholder frame: arena floor and obstacles, players with the
 * bomb held above its carrier, and a still-in count in the top left.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderFuse(r, view, ctx) {
  if (!r || !view || !r.ctx) {
    return;
  }
  const palette = r.palette;
  const layout = getLayout(view.layout);

  r.shape.rect(0, 0, 1920, 1080, { fill: palette.night });
  r.shape.roundRect(110, 90, 1700, 900, 140, { fill: palette.grass });

  for (const obstacle of layout.obstacles) {
    const fill = obstacle.kind === 'pond'
      ? palette.water
      : (obstacle.kind === 'bush' ? palette.grass : palette.stone);
    r.shape.circle(obstacle.x, obstacle.y, obstacle.r, {
      fill,
      outline: obstacle.kind === 'pond' ? palette.water : palette.ink,
      width: 3,
    });
  }

  const bombs = Array.isArray(view.bombs) ? view.bombs : [];
  const carrierByPlayer = new Map();
  for (const bomb of bombs) {
    if (bomb.carrierId) {
      carrierByPlayer.set(bomb.carrierId, bomb);
    }
  }

  const players = Array.isArray(view.players) ? view.players : [];
  let alive = 0;
  for (const player of players) {
    if (player.out) {
      continue;
    }
    alive += 1;
    if (typeof r.shadow === 'function') {
      r.shadow(player.x, player.y + 26, 30);
    }
  }

  const infoById = new Map();
  for (const info of (ctx && ctx.players) || []) {
    infoById.set(info.id, info);
  }
  for (const player of players) {
    if (player.out || !infoById.has(player.id)) {
      continue;
    }
    const isMe = Boolean(ctx && ctx.myId === player.id);
    if (isMe && r.youMarker && typeof r.youMarker.ground === 'function') {
      r.youMarker.ground(player.x, player.y, {});
    } else if (isMe && typeof r.youMarker === 'function') {
      r.youMarker(player.x, player.y, {});
    }
    r.avatar(player.x, player.y, {
      player: infoById.get(player.id),
      facing: player.facing || 0,
      expression: 'normal',
    });
    if (isMe && r.youMarker && typeof r.youMarker.top === 'function') {
      r.youMarker.top(player.x, player.y, {});
    }
    if (carrierByPlayer.has(player.id)) {
      r.shape.circle(player.x, player.y - 56, 16, {
        fill: palette.danger,
        outline: palette.ink,
        width: 3,
      });
    }
  }

  r.text(`Still in: ${alive}`, 140, 130, {
    size: 32, align: 'left', color: palette.text,
  });
}

/**
 * Placeholder event handler: part B adds particles, shake and sound.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onFuseEvent(r, event, ctx) {
  void r;
  void event;
  void ctx;
}
