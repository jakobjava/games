import { palette, shade, tint } from '../../../src/gfx/palette.js';
import { toonMesh } from '../../../src/gfx3d/helpers.js';
import { toonMaterial, toThreeColor } from '../../../src/gfx3d/toon.js';
import { makeCanvas } from '../../../src/gfx3d/avatar3dFace.js';
import { createProps3d } from '../../../src/gfx3d/props/index.js';
import { applyPropsView, propsView } from '../../../src/props/index.js';
import { profileHeight } from '../track.js';
import { seesawAngleAt } from '../elements.js';
import { addSkyDecor, distToSegment } from './decor.js';

// Course meshes from the ribbon samples: one textured ribbon per track
// (shortcut beams included) with coloured edge trim and a skirt, support
// pillars and trackside flags, checkpoint and finish arches, the props
// library's own 3D kits for pads/strips/bumpers/spinners/platforms, disc
// and seesaw platforms, and the sky dressing from decor.js. Moving pieces
// are posed from the view time and the compact snapshot prop rows.

const patternTextures = new Map();

/**
 * Grayscale pattern texture for one theme (multiplied by vertex colours):
 * candy swirls, metal plates, wood planks or pinball diamonds.
 * @param {object} three - The three.js namespace.
 * @param {string} pattern - Theme pattern name.
 * @returns {object} The canvas texture (repeat wrapping).
 */
function patternTextureFor(three, pattern) {
  let texture = patternTextures.get(pattern);
  if (texture) return texture;
  const base = palette.text;
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  const mid = shade(base, 0.14);
  const dark = shade(base, 0.3);
  if (pattern === 'candy') {
    // Candy stripes with sprinkles: bold diagonal bands and short
    // capsule sprinkles at varied angles (no circles or letter shapes).
    ctx.fillStyle = mid;
    ctx.globalAlpha = 0.75;
    for (let k = -2; k < 6; k += 1) {
      ctx.beginPath();
      ctx.moveTo(k * 64, 256);
      ctx.lineTo(k * 64 + 30, 256);
      ctx.lineTo(k * 64 + 30 + 128, 0);
      ctx.lineTo(k * 64 + 128, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = dark;
    for (let i = 0; i < 44; i += 1) {
      const x = (i * 67 + 23) % 256;
      const y = (i * 113 + 41) % 256;
      const angle = i * 1.37;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.arc(-6, 0, 3.2, 0, Math.PI * 2);
      ctx.arc(6, 0, 3.2, 0, Math.PI * 2);
      ctx.rect(-6, -3.2, 12, 6.4);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 26; i += 1) {
      const x = (i * 89 + 12) % 256;
      const y = (i * 61 + 90) % 256;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'metal') {
    ctx.fillStyle = mid;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillRect(128, 128, 128, 128);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
    ctx.beginPath();
    ctx.moveTo(128, 0); ctx.lineTo(128, 256);
    ctx.moveTo(0, 128); ctx.lineTo(256, 128);
    ctx.stroke();
    ctx.fillStyle = dark;
    for (const [x, y] of [[18, 18], [238, 18], [18, 238], [238, 238], [128, 128]]) {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'planks') {
    for (let y = 0; y < 256; y += 52) {
      ctx.fillStyle = (y / 52) % 2 ? mid : base;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(0, y, 256, 52);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 4;
    for (let y = 0; y <= 256; y += 52) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.6;
    for (let i = 0; i < 22; i += 1) {
      const y = (i * 53 + 20) % 256;
      const x = (i * 97 + 30) % 200;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 42, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = dark;
    for (const x of [20, 236]) {
      for (let y = 26; y < 256; y += 52) {
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'diamonds') {
    // Pinball checkerboard with dots (filled squares, no outline glyphs).
    ctx.fillStyle = mid;
    ctx.globalAlpha = 0.8;
    const cell = 64;
    for (let gy = 0; gy < 4; gy += 1) {
      for (let gx = 0; gx < 4; gx += 1) {
        if ((gx + gy) % 2 === 0) ctx.fillRect(gx * cell, gy * cell, cell, cell);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = dark;
    for (let gy = 0; gy <= 4; gy += 1) {
      for (let gx = 0; gx <= 4; gx += 1) {
        ctx.beginPath();
        ctx.arc((gx * cell) % 256, (gy * cell) % 256, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.fillStyle = mid;
    ctx.globalAlpha = 0.55;
    for (let y = 0; y < 256; y += 86) ctx.fillRect(0, y, 256, 30);
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = tint(base, 0.2);
    for (let y = 8; y < 256; y += 86) ctx.fillRect(124, y, 8, 36);
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1;
  texture = new three.CanvasTexture(canvas);
  texture.wrapS = three.RepeatWrapping;
  texture.wrapT = three.RepeatWrapping;
  texture.colorSpace = three.SRGBColorSpace;
  texture.anisotropy = 4;
  patternTextures.set(pattern, texture);
  return texture;
}

/**
 * Ribbon geometry for one track: cross-section points from skirt bottom,
 * across the profile, to the other skirt bottom, with vertex colours for
 * surface token, edge trim and skirt.
 * @param {object} three - The three.js namespace.
 * @param {Array<object>} samples - Track samples.
 * @param {string} trimToken - Edge trim palette token.
 * @returns {?object} The BufferGeometry, or null for a short track.
 */
function ribbonGeometry(three, samples, trimToken) {
  if (!samples || samples.length < 2) return null;
  const across = [-1.18, -1, -0.72, -0.4, -0.14, 0.14, 0.4, 0.72, 1, 1.18];
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const trimColor = toThreeColor(trimToken);
  samples.forEach((sample, sampleIndex) => {
    const band = Math.floor((sample.s || 0) / 3) % 2 === 0 ? 1 : 0.9;
    const tokenHex = palette[sample.token] || palette.stone;
    const surfaceColor = toThreeColor(shade(tokenHex, 1 - band));
    const skirtColor = toThreeColor(shade(tokenHex, 0.42));
    for (const t of across) {
      const u = t * sample.halfW;
      const isSkirt = Math.abs(t) > 1.05;
      const edgeY = profileHeight(sample, Math.sign(t) * sample.halfW);
      const y = sample.y + profileHeight(sample, u) - (isSkirt ? 1.7 - Math.abs(edgeY) * 0 : 0);
      positions.push(sample.x + sample.rx * u, isSkirt ? sample.y + edgeY - 1.7 : y, sample.z + sample.rz * u);
      const c = isSkirt ? skirtColor
        : (Math.abs(u) > sample.halfW - 0.35 ? trimColor : surfaceColor);
      colors.push(c.r, c.g, c.b);
      uvs.push(u / 3, (sample.s || 0) / 3);
    }
    if (sampleIndex === 0) return;
    const prev = samples[sampleIndex - 1];
    if (prev.noSurf || sample.noSurf) return;
    const row0 = (sampleIndex - 1) * across.length;
    const row1 = sampleIndex * across.length;
    for (let k = 0; k < across.length - 1; k += 1) {
      indices.push(row0 + k, row1 + k, row0 + k + 1, row0 + k + 1, row1 + k, row1 + k + 1);
    }
  });
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new three.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new three.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Build all meshes for one course.
 * @param {object} three - The three.js namespace.
 * @param {object} course - The course definition.
 * @returns {object} Record {group, update(time, propsRows, dt), dispose()}.
 */
export function buildCourse(three, course) {
  const group = new three.Group();
  group.name = `marble-course-${course.id}`;
  const disposables = [];
  const ownMaterials = [];
  const track = (geometry) => {
    disposables.push(geometry);
    return geometry;
  };

  const ribbonMaterial = toonMaterial('text').clone();
  ribbonMaterial.map = patternTextureFor(three, course.theme.pattern);
  ribbonMaterial.vertexColors = true;
  ribbonMaterial.side = three.DoubleSide;
  ribbonMaterial.needsUpdate = true;
  ownMaterials.push(ribbonMaterial);

  const tracks = [course.samples, ...(course.altTracks || []).map((alt) => alt.samples)];
  for (const samples of tracks) {
    const geometry = ribbonGeometry(three, samples, course.theme.trim);
    if (!geometry) continue;
    track(geometry);
    const mesh = new three.Mesh(geometry, ribbonMaterial);
    mesh.name = 'course-ribbon';
    group.add(mesh);
  }

  const unitBox = track(new three.BoxGeometry(1, 1, 1));
  const cylinder = track(new three.CylinderGeometry(1, 1, 1, 14));
  const cone = track(new three.ConeGeometry(1, 1, 9));
  const sphere = track(new three.SphereGeometry(1, 16, 12));

  // Support pillars and trackside flags along the main ribbon.
  const pillarToken = shade(palette[course.samples[0]?.token || 'stone'], 0.3);
  for (let i = 6; i < course.samples.length - 4; i += 9) {
    const sample = course.samples[i];
    if (sample.noSurf) continue;
    const rock = toonMesh(cone, 'stone', { outline: false });
    rock.material = toonMaterial(pillarToken);
    rock.rotation.x = Math.PI;
    rock.scale.set(sample.halfW * 1.1, 7, sample.halfW * 1.1);
    rock.position.set(sample.x, sample.y - 5.2, sample.z);
    group.add(rock);
    const side = i % 18 === 6 ? -1 : 1;
    const edgeU = side * (sample.halfW + 0.35);
    const flagX = sample.x + sample.rx * edgeU;
    const flagZ = sample.z + sample.rz * edgeU;
    const flagY = sample.y + profileHeight(sample, side * sample.halfW);
    const pole = toonMesh(cylinder, 'text', { outline: 3 });
    pole.scale.set(0.07, 1.5, 0.07);
    pole.position.set(flagX, flagY + 0.75, flagZ);
    group.add(pole);
    const flag = toonMesh(unitBox, course.theme.trim, { outline: 3 });
    flag.scale.set(0.85, 0.5, 0.08);
    flag.position.set(flagX - sample.rx * side * 0.42, flagY + 1.25, flagZ - sample.rz * side * 0.42);
    flag.rotation.y = sample.yaw;
    group.add(flag);
  }

  /**
   * An arch across the track at a sample.
   * @param {object} sample - Track sample.
   * @param {string} token - Arch palette token.
   * @param {boolean} bulbs - Whether to add finish bulbs.
   * @returns {void}
   */
  function addArch(sample, token, bulbs) {
    const arch = new three.Group();
    arch.position.set(sample.x, sample.y + profileHeight(sample, 0), sample.z);
    arch.rotation.y = sample.yaw;
    const width = Math.max(6.4, sample.halfW * 2 - 0.8);
    const height = 3.9;
    for (const side of [-1, 1]) {
      const post = toonMesh(cylinder, token, { outline: 3 });
      post.scale.set(0.24, height, 0.24);
      post.position.set(side * width / 2, height / 2, 0);
      arch.add(post);
      const knob = toonMesh(sphere, token, { outline: 3 });
      knob.scale.setScalar(0.34);
      knob.position.set(side * width / 2, height + 0.15, 0);
      arch.add(knob);
    }
    const bar = toonMesh(unitBox, token, { outline: 3 });
    bar.scale.set(width + 0.8, 0.5, 0.5);
    bar.position.y = height;
    arch.add(bar);
    if (bulbs) {
      for (let index = 0; index < 7; index += 1) {
        const bulb = toonMesh(sphere, index % 2 ? 'ink' : 'text', { outline: false });
        bulb.scale.setScalar(0.21);
        const frac = index / 6 - 0.5;
        bulb.position.set(frac * width * 0.92, height, -0.3);
        arch.add(bulb);
      }
    }
    group.add(arch);
  }

  addArch(course.samples[course.startLine.index], 'water', false);
  course.checkpoints.forEach((point, index) => {
    if (index > 0) addArch(course.samples[point.index], 'success', false);
  });
  if (course.finish) addArch(course.samples[course.finish.index], 'accent', true);

  // Props library 3D kits (pads, strips, bumpers, spinners, moving blocks).
  const propsFull = propsView(course.propsTemplate, { full: true });
  const propsKit = createProps3d(course.propsTemplate);
  group.add(propsKit.object);

  // Rotating discs: turning heads with rim teeth and marker balls.
  const discs = [];
  for (const disc of course.discs || []) {
    const holder = new three.Group();
    holder.position.set(disc.x, disc.topY - 0.32, disc.z);
    const head = new three.Group();
    const top = toonMesh(cylinder, course.theme.pattern === 'metal' ? 'stone' : 'wood', { outline: 3 });
    top.scale.set(disc.r, 0.32, disc.r);
    top.position.y = 0.16;
    head.add(top);
    const rim = toonMesh(cylinder, 'accent', { outline: false });
    rim.scale.set(disc.r * 0.82, 0.36, disc.r * 0.82);
    rim.position.y = 0.18;
    head.add(rim);
    for (let tooth = 0; tooth < 10; tooth += 1) {
      const angle = (tooth / 10) * Math.PI * 2;
      const block = toonMesh(unitBox, 'stone', { outline: 3 });
      block.scale.set(0.5, 0.3, 0.5);
      block.position.set(Math.cos(angle) * disc.r, 0.16, Math.sin(angle) * disc.r);
      block.rotation.y = -angle;
      head.add(block);
    }
    for (let dot = 0; dot < 4; dot += 1) {
      const angle = (dot / 4) * Math.PI * 2 + 0.4;
      const ball = toonMesh(sphere, 'danger', { outline: false });
      ball.scale.setScalar(0.26);
      ball.position.set(Math.cos(angle) * disc.r * 0.55, 0.4, Math.sin(angle) * disc.r * 0.55);
      head.add(ball);
    }
    const hub = toonMesh(cylinder, 'ink', { outline: 3 });
    hub.scale.set(0.4, 0.7, 0.4);
    hub.position.y = 0.35;
    head.add(hub);
    holder.add(head);
    const stem = toonMesh(cylinder, 'stone', { outline: false });
    stem.scale.set(0.5, 2.2, 0.5);
    stem.position.y = -1.2;
    holder.add(stem);
    group.add(holder);
    discs.push({ head, disc });
  }

  // Seesaw planks over their gaps, on a pivot post.
  const seesaws = [];
  for (const plank of course.seesaws || []) {
    const holder = new three.Group();
    holder.position.set(plank.x, plank.y, plank.z);
    holder.rotation.y = Math.atan2(-plank.hx, -plank.hz);
    const board = toonMesh(unitBox, 'wood', { outline: 3 });
    board.scale.set(plank.halfW * 2, 0.22, plank.halfLen * 2);
    holder.add(board);
    const stripe = toonMesh(unitBox, 'danger', { outline: false });
    stripe.scale.set(plank.halfW * 2, 0.1, 0.5);
    stripe.position.y = 0.16;
    holder.add(stripe);
    const axle = toonMesh(cylinder, 'ink', { outline: 3 });
    axle.rotation.z = Math.PI / 2;
    axle.scale.set(0.22, plank.halfW * 2 + 0.4, 0.22);
    holder.add(axle);
    const post = toonMesh(cylinder, 'stone', { outline: 3 });
    post.scale.set(0.34, 2.4, 0.34);
    post.position.y = -1.2;
    holder.add(post);
    group.add(holder);
    seesaws.push({ holder, board, plank, stripe });
  }

  const decor = addSkyDecor(three, course, { group, track, unitBox, cylinder, sphere });
  const scenery = decor.scenery || [];
  const clouds = decor.clouds;
  const pennants = decor.pennants;
  const flagHolders = decor.flagHolders;

  /**
   * Pose moving elements for a view time.
   * @param {number} time - Seconds since play started.
   * @param {Array} [propsRows] - Compact snapshot prop rows.
   * @param {number} [dt] - Frame time in seconds.
   * @returns {void}
   */
  function update(time, propsRows, dt, viewInfo) {
    let live = course.propsTemplate;
    if (propsRows) live = applyPropsView(propsFull, propsRows);
    propsKit.update(live, time, dt || 1 / 60);
    for (const item of discs) {
      item.head.rotation.y = -item.disc.omega * time;
    }
    for (const item of seesaws) {
      const tilt = seesawAngleAt(item.plank, time);
      item.board.rotation.z = tilt;
      item.stripe.rotation.z = tilt;
      item.stripe.position.y = 0.16;
    }
    for (const cloud of clouds) {
      cloud.group.position.x = cloud.baseX + Math.sin(time * 0.07 + cloud.phase) * 3;
    }
    // Fade any scenery that still crosses the camera-to-marble line, so
    // nothing decorative ever blocks the view of the local marble.
    if (viewInfo && viewInfo.camPos && viewInfo.localPos) {
      for (const item of scenery) {
        const centre = item.group.position;
        const dist = distToSegment(viewInfo.camPos, viewInfo.localPos, centre);
        const inner = item.radius * 0.85;
        const outer = item.radius * 1.9 + 2;
        let frac = Math.max(0, Math.min(1, (dist - inner) / Math.max(0.1, outer - inner)));
        frac = frac * frac * (3 - 2 * frac);
        const opacity = 0.12 + 0.88 * frac;
        item.group.visible = opacity > 0.05;
        for (const material of item.materials) material.opacity = opacity;
      }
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
    propsKit.dispose();
    for (const geometry of disposables) geometry.dispose();
    for (const material of ownMaterials) material.dispose();
  }

  return { group, update, dispose };
}
