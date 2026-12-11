import { createRng } from '../../../src/engine/rng.js';
import { palette, shade } from '../../../src/gfx/palette.js';
import { surfaceYAt } from '../../../src/engine/world3d.js';
import { toonMesh } from '../../../src/gfx3d/helpers.js';
import { toonMaterial, toThreeColor } from '../../../src/gfx3d/toon.js';
import { ferryCenterAt, spinnerAngleAt } from '../elements.js';

// Static course meshes: two-tone platforms and wedges, checkpoint and
// finish arches, boost pads with chevrons, bumper poles, spinner bars,
// ferry platforms and distant floating-island dressing. Built once per
// course (a few dozen meshes) and posed per frame only where something
// moves: ferries and spinners are pure functions of the view time.

/**
 * Wedge geometry for a ramp block, as flat-shaded triangles.
 * @param {object} three - The three.js namespace.
 * @param {object} block - Course block {min, max, ramp}.
 * @returns {object} The wedge BufferGeometry.
 */
function wedgeGeometry(three, block) {
  const { min, max } = block;
  const surf = (x, z) => surfaceYAt(block, x, z) ?? min.y;
  const v = [
    [min.x, min.y, min.z], [max.x, min.y, min.z],
    [max.x, min.y, max.z], [min.x, min.y, max.z],
    [min.x, surf(min.x, min.z), min.z], [max.x, surf(max.x, min.z), min.z],
    [max.x, surf(max.x, max.z), max.z], [min.x, surf(min.x, max.z), max.z],
  ];
  const tris = [
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    3, 2, 6, 3, 6, 7,
    0, 3, 7, 0, 7, 4,
    1, 2, 6, 1, 6, 5,
    0, 2, 1, 0, 3, 2,
  ];
  const positions = [];
  for (const index of tris) positions.push(...v[index]);
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Darker side shade of a palette token, as a hex string for toonMaterial.
 * @param {string} token - Palette token.
 * @param {number} amount - Darkening amount 0..1.
 * @returns {string} Hex colour.
 */
function darkened(token, amount) {
  return shade(palette[token] || palette.stone, amount);
}

/**
 * Build all meshes for one course.
 * @param {object} three - The three.js namespace.
 * @param {object} course - The course definition.
 * @returns {object} Record {group, update(time), dispose()}.
 */
export function buildCourse(three, course) {
  const group = new three.Group();
  group.name = `marble-course-${course.id}`;
  const disposables = [];
  const ownMaterials = [];
  const ferries = [];
  const spinners = [];
  const knobs = [];
  const clouds = [];

  const track = (geometry) => {
    disposables.push(geometry);
    return geometry;
  };
  const unitBox = track(new three.BoxGeometry(1, 1, 1));
  const cylinder = track(new three.CylinderGeometry(1, 1, 1, 18));
  const sphere = track(new three.SphereGeometry(1, 18, 12));
  const cone = track(new three.ConeGeometry(1, 1, 20));
  const ringGeo = track(new three.RingGeometry(0.78, 1, 36));

  /**
   * A flat ring on the surface, used for arch bases.
   * @param {number} x - Centre x.
   * @param {number} y - Surface y.
   * @param {number} z - Centre z.
   * @param {string} token - Palette token.
   * @param {number} radius - Ring outer radius.
   * @returns {object} The ring mesh.
   */
  function groundRing(x, y, z, token, radius) {
    const material = new three.MeshBasicMaterial({
      color: toThreeColor(token), transparent: true, opacity: 0.35, depthWrite: false,
    });
    ownMaterials.push(material);
    const mesh = new three.Mesh(ringGeo, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.06, z);
    mesh.scale.set(radius, radius, radius);
    mesh.renderOrder = 1;
    group.add(mesh);
    return mesh;
  }

  // Platforms: a darker body with a bright top slab. Floors carry no
  // outline (style guide); thin tall props get a small ink outline.
  for (const block of course.blocks) {
    const w = block.max.x - block.min.x;
    const h = block.max.y - block.min.y;
    const d = block.max.z - block.min.z;
    const token = block.color || 'stone';
    if (block.ramp) {
      const geometry = track(wedgeGeometry(three, block));
      const material = toonMaterial(token).clone();
      material.side = three.DoubleSide;
      ownMaterials.push(material);
      const mesh = new three.Mesh(geometry, material);
      group.add(mesh);
      continue;
    }
    const propLike = h >= 1.1 && Math.min(w, d) < 1.3;
    const body = toonMesh(unitBox, darkened(token, 0.22), { outline: propLike ? 3 : false });
    const slabH = h > 0.5 && Math.min(w, d) >= 1.2 ? Math.min(0.16, h * 0.3) : 0;
    body.scale.set(w, h - slabH, d);
    body.position.set(
      (block.min.x + block.max.x) / 2,
      block.min.y + (h - slabH) / 2,
      (block.min.z + block.max.z) / 2,
    );
    group.add(body);
    if (slabH > 0) {
      // Narrow beams along the course get a lava-orange top so the risky
      // line reads at a glance; everything else keeps its surface colour.
      const isBeam = w <= 2.4 && d >= 4;
      const top = toonMesh(unitBox, isBeam ? 'lava' : token, { outline: false });
      top.scale.set(w, slabH, d);
      top.position.set(body.position.x, block.max.y - slabH / 2, body.position.z);
      group.add(top);
    }
  }

  /**
   * Add an arch over the track at a point.
   * @param {object} point - Centre point {x, y, z} on the surface.
   * @param {object} opts - {token, width, height, bulbs} styling.
   * @returns {void}
   */
  function addArch(point, opts) {
    const width = opts.width || 7.2;
    const height = opts.height || 3.5;
    for (const side of [-1, 1]) {
      const post = toonMesh(cylinder, opts.token, { outline: 3 });
      post.scale.set(0.24, height, 0.24);
      post.position.set(point.x + side * (width / 2), point.y + height / 2, point.z);
      group.add(post);
      const knob = toonMesh(sphere, opts.token, { outline: 3 });
      knob.scale.setScalar(0.34);
      knob.position.set(post.position.x, point.y + height + 0.18, post.position.z);
      group.add(knob);
    }
    const bar = toonMesh(unitBox, opts.token, { outline: 3 });
    bar.scale.set(width + 0.7, 0.5, 0.5);
    bar.position.set(point.x, point.y + height, point.z);
    group.add(bar);
    if (opts.bulbs) {
      for (let index = 0; index < 7; index += 1) {
        const bulb = toonMesh(sphere, index % 2 ? 'ink' : 'text', { outline: false });
        bulb.scale.setScalar(0.21);
        const frac = index / 6 - 0.5;
        bulb.position.set(point.x + frac * width * 0.92, point.y + height, point.z - 0.28);
        group.add(bulb);
      }
    }
    groundRing(point.x, point.y, point.z, opts.token, width / 2 + 0.1);
  }

  addArch(course.startLine, { token: 'water', width: 8.4, height: 3.8 });
  // Start line stripe across the track surface.
  const stripe = toonMesh(unitBox, 'text', { outline: false });
  stripe.scale.set(11, 0.08, 0.7);
  stripe.position.set(course.startLine.x, course.startLine.y + 0.04, course.startLine.z);
  group.add(stripe);
  course.checkpoints.forEach((point, index) => {
    if (index > 0) addArch(point, { token: 'success', width: 7.2, height: 3.5 });
  });
  if (course.finish) {
    addArch(course.finish, { token: 'accent', width: 8.6, height: 4.3, bulbs: true });
  }

  // Boost pads with forward chevrons.
  const chevronGeo = track(new three.ConeGeometry(0.55, 1.1, 4));
  for (const strip of course.boosts) {
    const pad = toonMesh(unitBox, 'accent', { outline: false });
    pad.scale.set(strip.hw * 2, 0.12, strip.hd * 2);
    pad.position.set(strip.x, strip.topY + 0.06, strip.z);
    group.add(pad);
    for (let index = 0; index < 3; index += 1) {
      const chevron = toonMesh(chevronGeo, 'text', { outline: false });
      chevron.rotation.x = -Math.PI / 2;
      chevron.rotation.y = Math.PI / 4;
      chevron.scale.set(1.3, 1, 0.3);
      const frac = index / 2 - 0.5;
      chevron.position.set(strip.x, strip.topY + 0.18, strip.z + frac * strip.hd * 1.3);
      group.add(chevron);
    }
  }

  // Bumper poles with a pulsing knob.
  for (const bumper of course.bumpers) {
    const base = toonMesh(cylinder, 'stone', { outline: 3 });
    base.scale.set(bumper.r + 0.18, 0.28, bumper.r + 0.18);
    base.position.set(bumper.x, bumper.baseY + 0.14, bumper.z);
    group.add(base);
    const pole = toonMesh(cylinder, 'danger', { outline: 3 });
    pole.scale.set(bumper.r * 0.72, 1.05, bumper.r * 0.72);
    pole.position.set(bumper.x, bumper.baseY + 0.78, bumper.z);
    group.add(pole);
    const knob = toonMesh(sphere, 'accent', { outline: 3 });
    knob.scale.setScalar(bumper.r * 1.05);
    knob.position.set(bumper.x, bumper.baseY + 1.42, bumper.z);
    group.add(knob);
    knobs.push({ mesh: knob, phase: bumper.x * 1.7 + bumper.z });
  }

  // Spinner poles and rotating bars.
  for (const spinner of course.spinners) {
    const baseY = spinner.y - 0.78;
    const pole = toonMesh(cylinder, 'stone', { outline: 3 });
    pole.scale.set(0.3, spinner.y - baseY + 0.3, 0.3);
    pole.position.set(spinner.x, baseY + (spinner.y - baseY + 0.3) / 2, spinner.z);
    group.add(pole);
    const holder = new three.Group();
    holder.position.set(spinner.x, spinner.y, spinner.z);
    const bar = toonMesh(cylinder, 'danger', { outline: 3 });
    bar.rotation.z = Math.PI / 2;
    bar.scale.set(spinner.radius, spinner.halfLen * 2, spinner.radius);
    holder.add(bar);
    for (const side of [-1, 1]) {
      const tip = toonMesh(sphere, 'accent', { outline: 3 });
      tip.scale.setScalar(spinner.radius * 1.5);
      tip.position.set(side * spinner.halfLen, 0, 0);
      holder.add(tip);
    }
    const hub = toonMesh(sphere, 'text', { outline: 3 });
    hub.scale.setScalar(spinner.radius * 1.6);
    holder.add(hub);
    group.add(holder);
    spinners.push({ holder, spinner });
  }

  // Ferry platforms: a group at the surface centre, posed by pure time.
  for (const mover of course.movers) {
    const ferry = new three.Group();
    const body = toonMesh(unitBox, darkened('wood', 0.18), { outline: 3 });
    body.scale.set(mover.w, 1.1, mover.d);
    body.position.y = -0.62;
    ferry.add(body);
    const top = toonMesh(unitBox, 'wood', { outline: false });
    top.scale.set(mover.w, 0.16, mover.d);
    top.position.y = -0.08;
    ferry.add(top);
    for (const side of [-1, 1]) {
      const lamp = toonMesh(sphere, 'accent', { outline: false });
      lamp.scale.setScalar(0.2);
      lamp.position.set(side * (mover.w / 2 - 0.3), 0.12, -mover.d / 2 + 0.4);
      ferry.add(lamp);
    }
    group.add(ferry);
    ferries.push({ group: ferry, mover });
  }

  // Distant floating islands and clouds, seeded per course so the sky is
  // the same on every machine. Anchored to spline points for height.
  const rng = createRng(`${course.id}-sky`);
  const islandTops = course.id === 'clockwork'
    ? ['stone', 'wood', 'stone']
    : (course.id === 'sky-rails' ? ['ice', 'grass', 'ice'] : ['grass', 'sand', 'grass']);
  const rockGeo = track(new three.ConeGeometry(1, 1, 7));
  const trunkGeo = track(new three.CylinderGeometry(0.14, 0.2, 1.2, 8));
  for (let index = 0; index < 12; index += 1) {
    const frac = (index + 0.5) / 12 + rng.range(-0.02, 0.02);
    const at = Math.min(course.path.length - 1, Math.max(0, Math.floor(frac * course.path.length)));
    const anchor = course.path[at];
    const side = index % 2 === 0 ? 1 : -1;
    const radius = rng.range(2.6, 5.2);
    const island = new three.Group();
    island.position.set(
      anchor.x + side * rng.range(24, 44) + rng.range(-3, 3),
      anchor.y + rng.range(-8, 3),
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
    if (index % 3 !== 0) {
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

  /**
   * Pose moving elements for a view time.
   * @param {number} time - Seconds since play started.
   * @returns {void}
   */
  function update(time) {
    for (const ferry of ferries) {
      const centre = ferryCenterAt(ferry.mover, time);
      ferry.group.position.set(centre.x, centre.y, centre.z);
    }
    for (const spinner of spinners) {
      spinner.holder.rotation.y = -spinnerAngleAt(spinner.spinner, time);
    }
    for (const knob of knobs) {
      const pulse = 1 + Math.sin(time * 2.4 + knob.phase) * 0.07;
      const base = knob.mesh.userData.baseScale || knob.mesh.scale.x;
      knob.mesh.userData.baseScale = base;
      knob.mesh.scale.setScalar(base * pulse);
    }
    for (const cloud of clouds) {
      cloud.group.position.x = cloud.baseX + Math.sin(time * 0.07 + cloud.phase) * 3;
    }
  }

  /**
   * Release this course's geometries and own materials.
   * @returns {void}
   */
  function dispose() {
    for (const geometry of disposables) geometry.dispose();
    for (const material of ownMaterials) material.dispose();
  }

  return { group, update, dispose };
}
