import { createRng } from '../../../src/engine/rng.js';
import { palette, shade } from '../../../src/gfx/palette.js';
import { toonMesh } from '../../../src/gfx3d/helpers.js';
import { toonMaterial } from '../../../src/gfx3d/toon.js';

// Sky dressing around the course: finish-line bunting and flags, distant
// floating islands in three depth tiers, and drifting clouds both above
// and below track level. Seeded per course so the sky is the same on
// every machine. Placement honours a corridor around the whole ribbon
// (see computeDecorSpots): on switchback courses a piece anchored to one
// leg must never sit over another leg or in the chase camera's space.
// Pieces still get faded per frame if they cross the camera-to-marble
// line (course.js applies the fade from the scenery list returned here).

/**
 * Darker shade of a palette token, as a hex string for toonMesh.
 * @param {string} token - Palette token.
 * @param {number} amount - Darkening amount 0..1.
 * @returns {string} Hex colour.
 */
function darkened(token, amount) {
  return shade(palette[token] || palette.stone, amount);
}

/**
 * Distance from a point to a 3D segment.
 * @param {object} a - Segment start {x,y,z}.
 * @param {object} b - Segment end {x,y,z}.
 * @param {object} p - Query point {x,y,z}.
 * @returns {number} Distance in metres.
 */
export function distToSegment(a, b, p) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-12) {
    t = ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const dx = p.x - (a.x + abx * t);
  const dy = p.y - (a.y + aby * t);
  const dz = p.z - (a.z + abz * t);
  return Math.hypot(dx, dy, dz);
}

/**
 * Horizontal (XZ) distance from a point to the course centreline polyline.
 * @param {Array<object>} samples - Course samples.
 * @param {number} x - Query x.
 * @param {number} z - Query z.
 * @returns {number} Distance in metres.
 */
function distToCourseXZ(samples, x, z) {
  let best = Infinity;
  for (let i = 0; i + 1 < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    let t = 0;
    if (lenSq > 1e-12) {
      t = ((x - a.x) * abx + (z - a.z) * abz) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const dx = x - (a.x + abx * t);
    const dz = z - (a.z + abz * t);
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * Compute scenery placement spots (islands and clouds) for a course.
 * Pure and seeded: same spots on every machine. Each candidate is placed
 * beside an anchor sample along its right vector, then rejected unless
 * its whole footprint stays clear of the course corridor (XZ distance to
 * the centreline exceeds 15 m plus its radius), so switchback legs can
 * never be crossed by scenery anchored to another leg.
 * @param {object} course - The course definition (samples with rx/rz).
 * @returns {Array<object>} Spots {kind, x, y, z, radius, tier, index, phase}.
 */
export function computeDecorSpots(course) {
  const samples = course.samples || course.path || [];
  if (samples.length < 2) return [];
  const rng = createRng(`${course.id}-sky`);
  const spots = [];

  /**
   * Try to place one piece beside a fractional anchor along the course.
   * @param {number} baseFrac - Anchor fraction along the samples.
   * @param {number} index - Piece index (variety/side alternation).
   * @param {number} lateralMin - Minimum lateral distance.
   * @param {number} lateralMax - Maximum lateral distance.
   * @param {number} yMin - Minimum height offset from the anchor.
   * @param {number} yMax - Maximum height offset.
   * @param {number} radius - Bounding radius of the finished piece.
   * @param {string} kind - 'island' or 'cloud'.
   * @param {number} tier - Depth tier (islands).
   * @returns {?object} The accepted spot, or null after all attempts.
   */
  function tryPlace(baseFrac, index, lateralMin, lateralMax, yMin, yMax, radius, kind, tier) {
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const frac = baseFrac + rng.range(-0.035, 0.035);
      const at = Math.min(
        samples.length - 1,
        Math.max(0, Math.floor(frac * samples.length)),
      );
      const anchor = samples[at];
      const side = (index + attempt) % 2 === 0 ? 1 : -1;
      const lateral = rng.range(lateralMin, lateralMax);
      const x = anchor.x + anchor.rx * side * lateral + rng.range(-3, 3);
      const z = anchor.z + anchor.rz * side * lateral + rng.range(-3, 3);
      const y = anchor.y + rng.range(yMin, yMax);
      if (distToCourseXZ(samples, x, z) > 15 + radius) {
        return { kind, x, y, z, radius, tier, index, phase: index * 1.37 + tier };
      }
    }
    return null;
  }

  for (let index = 0; index < 16; index += 1) {
    const tier = index % 3;
    const radius = (tier === 2 ? rng.range(4.2, 6.4) : rng.range(2.6, 5.2)) + 1.2;
    const lateral = tier === 0 ? [18, 25] : (tier === 1 ? [29, 39] : [46, 61]);
    const yRange = tier === 2 ? [-4, 8] : [-8, 3];
    const spot = tryPlace(
      (index + 0.5) / 16, index, lateral[0], lateral[1], yRange[0], yRange[1], radius, 'island', tier,
    );
    if (spot) spots.push(spot);
  }
  for (let index = 0; index < 6; index += 1) {
    const spot = tryPlace((index + 0.5) / 6, index, 18, 32, 11, 18, 6.5, 'cloud', 0);
    if (spot) spots.push(spot);
  }
  for (let index = 0; index < 5; index += 1) {
    const spot = tryPlace((index + 0.5) / 5, index + 6, 16, 27, -16, -9, 8, 'cloud', 1);
    if (spot) spots.push(spot);
  }
  return spots;
}

/**
 * Give every mesh in a group its own cloned transparent material and
 * collect them (for per-frame scenery fading).
 * @param {object} group - The group to own materials for.
 * @returns {Array<object>} The owned materials.
 */
function ownMaterials(group) {
  const materials = [];
  group.traverse((obj) => {
    if (!obj.isMesh || !obj.material || obj.userData.ownedMaterial) return;
    obj.material = obj.material.clone();
    obj.material.transparent = true;
    obj.userData.ownedMaterial = true;
    materials.push(obj.material);
  });
  return materials;
}

/**
 * Build finish bunting/flags, islands and clouds for a course.
 * @param {object} three - The three.js namespace.
 * @param {object} course - The course definition.
 * @param {object} shared - {group, track, unitBox, cylinder, sphere} from the course builder.
 * @returns {object} {clouds, pennants, flagHolders, scenery} for per-frame updates.
 */
export function addSkyDecor(three, course, shared) {
  const { group, track, unitBox, cylinder, sphere } = shared;
  const clouds = [];
  const pennants = [];
  const flagHolders = [];
  const scenery = [];

  if (course.finish) {
    // Bunting pennants strung under the finish bar, and two waving flags
    // on poles at the finish platform corners.
    const pennantShape = new three.Shape();
    pennantShape.moveTo(-0.34, 0);
    pennantShape.lineTo(0.34, 0);
    pennantShape.lineTo(0, -0.68);
    pennantShape.closePath();
    const pennantGeo = track(new three.ShapeGeometry(pennantShape));
    const flagTokens = ['danger', 'accent', 'success', 'water', 'text'];
    for (let index = 0; index < 9; index += 1) {
      const pennant = toonMesh(pennantGeo, flagTokens[index % flagTokens.length], { outline: false });
      // Flat shape geometry is single-sided: clone the (shared, cached)
      // material and show both faces so pennants never vanish from behind.
      pennant.material = toonMaterial(flagTokens[index % flagTokens.length]).clone();
      pennant.material.side = three.DoubleSide;
      const frac = index / 8 - 0.5;
      pennant.position.set(
        course.finish.x + frac * 7.6,
        course.finish.y + 4.02,
        course.finish.z + 0.3,
      );
      group.add(pennant);
      pennants.push({ mesh: pennant, phase: index * 0.9 });
    }
    for (const side of [-1, 1]) {
      const poleX = course.finish.x + side * 5.9;
      const pole = toonMesh(cylinder, 'text', { outline: 3 });
      pole.scale.set(0.12, 5.4, 0.12);
      pole.position.set(poleX, course.finish.y + 2.7, course.finish.z);
      group.add(pole);
      const holder = new three.Group();
      holder.position.set(poleX, course.finish.y + 5.05, course.finish.z);
      const flag = toonMesh(unitBox, side < 0 ? 'danger' : 'accent', { outline: 3 });
      flag.scale.set(1.5, 0.85, 0.06);
      flag.position.x = side * -0.78;
      holder.add(flag);
      group.add(holder);
      flagHolders.push({ holder, phase: side * 1.3 });
    }
  }

  const islandTops = course.id === 'clockwork-tower'
    ? ['stone', 'wood', 'stone']
    : (course.id === 'sky-rails' ? ['ice', 'grass', 'ice']
      : (course.id === 'pinball-plunge' ? ['sand', 'water', 'grass']
        : ['grass', 'sand', 'grass']));
  const rockGeo = track(new three.ConeGeometry(1, 1, 7));
  const trunkGeo = track(new three.CylinderGeometry(0.14, 0.2, 1.2, 8));
  const spots = computeDecorSpots(course);

  for (const spot of spots) {
    const rng = createRng(`${course.id}-decor-${spot.index}-${spot.kind}`);
    if (spot.kind === 'island') {
      const radius = spot.radius - 1.2;
      const island = new three.Group();
      island.position.set(spot.x, spot.y, spot.z);
      const topToken = islandTops[spot.index % islandTops.length];
      const topDisc = toonMesh(cylinder, topToken, { outline: false });
      topDisc.scale.set(radius, 1.1, radius);
      island.add(topDisc);
      const rockH = rng.range(3, 5.5);
      const rock = toonMesh(rockGeo, darkened('stone', 0.12), { outline: false });
      rock.rotation.x = Math.PI;
      rock.scale.set(radius * 0.92, rockH, radius * 0.92);
      rock.position.y = -0.5 - rockH / 2;
      island.add(rock);
      if (spot.tier !== 2 && spot.index % 3 !== 0) {
        const trunk = toonMesh(trunkGeo, 'wood', { outline: false });
        trunk.position.set(rng.range(-1.2, 1.2), 1.1, rng.range(-1.2, 1.2));
        island.add(trunk);
        const crown = toonMesh(sphere, 'grass', { outline: false });
        crown.scale.set(1.1, 1.35, 1.1);
        crown.position.set(trunk.position.x, 2.3, trunk.position.z);
        island.add(crown);
      }
      group.add(island);
      scenery.push({ group: island, radius: spot.radius, materials: ownMaterials(island) });
    } else {
      const cloud = new three.Group();
      cloud.position.set(spot.x, spot.y, spot.z);
      const low = spot.tier === 1;
      for (let puff = 0; puff < 3; puff += 1) {
        const ball = toonMesh(sphere, 'text', { outline: false });
        if (low) {
          ball.scale.set(rng.range(3.4, 5.2), rng.range(1, 1.5), rng.range(2.4, 3.4));
          ball.position.set((puff - 1) * rng.range(2.2, 3), rng.range(-0.2, 0.3), rng.range(-1, 1));
        } else {
          ball.scale.set(rng.range(2.4, 4.2), rng.range(0.9, 1.4), rng.range(1.8, 2.8));
          ball.position.set((puff - 1) * rng.range(1.6, 2.4), rng.range(-0.2, 0.3), rng.range(-0.8, 0.8));
        }
        cloud.add(ball);
      }
      group.add(cloud);
      const materials = ownMaterials(cloud);
      clouds.push({
        group: cloud, baseX: spot.x, phase: spot.phase, radius: spot.radius, materials,
      });
      scenery.push({ group: cloud, radius: spot.radius, materials });
    }
  }

  return { clouds, pennants, flagHolders, scenery };
}
