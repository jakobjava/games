// Shell firing and flight. Shells fly straight, bounce off walls up to
// twice under the shared path-cast code (a shell fizzles at the third
// wall it meets), and destroy each other. A shell never hurts the tank
// that fired it: it passes through that tank visibly, so a careless
// shot fired straight ahead cannot punish its own shooter.
// The cast also carries arena props: crates soak shells and break,
// barrels light their fuse, switches toggle, bumpers and mirror walls
// reflect, closed gates bounce, and teleporters warp shots to their exit.
// A tank with triple shot fires three shells in a spread; a homing charge
// turns the next shot into a missile that steers at its locked target
// (only with a clear shot, and walls still stop it).

import { damageProp, teleporterExit } from '../../src/props/index.js';
import { castShellPath, closestBetweenPaths } from './path.js';
import { rayShellBlockers } from './raycast.js';
import { TANK_RADIUS, turnToward } from './movement.js';
import { damageTank, detonateMines, MINE_RADIUS, layMine, SHELL_DAMAGE } from './combat.js';
import {
  grantDrop, MISSILE_MAX_AGE, MISSILE_RANGE, MISSILE_SPEED, MISSILE_TURN_HOMING,
  MISSILE_TURN_LOCK, MISSILE_LOCK_SECONDS, TRIPLE_SPREAD,
} from './powerups.js';
import { playerName } from './results.js';

export const SHELL_SPEED = 380;
export const SHELL_RADIUS = 7;
export const SHELL_MAX_BOUNCES = 2;
export const FIRE_COOLDOWN = 1.15;
export const RELOAD_SECONDS = FIRE_COOLDOWN;
export const MAX_SHELLS_PER_PLAYER = 2;
export const MAX_TRIPLE_SHELLS_PER_PLAYER = 3;
export const SHELL_MAX_AGE = 6;
const SPAWN_OFFSET = TANK_RADIUS + SHELL_RADIUS + 6;

/**
 * Teleporter entries for the shell cast, each with its paired exit.
 * @param {Array<object>} props - The arena props.
 * @returns {Array<object>} Portal cast entries.
 */
function portalEntries(props) {
  const entries = [];
  for (const prop of props || []) {
    if (prop.type !== 'teleporter' || prop.hidden) {
      continue;
    }
    const exit = teleporterExit(props, prop.id);
    if (exit) {
      entries.push({
        id: prop.id, x: prop.x, y: prop.y, r: prop.r || 54,
        exitId: exit.id, exitX: exit.x, exitY: exit.y,
      });
    }
  }
  return entries;
}

/**
 * Cast options carrying every arena shape a shell interacts with.
 * @param {object} state - The game state.
 * @param {object} [castOpts] - {maxBounces, maxDistance} for the cast.
 * @param {object} [extra] - {noPortals} to cast a plain straight line.
 * @returns {object} Options for castShellPath.
 */
export function shellCastOptions(state, castOpts = {}, extra = {}) {
  const props = (state && state.props) || [];
  return {
    maxBounces: typeof castOpts.maxBounces === 'number' ? castOpts.maxBounces : SHELL_MAX_BOUNCES,
    maxDistance: typeof castOpts.maxDistance === 'number' ? castOpts.maxDistance : 2600,
    shellRadius: SHELL_RADIUS,
    diagWalls: ((state && state.diagWalls) || []).filter((diag) => !diag.low),
    circleWalls: (state && state.circleWalls) || [],
    mirrors: props.filter((prop) => prop.type === 'mirror' && !prop.hidden),
    gates: props.filter((prop) => prop.type === 'gate' && !prop.hidden && (prop.open01 || 0) < 0.8),
    portals: extra.noPortals ? [] : portalEntries(props),
  };
}

/**
 * Build the obstacle circles a shell can hit from the current state.
 * The shooter is excluded when asked: their own shells pass through
 * their tank, so it must not block (or be hit by) their shot.
 * @param {object} state - The game state.
 * @param {string} [excludeTankId] - Tank id to leave out, or null for all.
 * @returns {Array<object>} Obstacles for castShellPath.
 */
export function buildObstacles(state, excludeTankId = null) {
  const obstacles = [];
  for (const tank of state.tanks || []) {
    if (tank.alive && tank.id !== excludeTankId) {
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
  for (const prop of state.props || []) {
    if (prop.hidden) {
      continue;
    }
    if (prop.type === 'crate' || prop.type === 'glass') {
      obstacles.push({
        kind: prop.type,
        id: prop.id,
        shape: 'rect',
        x: prop.x,
        y: prop.y,
        w: prop.w,
        h: prop.h,
        angle: prop.angle || 0,
      });
    } else if (prop.type === 'barrel' || prop.type === 'bumper' || prop.type === 'switch') {
      obstacles.push({
        kind: prop.type, id: prop.id, x: prop.x, y: prop.y, radius: prop.r || 40,
      });
    }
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
 * Shells one trigger pull fires: a homing charge is a single missile,
 * triple shot a three-shell volley, anything else one shell.
 * @param {object} state - The game state.
 * @param {object} tank - The firing tank.
 * @returns {number} The volley size.
 */
export function volleySizeFor(state, tank) {
  if (!tank || tank.homing) {
    return 1;
  }
  return (tank.tripleUntil || 0) > (state.roundTime || 0) ? 3 : 1;
}

/**
 * Most live shells a tank may own: two normally, three while triple
 * shot lets the full volley fly as one special shot.
 * @param {object} state - The game state.
 * @param {object} tank - The firing tank.
 * @returns {number} The shell cap.
 */
export function shellCapFor(state, tank) {
  if (tank && !tank.homing && (tank.tripleUntil || 0) > (state.roundTime || 0)) {
    return MAX_TRIPLE_SHELLS_PER_PLAYER;
  }
  return MAX_SHELLS_PER_PLAYER;
}

/**
 * Whether a tank can fire a whole volley right now: barrel loaded
 * and enough room under its shell cap for every shell in the volley.
 * @param {object} state - The game state.
 * @param {object} tank - The firing tank.
 * @returns {boolean} True when a full volley can leave the barrel.
 */
export function canFire(state, tank) {
  if (!tank || !tank.alive || (tank.fireCd || 0) > 0) {
    return false;
  }
  return shellCountFor(state, tank.id) + volleySizeFor(state, tank) <= shellCapFor(state, tank);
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
 * Whether a straight shot from a point to a target point is shell-clear
 * (no wall, diagonal, pillar, mirror or closed gate in the way).
 * @param {object} state - The game state.
 * @param {{x: number, y: number}} from - Start point.
 * @param {{x: number, y: number}} to - Target point.
 * @returns {boolean} True when nothing blocks the line.
 */
export function hasClearLine(state, from, to) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 1) {
    return true;
  }
  const cast = castShellPath(
    from.x,
    from.y,
    Math.atan2(to.y - from.y, to.x - from.x),
    state.walls,
    [],
    shellCastOptions(state, { maxBounces: 0, maxDistance: dist }, { noPortals: true }),
  );
  return !cast.hit || cast.hit.dist >= dist - TANK_RADIUS;
}

/**
 * Pick the homing target for a missile: the nearest enemy with a clear
 * shot from the muzzle, inside missile range. Null when nobody qualifies.
 * @param {object} state - The game state.
 * @param {object} tank - The firing tank.
 * @param {object} ctx - The simulation context.
 * @param {{x: number, y: number}} spawn - The muzzle point.
 * @returns {?string} The target player id, or null.
 */
function homingTargetId(state, tank, ctx, spawn) {
  let best = null;
  let bestDist = MISSILE_RANGE;
  for (const other of state.tanks || []) {
    if (!other.alive || other.id === tank.id) {
      continue;
    }
    if (ctx && ctx.mode === 'teams' && other.team === tank.team) {
      continue;
    }
    const dist = Math.hypot(other.x - tank.x, other.y - tank.y);
    if (dist >= bestDist) {
      continue;
    }
    if (hasClearLine(state, spawn, other)) {
      best = other.id;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Fire one shell from a tank when cooldown and shell cap allow it.
 * A muzzle buried in a wall fires nothing instead of spawning inside it.
 * Triple shot fires three shells in a spread; a homing charge is spent
 * on a single missile locked onto the nearest enemy in clear sight.
 * @param {object} state - The game state.
 * @param {object} tank - The firing tank.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when a shell was fired.
 */
export function fireShell(state, tank, ctx) {
  if (!tank || !tank.alive || tank.fireCd > 0) {
    return false;
  }
  // The whole volley must fit under the cap, so triple shot always
  // fires its three shells together or not at all.
  if (!canFire(state, tank)) {
    return false;
  }
  const now = state.roundTime || 0;
  const isMissile = Boolean(tank.homing);
  const triple = !isMissile && (tank.tripleUntil || 0) > now;
  const cap = shellCapFor(state, tank);
  const angles = triple
    ? [tank.turret - TRIPLE_SPREAD, tank.turret, tank.turret + TRIPLE_SPREAD]
    : [tank.turret];
  const blocks = shellCastOptions(state, {});
  const muzzle = muzzlePoint(tank);
  const targetId = isMissile ? homingTargetId(state, tank, ctx, muzzle) : null;

  let fired = false;
  let firstShellId = null;
  for (const angle of angles) {
    if (shellCountFor(state, tank.id) >= cap) {
      break;
    }
    const spawn = muzzlePoint({ x: tank.x, y: tank.y, turret: angle });
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const buried = rayShellBlockers(spawn.x - ux, spawn.y - uy, ux, uy, blocks, SHELL_RADIUS);
    if (buried && buried.dist < 1) {
      continue;
    }
    const shell = {
      id: state.nextShellId,
      ownerId: tank.id,
      x: spawn.x,
      y: spawn.y,
      vx: ux * (isMissile ? MISSILE_SPEED : SHELL_SPEED),
      vy: uy * (isMissile ? MISSILE_SPEED : SHELL_SPEED),
      bouncesLeft: isMissile ? 0 : SHELL_MAX_BOUNCES,
      age: 0,
      kind: isMissile ? 'missile' : 'shell',
      speed: isMissile ? MISSILE_SPEED : SHELL_SPEED,
      maxAge: isMissile ? MISSILE_MAX_AGE : SHELL_MAX_AGE,
      targetId: isMissile ? targetId : null,
      bornAt: now,
    };
    state.nextShellId += 1;
    state.shells.push(shell);
    if (firstShellId === null) {
      firstShellId = shell.id;
    }
    fired = true;
  }
  if (!fired) {
    return false;
  }
  tank.fireCd = FIRE_COOLDOWN;
  tank.reloadPending = true;
  if (isMissile) {
    tank.homing = false;
  }
  ctx.emit('fire', {
    playerId: tank.id,
    shellId: firstShellId,
    x: muzzle.x,
    y: muzzle.y,
    angle: tank.turret,
    missile: isMissile,
    targetId: isMissile ? targetId : null,
  });
  if (isMissile && targetId) {
    ctx.emit('feed', {
      text: `${playerName(ctx, tank.id)} fired a homing missile at ${playerName(ctx, targetId)}. Move!`,
    });
  }
  return true;
}

/**
 * Handle held actions that spawn things: primary fire and secondary mines.
 * A reload finishing is announced once with a loaded event (skipped
 * when the tank spends the fresh shell the same tick), so clients can
 * click only for their own loaded barrel.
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
    let fired = false;
    if (input.down && input.down.primary) {
      fired = fireShell(state, tank, ctx);
    }
    if (!fired && tank.reloadPending && (tank.fireCd || 0) <= 0) {
      tank.reloadPending = false;
      ctx.emit('loaded', { playerId: tank.id, x: tank.x, y: tank.y });
    }
    if (input.down && input.down.secondary) {
      layMine(state, tank, ctx);
    }
  }
}

/**
 * Steer a homing missile one tick toward its locked target, when the way
 * is clear. Turn rate is gentle during the lock warning, then firm.
 * @param {object} state - The game state.
 * @param {object} shell - The missile.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function steerMissile(state, shell, ctx) {
  if (shell.kind !== 'missile' || !shell.targetId) {
    return;
  }
  const target = (state.tanks || []).find((tank) => tank.id === shell.targetId);
  if (!target || !target.alive) {
    return;
  }
  const speed = shell.speed || MISSILE_SPEED;
  const dist = Math.hypot(target.x - shell.x, target.y - shell.y);
  const flight = dist / speed;
  const predicted = {
    x: target.x + (target.vx || 0) * flight * 0.8,
    y: target.y + (target.vy || 0) * flight * 0.8,
  };
  if (!hasClearLine(state, shell, predicted)) {
    return;
  }
  const age = (state.roundTime || 0) - (shell.bornAt || 0);
  const rate = age < MISSILE_LOCK_SECONDS ? MISSILE_TURN_LOCK : MISSILE_TURN_HOMING;
  const current = Math.atan2(shell.vy, shell.vx);
  const desired = Math.atan2(predicted.y - shell.y, predicted.x - shell.x);
  const next = turnToward(current, desired, rate * ctx.dt);
  shell.vx = Math.cos(next) * speed;
  shell.vy = Math.sin(next) * speed;
}

/**
 * Advance every shell one tick through the shared path cast, resolving
 * tank hits, mine hits, prop hits, wall fizzles and shell-on-shell clashes.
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
    if (shell.age > (shell.maxAge || SHELL_MAX_AGE)) {
      ctx.emit('fizzle', { playerId: shell.ownerId, shellId: shell.id, x: shell.x, y: shell.y });
      deadShellIds.add(shell.id);
      trajectories.set(shell.id, [{ x: shell.x, y: shell.y }]);
      continue;
    }
    steerMissile(state, shell, ctx);
    const speed = shell.speed || SHELL_SPEED;
    const angle = Math.atan2(shell.vy, shell.vx);
    // Rebuilt per shell so a tank knocked out or a mine blown by an
    // earlier shell this tick no longer blocks the ones behind it. The
    // shooter's own tank is left out: own shells fly straight through it.
    const obstacles = buildObstacles(state, shell.ownerId);
    const cast = castShellPath(shell.x, shell.y, angle, state.walls, obstacles, shellCastOptions(state, {
      maxBounces: shell.bouncesLeft,
      maxDistance: speed * dt,
    }));
    trajectories.set(shell.id, cast.points);

    for (const warp of cast.warps || []) {
      ctx.emit('teleport', {
        playerId: shell.ownerId, shellId: shell.id, ...warp,
      });
    }
    for (let index = 1; index < cast.points.length - 1; index += 1) {
      if (cast.points[index].warp) {
        continue;
      }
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
      shell.vx = cast.endDir.x * speed;
      shell.vy = cast.endDir.y * speed;
      continue;
    }

    deadShellIds.add(shell.id);
    shell.x = hit.x;
    shell.y = hit.y;
    if (hit.kind === 'wall' || hit.kind === 'gate') {
      ctx.emit('fizzle', {
        playerId: shell.ownerId, shellId: shell.id, x: hit.x, y: hit.y, propId: hit.propId || null,
      });
    } else if (hit.kind === 'bumper') {
      ctx.emit('bounce', {
        playerId: shell.ownerId, shellId: shell.id, x: hit.x, y: hit.y, bouncesLeft: 0,
      });
    } else if (hit.kind === 'tank') {
      const victim = state.tanks.find((tank) => tank.id === hit.id);
      if (victim && victim.alive) {
        const speed = Math.hypot(shell.vx, shell.vy) || 1;
        damageTank(state, victim, shell.ownerId, shell.kind === 'missile' ? 'missile' : 'shell', hit.x, hit.y, ctx, {
          damage: SHELL_DAMAGE,
          kx: (shell.vx / speed) * 260,
          ky: (shell.vy / speed) * 260,
        });
      }
    } else if (hit.kind === 'mine') {
      const mine = (state.mines || []).find((entry) => entry.id === hit.id);
      if (mine && !deadMineIds.has(mine.id)) {
        deadMineIds.add(mine.id);
        detonateMines(state, [mine], ctx);
      }
    } else if (hit.kind === 'crate' || hit.kind === 'glass') {
      const events = damageProp(state.props, ctx, hit.id, 1, {
        bodyId: shell.ownerId, kind: hit.kind,
      });
      for (const event of events) {
        if (event.type === 'break' && event.drop) {
          grantDrop(state, event.drop, event.x, event.y, ctx);
        }
      }
    } else if (hit.kind === 'barrel') {
      if (!state.barrelLitBy) {
        state.barrelLitBy = {};
      }
      damageProp(state.props, ctx, hit.id, 1, { bodyId: shell.ownerId, kind: 'barrel' });
      state.barrelLitBy[hit.id] = shell.ownerId;
    } else if (hit.kind === 'switch') {
      damageProp(state.props, ctx, hit.id, 1, { bodyId: shell.ownerId, kind: 'switch' });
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
      // One volley (triple shot) spawns together and must not clash at
      // the muzzle question: shells fired in the same instant by the
      // same tank diverge from one point by design.
      if (live[first].ownerId === live[second].ownerId
        && live[first].bornAt !== undefined
        && live[first].bornAt === live[second].bornAt) {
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
