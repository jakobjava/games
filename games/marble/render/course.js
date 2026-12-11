import { createRng } from '../../../src/engine/rng.js';
import { palette, shade } from '../../../src/gfx/palette.js';
import { surfaceYAt } from '../../../src/engine/world3d.js';
import { toonMesh } from '../../../src/gfx3d/helpers.js';
import { toonMaterial, toThreeColor } from '../../../src/gfx3d/toon.js';
import { makeCanvas } from '../../../src/gfx3d/avatar3dFace.js';
import { ferryCenterAt, spinnerAngleAt } from '../elements.js';
import { addSkyDecor } from './decor.js';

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
  const uvs = [];
  for (const index of tris) {
    positions.push(...v[index]);
    uvs.push(v[index][0] / 3, v[index][2] / 3);
  }
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new three.Float32BufferAttribute(uvs, 2));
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

const slabTextures = new Map();
const slabMaterials = new Map();
const TRIM_TOKENS = ['danger', 'water', 'accent', 'success', 'lava', 'grass'];

/**
 * Subtle tile/stripe pattern texture for one surface token: transverse
 * speed bands plus a tile grid, drawn in the token colour's shades.
 * @param {object} three - The three.js namespace.
 * @param {string} token - Palette token.
 * @returns {object} The canvas texture (repeat wrapping).
 */
function slabTextureFor(three, token) {
  let texture = slabTextures.get(token);
  if (texture) return texture;
  const base = palette[token] || palette.stone;
  const { canvas, ctx: ctx2d } = makeCanvas(256, 256);
  ctx2d.fillStyle = base;
  ctx2d.fillRect(0, 0, 256, 256);
  // Transverse speed bands along the texture's v axis.
  ctx2d.fillStyle = shade(base, 0.16);
  ctx2d.globalAlpha = 0.55;
  for (let y = 0; y < 256; y += 86) ctx2d.fillRect(0, y, 256, 30);
  ctx2d.globalAlpha = 0.35;
  ctx2d.fillStyle = shade(base, 0.3);
  for (let y = 0; y < 256; y += 86) ctx2d.fillRect(0, y + 32, 256, 4);
  // Tile grid lines.
  ctx2d.globalAlpha = 0.3;
  ctx2d.fillStyle = shade(base, 0.38);
  for (let x = 0; x <= 256; x += 64) ctx2d.fillRect(x - 1.5, 0, 3, 256);
  for (let y = 0; y <= 256; y += 64) ctx2d.fillRect(0, y - 1.5, 256, 3);
  // Light centre dashes running along the track direction.
  ctx2d.globalAlpha = 0.5;
  ctx2d.fillStyle = palette.text;
  for (let y = 8; y < 256; y += 86) ctx2d.fillRect(124, y, 8, 36);
  ctx2d.globalAlpha = 1;
  texture = new three.CanvasTexture(canvas);
  texture.wrapS = three.RepeatWrapping;
  texture.wrapT = three.RepeatWrapping;
  texture.colorSpace = three.SRGBColorSpace;
  texture.anisotropy = 4;
  slabTextures.set(token, texture);
  return texture;
}

/**
 * Shared patterned slab material for a token (white toon base × pattern).
 * @param {object} three - The three.js namespace.
 * @param {string} token - Palette token.
 * @returns {object} The toon material with the slab pattern map.
 */
function slabMaterialFor(three, token) {
  let material = slabMaterials.get(token);
  if (material) return material;
  material = toonMaterial('text').clone();
  material.map = slabTextureFor(three, token);
  material.side = three.DoubleSide;
  material.needsUpdate = true;
  slabMaterials.set(token, material);
  return material;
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

  /**
   * Which checkpoint section a z position falls in (for trim colours).
   * @param {number} z - World z.
   * @returns {number} Section index 0-based.
   */
  function sectionAt(z) {
    let section = 0;
    for (let index = 1; index < course.checkpoints.length; index += 1) {
      if (z <= course.checkpoints[index].z) section = index;
    }
    return section;
  }

  const track = (geometry) => {
    disposables.push(geometry);
    return geometry;
  };
  const unitBox = track(new three.BoxGeometry(1, 1, 1));
  const cylinder = track(new three.CylinderGeometry(1, 1, 1, 18));
  const sphere = track(new three.SphereGeometry(1, 18, 12));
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
      const mesh = toonMesh(geometry, token, { outline: 3 });
      mesh.material = slabMaterialFor(three, token);
      group.add(mesh);
      continue;
    }
    const propLike = h >= 1.1 && Math.min(w, d) < 1.3;
    const body = toonMesh(unitBox, darkened(token, 0.3), { outline: propLike ? 3 : false });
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
      // The patterned top slab carries the ink outline along the track
      // edges, and wide platforms get coloured edge trims per section.
      const isBeam = w <= 2.4 && d >= 4;
      const topToken = isBeam ? 'lava' : token;
      const top = toonMesh(unitBox, topToken, { outline: 3 });
      top.material = slabMaterialFor(three, topToken);
      top.scale.set(w, slabH, d);
      top.position.set(body.position.x, block.max.y - slabH / 2, body.position.z);
      group.add(top);
      if (!isBeam && w >= 4) {
        const trimToken = TRIM_TOKENS[sectionAt(body.position.z) % TRIM_TOKENS.length];
        for (const side of [-1, 1]) {
          const trim = toonMesh(unitBox, trimToken, { outline: false });
          trim.scale.set(0.42, 0.1, d);
          trim.position.set(
            body.position.x + side * (w / 2 - 0.21),
            block.max.y + 0.05,
            body.position.z,
          );
          group.add(trim);
        }
      }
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
    const pad = toonMesh(unitBox, 'accent', { outline: 3 });
    pad.scale.set(strip.hw * 2, 0.12, strip.hd * 2);
    pad.position.set(strip.x, strip.topY + 0.06, strip.z);
    group.add(pad);
    for (let index = 0; index < 3; index += 1) {
      const chevron = toonMesh(chevronGeo, 'danger', { outline: false });
      chevron.rotation.x = -Math.PI / 2;
      chevron.rotation.y = Math.PI / 4;
      chevron.scale.set(1.55, 1.15, 0.35);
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
    const pole = toonMesh(cylinder, 'accent', { outline: 3 });
    pole.scale.set(bumper.r * 0.72, 1.05, bumper.r * 0.72);
    pole.position.set(bumper.x, bumper.baseY + 0.78, bumper.z);
    group.add(pole);
    const knob = toonMesh(sphere, 'danger', { outline: 3 });
    knob.scale.setScalar(bumper.r * 1.05);
    knob.position.set(bumper.x, bumper.baseY + 1.42, bumper.z);
    group.add(knob);
    knobs.push({ mesh: knob, phase: bumper.x * 1.7 + bumper.z });
  }

  // Spinner poles and rotating bars.
  for (const spinner of course.spinners) {
    const baseY = spinner.y - 0.78;
    const pole = toonMesh(cylinder, 'surface2', { outline: 3 });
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
    const hub = toonMesh(sphere, 'accent', { outline: 3 });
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
    const top = toonMesh(unitBox, 'accent', { outline: 3 });
    top.scale.set(mover.w, 0.16, mover.d);
    top.position.y = -0.08;
    ferry.add(top);
    for (const side of [-1, 1]) {
      const lamp = toonMesh(sphere, 'danger', { outline: false });
      lamp.scale.setScalar(0.2);
      lamp.position.set(side * (mover.w / 2 - 0.3), 0.12, -mover.d / 2 + 0.4);
      ferry.add(lamp);
    }
    group.add(ferry);
    ferries.push({ group: ferry, mover });
  }

  const decor = addSkyDecor(three, course, { group, track, unitBox, cylinder, sphere });
  const clouds = decor.clouds;
  const pennants = decor.pennants;
  const flagHolders = decor.flagHolders;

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
    for (const pennant of pennants) {
      pennant.mesh.rotation.x = Math.sin(time * 2.2 + pennant.phase) * 0.22;
    }
    for (const flag of flagHolders) {
      flag.holder.rotation.y = Math.sin(time * 2.6 + flag.phase) * 0.4;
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
