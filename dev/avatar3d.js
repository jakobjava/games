import { createRenderer } from '../src/gfx/renderer.js';
import { palette } from '../src/gfx/palette.js';
import { loadFonts } from '../src/gfx/text.js';
import { createRenderer3d } from '../src/gfx3d/renderer3d.js';
import { createAvatar3d } from '../src/gfx3d/avatar3d.js';
import { blobShadow, toonMesh } from '../src/gfx3d/helpers.js';

const canvas3d = document.getElementById('game3d');
const canvas2d = document.getElementById('game');
const renderer3d = createRenderer3d(canvas3d, { fov: 29, sky: { near: 55, far: 130 } });
const overlay = createRenderer(canvas2d);
const { three, scene, camera } = renderer3d;

// A long, narrow lens from far away: edge avatars are seen almost as
// front-on as the centre ones, instead of at a wide-angle slant.
camera.position.set(0, 5.0, 26);
camera.lookAt(0, 3.7, -0.5);

// Four stepped rows, like a character sheet on bleachers: the back rows
// stand higher so every face stays visible from the front camera.
const ROW_SLOTS = { y: 6.9, z: -1.8 };
const ROW_EXPRESSIONS = { y: 4.6, z: -0.6 };
const ROW_TEAMS = { y: 2.3, z: 0.6 };
const ROW_TWINS = { y: 0, z: 1.8 };

const unitBox = new three.BoxGeometry(1, 1, 1);

/**
 * Add one bleacher step whose top surface a row stands on.
 * @param {number} topY - The height of the step top.
 * @param {number} z - The centre depth of the row on the step.
 * @returns {void}
 */
function addStep(topY, z) {
  const bottomY = -1.2;
  const step = toonMesh(unitBox, 'surface2', { outline: false });
  step.scale.set(26, topY - bottomY, 1.9);
  step.position.set(0, (topY + bottomY) / 2, z);
  scene.add(step);
}

addStep(ROW_SLOTS.y, ROW_SLOTS.z);
addStep(ROW_EXPRESSIONS.y, ROW_EXPRESSIONS.z);
addStep(ROW_TEAMS.y, ROW_TEAMS.z);
addStep(ROW_TWINS.y, ROW_TWINS.z);

/**
 * Create an avatar, place it on a row and ground it with a blob shadow.
 * @param {object} player - The player ({slot, team}).
 * @param {string} mode - The mode, 'ffa' or 'teams'.
 * @param {number} x - The world x position.
 * @param {number} y - The world y position of the feet.
 * @param {number} z - The world z position.
 * @returns {object} The avatar kit from createAvatar3d.
 */
function addAvatar(player, mode, x, y, z) {
  const avatar = createAvatar3d({ player, mode });
  avatar.object.position.set(x, y, z);
  scene.add(avatar.object);
  const shadow = blobShadow(0.82);
  shadow.position.set(x, y + 0.02, z);
  scene.add(shadow);
  return avatar;
}

const slotRow = [];
for (let slot = 0; slot < 8; slot += 1) {
  const avatar = addAvatar({ slot, team: null }, 'ffa', (slot - 3.5) * 2.6, ROW_SLOTS.y, ROW_SLOTS.z);
  slotRow.push({ avatar, slot });
}

const expressions = ['normal', 'happy', 'hurt', 'dizzy', 'ko', 'determined'];
const expressionRow = expressions.map((expression, index) => {
  const avatar = addAvatar(
    { slot: 0, team: null }, 'ffa', (index - 2.5) * 3.0, ROW_EXPRESSIONS.y, ROW_EXPRESSIONS.z,
  );
  return { avatar, expression };
});

const teamPlayers = [
  { slot: 2, team: 't0' },
  { slot: 3, team: 't0' },
  { slot: 4, team: 't1' },
  { slot: 5, team: 't1' },
];
const teamRow = teamPlayers.map((player, index) => {
  const avatar = addAvatar(player, 'teams', (index - 1.5) * 3.4, ROW_TEAMS.y, ROW_TEAMS.z);
  return { avatar, player };
});

// Comparison pairs: the 3D twin stands on the front step; its 2D twin is
// drawn by the overlay just to its left (see drawOverlay).
const twinLook = { x: 0.6, y: 0.12 };
const twinRow = [0, 1, 4].map((slot, index) => {
  const x = (index - 1) * 3.6 + 0.85;
  const avatar = addAvatar({ slot, team: null }, 'ffa', x, ROW_TWINS.y, ROW_TWINS.z);
  return { avatar, slot, x };
});

const projectedPoint = new three.Vector3();

/**
 * Project a world point into 2D overlay (logical) coordinates.
 * @param {number} x - The world x.
 * @param {number} y - The world y.
 * @param {number} z - The world z.
 * @returns {{x: number, y: number}} The logical coordinates.
 */
function toLogical(x, y, z) {
  camera.updateMatrixWorld();
  projectedPoint.set(x, y, z).project(camera);
  const rect = canvas3d.getBoundingClientRect();
  const clientX = rect.left + (projectedPoint.x * 0.5 + 0.5) * rect.width;
  const clientY = rect.top + (0.5 - projectedPoint.y * 0.5) * rect.height;
  return overlay.toLogical(clientX, clientY);
}

/**
 * Draw a centred caption under a point on a row.
 * @param {string} label - The caption text.
 * @param {number} x - The world x.
 * @param {number} y - The world y of the feet.
 * @param {number} z - The world z.
 * @returns {void}
 */
function drawRowLabel(label, x, y, z) {
  const point = toLogical(x, y, z);
  overlay.text(label, point.x, point.y + 14, {
    size: 24,
    align: 'center',
    baseline: 'top',
    color: palette.text,
    outline: { color: palette.ink, width: 6 },
  });
}

/**
 * Draw the section caption at the left of a row.
 * @param {string} label - The caption text.
 * @param {object} row - The row ({y, z}).
 * @returns {void}
 */
function drawSectionCaption(label, row) {
  const point = toLogical(0, row.y + 0.8, row.z);
  overlay.text(label, 56, point.y, {
    size: 28,
    align: 'left',
    baseline: 'middle',
    color: palette.textMuted,
    outline: { color: palette.ink, width: 6 },
  });
}

/**
 * Draw the 2D overlay over the WebGL layer: title, captions, labels and
 * the 2D twins. The overlay canvas stays transparent, so the logical
 * transform from renderer.begin() (which paints an opaque background) is
 * reproduced here, as in dev/3d.js.
 * @param {number} time - The time in seconds.
 * @returns {void}
 */
function drawOverlay(time) {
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

  overlay.text('3D avatar check', 64, 84, {
    font: 'display',
    size: 64,
    color: palette.text,
    outline: { color: palette.ink, width: 10 },
  });
  overlay.text('The 2D bean, built in 3D', 68, 128, {
    size: 28,
    color: palette.textMuted,
    outline: { color: palette.ink, width: 5 },
  });

  drawSectionCaption('Slots', ROW_SLOTS);
  drawSectionCaption('Expressions', ROW_EXPRESSIONS);
  drawSectionCaption('Teams', ROW_TEAMS);
  drawSectionCaption('2D and 3D', ROW_TWINS);

  for (const { slot } of slotRow) {
    drawRowLabel(`${slot}`, (slot - 3.5) * 2.6, ROW_SLOTS.y, ROW_SLOTS.z);
  }
  for (const { avatar, expression } of expressionRow) {
    const x = avatar.object.position.x;
    drawRowLabel(expression, x, ROW_EXPRESSIONS.y, ROW_EXPRESSIONS.z);
  }
  for (const { avatar, player } of teamRow) {
    drawRowLabel(`${player.team} slot ${player.slot}`, avatar.object.position.x, ROW_TEAMS.y, ROW_TEAMS.z);
  }

  // Each 2D twin is drawn at the same height and baseline as its 3D twin,
  // just to its left, so the pair can be compared directly.
  const facing = Math.atan2(-twinLook.y, twinLook.x);
  for (const { slot, x } of twinRow) {
    const feet = toLogical(x, ROW_TWINS.y, ROW_TWINS.z);
    const top = toLogical(x, ROW_TWINS.y + 1.6, ROW_TWINS.z);
    const heightLogical = Math.max(1, feet.y - top.y);
    const twinX = feet.x - heightLogical * 0.92;
    overlay.avatar(twinX, feet.y, {
      player: { slot, team: null },
      mode: 'ffa',
      facing,
      expression: 'normal',
      scale: heightLogical / 84,
      time,
    });
    overlay.text('2D', twinX, feet.y + 14, {
      size: 24, align: 'center', baseline: 'top', color: palette.text,
      outline: { color: palette.ink, width: 6 },
    });
    overlay.text(`slot ${slot}`, (twinX + feet.x) / 2, feet.y + 14, {
      size: 24, align: 'center', baseline: 'top', color: palette.text,
      outline: { color: palette.ink, width: 6 },
    });
    overlay.text('3D', feet.x, feet.y + 14, {
      size: 24, align: 'center', baseline: 'top', color: palette.text,
      outline: { color: palette.ink, width: 6 },
    });
  }

  ctx2d.restore();
}

/**
 * Run one animation frame: turn the slot row, animate the other rows,
 * draw the 3D scene, then the 2D overlay on top.
 * @param {number} timestamp - The requestAnimationFrame timestamp in milliseconds.
 * @returns {void}
 */
function animate(timestamp) {
  const time = timestamp / 1000;

  for (const { avatar } of slotRow) {
    avatar.object.rotation.y = time * 0.45;
    avatar.update({ expression: 'normal', look: { x: 0, y: 0 }, time });
  }
  for (const { avatar, expression } of expressionRow) {
    avatar.update({
      expression,
      look: { x: Math.sin(time * 0.7) * 0.75, y: 0.1 },
      time,
    });
  }
  teamRow.forEach(({ avatar }, index) => {
    avatar.object.rotation.y = Math.sin(time * 0.6 + index) * 0.35;
    avatar.update({ expression: 'normal', look: { x: 0, y: 0 }, time });
  });
  for (const { avatar } of twinRow) {
    avatar.update({ expression: 'normal', look: twinLook, time });
  }

  renderer3d.render();
  drawOverlay(time);
  window.__renderedFrames = (window.__renderedFrames || 0) + 1;
  requestAnimationFrame(animate);
}

loadFonts();
requestAnimationFrame(animate);
