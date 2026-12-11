import { createProps, movingBlockPosition } from '../../src/props/index.js';

const WORLD_H = 1080;
const FIRST_SECTION_X = 1500;
const GENERATE_AHEAD = 5200;
const PRUNE_BEHIND = 620;

/**
 * Read a range option that may be a number, a [min, max] pair, or missing.
 * Creates one plain course record with the next free id.
 * @param {object} state - The game state (holds the id counter).
 * @param {object} fields - The record fields.
 * @returns {object} The record, also handy for tests.
 */
function nextRecord(state, fields) {
  const record = { id: state.nextId, ...fields };
  state.nextId += 1;
  return record;
}

/**
 * Add a static asteroid to the course.
 * @param {object} course - The course part of the state.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} r - Radius.
 * @param {object} rng - The seeded rng.
 * @returns {object} The rock record.
 */
function addRock(course, x, y, r, rng) {
  const rock = nextRecord(course, {
    x, y, r,
    rot: rng.range(0, Math.PI * 2),
    rotSpeed: rng.range(-0.25, 0.25),
  });
  course.rocks.push(rock);
  return rock;
}

/**
 * Add an axis-aligned wall rectangle (gate or tunnel chunk).
 * @param {object} course - The course part of the state.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} w - Width.
 * @param {number} h - Height.
 * @param {number} kind - 1 gate, 2 tunnel.
 * @returns {object} The wall record.
 */
function addWall(course, x, y, w, h, kind) {
  const wall = nextRecord(course, { x, y, w, h, kind });
  course.walls.push(wall);
  return wall;
}

/**
 * Add a shield bubble pickup.
 * @param {object} course - The course part of the state.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @returns {object} The pickup record.
 */
function addShield(course, x, y) {
  const pickup = nextRecord(course, { x, y, kind: 'shield' });
  course.pickups.push(pickup);
  return pickup;
}

/**
 * Add a gravity well hazard.
 * @param {object} course - The course part of the state.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @returns {object} The well record.
 */
function addWell(course, x, y) {
  const well = nextRecord(course, { x, y, r: 250, strength: 640 });
  course.wells.push(well);
  return well;
}

/**
 * Append shared-library props (boost strips, teleporters, moving blocks)
 * built from plain map definitions.
 * @param {object} course - The course part of the state.
 * @param {Array<object>} defs - Prop definitions ({type, x, y, ...params}).
 * @returns {Array<object>} The created props.
 */
function addProps(course, defs) {
  const made = createProps(defs, { dimension: '2d' });
  course.props.push(...made);
  return made;
}

/**
 * Difficulty ramp with distance: 0 near the start, growing by section.
 * @param {number} x - The section's starting x.
 * @returns {number} The ramp step (grows without a hard cap on the step,
 *   callers clamp the effects).
 */
function rampAt(x) {
  return Math.floor(Math.max(0, x) / 3500);
}

/**
 * Build a gate section: a wall pair at one x with a readable gap.
 * @param {object} course - The course part of the state.
 * @param {number} x - The section start x.
 * @param {number} rng - The seeded rng.
 * @returns {number} The section length.
 */
function buildGate(course, x, rng) {
  const gateX = x + 520;
  const gapY = rng.range(320, 760);
  const gapHalf = Math.max(198, rng.range(218, 278) - rampAt(x) * 6) + (x < 4500 ? 26 : 0);
  const topH = gapY - gapHalf;
  const botY = gapY + gapHalf;
  addWall(course, gateX, topH / 2, 72, topH, 1);
  addWall(course, gateX, (botY + WORLD_H) / 2, 72, WORLD_H - botY, 1);
  if (rng.chance(0.75)) {
    addRock(course, gateX - 380, gapY + (rng.chance(0.5) ? -1 : 1) * (gapHalf + 130),
      rng.range(36, 58), rng);
  }
  if (rng.chance(0.45)) {
    addShield(course, gateX + 330, gapY + rng.range(-90, 90));
  }
  return 1500;
}

/**
 * Build a stepped tunnel section whose gap band drifts up or down.
 * @param {object} course - The course part of the state.
 * @param {number} x - The section start x.
 * @param {number} rng - The seeded rng.
 * @returns {number} The section length.
 */
function buildTunnel(course, x, rng) {
  const len = 1350;
  const gapHalf = Math.max(205, rng.range(235, 285) - rampAt(x) * 6) + (x < 4500 ? 22 : 0);
  let centre = rng.range(380, 700);
  const drift = rng.range(-170, 170);
  // Five short steps approximate a slope: each exposed lip is small
  // enough to slide along instead of stopping a ship head-on.
  const segments = 5;
  const segW = len / segments;
  for (let index = 0; index < segments; index += 1) {
    const segCentre = centre + (drift * index) / (segments - 1);
    const segX = x + segW * (index + 0.5);
    const topH = Math.max(60, segCentre - gapHalf);
    const botY = Math.min(WORLD_H - 60, segCentre + gapHalf);
    addWall(course, segX, topH / 2, segW + 24, topH, 2);
    addWall(course, segX, (botY + WORLD_H) / 2, segW + 24, WORLD_H - botY, 2);
  }
  centre += drift;
  if (rng.chance(0.6)) {
    addRock(course, x + len * 0.5, centre + (rng.chance(0.5) ? -1 : 1) * (gapHalf - 112),
      rng.range(24, 33), rng);
  }
  if (rng.chance(0.35)) {
    addProps(course, [{
      type: 'boost', x: x + len + 180, y: centre,
      w: 120, h: 330, angle: 0, accel: 2800, maxSpeed: 980,
    }]);
  }
  return len + 320;
}

/**
 * Build an open field: scattered rocks, drifting blocks, maybe a well.
 * @param {object} course - The course part of the state.
 * @param {number} x - The section start x.
 * @param {number} rng - The seeded rng.
 * @returns {number} The section length.
 */
function buildOpen(course, x, rng) {
  const len = 1650;
  const rockCount = Math.max(4, rng.int(6, 9) - (x < 4500 ? 2 : 0));
  let lastY = -1000;
  for (let index = 0; index < rockCount; index += 1) {
    let rockX = x + 180 + (index * (len - 320)) / Math.max(1, rockCount - 1) + rng.range(-70, 70);
    let rockY = rng.range(170, 910);
    let tries = 0;
    while (Math.abs(rockY - lastY) < 150 && tries < 4) {
      rockY = rng.range(170, 910);
      tries += 1;
    }
    lastY = rockY;
    rockX = Math.max(x + 120, Math.min(x + len - 120, rockX));
    addRock(course, rockX, rockY, rng.range(34, 72) + Math.min(12, rampAt(x) * 2), rng);
  }
  const blockCount = rng.int(1, 3);
  for (let index = 0; index < blockCount; index += 1) {
    const bx = x + rng.range(300, len - 300);
    const by = rng.range(260, 820);
    const vertical = rng.chance(0.65);
    const reach = rng.range(130, 220);
    addProps(course, [{
      type: 'movingBlock',
      x: bx, y: by,
      x2: vertical ? bx : bx + reach * (rng.chance(0.5) ? -1 : 1),
      y2: vertical ? by + reach * (rng.chance(0.5) ? -1 : 1) : by,
      w: rng.range(135, 175), h: rng.range(135, 175),
      period: rng.range(5, 8.5), phase: rng.range(0, 1),
    }]);
  }
  if (rng.chance(0.3)) {
    addWell(course, x + rng.range(500, len - 400), rng.range(300, 780));
  }
  if (rng.chance(0.45)) {
    addShield(course, x + rng.range(400, len - 300), rng.range(240, 840));
  }
  return len;
}

/**
 * Build a wormhole split: two entry vortices in different lanes, each
 * paired with an exit ahead in the same lane. Rocks fill the middle
 * road for ships that miss both.
 * @param {object} course - The course part of the state.
 * @param {number} x - The section start x.
 * @param {number} rng - The seeded rng.
 * @returns {number} The section length.
 */
function buildWormholes(course, x, rng) {
  // The jump (+380 px) stays inside the 500 px leader offset, so taking
  // a wormhole gains real distance without sweeping the camera past
  // the rest of the field.
  const len = 1700;
  const laneA = rng.range(250, 390);
  const laneB = rng.range(700, 840);
  course.linkSeq += 1;
  const link = `worm${course.linkSeq}`;
  addProps(course, [
    { type: 'teleporter', id: `${link}a`, x: x + 250, y: laneA, r: 60, link, cooldown: 0.8 },
    { type: 'teleporter', id: `${link}b`, x: x + 630, y: laneA, r: 60, link, cooldown: 0.8 },
    { type: 'teleporter', id: `${link}c`, x: x + 250, y: laneB, r: 60, link: `${link}2`, cooldown: 0.8 },
    { type: 'teleporter', id: `${link}d`, x: x + 630, y: laneB, r: 60, link: `${link}2`, cooldown: 0.8 },
  ]);
  for (let index = 0; index < 4; index += 1) {
    addRock(course, x + 450 + index * 140 + rng.range(-35, 35),
      rng.range(470, 620), rng.range(38, 60), rng);
  }
  if (rng.chance(0.4)) {
    addShield(course, x + 820, (laneA + laneB) / 2);
  }
  return len;
}

/**
 * Build a boost-ring run: a lane of boost strips with rocks at the edges.
 * @param {object} course - The course part of the state.
 * @param {number} x - The section start x.
 * @param {number} rng - The seeded rng.
 * @returns {number} The section length.
 */
function buildBoostRun(course, x, rng) {
  const len = 1550;
  let lane = rng.range(330, 750);
  const defs = [];
  for (const offset of [300, 800, 1300]) {
    lane = Math.max(240, Math.min(840, lane + rng.range(-150, 150)));
    defs.push({
      type: 'boost', x: x + offset, y: lane,
      w: 120, h: 340, angle: 0, accel: 2800, maxSpeed: 980,
    });
  }
  addProps(course, defs);
  for (let index = 0; index < 3; index += 1) {
    addRock(course, x + 550 + index * 430, rng.chance(0.5) ? rng.range(150, 260) : rng.range(820, 930),
      rng.range(36, 58), rng);
  }
  if (rng.chance(0.5)) {
    addShield(course, x + 1480, lane);
  }
  return len;
}

/**
 * Create the initial course state and generate the first sections.
 * @param {object} rng - The seeded rng.
 * @returns {object} The course state (rocks, walls, pickups, wells, props).
 */
export function createCourse(rng) {
  const course = {
    rocks: [],
    walls: [],
    pickups: [],
    wells: [],
    props: [],
    nextX: FIRST_SECTION_X,
    nextId: 1,
    linkSeq: 0,
    lastType: '',
  };
  while (course.nextX < 5600) {
    generateSection(course, rng);
  }
  return course;
}

/**
 * Generate one readable section at the course frontier.
 * @param {object} course - The course part of the state.
 * @param {number} rng - The seeded rng.
 * @returns {void}
 */
export function generateSection(course, rng) {
  const builders = {
    gate: buildGate, tunnel: buildTunnel, open: buildOpen,
    wormhole: buildWormholes, boost: buildBoostRun,
  };
  const types = ['gate', 'tunnel', 'open', 'open', 'wormhole', 'boost'];
  let type = rng.pick(types);
  if (type === course.lastType) {
    type = rng.pick(types);
  }
  course.lastType = type;
  course.nextX += builders[type](course, course.nextX, rng);
}

/**
 * Generate sections until the frontier is well ahead of the leader.
 * @param {object} course - The course part of the state.
 * @param {number} leaderX - The leading ship x.
 * @param {number} rng - The seeded rng.
 * @returns {void}
 */
export function ensureCourse(course, leaderX, rng) {
  while (course.nextX < leaderX + GENERATE_AHEAD) {
    generateSection(course, rng);
  }
}

/**
 * Drop course pieces the camera has left far behind, keeping teleporter
 * pairs together while either end is still in play.
 * @param {object} course - The course part of the state.
 * @param {number} camX - The camera left edge in world x.
 * @returns {void}
 */
export function pruneCourse(course, camX) {
  const behind = camX - PRUNE_BEHIND;
  course.rocks = course.rocks.filter((rock) => rock.x + rock.r > behind);
  course.walls = course.walls.filter((wall) => wall.x + wall.w / 2 > behind);
  course.pickups = course.pickups.filter((pickup) => pickup.x > behind);
  course.wells = course.wells.filter((well) => well.x + well.r > behind);
  const liveLinks = new Set();
  for (const prop of course.props) {
    if (prop.type === 'teleporter' && prop.x > behind) {
      liveLinks.add(prop.link);
    }
  }
  course.props = course.props.filter((prop) => {
    if (prop.type === 'teleporter') return liveLinks.has(prop.link);
    if (prop.type === 'boost') return prop.x + (prop.w || 0) / 2 > behind;
    return prop.x + (prop.w || 0) / 2 > behind;
  });
}

/**
 * Refresh moving-block (drifting rock) positions for this tick from the
 * props library's pure time function, recording their drift velocity.
 * @param {object} course - The course part of the state.
 * @param {number} time - Seconds since play started.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
export function updateMovingBlocks(course, time, dt) {
  for (const prop of course.props) {
    if (prop.type !== 'movingBlock') {
      continue;
    }
    const pos = movingBlockPosition(prop, time);
    prop.pvx = dt > 0 ? (pos.x - prop.x) / dt : 0;
    prop.pvy = dt > 0 ? (pos.y - prop.y) / dt : 0;
    prop.x = pos.x;
    prop.y = pos.y;
  }
}

/**
 * The props stepped by the shared library each tick: boost strips and
 * teleporters. Moving blocks are pure-time solids handled by the game's
 * own circle collision, so they stay out of this slice.
 * @param {object} course - The course part of the state.
 * @returns {Array<object>} The trigger props (same objects, live state).
 */
export function triggerProps(course) {
  return course.props.filter((prop) => prop.type === 'boost' || prop.type === 'teleporter');
}
