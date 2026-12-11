// Shell firing and flight. Shells fly straight, bounce off walls up to
// three times under the shared path-cast code, and destroy each other.

import { castShellPath, closestBetweenPaths, rayWalls } from './path.js';
import { TANK_RADIUS } from './movement.js';
import { detonateMines, knockOutTank, MINE_RADIUS, layMine } from './combat.js';

export const SHELL_SPEED = 520;
export const SHELL_RADIUS = 7;
export const SHELL_MAX_BOUNCES = 3;
export const FIRE_COOLDOWN = 0.25;
export const MAX_SHELLS_PER_PLAYER = 4;
export const SHELL_MAX_AGE = 6;
const SPAWN_OFFSET = TANK_RADIUS + SHELL_RADIUS + 6;

/**
 * Build the obstacle circles a shell can hit from the current state.
 * @param {object} state - The game state.
 * @returns {Array<object>} Obstacles for castShellPath.
 */
export function buildObstacles(state) {
  const obstacles = [];
  for (const tank of state.tanks || []) {
    if (tank.alive) {
      obstacles.push({
        kind: 'tank', id: tank.id, ownerId: tank.id, x: tank.x, y: tank.y, radius: TANK_RADIUS,
      });
    }
  }
  for (const mine of state.mines || []) {
    obstacles.push({
      kind: 'mine', id: mine.id, ownerId: mine.ownerId, x: mine.x, y: mine.y, radius: MINE_RADIUS,
    });
  }
  return obstacles;
}

/**
 * Count live shells owned by a player.
 * @param {object} state - The game state.
 * @param {string} ownerId - The owner player id.
 * @returns {number} The shell count.
 */
export function shellCountFor(state, ownerId) {
  let count = 0;
  for (const shell of state.shells || []) {
    if (shell.ownerId === ownerId) {
      count += 1;
    }
  }
  return count;
}

/**
 * Muzzle position for a tank firing along its turret.
 * @param {object} tank - The firing tank.
 * @returns {{x: number, y: number}} The spawn point.
 */
export function muzzlePoint(tank) {
  return {
    x: tank.x + Math.cos(tank.turret) * SPAWN_OFFSET,
    y: tank.y + Math.sin(tank.turret) * SPAWN_OFFSET,
  };
}

/**
 * Fire one shell from a tank when cooldown and shell cap allow it.
 * A muzzle buried in a wall fires nothing instead of spawning inside it.
 * @param {object} state - The game state.
 * @param {object} tank - The firing tank.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when a shell was fired.
 */
export function fireShell(state, tank, ctx) {
  if (!tank || !tank.alive || tank.fireCd > 0) {
    return false;
  }
  if (shellCountFor(state, tank.id) >= MAX_SHELLS_PER_PLAYER) {
    return false;
  }
  const spawn = muzzlePoint(tank);
  const buried = rayWalls(
    spawn.x - Math.cos(tank.turret) * 1,
    spawn.y - Math.sin(tank.turret) * 1,
    Math.cos(tank.turret),
    Math.sin(tank.turret),
    state.walls,
    SHELL_RADIUS,
  );
  if (buried && buried.dist < 1) {
    return false;
  }
  const shell = {
    id: state.nextShellId,
    ownerId: tank.id,
    x: spawn.x,
    y: spawn.y,
    vx: Math.cos(tank.turret) * SHELL_SPEED,
    vy: Math.sin(tank.turret) * SHELL_SPEED,
    bouncesLeft: SHELL_MAX_BOUNCES,
    age: 0,
  };
  state.nextShellId += 1;
  state.shells.push(shell);
  tank.fireCd = FIRE_COOLDOWN;
  ctx.emit('fire', {
    playerId: tank.id, shellId: shell.id, x: spawn.x, y: spawn.y, angle: tank.turret,
  });
  return true;
}

/**
 * Handle held actions that spawn things: primary fire and secondary mines.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function handleActions(state, inputs, ctx) {
  for (const tank of state.tanks) {
    if (!tank.alive) {
      continue;
    }
    const input = inputs[tank.id];
    if (!input) {
      continue;
    }
    if (input.down && input.down.primary) {
      fireShell(state, tank, ctx);
    }
    if (input.down && input.down.secondary) {
      layMine(state, tank, ctx);
    }
  }
}

/**
 * Advance every shell one tick through the shared path cast, resolving
 * tank hits, mine hits, wall fizzles and shell-on-shell clashes.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function advanceShells(state, ctx) {
  const dt = ctx.dt;
  const trajectories = new Map();
  const deadShellIds = new Set();
  const deadMineIds = new Set();

  for (const shell of state.shells.slice()) {
    shell.age += dt;
    if (shell.age > SHELL_MAX_AGE) {
      ctx.emit('fizzle', { playerId: shell.ownerId, shellId: shell.id, x: shell.x, y: shell.y });
      deadShellIds.add(shell.id);
      trajectories.set(shell.id, [{ x: shell.x, y: shell.y }]);
      continue;
    }
    const angle = Math.atan2(shell.vy, shell.vx);
    // Rebuilt per shell so a tank knocked out or a mine blown by an
    // earlier shell this tick no longer blocks the ones behind it.
    const obstacles = buildObstacles(state);
    const cast = castShellPath(shell.x, shell.y, angle, state.walls, obstacles, {
      maxBounces: shell.bouncesLeft,
      maxDistance: SHELL_SPEED * dt,
      shellRadius: SHELL_RADIUS,
    });
    trajectories.set(shell.id, cast.points);

    for (let index = 1; index < cast.points.length - 1; index += 1) {
      ctx.emit('bounce', {
        playerId: shell.ownerId,
        shellId: shell.id,
        x: cast.points[index].x,
        y: cast.points[index].y,
        bouncesLeft: shell.bouncesLeft - index,
      });
    }
    shell.bouncesLeft -= cast.bouncesUsed;

    const hit = cast.hit;
    if (!hit) {
      const end = cast.points[cast.points.length - 1];
      shell.x = end.x;
      shell.y = end.y;
      shell.vx = cast.endDir.x * SHELL_SPEED;
      shell.vy = cast.endDir.y * SHELL_SPEED;
      continue;
    }

    deadShellIds.add(shell.id);
    shell.x = hit.x;
    shell.y = hit.y;
    if (hit.kind === 'wall') {
      ctx.emit('fizzle', { playerId: shell.ownerId, shellId: shell.id, x: hit.x, y: hit.y });
    } else if (hit.kind === 'tank') {
      const victim = state.tanks.find((tank) => tank.id === hit.id);
      if (victim && victim.alive) {
        knockOutTank(state, victim, shell.ownerId, 'shell', hit.x, hit.y, ctx);
      }
    } else if (hit.kind === 'mine') {
      const mine = (state.mines || []).find((entry) => entry.id === hit.id);
      if (mine && !deadMineIds.has(mine.id)) {
        deadMineIds.add(mine.id);
        detonateMines(state, [mine], ctx);
      }
    }
  }

  // Shells destroy each other: compare this tick's travelled paths.
  const live = state.shells.filter((shell) => !deadShellIds.has(shell.id));
  for (let first = 0; first < live.length; first += 1) {
    if (deadShellIds.has(live[first].id)) {
      continue;
    }
    for (let second = first + 1; second < live.length; second += 1) {
      if (deadShellIds.has(live[second].id)) {
        continue;
      }
      const pathA = trajectories.get(live[first].id) || [{ x: live[first].x, y: live[first].y }];
      const pathB = trajectories.get(live[second].id) || [{ x: live[second].x, y: live[second].y }];
      const closest = closestBetweenPaths(pathA, pathB);
      if (closest.dist <= SHELL_RADIUS * 2) {
        deadShellIds.add(live[first].id);
        deadShellIds.add(live[second].id);
        ctx.emit('shellClash', {
          aId: live[first].ownerId,
          bId: live[second].ownerId,
          x: closest.x,
          y: closest.y,
        });
        break;
      }
    }
  }

  if (deadShellIds.size > 0) {
    state.shells = state.shells.filter((shell) => !deadShellIds.has(shell.id));
  }
}
