import { createRng } from '../../../src/engine/rng.js';
import { palette, shade } from '../../../src/gfx/palette.js';
import { toonMesh } from '../../../src/gfx3d/helpers.js';
import { toonMaterial } from '../../../src/gfx3d/toon.js';

// Sky dressing around the course: finish-line bunting and flags, distant
// floating islands in three depth tiers, and drifting clouds both above
// and below track level. Seeded per course so the sky is the same on
// every machine; anchored to spline points for height.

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
 * Build finish bunting/flags, islands and clouds for a course.
 * @param {object} three - The three.js namespace.
 * @param {object} course - The course definition.
 * @param {object} shared - {group, track, unitBox, cylinder, sphere} from the course builder.
 * @returns {object} {clouds, pennants, flagHolders} for the per-frame update.
 */
export function addSkyDecor(three, course, shared) {
  const { group, track, unitBox, cylinder, sphere } = shared;
  const clouds = [];
  const pennants = [];
  const flagHolders = [];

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
      pennant.material = toonMaterial(flagTokens[index % flagTokens.length]);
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

  // Distant floating islands and clouds, seeded per course so the sky is
  // the same on every machine. Anchored to spline points for height.
  const rng = createRng(`${course.id}-sky`);
  const islandTops = course.id === 'clockwork-tower'
    ? ['stone', 'wood', 'stone']
    : (course.id === 'sky-rails' ? ['ice', 'grass', 'ice']
      : (course.id === 'pinball-plunge' ? ['sand', 'water', 'grass']
        : ['grass', 'sand', 'grass']));
  const rockGeo = track(new three.ConeGeometry(1, 1, 7));
  const trunkGeo = track(new three.CylinderGeometry(0.14, 0.2, 1.2, 8));
  for (let index = 0; index < 16; index += 1) {
    const tier = index % 3;
    const frac = (index + 0.5) / 16 + rng.range(-0.02, 0.02);
    const at = Math.min(course.path.length - 1, Math.max(0, Math.floor(frac * course.path.length)));
    const anchor = course.path[at];
    const side = index % 2 === 0 ? 1 : -1;
    const radius = tier === 2 ? rng.range(4.2, 6.4) : rng.range(2.6, 5.2);
    const lateral = tier === 0 ? rng.range(17, 24) : (tier === 1 ? rng.range(28, 38) : rng.range(45, 60));
    const island = new three.Group();
    island.position.set(
      anchor.x + side * lateral + rng.range(-3, 3),
      anchor.y + (tier === 2 ? rng.range(-4, 8) : rng.range(-8, 3)),
      anchor.z + rng.range(-6, 6),
    );
    const topToken = islandTops[index % islandTops.length];
    const topDisc = toonMesh(cylinder, topToken, { outline: false });
    topDisc.scale.set(radius, 1.1, radius);
    island.add(topDisc);
    const rockH = rng.range(3, 5.5);
    const rock = toonMesh(rockGeo, darkened('stone', 0.12), { outline: false });
    rock.rotation.x = Math.PI;
    rock.scale.set(radius * 0.92, rockH, radius * 0.92);
    rock.position.y = -0.5 - rockH / 2;
    island.add(rock);
    if (tier !== 2 && index % 3 !== 0) {
      const trunk = toonMesh(trunkGeo, 'wood', { outline: false });
      trunk.position.set(rng.range(-1.2, 1.2), 1.1, rng.range(-1.2, 1.2));
      island.add(trunk);
      const crown = toonMesh(sphere, 'grass', { outline: false });
      crown.scale.set(1.1, 1.35, 1.1);
      crown.position.set(trunk.position.x, 2.3, trunk.position.z);
      island.add(crown);
    }
    group.add(island);
  }
  for (let index = 0; index < 6; index += 1) {
    const at = Math.min(
      course.path.length - 1,
      Math.floor(((index + 0.5) / 6) * course.path.length),
    );
    const anchor = course.path[at];
    const cloud = new three.Group();
    const baseX = anchor.x + (index % 2 === 0 ? -1 : 1) * rng.range(14, 30);
    cloud.position.set(baseX, anchor.y + rng.range(11, 18), anchor.z + rng.range(-8, 8));
    for (let puff = 0; puff < 3; puff += 1) {
      const ball = toonMesh(sphere, 'text', { outline: false });
      ball.scale.set(rng.range(2.4, 4.2), rng.range(0.9, 1.4), rng.range(1.8, 2.8));
      ball.position.set((puff - 1) * rng.range(1.6, 2.4), rng.range(-0.2, 0.3), rng.range(-0.8, 0.8));
      cloud.add(ball);
    }
    group.add(cloud);
    clouds.push({ group: cloud, baseX, phase: index * 1.37 });
  }
  // Low clouds drifting below track level: they sell the height of the
  // course when they slide past beside and under the track edges.
  for (let index = 0; index < 5; index += 1) {
    const at = Math.min(
      course.path.length - 1,
      Math.floor(((index + 0.5) / 5) * course.path.length),
    );
    const anchor = course.path[at];
    const cloud = new three.Group();
    const baseX = anchor.x + (index % 2 === 0 ? 1 : -1) * rng.range(10, 22);
    cloud.position.set(baseX, anchor.y - rng.range(9, 16), anchor.z + rng.range(-8, 8));
    for (let puff = 0; puff < 3; puff += 1) {
      const ball = toonMesh(sphere, 'text', { outline: false });
      ball.scale.set(rng.range(3.4, 5.2), rng.range(1, 1.5), rng.range(2.4, 3.4));
      ball.position.set((puff - 1) * rng.range(2.2, 3), rng.range(-0.2, 0.3), rng.range(-1, 1));
      cloud.add(ball);
    }
    group.add(cloud);
    clouds.push({ group: cloud, baseX, phase: index * 2.1 + 0.7 });
  }

  return { clouds, pennants, flagHolders };
}
