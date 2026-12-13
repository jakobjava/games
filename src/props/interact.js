// Per-body interactions: the part of stepProps that runs after timers,
// moving props and gates have been updated. Triggers change velocity or
// position; solids push bodies out and slide them along the surface.
// Entry-edge effects (teleport, switch toggle, spikes, pit) fire when a
// body newly arrives.
import {
  angleDir, bodyIdOf, bodyPos, bodySpeed, setBodyPos,
} from './geometry.js';
import { damageIn, igniteBarrel, toggleSwitch } from './damage.js';
import { emitEvent } from './events.js';
import {
  bodyInside, contactOf, planeVel, pushOut, setPlaneVel, slide,
} from './bodykit.js';
import { gateIsPassable } from './gates.js';

const TRACK_INSIDE = new Set([
  'jumpPad', 'boost', 'conveyor', 'teleporter', 'switch', 'bumper',
  'spinner', 'ice', 'mud', 'water', 'spikes', 'pit',
]);

/**
 * Build teleporter partner groups: props sharing a link, with all unlinked
 * teleporters in one shared group.
 * @param {Array<object>} props - The props.
 * @returns {Map<string, Array<object>>} Link key to teleporters.
 */
function teleporterGroups(props) {
  const groups = new Map();
  for (const prop of props) {
    if (prop.type !== 'teleporter') {
      continue;
    }
    const key = prop.link || '__teleporters__';
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(prop);
  }
  return groups;
}

/**
 * The teleporter a body exits at: the next teleporter in the group.
 * @param {Map<string, Array<object>>} groups - Teleporter groups.
 * @param {object} prop - The entry teleporter.
 * @returns {?object} The exit teleporter, or null when unpaired.
 */
function teleporterPartner(groups, prop) {
  const group = groups.get(prop.link || '__teleporters__') || [];
  if (group.length < 2) {
    return null;
  }
  const index = group.indexOf(prop);
  return group[(index + 1) % group.length];
}

/**
 * Run every body against every prop for one tick: triggers change velocity
 * or position, solids push bodies out. Entry-edge effects (teleport,
 * switch toggle, spikes, pit) fire when a body newly arrives.
 * @param {Array<object>} props - The props.
 * @param {Array<object>} bodies - The bodies (mutated).
 * @param {object} env - The event environment.
 * @param {object} run - {time, dt, is3d, opts, riders} for this tick.
 * @returns {void}
 */
export function interact(props, bodies, env, run) {
  const { time, dt, is3d, opts } = run;
  const solids = !opts || opts.solids !== false;
  const triggers = !opts || opts.triggers !== false;
  const projectiles = !opts || opts.projectiles !== false;
  const riders = run.riders || new Map();
  const groups = teleporterGroups(props);

  for (const prop of props) {
    const wasInside = new Set(prop.inside || []);
    const insideNow = [];
    const riderSet = riders.get(prop.id);

    bodies.forEach((body, index) => {
      if (!body || typeof body !== 'object') {
        return;
      }
      const id = bodyIdOf(body, index);
      const entered = !wasInside.has(id);
      let inside = false;

      switch (prop.type) {
        case 'jumpPad': {
          inside = triggers && bodyInside(prop, body, is3d, 0.4);
          if (inside) {
            const dir = angleDir(prop.angle || 0);
            const vel = planeVel(body, is3d);
            if (is3d) {
              setPlaneVel(body, dir.x * (prop.power || 7), dir.y * (prop.power || 7), prop.vy ?? 10, true);
            } else {
              const side = -vel.a * dir.y + vel.b * dir.x;
              const along = prop.power || 950;
              setPlaneVel(
                body,
                dir.x * along - dir.y * side * 0.25,
                dir.y * along + dir.x * side * 0.25,
                vel.up,
                false,
              );
            }
            if (entered) {
              prop.flash = 1;
              emitEvent(env, 'propHit', { propId: prop.id, kind: 'jump', bodyId: id, x: prop.x, y: prop.y });
            }
          }
          break;
        }
        case 'boost': {
          inside = triggers && bodyInside(prop, body, is3d, 0.4);
          if (inside) {
            const dir = angleDir(prop.angle || 0);
            const vel = planeVel(body, is3d);
            const alongNow = vel.a * dir.x + vel.b * dir.y;
            const maxSpeed = prop.maxSpeed ?? 1050;
            if (alongNow < maxSpeed) {
              const along = Math.min(maxSpeed, alongNow + (prop.accel ?? 1700) * dt);
              setPlaneVel(
                body,
                vel.a + dir.x * (along - alongNow),
                vel.b + dir.y * (along - alongNow),
                vel.up,
                is3d,
              );
            }
          }
          break;
        }
        case 'conveyor': {
          inside = triggers && bodyInside(prop, body, is3d, 0.4);
          if (inside) {
            const dir = angleDir(prop.angle || 0);
            const vel = planeVel(body, is3d);
            const along = vel.a * dir.x + vel.b * dir.y;
            const blend = Math.min(1, 10 * dt);
            const delta = ((prop.speed || 230) - along) * blend;
            setPlaneVel(body, vel.a + dir.x * delta, vel.b + dir.y * delta, vel.up, is3d);
          }
          break;
        }
        case 'teleporter': {
          inside = triggers && bodyInside(prop, body, is3d, 0.25);
          if (inside && entered) {
            const partner = teleporterPartner(groups, prop);
            // The cooldown is per body and lives on both pads of the pair:
            // checking only the exit let a tank step out and straight back
            // in to bounce back and forth.
            if (partner && (prop.cool[id] || 0) <= time && (partner.cool[id] || 0) <= time) {
              const pos = bodyPos(body);
              if (is3d) {
                pos.x = partner.x;
                pos.z = partner.z || 0;
              } else {
                pos.x = partner.x;
                pos.y = partner.y;
              }
              setBodyPos(body, pos, is3d);
              prop.cool[id] = time + (prop.cooldown ?? 1);
              partner.cool[id] = time + (prop.cooldown ?? 1);
              if (!partner.inside.includes(id)) {
                partner.inside.push(id);
              }
              prop.flash = 1;
              partner.flash = 1;
              emitEvent(env, 'teleport', {
                propId: prop.id,
                toPropId: partner.id,
                bodyId: id,
                x: partner.x,
                y: is3d ? (partner.z || 0) : partner.y,
                z: partner.z || 0,
              });
            }
          }
          break;
        }
        case 'switch': {
          inside = triggers && bodyInside(prop, body, is3d, 0.3);
          if (inside && entered && time >= (prop.switchCoolUntil || -1)) {
            toggleSwitch(prop, env, time, { bodyId: id });
            prop.switchCoolUntil = time + 0.3;
          }
          break;
        }
        case 'bumper': {
          if (prop.hidden) break;
          const contact = contactOf(prop, body, is3d);
          inside = contact !== null;
          if (contact) {
            if (solids) pushOut(body, contact, is3d);
            const vel = planeVel(body, is3d);
            let vn = vel.a * contact.nx + vel.b * contact.ny;
            if (vn < 0) {
              let a = vel.a - 1.25 * vn * contact.nx;
              let b = vel.b - 1.25 * vn * contact.ny;
              const speed = Math.hypot(a, b);
              const minExit = prop.minExit ?? 560;
              if (speed < minExit && speed > 0.001) {
                a = (a / speed) * minExit;
                b = (b / speed) * minExit;
              } else if (speed <= 0.001) {
                a = contact.nx * minExit;
                b = contact.ny * minExit;
              }
              setPlaneVel(body, a, b, vel.up, is3d);
              vn = 0;
              prop.flash = 1;
              if (time >= (prop.cool[id] || 0)) {
                prop.cool[id] = time + 0.25;
                emitEvent(env, 'propHit', { propId: prop.id, kind: 'bumper', bodyId: id, x: contact.px, y: contact.py });
              }
            }
          }
          break;
        }
        case 'spinner': {
          const contact = contactOf(prop, body, is3d);
          inside = contact !== null;
          if (contact) {
            if (solids) pushOut(body, contact, is3d);
            const pos = bodyPos(body);
            const dir = angleDir(prop.angle || 0);
            const cy = is3d ? (prop.z || 0) : prop.y;
            const offA = contact.px - prop.x;
            const offB = contact.py - cy;
            const along = offA * dir.x + offB * dir.y;
            const tangential = (prop.speed || 1.4) * along;
            let a = -dir.y * tangential;
            let b = dir.x * tangential;
            const vn = a * contact.nx + b * contact.ny;
            if (vn < 0) {
              a -= 2 * vn * contact.nx;
              b -= 2 * vn * contact.ny;
            }
            const vel = planeVel(body, is3d);
            setPlaneVel(body, a, b, vel.up, is3d);
            if (entered) {
              prop.flash = 1;
              emitEvent(env, 'propHit', { propId: prop.id, kind: 'spinner', bodyId: id, x: pos.x, y: is3d ? pos.z : pos.y });
            }
          }
          break;
        }
        case 'mirror': {
          const contact = contactOf(prop, body, is3d);
          inside = contact !== null;
          if (contact) {
            if (body.projectile && projectiles) {
              if (solids) pushOut(body, contact, is3d, 0.5);
              const vel = planeVel(body, is3d);
              const vn = vel.a * contact.nx + vel.b * contact.ny;
              if (vn < 0) {
                setPlaneVel(body, vel.a - 2 * vn * contact.nx, vel.b - 2 * vn * contact.ny, vel.up, is3d);
                prop.flash = 1;
                if (time >= (prop.cool[id] || 0)) {
                  prop.cool[id] = time + 0.15;
                  emitEvent(env, 'propHit', { propId: prop.id, kind: 'mirror', bodyId: id, x: contact.px, y: contact.py });
                }
              }
            } else if (solids) {
              pushOut(body, contact, is3d);
              slide(body, contact, is3d);
            }
          }
          break;
        }
        case 'crate':
        case 'glass':
        case 'barrel': {
          if (prop.hidden) break;
          const contact = contactOf(prop, body, is3d);
          inside = contact !== null;
          if (contact) {
            const vel = planeVel(body, is3d);
            const vn = vel.a * contact.nx + vel.b * contact.ny;
            const handled = body.projectile && projectiles && vn < 0
              && bodySpeed(body, is3d) >= (is3d ? 3 : 180);
            if (handled) {
              damageIn(props, env, time, prop, 1, { bodyId: id, kind: 'projectile' });
              if (solids) pushOut(body, contact, is3d);
              setPlaneVel(body, vel.a - 1.5 * vn * contact.nx, vel.b - 1.5 * vn * contact.ny, vel.up, is3d);
            } else if (prop.type === 'barrel' && !body.projectile && vn < 0
              && bodySpeed(body, is3d) >= (prop.hardSpeed ?? (is3d ? 11 : 560))) {
              igniteBarrel(prop, env, time, prop.fuse ?? 0.45, { bodyId: id, kind: 'hit' });
              if (solids) pushOut(body, contact, is3d);
              slide(body, contact, is3d);
            } else if (solids) {
              pushOut(body, contact, is3d);
              slide(body, contact, is3d);
            }
          }
          break;
        }
        case 'gate': {
          if (gateIsPassable(prop)) break;
          const contact = contactOf(prop, body, is3d);
          inside = contact !== null;
          if (contact && solids) {
            pushOut(body, contact, is3d);
            slide(body, contact, is3d);
          }
          break;
        }
        case 'movingBlock': {
          if (riderSet && riderSet.has(id)) break;
          const contact = contactOf(prop, body, is3d);
          inside = contact !== null;
          if (contact && solids) {
            if (is3d) {
              const pos = bodyPos(body);
              const top = prop.y + (prop.h || 0);
              if (pos.y < top - 0.3) {
                pushOut(body, contact, is3d);
                slide(body, contact, is3d);
              }
            } else {
              pushOut(body, contact, is3d);
              slide(body, contact, is3d);
            }
          }
          break;
        }
        case 'mud':
        case 'water': {
          inside = triggers && bodyInside(prop, body, is3d, 0.3);
          if (inside && !body.projectile) {
            const factor = Math.exp(-(prop.drag || 0) * dt);
            const vel = planeVel(body, is3d);
            setPlaneVel(body, vel.a * factor, vel.b * factor, vel.up, is3d);
          }
          break;
        }
        case 'ice': {
          inside = triggers && bodyInside(prop, body, is3d, 0.3);
          break;
        }
        case 'spikes': {
          inside = triggers && bodyInside(prop, body, is3d, 0.3);
          if (inside && entered) {
            prop.flash = 1;
            const pos = bodyPos(body);
            emitEvent(env, 'spikeHit', { propId: prop.id, bodyId: id, x: pos.x, y: is3d ? pos.z : pos.y });
          }
          break;
        }
        case 'pit': {
          inside = triggers && bodyInside(prop, body, is3d, 0.3);
          if (inside && entered) {
            prop.flash = 1;
            const pos = bodyPos(body);
            emitEvent(env, 'pitFall', { propId: prop.id, bodyId: id, x: pos.x, y: is3d ? pos.z : pos.y });
          }
          break;
        }
        default:
          break;
      }

      if (inside && TRACK_INSIDE.has(prop.type)) {
        insideNow.push(id);
      }
    });

    if (TRACK_INSIDE.has(prop.type)) {
      // Teleport arrivals were also recorded on the destination directly,
      // so a body that just teleported counts as inside it next tick.
      prop.inside = insideNow;
    }
  }
}
