import * as THREE from '../../assets/vendor/three/three.module.js';

const HEIGHT_UNITS = 84;
const HEIGHT_WORLD = 1.6;

// One 2D avatar unit in world units: the 2D avatar is 84 units tall and
// the 3D one is 1.6, so every 2D measurement scales by this factor.
export const UNIT = HEIGHT_WORLD / HEIGHT_UNITS;

// Pixels per 2D unit in the face decal texture.
export const FACE_TEXTURE_SCALE = 6;

// Face decal range in 2D units (x and height above the feet). The mouth
// bottom is near height 37 and the determined brows reach height 76, so
// this box holds every expression.
export const FACE_BOX = { xMin: -26, xMax: 26, heightMin: 30, heightMax: 78 };

// Belly symbol decal range in 2D units: a square box around the symbol at
// height 25 (the 2D symbol spans about 22 units).
export const BELLY_BOX = { xMin: -18, xMax: 18, heightMin: 7, heightMax: 43 };
export const BELLY_CANVAS_SIZE = 288;

// The 2D silhouette sampled from the body path in src/gfx/avatar.js, as
// [radius, height above the feet] pairs in 2D units, bottom to top. The
// widest point sits low (radius 33 at height 36) and the top closes over.
const BODY_PROFILE = [
  [0, 8], [10, 8.1], [18, 8.8], [24, 10.5], [28, 14], [30.5, 19],
  [32, 25], [32.8, 31], [33, 36], [32.9, 42], [32.3, 48], [31.2, 54],
  [29.6, 60], [27.4, 66], [24.2, 71], [20.4, 76], [16, 80], [10, 82.8],
  [4, 83.8], [0, 84],
];

let bodyGeometry = null;
let footGeometry = null;
let faceGeometry = null;
let bellyGeometry = null;

/**
 * Get the body radius in 2D units at a height above the feet, by linear
 * interpolation between the sampled silhouette points.
 * @param {number} heightUnits - The height above the feet in 2D units.
 * @returns {number} The radius in 2D units.
 */
export function radiusAtHeight(heightUnits) {
  if (heightUnits <= BODY_PROFILE[0][1]) {
    return BODY_PROFILE[0][0];
  }
  for (let index = 1; index < BODY_PROFILE.length; index += 1) {
    const [radius, height] = BODY_PROFILE[index];
    if (heightUnits <= height) {
      const [previousRadius, previousHeight] = BODY_PROFILE[index - 1];
      const span = height - previousHeight;
      const fraction = span > 0 ? (heightUnits - previousHeight) / span : 0;
      return previousRadius + (radius - previousRadius) * fraction;
    }
  }
  return BODY_PROFILE[BODY_PROFILE.length - 1][0];
}

/**
 * Create the shared lathe body geometry from the 2D silhouette profile,
 * smoothed through the profile points.
 * @returns {THREE.LatheGeometry} The body geometry (height 1.6, origin at the feet).
 */
function createBodyGeometry() {
  const controlPoints = BODY_PROFILE.map(
    ([radius, height]) => new THREE.Vector2(radius, height),
  );
  const curve = new THREE.SplineCurve(controlPoints);
  const points = curve.getPoints(80).map((point) => {
    const radius = Math.min(33.5, Math.max(0, point.x));
    const height = Math.min(HEIGHT_UNITS, Math.max(0, point.y));
    return new THREE.Vector2(radius * UNIT, height * UNIT);
  });
  for (let index = 1; index < points.length; index += 1) {
    // Smoothing can dip slightly; keep the profile rising so the lathe
    // normals stay consistent from the flat bottom to the closed top.
    points[index].y = Math.max(points[index].y, points[index - 1].y);
  }
  points[0].set(0, BODY_PROFILE[0][1] * UNIT);
  points[points.length - 1].set(0, HEIGHT_WORLD);
  return new THREE.LatheGeometry(points, 48);
}

/**
 * Remap a lathe patch's UVs so the texture is painted in flat 2D avatar
 * coordinates: u follows the projected x on the front of the body and v
 * follows the height. Viewed from the front, the decal then lines up with
 * the 2D avatar instead of stretching around the curve.
 * @param {THREE.LatheGeometry} geometry - The patch geometry to remap.
 * @param {object} box - The 2D box the texture represents ({xMin, xMax, heightMin, heightMax}).
 * @returns {void}
 */
function remapPatchUvs(geometry, box) {
  const positions = geometry.getAttribute('position');
  const uvs = geometry.getAttribute('uv');
  for (let index = 0; index < positions.count; index += 1) {
    const xUnits = positions.getX(index) / UNIT;
    const heightUnits = positions.getY(index) / UNIT;
    const u = (xUnits - box.xMin) / (box.xMax - box.xMin);
    const v = (heightUnits - box.heightMin) / (box.heightMax - box.heightMin);
    uvs.setXY(index, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)));
  }
  uvs.needsUpdate = true;
}

/**
 * Create a lathe patch that hugs the front of the body between two heights.
 * @param {number} heightMin - The patch bottom in 2D units above the feet.
 * @param {number} heightMax - The patch top in 2D units above the feet.
 * @param {number} phiMax - Half the angular width around the front, in radians.
 * @param {number} offset - How far the patch sits off the body surface, in world units.
 * @param {object} box - The 2D box for the UV remap.
 * @returns {THREE.LatheGeometry} The patch geometry.
 */
function createPatchGeometry(heightMin, heightMax, phiMax, offset, box) {
  const points = [];
  const steps = 24;
  for (let index = 0; index <= steps; index += 1) {
    const height = heightMin + ((heightMax - heightMin) * index) / steps;
    const radius = radiusAtHeight(height) * UNIT + offset;
    points.push(new THREE.Vector2(radius, height * UNIT));
  }
  const geometry = new THREE.LatheGeometry(points, 40, -phiMax, phiMax * 2);
  remapPatchUvs(geometry, box);
  return geometry;
}

/**
 * Get (creating on first use) the geometries shared by every avatar: body,
 * foot, face patch and belly patch. They are never disposed per avatar,
 * because other avatars may still be using them; see dispose() in
 * avatar3d.js.
 * @returns {{body: THREE.BufferGeometry, foot: THREE.BufferGeometry,
 *   face: THREE.BufferGeometry, belly: THREE.BufferGeometry}} The shared geometries.
 */
export function sharedGeometries() {
  if (!bodyGeometry) {
    bodyGeometry = createBodyGeometry();
  }
  if (!footGeometry) {
    footGeometry = new THREE.SphereGeometry(1, 28, 18);
  }
  if (!faceGeometry) {
    faceGeometry = createPatchGeometry(FACE_BOX.heightMin, FACE_BOX.heightMax, 1.08, 0.018, FACE_BOX);
  }
  if (!bellyGeometry) {
    bellyGeometry = createPatchGeometry(12, 40, 0.9, 0.011, BELLY_BOX);
  }
  return { body: bodyGeometry, foot: footGeometry, face: faceGeometry, belly: bellyGeometry };
}
