// stepProps: one tick of every prop. The order inside a tick is:
// timers (respawns, fuses, switch resets, pedestal spawns), pure-time
// positions (moving blocks carry their riders, spinners turn), occupancy
// (plates and capture zones), gate animation, then body interactions.
// Games move their bodies first and call this afterwards.
import {
  bodyIdOf, bodyPos, bodyRadius, bodyIs3d, movingBlockPosition,
  numOr, pointInProp, setBodyPos, spinnerAngleAt,
} from './geometry.js';
import { explodeAt } from './damage.js';
import { emitEvent, makeEventEnv } from './events.js';
import { interact } from './interact.js';
import { updateGateTargets, updateOccupancy } from './gates.js';

/**
 * Advance all props one tick and apply their effects to the bodies.
 * Bodies are mutated in place (velocity and position). Props are mutated
 * in place (hp, open01, timers, inside lists) and stay plain JSON data.
 * @param {Array<object>} props - Props from createProps (in game state).
 * @param {object} ctx - Simulation context ({time, dt, emit}).
 * @param {Array<object>} [bodies] - 2D {id, x, y, vx, vy, r} or 3D
 *   {id, pos:{x,y,z}, vel:{x,y,z}, radius} bodies. A body flagged
 *   `projectile: true` damages crates, glass and barrels on hard hits and
 *   reflects off mirror walls; other bodies are blocked by solids.
 * @param {object} [opts] - {dimension: '2d'|'3d', solids, triggers,
 *   projectiles, emit}; all default on. Dimension is inferred from the
 *   bodies or props when not given.
 * @returns {Array<object>} Events this tick ({type, propId, bodyId, ...}),
 *   also forwarded to ctx.emit when present.
 */
export function stepProps(props, ctx, bodies = [], opts = {}) {
  const list = Array.isArray(props) ? props : [];
  const bodyList = Array.isArray(bodies) ? bodies : [];
  const env = makeEventEnv(ctx, opts);
  const time = numOr(ctx && ctx.time, 0);
  const dt = numOr(ctx && ctx.dt, 1 / 60) || 1 / 60;
  const is3d = opts.dimension === '3d'
    || (opts.dimension !== '2d'
      && (bodyList.some((body) => bodyIs3d(body)) || list.some((prop) => prop.dim === '3d')));

  // Timers and fuse explosions.
  const toExplode = [];
  for (const prop of list) {
    prop.flash = Math.max(0, (prop.flash || 0) - dt * 3);
    for (const key of Object.keys(prop.cool || {})) {
      if (prop.cool[key] <= time) {
        delete prop.cool[key];
      }
    }
    if (prop.type === 'teleporter') {
      // Recharge fraction for the draw code: 1 ready, below 1 while any
      // body's cooldown on this pad is still running.
      const cooldown = prop.cooldown || 0;
      let latest = -Infinity;
      for (const key of Object.keys(prop.cool || {})) {
        latest = Math.max(latest, prop.cool[key]);
      }
      prop.coolFrac = cooldown > 0 && latest > time
        ? Math.max(0, Math.min(1, 1 - (latest - time) / cooldown))
        : 1;
    }
    if (prop.hidden && prop.respawnAt >= 0 && time >= prop.respawnAt
      && (prop.type === 'crate' || prop.type === 'glass' || prop.type === 'barrel')) {
      prop.hidden = false;
      prop.hp = prop.maxHp;
      prop.respawnAt = -1;
      emitEvent(env, 'respawn', {
        propId: prop.id, propType: prop.type, x: prop.x, y: prop.y, z: prop.z || 0,
      });
    }
    if (prop.type === 'pedestal' && !prop.ready && prop.nextAt >= 0) {
      const duration = prop.respawn > 0 ? prop.respawn : 8;
      prop.spawnFrac = Math.min(1, Math.max(0, 1 - (prop.nextAt - time) / duration));
      if (time >= prop.nextAt) {
        prop.ready = true;
        prop.spawnFrac = 1;
        prop.nextAt = -1;
        emitEvent(env, 'pickupReady', {
          propId: prop.id, item: prop.item || 'health', x: prop.x, y: prop.y, z: prop.z || 0,
        });
      }
    }
    if (prop.type === 'switch' && prop.on && prop.resetAt >= 0 && time >= prop.resetAt) {
      prop.on = false;
      prop.resetAt = -1;
      emitEvent(env, 'switch', {
        propId: prop.id, link: prop.link || null, on: false, reset: true, x: prop.x, y: prop.y,
      });
    }
    if (prop.type === 'barrel' && prop.fusing && time >= prop.fuseAt) {
      prop.fusing = false;
      prop.fuseAt = -1;
      prop.hidden = true;
      prop.respawnAt = prop.respawn > 0 ? time + prop.respawn : -1;
      toExplode.push(prop);
    }
  }
  for (const prop of toExplode) {
    explodeAt(list, ctx, prop.x, is3d ? (prop.z || 0) : prop.y, {
      env,
      z: prop.z || 0,
      is3d,
      bodies: bodyList,
      radius: prop.blastRadius,
      push: prop.push,
      sourceId: prop.id,
    });
  }

  // Pure-time positions: moving blocks (carrying riders) and spinners.
  const riders = new Map();
  for (const prop of list) {
    if (prop.type === 'movingBlock') {
      const next = movingBlockPosition(prop, time);
      const delta = { x: next.x - prop.x, y: next.y - prop.y, z: next.z - (prop.z || 0) };
      // Riders are detected every tick, even at rest: a body standing on
      // the block must never be pushed out by the solid resolution below.
      const riderSet = new Set();
      bodyList.forEach((body, index) => {
        const pos = bodyPos(body);
        const radius = bodyRadius(body, is3d ? 0.4 : 20);
        let riding = false;
        if (is3d) {
          const top = prop.y + (prop.h || 0);
          riding = pointInProp(prop, pos.x, pos.z, true, radius * 0.2)
            && pos.y >= top - 0.8 && pos.y <= top + 0.8;
        } else {
          riding = pointInProp(prop, pos.x, pos.y, false, radius * 0.25);
        }
        if (riding) {
          pos.x += delta.x;
          pos.y += delta.y;
          pos.z += delta.z;
          setBodyPos(body, pos, is3d);
          riderSet.add(bodyIdOf(body, index));
        }
      });
      if (riderSet.size > 0) {
        riders.set(prop.id, riderSet);
      }
      prop.px = prop.x;
      prop.py = prop.y;
      prop.pz = prop.z || 0;
      prop.x = next.x;
      prop.y = next.y;
      prop.z = next.z;
    }
    if (prop.type === 'spinner') {
      prop.angle = spinnerAngleAt(prop, time);
    }
  }

  // Occupancy drives gates; gates animate toward their targets.
  updateOccupancy(list, bodyList, env, is3d);
  updateGateTargets(list, env, time);
  for (const prop of list) {
    if (prop.type !== 'gate') {
      continue;
    }
    const target = prop.targetOpen ? 1 : 0;
    const step = (prop.openSpeed || 2.4) * dt;
    if (prop.open01 < target) {
      prop.open01 = Math.min(target, prop.open01 + step);
    } else if (prop.open01 > target) {
      prop.open01 = Math.max(target, prop.open01 - step);
    }
  }

  // Body interactions: triggers, solids, teleports, projectiles.
  interact(list, bodyList, env, { time, dt, is3d, opts, riders });

  // A switch toggled above starts its gate opening this same tick.
  updateGateTargets(list, env, time);

  return env.events;
}
