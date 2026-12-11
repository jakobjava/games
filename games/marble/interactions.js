import { round1 } from '../../src/engine/math.js';
import { stepProps, bodiesInProp } from '../../src/props/index.js';
import { RADIUS } from './movement.js';

// Per-tick interactions after movement: props-library elements (jump pads,
// boost strips, conveyors, bumpers, spinners) stepped through the shared
// library, plus elastic marble-versus-marble bumps. The library tests
// bodies in the XZ plane only, so each prop is stepped with just the
// marbles near its height (track spirals pass over their own lower loops).
// Moving blocks are carried by the movement code instead (their position
// is the library's pure time function), so they are skipped here.

/**
 * Whether a marble is near a prop's height, so XZ triggers apply to it.
 * @param {object} prop - Live prop state.
 * @param {object} marble - Marble state {pos}.
 * @returns {boolean} True when the marble should interact with the prop.
 */
function nearPropHeight(prop, marble) {
  const centreY = marble.pos.y;
  const surfaceY = centreY - RADIUS;
  switch (prop.type) {
    case 'spinner':
      return Math.abs(centreY - (prop.y + 0.62)) < 1.15;
    case 'bumper':
      return Math.abs(centreY - (prop.y + 1.0)) < 1.6;
    default:
      return Math.abs(surfaceY - prop.y) < 1.7;
  }
}

/**
 * Step every interactive prop (except moving blocks) for this tick.
 * @param {object} state - Game state {players, props}.
 * @param {object} course - Course definition (unused; props carry layout).
 * @param {object} ctx - Simulation context.
 * @returns {void}
 */
export function applyElements(state, course, ctx) {
  void course;
  const props = state.props || [];
  const marbles = (state.players || []).filter((marble) => (marble.respawnTimer || 0) <= 0);
  for (const prop of props) {
    if (prop.type === 'movingBlock' || prop.type === 'ice') continue;
    const bodies = marbles.filter((marble) => nearPropHeight(prop, marble));
    if (bodies.length === 0) continue;
    const events = stepProps([prop], ctx, bodies, { dimension: '3d', emit: false });
    for (const event of events) {
      const marble = bodies.find((body) => body.id === event.bodyId);
      if (!marble) continue;
      if (event.kind === 'jump') {
        marble.grounded = false;
        marble.onMover = -1;
        ctx.emit('jumpLaunch', {
          playerId: marble.id, x: marble.pos.x, y: marble.pos.y, z: marble.pos.z,
        });
      } else if (event.kind === 'bumper') {
        ctx.emit('bumperHit', {
          playerId: marble.id, x: prop.x, y: marble.pos.y, z: prop.z,
        });
      } else if (event.kind === 'spinner') {
        ctx.emit('spinnerHit', {
          playerId: marble.id, x: marble.pos.x, y: marble.pos.y, z: marble.pos.z,
        });
      }
    }
    if (prop.type === 'boost') {
      for (const marble of bodies) {
        if ((marble.boostCd || 0) > 0 || !marble.grounded) continue;
        if (bodiesInProp(prop, [marble], { dimension: '3d', padRatio: 0.4 }).length === 0) continue;
        marble.boostCd = 0.9;
        ctx.emit('boost', {
          playerId: marble.id, x: prop.x, y: prop.y + 0.4, z: prop.z,
        });
      }
    }
  }
}

/**
 * Elastic collisions between marbles: equal masses exchange the velocity
 * along the line of centres, and overlapping marbles are pushed apart.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function collideMarbles(state, ctx) {
  const minDist = RADIUS * 2;
  for (let first = 0; first < state.players.length; first += 1) {
    for (let second = first + 1; second < state.players.length; second += 1) {
      const a = state.players[first];
      const b = state.players[second];
      if ((a.respawnTimer || 0) > 0 || (b.respawnTimer || 0) > 0) continue;
      let dx = b.pos.x - a.pos.x;
      let dy = b.pos.y - a.pos.y;
      let dz = b.pos.z - a.pos.z;
      let dist = Math.hypot(dx, dy, dz);
      if (dist >= minDist) continue;
      if (dist < 1e-6) {
        dx = 1;
        dy = 0;
        dz = 0;
        dist = 1;
      }
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      const push = (minDist - dist) / 2;
      a.pos.x -= nx * push;
      a.pos.y -= ny * push;
      a.pos.z -= nz * push;
      b.pos.x += nx * push;
      b.pos.y += ny * push;
      b.pos.z += nz * push;
      const van = a.vel.x * nx + a.vel.y * ny + a.vel.z * nz;
      const vbn = b.vel.x * nx + b.vel.y * ny + b.vel.z * nz;
      const approach = van - vbn;
      if (approach <= 0) continue;
      const impulse = ((1 + 0.9) / 2) * approach;
      a.vel.x -= nx * impulse;
      a.vel.y -= ny * impulse;
      a.vel.z -= nz * impulse;
      b.vel.x += nx * impulse;
      b.vel.y += ny * impulse;
      b.vel.z += nz * impulse;
      if (approach > 2.5) {
        ctx.emit('bump', {
          aId: a.id, bId: b.id,
          x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2, z: (a.pos.z + b.pos.z) / 2,
          strength: round1(approach),
        });
      }
    }
  }
}
