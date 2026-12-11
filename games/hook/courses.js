// Hook Rush courses: three long side-scrolling swing lines. y grows
// downward, so anchors sit high (small y) and the void is at killY.
// Main anchors are appended first, in swing order; the higher shortcut
// line is appended after, so a shortcut anchor never renumbers a main
// one. Anchor motion is a pure sine of time (moving anchors), which the
// simulation, the bots and the renderer all read the same way.

const KILL_Y = 1220;
const BOUNDS_HEIGHT = 1420;

/**
 * Append a run of main-line anchors to a course being built.
 * @param {Array<object>} anchors - The anchor list being built.
 * @param {Array<object>} segments - Runs of {n, dx, y0, y1}: n anchors,
 *   dx past the previous anchor, y easing from y0 to y1 across the run.
 * @returns {void}
 */
function addMainRuns(anchors, segments) {
  for (const segment of segments) {
    const startX = anchors[anchors.length - 1].x;
    for (let index = 1; index <= segment.n; index += 1) {
      const frac = index / segment.n;
      anchors.push({
        x: Math.round(startX + segment.dx * index),
        y: Math.round(segment.y0 + (segment.y1 - segment.y0) * frac),
        line: 'main',
      });
    }
  }
}

/**
 * Append one higher shortcut anchor past a main anchor.
 * @param {Array<object>} anchors - The anchor list being built.
 * @param {object} base - The main anchor to measure from.
 * @param {number} dx - Horizontal offset from the main anchor.
 * @param {number} dy - Vertical offset (negative is higher).
 * @param {?object} motion - Moving-anchor motion, or null for a fixed ring.
 * @returns {object} The new anchor.
 */
function addTopAnchor(anchors, base, dx, dy, motion) {
  const anchor = { x: base.x + dx, y: base.y + dy, line: 'top' };
  if (motion) anchor.motion = motion;
  anchors.push(anchor);
  return anchor;
}

/**
 * A checkpoint island: a landing platform with a jump pad on top, so a
 * racer who lands there bounces straight back into the next swing.
 * @param {Array<object>} platforms - The platform list being built.
 * @param {Array<object>} propDefs - The prop list being built.
 * @param {number} centreX - The island centre x.
 * @param {number} topY - The platform top edge y.
 * @param {number} padAngle - Launch direction of the jump pad.
 * @returns {number} The platform index.
 */
function addCheckpointIsland(platforms, propDefs, centreX, topY, padAngle) {
  const index = platforms.length;
  platforms.push({ x: centreX - 190, y: topY, w: 380, h: 36, kind: 'checkpoint' });
  propDefs.push({
    type: 'jumpPad',
    x: centreX,
    y: topY - 42,
    angle: padAngle,
    power: 1010,
    w: 210,
    h: 88,
  });
  return index;
}

/**
 * A bounce rest island: like a checkpoint but not a respawn point.
 * @param {Array<object>} platforms - The platform list being built.
 * @param {Array<object>} propDefs - The prop list being built.
 * @param {number} centreX - The island centre x.
 * @param {number} topY - The platform top edge y.
 * @returns {void}
 */
function addRestIsland(platforms, propDefs, centreX, topY) {
  platforms.push({ x: centreX - 200, y: topY, w: 400, h: 36, kind: 'island' });
  propDefs.push({
    type: 'jumpPad',
    x: centreX,
    y: topY - 42,
    angle: -0.82,
    power: 990,
    w: 220,
    h: 88,
  });
}

/**
 * Build the checkpoint list for a course from island platforms. The
 * respawn point sits below and just behind the next main ring, flying
 * forward, so the first hook after a respawn starts a real swing.
 * @param {Array<object>} platforms - The platform list.
 * @param {Array<object>} islandPlatforms - {platform, anchor} per checkpoint.
 * @param {Array<object>} anchors - The anchor list being built.
 * @returns {Array<object>} Checkpoints {x, platform, spawnX, spawnY}.
 */
function checkpointsOf(platforms, islandPlatforms, anchors) {
  return islandPlatforms.map((entry) => {
    const platform = platforms[entry.platform];
    const centreX = platform.x + platform.w / 2;
    const next = anchors[Math.max(0, entry.anchor + 1)] || anchors[0];
    return {
      x: Math.round(centreX),
      platform: entry.platform,
      spawnX: Math.round(next.x - 310),
      spawnY: Math.round(next.y + 350),
    };
  });
}

/**
 * A boost strip floating between two anchors, along the flight path.
 * @param {Array<object>} propDefs - The prop list being built.
 * @param {object} from - The anchor to measure from.
 * @param {object} to - The anchor to measure toward.
 * @param {number} frac - Where along the gap the strip sits (0 to 1).
 * @param {number} yOff - Vertical offset past the line between them.
 * @param {number} angle - Strip direction in radians.
 * @returns {void}
 */
function addBoost(propDefs, from, to, frac, yOff, angle) {
  propDefs.push({
    type: 'boost',
    x: Math.round(from.x + (to.x - from.x) * frac),
    y: Math.round(from.y + (to.y - from.y) * frac + yOff),
    angle,
    accel: 1900,
    maxSpeed: 1180,
    w: 280,
    h: 84,
  });
}

/**
 * A round bumper floating under a risky line.
 * @param {Array<object>} propDefs - The prop list being built.
 * @param {number} x - The bumper centre x.
 * @param {number} y - The bumper centre y.
 * @returns {void}
 */
function addBumper(propDefs, x, y) {
  propDefs.push({ type: 'bumper', x, y, r: 56, minExit: 640 });
}

/**
 * Build the finish platform at the end of a course.
 * @param {Array<object>} platforms - The platform list being built.
 * @param {number} centreX - The platform centre x.
 * @param {number} topY - The platform top edge y.
 * @returns {void}
 */
function addFinishPlatform(platforms, centreX, topY) {
  platforms.push({ x: centreX - 380, y: topY, w: 760, h: 36, kind: 'finish' });
}

/**
 * Assemble one course object from its built parts.
 * @param {object} opts - Id, label, theme, anchors, platforms, prop defs,
 *   checkpoint platforms and the finish x.
 * @returns {object} The course definition.
 */
function assembleCourse(opts) {
  const checkpoints = checkpointsOf(opts.platforms, opts.checkpointPlatforms, opts.anchors);
  const gates = checkpoints.slice(1).map((checkpoint) => checkpoint.x);
  gates.push(opts.finishX);
  return {
    id: opts.id,
    label: opts.label,
    theme: opts.theme,
    killY: KILL_Y,
    bounds: { width: opts.finishX + 2600, height: BOUNDS_HEIGHT },
    anchors: opts.anchors,
    platforms: opts.platforms,
    checkpoints,
    gates,
    finishX: opts.finishX,
    propDefs: opts.propDefs,
    start: { x: checkpoints[0].spawnX, y: checkpoints[0].spawnY },
  };
}

/**
 * Jungle Vines: wide friendly spacing, a long waterfall gap, gentle
 * climbs and a short top line in two places.
 * @returns {object} The course definition.
 */
function buildJungle() {
  const anchors = [{ x: 600, y: 320, line: 'main' }];
  addMainRuns(anchors, [
    { n: 8, dx: 600, y0: 320, y1: 335 },
    { n: 9, dx: 670, y0: 335, y1: 265 },
    { n: 1, dx: 920, y0: 265, y1: 300 },
    { n: 9, dx: 645, y0: 300, y1: 365 },
    { n: 10, dx: 700, y0: 365, y1: 295 },
    { n: 10, dx: 660, y0: 295, y1: 350 },
    { n: 10, dx: 710, y0: 350, y1: 285 },
    { n: 4, dx: 770, y0: 285, y1: 320 },
  ]);
  const platforms = [{ x: -260, y: 905, w: 760, h: 36, kind: 'start' }];
  const propDefs = [];
  const checkpointPlatforms = [{ platform: 0, anchor: -1 }];
  const islandAt = (anchorIndex, topY, padAngle) => {
    const centreX = anchors[anchorIndex].x + 260;
    const platformIndex = addCheckpointIsland(platforms, propDefs, centreX, topY, padAngle);
    checkpointPlatforms.push({ platform: platformIndex, anchor: anchorIndex });
  };
  islandAt(11, 890, -0.72);
  islandAt(22, 915, -0.8);
  islandAt(33, 895, -0.68);
  islandAt(44, 920, -0.8);
  islandAt(54, 900, -0.74);
  addRestIsland(platforms, propDefs, anchors[17].x + 300, 960);
  addRestIsland(platforms, propDefs, anchors[39].x + 320, 955);
  addRestIsland(platforms, propDefs, anchors[50].x + 320, 965);
  // Boosts help the waterfall gap and the final stretch; bumpers guard
  // the landings under the top line.
  addBoost(propDefs, anchors[17], anchors[18], 0.5, 300, -0.06);
  addBoost(propDefs, anchors[56], anchors[57], 0.5, 310, 0);
  addBoost(propDefs, anchors[59], anchors[60], 0.5, 300, 0.04);
  // Two short top lines: pairs of high rings, wide apart.
  const topPairs = [13, 36];
  const topAnchors = [];
  for (const baseIndex of topPairs) {
    const base = anchors[baseIndex];
    const first = addTopAnchor(anchors, base, 240, -185, null);
    const second = addTopAnchor(anchors, base, 1360, -165, null);
    topAnchors.push(first, second);
    addBoost(propDefs, first, second, 0.5, 330, -0.05);
    addBumper(propDefs, second.x, second.y + 360);
  }
  const finishX = anchors[anchors.length - 1 - topAnchors.length].x + 800;
  addFinishPlatform(platforms, finishX + 140, 915);
  return assembleCourse({
    id: 'jungle', label: 'Jungle Vines', theme: 'jungle',
    anchors, platforms, propDefs, checkpointPlatforms, finishX,
  });
}

/**
 * Clocktower: tighter rhythm changes, moving anchors, spinners over the
 * low line and a top line that threads past the clock faces.
 * @returns {object} The course definition.
 */
function buildClocktower() {
  const anchors = [{ x: 600, y: 300, line: 'main' }];
  addMainRuns(anchors, [
    { n: 8, dx: 640, y0: 300, y1: 262 },
    { n: 9, dx: 705, y0: 262, y1: 360 },
    { n: 9, dx: 620, y0: 360, y1: 298 },
    { n: 10, dx: 745, y0: 298, y1: 382 },
    { n: 9, dx: 680, y0: 382, y1: 282 },
    { n: 9, dx: 725, y0: 282, y1: 342 },
    { n: 4, dx: 785, y0: 342, y1: 302 },
  ]);
  // Moving rings: they drift up and down (one also sideways) on sine
  // paths, so the hook point keeps changing under a swinging racer.
  const moving = [
    { index: 12, dy: 105, dx: 0, period: 5.6, phase: 0.2 },
    { index: 21, dy: 120, dx: 60, period: 6.4, phase: 1.7 },
    { index: 30, dy: -110, dx: 0, period: 5.2, phase: 3.1 },
    { index: 40, dy: 115, dx: -70, period: 6.9, phase: 4.4 },
    { index: 50, dy: 100, dx: 0, period: 5.8, phase: 5.6 },
  ];
  for (const entry of moving) {
    anchors[entry.index].motion = {
      dx: entry.dx, dy: entry.dy, period: entry.period, phase: entry.phase,
    };
  }
  const platforms = [{ x: -260, y: 905, w: 760, h: 36, kind: 'start' }];
  const propDefs = [];
  const checkpointPlatforms = [{ platform: 0, anchor: -1 }];
  const islandAt = (anchorIndex, topY, padAngle) => {
    const centreX = anchors[anchorIndex].x + 270;
    const platformIndex = addCheckpointIsland(platforms, propDefs, centreX, topY, padAngle);
    checkpointPlatforms.push({ platform: platformIndex, anchor: anchorIndex });
  };
  islandAt(10, 895, -0.75);
  islandAt(20, 918, -0.7);
  islandAt(30, 888, -0.78);
  islandAt(40, 922, -0.72);
  islandAt(50, 902, -0.76);
  addRestIsland(platforms, propDefs, anchors[16].x + 300, 962);
  addRestIsland(platforms, propDefs, anchors[36].x + 330, 958);
  addRestIsland(platforms, propDefs, anchors[55].x + 340, 960);
  // Spinners sweep above the anchor line, where only a late, lofty
  // release flies; every swing arc stays safely below them. One
  // guards the long run before the last tower.
  const spinnerAt = (fromIndex, toIndex, speed) => {
    const from = anchors[fromIndex];
    const to = anchors[toIndex];
    propDefs.push({
      type: 'spinner',
      x: Math.round((from.x + to.x) / 2),
      y: Math.round((from.y + to.y) / 2 - 170),
      angle: 0.4,
      speed,
      w: 300,
      h: 44,
    });
  };
  spinnerAt(15, 16, 1.55);
  spinnerAt(27, 28, -1.85);
  spinnerAt(44, 45, 1.7);
  addBoost(propDefs, anchors[8], anchors[9], 0.5, 300, 0);
  addBoost(propDefs, anchors[52], anchors[53], 0.5, 310, 0.03);
  // Top line: three high pairs threading past the towers.
  const topAnchors = [];
  for (const baseIndex of [9, 26, 43]) {
    const base = anchors[baseIndex];
    const first = addTopAnchor(anchors, base, 220, -195, null);
    const second = addTopAnchor(anchors, base, 1400, -175, {
      dx: 0, dy: 85, period: 6.2, phase: baseIndex * 0.6,
    });
    topAnchors.push(first, second);
    addBoost(propDefs, first, second, 0.5, 335, -0.04);
    addBumper(propDefs, second.x, second.y + 360);
  }
  const finishX = anchors[anchors.length - 1 - topAnchors.length].x + 800;
  addFinishPlatform(platforms, finishX + 140, 918);
  return assembleCourse({
    id: 'clocktower', label: 'Clocktower', theme: 'clock',
    anchors, platforms, propDefs, checkpointPlatforms, finishX,
  });
}

/**
 * Neon Skyline: narrow gaps, big top-line shortcuts with boost help and
 * a final long jump over the dark.
 * @returns {object} The course definition.
 */
function buildNeon() {
  const anchors = [{ x: 600, y: 285, line: 'main' }];
  addMainRuns(anchors, [
    { n: 7, dx: 700, y0: 285, y1: 322 },
    { n: 8, dx: 762, y0: 322, y1: 242 },
    { n: 8, dx: 718, y0: 242, y1: 362 },
    { n: 9, dx: 775, y0: 362, y1: 272 },
    { n: 8, dx: 742, y0: 272, y1: 342 },
    { n: 8, dx: 795, y0: 342, y1: 262 },
    { n: 1, dx: 1190, y0: 262, y1: 298 },
    { n: 3, dx: 765, y0: 298, y1: 318 },
  ]);
  const platforms = [{ x: -260, y: 905, w: 760, h: 36, kind: 'start' }];
  const propDefs = [];
  const checkpointPlatforms = [{ platform: 0, anchor: -1 }];
  const islandAt = (anchorIndex, topY, padAngle) => {
    const centreX = anchors[anchorIndex].x + 280;
    const platformIndex = addCheckpointIsland(platforms, propDefs, centreX, topY, padAngle);
    checkpointPlatforms.push({ platform: platformIndex, anchor: anchorIndex });
  };
  islandAt(13, 898, -0.74);
  islandAt(19, 955, -0.74);
  islandAt(25, 920, -0.7);
  islandAt(37, 892, -0.78);
  islandAt(46, 976, -0.66);
  addRestIsland(platforms, propDefs, anchors[33].x + 360, 958);
  // The safety island under the final long jump, with its own bounce.
  addRestIsland(platforms, propDefs, anchors[48].x + 620, 990);
  addBoost(propDefs, anchors[48], anchors[49], 0.45, 320, -0.03);
  addBoost(propDefs, anchors[5], anchors[6], 0.5, 305, 0);
  addBoost(propDefs, anchors[30], anchors[31], 0.5, 315, 0.02);
  // Big shortcuts: triples of high rings, far apart, boosted between.
  const topTriples = [
    { base: 11, spacing: 1280 },
    { base: 28, spacing: 1360 },
    { base: 40, spacing: 1260 },
  ];
  const topAnchors = [];
  for (const triple of topTriples) {
    const base = anchors[triple.base];
    const rings = [];
    for (let index = 0; index < 3; index += 1) {
      rings.push(addTopAnchor(anchors, base, 200 + index * triple.spacing, -205 + index * 18, null));
    }
    topAnchors.push(...rings);
    addBoost(propDefs, rings[0], rings[1], 0.5, 340, -0.04);
    addBoost(propDefs, rings[1], rings[2], 0.5, 340, -0.02);
    addBumper(propDefs, rings[1].x, rings[1].y + 360);
    addBumper(propDefs, rings[2].x, rings[2].y + 360);
  }
  const finishX = anchors[anchors.length - 1 - topAnchors.length].x + 800;
  addFinishPlatform(platforms, finishX + 140, 918);
  return assembleCourse({
    id: 'neon', label: 'Neon Skyline', theme: 'neon',
    anchors, platforms, propDefs, checkpointPlatforms, finishX,
  });
}

const COURSE_BUILDERS = { jungle: buildJungle, clocktower: buildClocktower, neon: buildNeon };
const courseCache = {};

/**
 * Look up a course definition by setting id, with random picking.
 * @param {string} id - 'jungle', 'clocktower', 'neon', 'random' or other.
 * @param {object} rng - The simulation rng, used only for 'random'.
 * @returns {object} The course definition.
 */
export function getCourse(id, rng) {
  const ids = Object.keys(COURSE_BUILDERS);
  let chosen = id;
  if (!COURSE_BUILDERS[chosen]) {
    chosen = rng && typeof rng.pick === 'function' ? rng.pick(ids) : ids[0];
  }
  if (!courseCache[chosen]) {
    courseCache[chosen] = COURSE_BUILDERS[chosen]();
  }
  return courseCache[chosen];
}

/**
 * All course ids in lobby order.
 * @returns {Array<string>} The course ids.
 */
export function courseIds() {
  return Object.keys(COURSE_BUILDERS);
}

/**
 * The position of an anchor at a moment: fixed rings return their base
 * point, moving rings follow a sine path around it.
 * @param {object} anchor - The anchor definition {x, y, motion?}.
 * @param {number} time - Seconds since play started.
 * @returns {{x: number, y: number}} The anchor position.
 */
export function anchorPosition(anchor, time) {
  const motion = anchor && anchor.motion ? anchor.motion : null;
  if (!motion) {
    return { x: anchor.x, y: anchor.y };
  }
  const wave = Math.sin(((time || 0) / motion.period + (motion.phase || 0)) * Math.PI * 2);
  return {
    x: anchor.x + (motion.dx || 0) * wave,
    y: anchor.y + (motion.dy || 0) * wave,
  };
}
