import { round1, round2 } from '../../src/engine/math.js';
import { leaderOf } from './flow.js';

const PROP_KINDS = { boost: 0, teleporter: 1, movingBlock: 2 };

/**
 * Serialise the windowed course pieces around the camera.
 * @param {object} state - The game state.
 * @param {number} fromX - Window left edge.
 * @param {number} toX - Window right edge.
 * @returns {object} The windowed course arrays.
 */
function courseView(state, fromX, toX) {
  const rocks = [];
  for (const rock of state.rocks) {
    if (rock.x + rock.r < fromX || rock.x - rock.r > toX) {
      continue;
    }
    rocks.push([
      round1(rock.x), round1(rock.y), round1(rock.r),
      round2(rock.rot + state.time * rock.rotSpeed),
    ]);
  }
  const walls = [];
  for (const wall of state.walls) {
    if (wall.x + wall.w / 2 < fromX || wall.x - wall.w / 2 > toX) {
      continue;
    }
    walls.push([round1(wall.x), round1(wall.y), round1(wall.w), round1(wall.h), wall.kind]);
  }
  const props = [];
  const linkIndex = new Map();
  for (const prop of state.props) {
    const reach = prop.type === 'teleporter' ? (prop.r || 60) : Math.max(prop.w || 0, prop.h || 0) / 2;
    if (prop.x + reach < fromX || prop.x - reach > toX) {
      continue;
    }
    const kind = PROP_KINDS[prop.type];
    if (kind === undefined) {
      continue;
    }
    if (prop.type === 'boost') {
      props.push([0, round1(prop.x), round1(prop.y), round1(prop.w || 0), round1(prop.h || 0)]);
    } else if (prop.type === 'teleporter') {
      if (!linkIndex.has(prop.link)) {
        linkIndex.set(prop.link, linkIndex.size);
      }
      props.push([1, round1(prop.x), round1(prop.y), round1(prop.r || 0), linkIndex.get(prop.link)]);
    } else {
      props.push([
        2, round1(prop.x), round1(prop.y), round1(prop.w || 0), round1(prop.h || 0),
        round1(prop.sx), round1(prop.sy), round1(prop.tx), round1(prop.ty),
        round2(prop.period || 0), round2(prop.phase || 0),
      ]);
    }
  }
  const pickups = [];
  for (const pickup of state.pickups) {
    if (pickup.x < fromX || pickup.x > toX) {
      continue;
    }
    pickups.push([0, round1(pickup.x), round1(pickup.y)]);
  }
  const wells = [];
  for (const well of state.wells) {
    if (well.x + well.r < fromX || well.x - well.r > toX) {
      continue;
    }
    wells.push([round1(well.x), round1(well.y), round1(well.r)]);
  }
  return { rocks, walls, props, pickups, wells };
}

/**
 * Make a compact windowed snapshot: ships, the course pieces near the
 * camera, distance scores and finale state.
 * @param {object} state - The game state.
 * @param {number} roundSeconds - The nominal round length.
 * @returns {object} The snapshot for clients.
 */
export function buildView(state, roundSeconds) {
  const fromX = state.camX - 140;
  const toX = state.camX + 2080;
  const scores = {};
  const ships = state.ships.map((ship) => {
    scores[ship.id] = Math.round(ship.maxX / 50);
    return {
      id: ship.id,
      x: round1(ship.x),
      y: round1(ship.y),
      vx: round1(ship.vx),
      vy: round1(ship.vy),
      ang: round2(ship.angle || 0),
      cd: round2(ship.thrustCd || 0),
      sh: ship.shield ? 1 : 0,
      out: ship.out ? 1 : 0,
    };
  });
  const leader = leaderOf(state);
  const alive = state.ships.filter((ship) => !ship.out).length;
  const snapshot = {
    phase: state.phase,
    time: round2(state.time || 0),
    timeLeft: round1(Math.max(0, roundSeconds - (state.time || 0))),
    camX: round1(state.camX),
    seed: state.seed,
    alive,
    dist: leader ? Math.round(leader.x / 50) : 0,
    scores,
    ships,
    ...courseView(state, fromX, toX),
  };
  if (state.phase === 'finale' || state.phase === 'done') {
    snapshot.finaleTime = round2(state.finaleTime || 0);
    snapshot.winnerId = state.winnerId;
    snapshot.loopId = state.loopId;
    snapshot.endReason = state.endReason;
  }
  return snapshot;
}
