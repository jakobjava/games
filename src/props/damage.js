// Hits and explosions: damageProp for direct hits (shells, punches) and
// explodeAt for radial blasts. Both return prop events and forward them to
// ctx.emit. Barrel chain reactions are scheduled, not recursive: a barrel
// caught in a blast lights its fuse with a short stagger, then stepProps
// explodes it when the fuse runs out.
import { bodyPos, bodyRadius, bodyVel, numOr, setBodyVel } from './geometry.js';
import { propExtent } from './create.js';
import { emitEvent, makeEventEnv } from './events.js';

/**
 * Find a prop by id string or by object reference.
 * @param {Array<object>} props - The props.
 * @param {string|object} ref - Prop id or prop object.
 * @returns {?object} The prop, or null.
 */
export function findProp(props, ref) {
  if (!Array.isArray(props)) {
    return null;
  }
  if (typeof ref === 'string') {
    return props.find((prop) => prop.id === ref) || null;
  }
  if (ref && typeof ref === 'object') {
    if (props.includes(ref)) {
      return ref;
    }
    return props.find((prop) => prop.id === ref.id) || null;
  }
  return null;
}

/**
 * Distance in the prop plane between a point and a prop centre.
 * @param {object} prop - The prop.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {boolean} is3d - True for the XZ plane.
 * @returns {number} The distance.
 */
function planeDistance(prop, x, y, is3d) {
  const cy = is3d ? (prop.z || 0) : prop.y;
  return Math.hypot(x - prop.x, y - cy);
}

/**
 * Toggle a switch and emit the switch event.
 * @param {object} prop - The switch prop.
 * @param {object} env - The event environment.
 * @param {number} time - Current time in seconds.
 * @param {object} [opts] - {bodyId} that toggled it.
 * @returns {void}
 */
export function toggleSwitch(prop, env, time, opts = {}) {
  prop.on = !prop.on;
  prop.flash = 1;
  prop.resetAt = prop.on && prop.reset > 0 ? time + prop.reset : -1;
  emitEvent(env, 'switch', {
    propId: prop.id,
    link: prop.link || null,
    on: prop.on,
    bodyId: opts.bodyId || null,
    x: prop.x,
    y: prop.y,
  });
}

/**
 * Light a barrel fuse (once). The blink-and-hiss beat before the boom is
 * what makes chain reactions readable.
 * @param {object} prop - The barrel prop.
 * @param {object} env - The event environment.
 * @param {number} time - Current time in seconds.
 * @param {number} delay - Seconds until it explodes.
 * @param {object} [opts] - {bodyId, kind} for the propHit event.
 * @returns {boolean} True when the fuse was lit now.
 */
export function igniteBarrel(prop, env, time, delay, opts = {}) {
  if (prop.hidden || prop.fusing) {
    return false;
  }
  prop.fusing = true;
  prop.fuseAt = time + Math.max(0, delay);
  prop.flash = 1;
  emitEvent(env, 'propHit', {
    propId: prop.id,
    kind: opts.kind || 'fuse',
    bodyId: opts.bodyId || null,
    x: prop.x,
    y: prop.y,
    z: prop.z || 0,
  });
  return true;
}

/**
 * Damage core shared by damageProp and explodeAt.
 * @param {Array<object>} props - The props.
 * @param {object} env - The event environment.
 * @param {number} time - Current time in seconds.
 * @param {object} prop - The prop to damage.
 * @param {number} amount - Hit points of damage (Infinity breaks a crate).
 * @param {object} [opts] - {bodyId, kind} for events.
 * @returns {void}
 */
export function damageIn(props, env, time, prop, amount, opts = {}) {
  if (!prop || prop.hidden) {
    void props;
    return;
  }
  const kind = opts.kind;
  if (prop.type === 'crate' || prop.type === 'glass') {
    if (!(amount > 0)) {
      return;
    }
    prop.hp = kind === 'explosion' ? 0 : Math.max(0, prop.hp - amount);
    prop.flash = 1;
    emitEvent(env, 'propHit', {
      propId: prop.id,
      kind: kind || prop.type,
      bodyId: opts.bodyId || null,
      damage: amount === Infinity ? 0 : amount,
      hp: prop.hp,
      x: prop.x,
      y: prop.y,
      z: prop.z || 0,
    });
    if (prop.hp <= 0) {
      prop.hidden = true;
      prop.respawnAt = prop.respawn > 0 ? time + prop.respawn : -1;
      emitEvent(env, 'break', {
        propId: prop.id,
        propType: prop.type,
        drop: prop.drop || null,
        x: prop.x,
        y: prop.y,
        z: prop.z || 0,
      });
    }
    return;
  }
  if (prop.type === 'barrel') {
    if (amount > 0) {
      igniteBarrel(prop, env, time, prop.fuse ?? 0.45, { bodyId: opts.bodyId, kind: opts.kind || 'fuse' });
    }
    return;
  }
  if (prop.type === 'switch') {
    if (amount > 0) {
      toggleSwitch(prop, env, time, { bodyId: opts.bodyId });
    }
    return;
  }
  if (['bumper', 'mirror', 'spinner', 'gate', 'movingBlock'].includes(prop.type) && amount > 0) {
    prop.flash = 1;
    emitEvent(env, 'propHit', {
      propId: prop.id,
      kind: kind || 'hit',
      bodyId: opts.bodyId || null,
      x: prop.x,
      y: prop.y,
      z: prop.z || 0,
    });
  }
}

/**
 * Hit a prop directly: a shell, a punch, a spell. Crates and glass lose hp
 * and break at 0 (emitting break, with the map's drop item if any); a
 * barrel lights its fuse; a switch toggles. Broken props respawn after
 * their respawn delay in stepProps (respawn 0 means never).
 * @param {Array<object>} props - The props.
 * @param {object} ctx - Simulation context ({time, emit}).
 * @param {string|object} ref - Prop id or prop object.
 * @param {number} [amount=1] - Damage in hit points.
 * @param {object} [opts] - {bodyId, kind, emit} for the events.
 * @returns {Array<object>} The events.
 */
export function damageProp(props, ctx, ref, amount = 1, opts = {}) {
  const env = makeEventEnv(ctx, opts);
  const prop = findProp(props, ref);
  const time = numOr(ctx && ctx.time, 0);
  damageIn(props, env, time, prop, amount, opts);
  return env.events;
}

/**
 * Explode at a point: break crates and glass in the radius, light barrel
 * fuses (staggered, so chains ripple), toggle switches, and push bodies
 * radially with a falloff. Player damage stays with the game, which reads
 * the explode event.
 * @param {Array<object>} props - The props.
 * @param {object} ctx - Simulation context ({time, emit}).
 * @param {number} x - Centre x.
 * @param {number} y - Centre y (2D) or z (3D).
 * @param {object} [opts] - {z, is3d, bodies, radius, push, sourceId, emit}.
 *   Defaults: radius 235 (2D) or 4.6 (3D), push 720 or 11.
 * @returns {Array<object>} The events, explode first.
 */
export function explodeAt(props, ctx, x, y, opts = {}) {
  const env = opts.env || makeEventEnv(ctx, opts);
  const time = numOr(ctx && ctx.time, 0);
  const is3d = Boolean(opts.is3d);
  const radius = numOr(opts.radius, is3d ? 4.6 : 235);
  const push = numOr(opts.push, is3d ? 11 : 720);
  const z = numOr(opts.z, 0);

  emitEvent(env, 'explode', {
    propId: opts.sourceId || null,
    x,
    y,
    z,
    radius,
  });

  const list = Array.isArray(props) ? props : [];
  for (const prop of list) {
    if (prop.hidden || prop.id === opts.sourceId) {
      continue;
    }
    const dist = planeDistance(prop, x, y, is3d);
    if (dist > radius + propExtent(prop) * 0.5) {
      continue;
    }
    if (prop.type === 'barrel') {
      const stagger = 0.15 + Math.min(0.5, dist * (is3d ? 0.05 : 0.002));
      igniteBarrel(prop, env, time, stagger, { kind: 'chain' });
    } else if (prop.type === 'crate' || prop.type === 'glass' || prop.type === 'switch') {
      damageIn(list, env, time, prop, Infinity, { kind: 'explosion' });
    }
  }

  const bodies = Array.isArray(opts.bodies) ? opts.bodies : [];
  bodies.forEach((body, index) => {
    const pos = bodyPos(body);
    const by = is3d ? pos.z : pos.y;
    const dx = pos.x - x;
    const dy = by - y;
    const bodyR = bodyRadius(body, is3d ? 0.4 : 20);
    const dist = Math.hypot(dx, dy);
    const reach = radius + bodyR;
    if (dist >= reach) {
      return;
    }
    const falloff = 1 - dist / reach;
    const force = push * (0.3 + 0.7 * falloff);
    const nx = dist > 0.001 ? dx / dist : 1;
    const ny = dist > 0.001 ? dy / dist : 0;
    const vel = bodyVel(body);
    vel.x += nx * force;
    if (is3d) {
      vel.z += ny * force;
      vel.y += force * 0.35 * falloff;
    } else {
      vel.y += ny * force;
    }
    setBodyVel(body, vel, is3d);
    void index;
  });

  return env.events;
}
