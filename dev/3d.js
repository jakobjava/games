import { createRenderer } from '../src/gfx/renderer.js';
import { palette, tint } from '../src/gfx/palette.js';
import { loadFonts } from '../src/gfx/text.js';
import { createRenderer3d } from '../src/gfx3d/renderer3d.js';
import { blobShadow, toonMesh } from '../src/gfx3d/helpers.js';

const canvas3d = document.getElementById('game3d');
const canvas2d = document.getElementById('game');
const renderer3d = createRenderer3d(canvas3d);
const overlay = createRenderer(canvas2d);
const { three, scene, camera } = renderer3d;

const unitBox = new three.BoxGeometry(1, 1, 1);
const unitSphere = new three.SphereGeometry(1, 40, 28);
const capsuleGeometry = new three.CapsuleGeometry(0.55, 1.05, 8, 24);
const bouncing = [];
const swaying = [];

/**
 * Add a scaled unit box to the scene.
 * @param {number[]} size - Box size as [x, y, z].
 * @param {string} colorToken - The palette token for the box.
 * @param {number[]} position - Box centre as [x, y, z].
 * @param {number} [rotY] - Rotation around the y axis in radians.
 * @param {number|boolean} [outlineWidth] - Outline width, or false for none.
 * @returns {three.Mesh} The box mesh.
 */
function addBox(size, colorToken, position, rotY = 0, outlineWidth = 5) {
  const mesh = toonMesh(unitBox, colorToken, { outline: outlineWidth });
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.y = rotY;
  scene.add(mesh);
  return mesh;
}

/**
 * Build a wedge ramp geometry: a triangular prism rising from the low
 * edge at -x to a vertical face at +x, centred on the origin.
 * @param {number} width - The run along x.
 * @param {number} height - The rise along y.
 * @param {number} depth - The length along z.
 * @returns {three.ExtrudeGeometry} The ramp geometry.
 */
function rampGeometry(width, height, depth) {
  const shape = new three.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(width / 2, height);
  shape.closePath();
  const geometry = new three.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

/**
 * Add a blob shadow under a bouncing sphere and remember both for the
 * animation loop.
 * @param {object} config - Color token, radius, ground position and phase.
 * @returns {void}
 */
function addBouncingSphere(config) {
  const mesh = toonMesh(unitSphere, config.token, { outline: 6 });
  mesh.scale.set(config.radius, config.radius, config.radius);
  mesh.position.set(config.x, config.radius, config.z);
  scene.add(mesh);
  const shadowSize = config.radius * 1.3;
  const shadow = blobShadow(shadowSize);
  shadow.position.set(config.x, 0.02, config.z);
  scene.add(shadow);
  bouncing.push({ mesh, shadow, radius: config.radius, shadowSize, phase: config.phase });
}

/**
 * Add a swaying capsule with a blob shadow under it.
 * @param {object} config - Color token, ground position and phase.
 * @returns {void}
 */
function addCapsule(config) {
  const mesh = toonMesh(capsuleGeometry, config.token, { outline: 6 });
  mesh.position.set(config.x, 1.15, config.z);
  scene.add(mesh);
  const shadow = blobShadow(0.95);
  shadow.position.set(config.x, 0.02, config.z);
  scene.add(shadow);
  swaying.push({ mesh, phase: config.phase });
}

// Layered arena slab: stone base, sand rim, grass top. Floors carry no
// outline, per the style guide.
addBox([26, 1.4, 26], 'stone', [0, -1.88, 0], 0, false);
addBox([24.6, 0.18, 24.6], 'sand', [0, -1.09, 0], 0, false);
addBox([24, 1, 24], 'grass', [0, -0.5, 0], 0, false);

// A flat sand medallion in the middle of the grass.
const medallion = toonMesh(new three.CylinderGeometry(2.1, 2.1, 0.14, 36), 'sand', { outline: false });
medallion.position.set(0, 0.07, -0.6);
scene.add(medallion);

// Ramps: one big sand ramp and a smaller wooden one.
const sandRamp = toonMesh(rampGeometry(5, 2, 4), 'sand', { outline: 4 });
sandRamp.position.set(-4.2, 0, -4.9);
sandRamp.rotation.y = 0.9;
scene.add(sandRamp);
const woodRamp = toonMesh(rampGeometry(4, 1.4, 3), 'wood', { outline: 4 });
woodRamp.position.set(7.4, 0, -6.6);
woodRamp.rotation.y = 1;
scene.add(woodRamp);

// Crates and blocks stacked around the arena.
addBox([2.2, 2.2, 2.2], 'wood', [5.2, 1.1, -4.8], 0.4, 6);
addBox([1.6, 1.6, 1.6], 'wood', [5, 3, -4.9], 0.9, 6);
addBox([1.8, 1.8, 1.8], 'wood', [-7.2, 0.9, 6], -0.3, 6);
addBox([1.4, 1.4, 1.4], 'sand', [2.6, 0.7, -8], 0.2, 6);
addBox([2.4, 0.8, 1.2], 'stone', [-8.6, 0.4, 2.6], 0.15, 5);
addBox([3, 0.8, 1.2], 'stone', [8.4, 0.4, -2.6], -0.35, 5);

// A stone pillar with a sand capital in the back corner.
const pillar = toonMesh(
  new three.CylinderGeometry(1, 1.25, 5.6, 28),
  tint(palette.stone, 0.2),
  { outline: 5 },
);
pillar.position.set(-7.8, 2.8, -6);
scene.add(pillar);
addBox([2.7, 0.5, 2.7], 'stone', [-7.8, 0.25, -6], 0.2, 5);
addBox([2.5, 0.6, 2.5], 'sand', [-7.8, 5.9, -6], 0.2, 5);

// Player-colored spheres bouncing along the front, capsules swaying
// around the arena, each grounded by a blob shadow.
addBouncingSphere({ token: 'p0', radius: 0.95, x: -5.4, z: 3.2, phase: 0 });
addBouncingSphere({ token: 'p1', radius: 0.8, x: -1.8, z: 6.8, phase: 1.4 });
addBouncingSphere({ token: 'p2', radius: 1.05, x: 1.4, z: 4.9, phase: 2.8 });
addBouncingSphere({ token: 'p3', radius: 0.85, x: 4.6, z: 6.4, phase: 4.1 });
addCapsule({ token: 'p5', x: -6.9, z: 0.4, phase: 0 });
addCapsule({ token: 'p6', x: 5.2, z: 2.4, phase: 2.1 });
addCapsule({ token: 'p4', x: -0.9, z: -7.4, phase: 4.2 });

/**
 * Update the bouncing spheres and swaying capsules for one frame.
 * @param {number} time - The time in seconds.
 * @returns {void}
 */
function updateActors(time) {
  for (const actor of bouncing) {
    const hop = Math.abs(Math.sin(time * 2.2 + actor.phase));
    const squash = Math.max(0, 1 - hop * 2.5) * 0.18;
    actor.mesh.scale.set(
      actor.radius * (1 + squash * 0.5),
      actor.radius * (1 - squash),
      actor.radius * (1 + squash * 0.5),
    );
    actor.mesh.position.y = actor.mesh.scale.y + hop * 0.55;
    const shadowScale = actor.shadowSize * (1 - hop * 0.25);
    actor.shadow.scale.set(shadowScale, shadowScale, 1);
  }
  for (const actor of swaying) {
    actor.mesh.position.y = 1.15 + Math.sin(time * 1.7 + actor.phase) * 0.08;
    actor.mesh.rotation.z = 0.12 + Math.sin(time * 1.7 + actor.phase) * 0.1;
    actor.mesh.rotation.x = Math.sin(time * 1.3 + actor.phase) * 0.08;
  }
}

/**
 * Draw the 2D title over the WebGL layer. The overlay canvas stays
 * transparent, so the logical transform from renderer.begin() (which
 * paints an opaque background) is reproduced here instead: clear the
 * whole canvas, then map logical coordinates onto the backing store.
 * @returns {void}
 */
function drawOverlay() {
  const ctx2d = overlay.ctx;
  ctx2d.save();
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  ctx2d.clearRect(0, 0, canvas2d.width, canvas2d.height);
  const scale = Math.min(canvas2d.width / overlay.width, canvas2d.height / overlay.height);
  const offsetX = (canvas2d.width - overlay.width * scale) / 2;
  const offsetY = (canvas2d.height - overlay.height * scale) / 2;
  ctx2d.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  ctx2d.beginPath();
  ctx2d.rect(0, 0, overlay.width, overlay.height);
  ctx2d.clip();
  overlay.text('3D check', 72, 118, {
    font: 'display',
    size: 96,
    color: palette.text,
    outline: { color: palette.ink, width: 14 },
  });
  overlay.text('Toon arena under the 2D canvas', 76, 172, {
    size: 34,
    color: palette.textMuted,
  });
  ctx2d.restore();
}

/**
 * Run one animation frame: orbit the camera, animate the actors, draw
 * the 3D scene, then the 2D overlay on top.
 * @param {number} timestamp - The requestAnimationFrame timestamp in milliseconds.
 * @returns {void}
 */
function animate(timestamp) {
  const time = timestamp / 1000;
  const angle = 0.85 + time * 0.1;
  camera.position.set(
    Math.sin(angle) * 16.5,
    8.2 + Math.sin(time * 0.3) * 1.1,
    Math.cos(angle) * 16.5,
  );
  camera.lookAt(0, 1.1, 0);
  updateActors(time);
  renderer3d.render();
  drawOverlay();
  window.__renderedFrames = (window.__renderedFrames || 0) + 1;
  requestAnimationFrame(animate);
}

loadFonts();
requestAnimationFrame(animate);
