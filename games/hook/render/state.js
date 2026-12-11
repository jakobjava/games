// Shared render-side memory for Hook Rush: per-racer pose timestamps
// (release stretch, landing squash, bumped flinch) fed by events,
// the latest rendered view (so event sounds can judge distance to
// the local racer), and the finish-ribbon glow. All reset when the
// course changes. Client only: the simulation never reads this.

let poses = new Map();
let lastView = null;
let lastCourseId = null;
let finishAt = -99;
let bumpAllAt = -99;

/**
 * Reset pose memory when a new course's first frame arrives, and
 * remember the latest view for event-distance checks.
 * @param {string} courseId - The course being rendered.
 * @param {object} view - The latest snapshot.
 * @returns {void}
 */
export function noteRenderView(courseId, view) {
  if (courseId !== lastCourseId) {
    lastCourseId = courseId;
    poses = new Map();
    finishAt = -99;
    bumpAllAt = -99;
  }
  lastView = view || null;
}

/**
 * The latest rendered view, or null before the first frame.
 * @returns {?object} The last snapshot passed to render.
 */
export function getLastView() {
  return lastView;
}

/**
 * The pose record for a racer, created on first use.
 * @param {string} id - The racer id.
 * @returns {object} The pose {releaseAt, landAt, bumpAt}.
 */
export function poseOf(id) {
  let pose = poses.get(id);
  if (!pose) {
    pose = { releaseAt: -99, landAt: -99, bumpAt: -99 };
    poses.set(id, pose);
  }
  return pose;
}

/**
 * Note a rope release for the release-stretch pose.
 * @param {string} id - The racer id.
 * @param {number} now - Render time in seconds.
 * @returns {void}
 */
export function noteRelease(id, now) {
  poseOf(id).releaseAt = now;
}

/**
 * Note a landing for the landing-squash pose.
 * @param {string} id - The racer id.
 * @param {number} now - Render time in seconds.
 * @returns {void}
 */
export function noteLand(id, now) {
  poseOf(id).landAt = now;
}

/**
 * Note a bump for the hurt-expression pose.
 * @param {string} id - The racer id.
 * @param {number} now - Render time in seconds.
 * @returns {void}
 */
export function noteBump(id, now) {
  poseOf(id).bumpAt = now;
}

/**
 * Note a finish crossing for the ribbon glow.
 * @param {number} now - Render time in seconds.
 * @returns {void}
 */
export function noteFinish(now) {
  finishAt = now;
}

/**
 * The ribbon glow strength at a moment: 1 at a crossing, fading out.
 * @param {number} now - Render time in seconds.
 * @returns {number} Glow from 0 (calm) to 1 (just crossed).
 */
export function finishGlow(now) {
  const age = now - finishAt;
  if (age < 0 || age > 0.9) return 0;
  return 1 - age / 0.9;
}

/**
 * Mark a shared shake moment (used by finale state, kept for parity
 * with other games' pose modules).
 * @param {number} now - Render time in seconds.
 * @returns {void}
 */
export function noteShake(now) {
  bumpAllAt = now;
}

/**
 * When the last shared shake moment happened.
 * @returns {number} Render time in seconds, or -99.
 */
export function shakeAt() {
  return bumpAllAt;
}
