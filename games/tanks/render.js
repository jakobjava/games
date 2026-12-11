// Placeholder renderer for part A: flat arena, wall blocks, simple tanks
// with turrets, shells and mines, plus the round HUD. Part B replaces
// this with the full look and effects.

import { colorFor } from '../../src/gfx/palette.js';
import {
  ARENA_X, ARENA_Y, MAZE_HEIGHT, MAZE_WIDTH, wallsFromCode,
} from './maze.js';
import { SHELL_RADIUS } from './shells.js';
import { MINE_RADIUS } from './combat.js';
import { TANK_RADIUS } from './movement.js';

let cachedCode = null;
let cachedWalls = [];

/**
 * Wall rectangles for a wall code, rebuilt only when the code changes.
 * @param {string} code - The wall code from the view.
 * @returns {Array<object>} Wall rectangles.
 */
function wallsFor(code) {
  if (code !== cachedCode) {
    cachedCode = code;
    cachedWalls = wallsFromCode(code || '');
  }
  return cachedWalls;
}

/**
 * Draw one frame of the placeholder scene.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderTanks(r, view, ctx) {
  if (!r || !view) {
    return;
  }
  const palette = r.palette;
  const players = (ctx && ctx.players) || [];
  const playerById = new Map(players.map((player) => [player.id, player]));

  r.shape.rect(ARENA_X, ARENA_Y, MAZE_WIDTH, MAZE_HEIGHT, {
    fill: palette.surface,
    outline: null,
  });

  for (const wall of wallsFor(view.walls)) {
    r.shape.rect(wall.x, wall.y, wall.w, wall.h, {
      fill: palette.stone,
      outline: null,
    });
  }

  for (const mine of view.mines || []) {
    r.shape.circle(mine.x, mine.y, MINE_RADIUS, {
      fill: mine.armed ? palette.danger : palette.surface2,
      outline: palette.ink,
      width: 3,
    });
  }

  for (const shell of view.shells || []) {
    r.shape.circle(shell.x, shell.y, SHELL_RADIUS, {
      fill: palette.accent,
      outline: palette.ink,
      width: 3,
    });
  }

  for (const tank of view.tanks || []) {
    if (tank.out) {
      continue;
    }
    const info = playerById.get(tank.id);
    const color = info ? colorFor(info, ctx.mode) : palette.textMuted;
    if (ctx && ctx.myId === tank.id && typeof r.youMarker === 'function') {
      r.youMarker(tank.x, tank.y + TANK_RADIUS, {});
    }
    r.shadow(tank.x, tank.y + TANK_RADIUS * 0.7, TANK_RADIUS);
    r.shape.roundRect(
      tank.x - TANK_RADIUS,
      tank.y - TANK_RADIUS,
      TANK_RADIUS * 2,
      TANK_RADIUS * 2,
      10,
      { fill: color, outline: palette.ink, width: 5 },
    );
    const barrelLength = TANK_RADIUS + 16;
    r.shape.line([
      { x: tank.x, y: tank.y },
      {
        x: tank.x + Math.cos(tank.turret) * barrelLength,
        y: tank.y + Math.sin(tank.turret) * barrelLength,
      },
    ], { outline: palette.ink, width: 7 });
    r.shape.circle(tank.x, tank.y, 10, {
      fill: palette.ink,
      outline: null,
    });
  }

  const roundText = view.phase === 'between'
    ? `Round ${view.round} finished`
    : `Round ${view.round}`;
  r.text(roundText, 960, 64, {
    size: 40,
    align: 'center',
    color: palette.text,
    font: 'display',
  });

  const scores = view.scores || {};
  const lines = players.map((player) => {
    const color = colorFor(player, ctx.mode);
    return { player, color, score: scores[player.id] || 0 };
  });
  let scoreY = 44;
  for (const line of lines) {
    r.shape.circle(36, scoreY - 8, 9, {
      fill: line.color,
      outline: palette.ink,
      width: 3,
    });
    r.text(`${line.player.name}: ${line.score}`, 54, scoreY, {
      size: 24,
      color: palette.text,
    });
    scoreY += 32;
  }

  const phaseText = view.phase === 'between' ? 'Next round soon' : '';
  if (phaseText) {
    r.text(phaseText, 960, 104, {
      size: 28,
      align: 'center',
      color: palette.textMuted,
    });
  }
}
