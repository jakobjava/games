import * as THREE from '../../assets/vendor/three/three.module.js';
import { palette, SLOT_SYMBOLS, colorFor, mix, shade } from '../gfx/palette.js';
import { drawSymbol } from '../gfx/avatar.js';
import { toonMaterial } from './toon.js';
import { toonMesh } from './helpers.js';
import {
  UNIT, FACE_BOX, FACE_TEXTURE_SCALE, BELLY_BOX, BELLY_CANVAS_SIZE, sharedGeometries,
} from './avatar3dGeometry.js';
import { normalizeLook as normalizeOutfit } from '../gfx/avatar-look.js';
import { createFacePainter, isBlinkingAt, makeCanvas } from './avatar3dFace.js';
import { createAccessory3d, createHat3d } from './avatar3dHat.js';

const EXPRESSIONS = new Set(['normal', 'happy', 'hurt', 'dizzy', 'ko', 'determined']);
const FACE_CANVAS_WIDTH = (FACE_BOX.xMax - FACE_BOX.xMin) * FACE_TEXTURE_SCALE;
const FACE_CANVAS_HEIGHT = (FACE_BOX.heightMax - FACE_BOX.heightMin) * FACE_TEXTURE_SCALE;

/**
 * Normalize a look direction to a unit vector (x right, y up) or the zero
 * vector for looking straight ahead.
 * @param {object} look - The look direction with x and y components.
 * @returns {{x: number, y: number}} The unit look direction, or zero.
 */
function normalizeLook(look) {
  if (!look || typeof look !== 'object') {
    return { x: 0, y: 0 };
  }
  const length = Math.hypot(look.x ?? 0, look.y ?? 0);
  if (!Number.isFinite(length) || length < 0.001) {
    return { x: 0, y: 0 };
  }
  return { x: (look.x ?? 0) / length, y: (look.y ?? 0) / length };
}

/**
 * Create the 3D bean avatar: the same character as the 2D avatar, built as
 * a lathe body with canvas-texture face and belly decals.
 * @param {object} [config] - The player and mode.
 * @param {object} [config.player] - The player ({slot, team, look}); slot 0 is used when missing, and look is the hat/face/accessory outfit from the lobby.
 * @param {string} [config.mode] - The mode, 'ffa' or 'teams' (default 'ffa').
 * @returns {{object: THREE.Group, update: Function, dispose: Function}} The avatar kit:
 *   object is a Group with its origin at the feet, about 1.6 units tall, and
 *   object.userData.hand is an empty Group at the right side for held items.
 *   update({expression, look, squash, tilt, time, blink}) poses it: look is a
 *   direction (x right, y up; zero or missing keeps the pupils centred, only
 *   the direction matters, as with facing in 2D), squash and tilt work as in
 *   2D about the feet, and blink enables the 2D automatic blinking when true.
 *   dispose() releases the per-avatar textures and decal materials; shared
 *   geometries and cached toon materials are kept for other avatars.
 */
export function createAvatar3d(config = {}) {
  const mode = config.mode ?? 'ffa';
  const rawPlayer = config.player && typeof config.player === 'object' ? config.player : {};
  const slotValue = typeof rawPlayer.slot === 'number' ? rawPlayer.slot : 0;
  const slot = Math.min(7, Math.max(0, Math.trunc(slotValue)));
  const look = normalizeOutfit(rawPlayer.look ?? config.look);
  const player = { ...rawPlayer, slot, look };
  const baseColor = colorFor(player, mode) ?? palette.p0;

  const geometries = sharedGeometries();

  const faceCanvas = makeCanvas(FACE_CANVAS_WIDTH, FACE_CANVAS_HEIGHT);
  const bellyCanvas = makeCanvas(BELLY_CANVAS_SIZE, BELLY_CANVAS_SIZE);
  const paintFace = createFacePainter();

  const faceTexture = new THREE.CanvasTexture(faceCanvas.canvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  const bellyTexture = new THREE.CanvasTexture(bellyCanvas.canvas);
  bellyTexture.colorSpace = THREE.SRGBColorSpace;

  // Decals stay unlit so the face reads exactly like the 2D face. The face
  // patch sits slightly further off the body than the belly patch, and is
  // drawn after it, so the mouth stays in front of the symbol top where the
  // two decal boxes overlap.
  const faceMaterial = new THREE.MeshBasicMaterial({
    map: faceTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const bellyMaterial = new THREE.MeshBasicMaterial({
    map: bellyTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const tiltGroup = new THREE.Group();
  tiltGroup.name = 'avatar3d-tilt';
  const squashGroup = new THREE.Group();
  squashGroup.name = 'avatar3d-squash';
  tiltGroup.add(squashGroup);

  const bodyMesh = toonMesh(geometries.body, baseColor, { outline: 5 });
  bodyMesh.name = 'body';
  squashGroup.add(bodyMesh);

  const footColor = shade(baseColor, 0.35);
  const footMeshes = [];
  for (const side of [-1, 1]) {
    const foot = toonMesh(geometries.foot, footColor, { outline: 3 });
    foot.name = side < 0 ? 'foot-left' : 'foot-right';
    foot.scale.set(12 * UNIT, 7 * UNIT, 0.19);
    foot.position.set(side * 16 * UNIT, 7 * UNIT, 0.21);
    squashGroup.add(foot);
    footMeshes.push(foot);
  }

  const bellyMesh = new THREE.Mesh(geometries.belly, bellyMaterial);
  bellyMesh.name = 'belly-symbol';
  bellyMesh.renderOrder = 2;
  bellyMesh.raycast = () => undefined;
  squashGroup.add(bellyMesh);

  const faceMesh = new THREE.Mesh(geometries.face, faceMaterial);
  faceMesh.name = 'face';
  faceMesh.renderOrder = 3;
  faceMesh.raycast = () => undefined;
  squashGroup.add(faceMesh);

  // The outfit: hat geometry over the crown, and worn accessories that
  // wrap the body (glasses, blush and the mustache ride the face decal).
  const hat = createHat3d(look.hat);
  squashGroup.add(hat.group);
  const accessory = createAccessory3d(look.accessory);
  squashGroup.add(accessory.group);

  // Held items attach here. It sits in the tilt group but outside the
  // squash group, so items tilt with the body about the feet without being
  // stretched by the squash; update() moves it to the squashed surface.
  const handBasePosition = { x: 0.6, y: 0.78, z: 0.14 };
  const hand = new THREE.Group();
  hand.name = 'hand';
  hand.position.set(handBasePosition.x, handBasePosition.y, handBasePosition.z);
  tiltGroup.add(hand);

  const object = new THREE.Group();
  object.name = 'avatar3d';
  object.add(tiltGroup);
  object.userData.hand = hand;

  let disposed = false;
  let currentExpression = 'normal';
  let currentLook = { x: 0, y: 0 };
  let currentTime = 0;
  let currentBodyColor = baseColor;
  let lastFaceKey = '';

  /**
   * Redraw the belly symbol decal in the current body color's shade.
   * @returns {void}
   */
  function drawBellySymbol() {
    const ctx = bellyCanvas.ctx;
    ctx.clearRect(0, 0, BELLY_CANVAS_SIZE, BELLY_CANVAS_SIZE);
    const symbol = SLOT_SYMBOLS[slot] ?? 'circle';
    // The 2D symbol spans 22 units, scaled into this canvas's 36-unit box.
    const symbolPixels = Math.round((22 / (BELLY_BOX.xMax - BELLY_BOX.xMin)) * BELLY_CANVAS_SIZE);
    drawSymbol(
      ctx, symbol, BELLY_CANVAS_SIZE / 2, BELLY_CANVAS_SIZE / 2,
      symbolPixels, shade(currentBodyColor, 0.25),
    );
    bellyTexture.needsUpdate = true;
  }

  /**
   * Switch the body, feet and belly symbol to a new effective body color.
   * @param {string} color - The new body color (a palette-derived hex string).
   * @returns {void}
   */
  function applyBodyColor(color) {
    currentBodyColor = color;
    bodyMesh.material = toonMaterial(color);
    const feetMaterial = toonMaterial(shade(color, 0.35));
    for (const foot of footMeshes) {
      foot.material = feetMaterial;
    }
    drawBellySymbol();
  }

  /**
   * Repaint the face decal from the current pose state.
   * @param {number|null} facing - The 2D facing angle, or null for centred pupils.
   * @param {number} drawTime - The time to draw at (quantized for dizzy).
   * @param {boolean} blinkEnabled - Whether automatic blinking is allowed.
   * @returns {void}
   */
  function redrawFace(facing, drawTime, blinkEnabled) {
    paintFace(faceCanvas.ctx, {
      player,
      mode,
      expression: currentExpression,
      facing,
      time: drawTime,
      blinkEnabled,
      bodyColor: currentBodyColor,
    });
    faceTexture.needsUpdate = true;
  }

  /**
   * Pose the avatar for one frame. See the createAvatar3d docs for the
   * meaning of the options.
   * @param {object} [opts] - Expression, look, squash, tilt, time and blink.
   * @returns {void}
   */
  function update(opts = {}) {
    if (disposed) {
      return;
    }
    const time = typeof opts.time === 'number' && Number.isFinite(opts.time)
      ? opts.time
      : currentTime;
    currentTime = time;

    if (opts.expression === undefined) {
      // Keep the previous expression.
    } else if (EXPRESSIONS.has(opts.expression)) {
      currentExpression = opts.expression;
    } else {
      currentExpression = 'normal';
    }

    if (opts.look !== undefined) {
      currentLook = normalizeLook(opts.look);
    }

    const squash = typeof opts.squash === 'number' && Number.isFinite(opts.squash)
      ? Math.max(-1, Math.min(1, opts.squash))
      : 0;
    const tilt = typeof opts.tilt === 'number' && Number.isFinite(opts.tilt) ? opts.tilt : 0;
    const widthFactor = 1 + squash * 0.35;
    const heightFactor = 1 - squash * 0.35;
    squashGroup.scale.set(widthFactor, heightFactor, widthFactor);
    tiltGroup.rotation.z = tilt;
    hand.position.set(
      handBasePosition.x * widthFactor,
      handBasePosition.y * heightFactor,
      handBasePosition.z * widthFactor,
    );

    const effectiveColor = currentExpression === 'ko'
      ? mix(baseColor, palette.stone, 0.4)
      : baseColor;
    if (effectiveColor !== currentBodyColor) {
      applyBodyColor(effectiveColor);
    }

    const blinkEnabled = opts.blink !== false;
    // Dizzy spirals and mouth move every frame in 2D; quantizing the time
    // keeps the decal cache useful while still animating them.
    const drawTime = currentExpression === 'dizzy' ? Math.floor(time * 20) / 20 : time;
    const blinking = isBlinkingAt(slot, drawTime, currentExpression, blinkEnabled);
    const pupilCanvasX = Math.round(currentLook.x * 20) / 20;
    const pupilCanvasY = Math.round(-currentLook.y * 20) / 20;
    const hasPupilDirection = pupilCanvasX !== 0 || pupilCanvasY !== 0;
    const facing = hasPupilDirection ? Math.atan2(pupilCanvasY, pupilCanvasX) : null;

    // Only normal and determined draw pupils; for the other expressions a
    // changing look direction cannot change the face, so it must not force
    // a redraw.
    const showsPupils = currentExpression === 'normal' || currentExpression === 'determined';
    const faceKey = [
      currentExpression,
      currentBodyColor,
      `${look.hat}:${look.face}:${look.accessory}`,
      showsPupils && hasPupilDirection ? `${pupilCanvasX},${pupilCanvasY}` : 'centre',
      blinking ? 'blink' : 'open',
      currentExpression === 'dizzy' ? Math.floor(time * 20) : 0,
    ].join(':');
    if (faceKey !== lastFaceKey) {
      lastFaceKey = faceKey;
      redrawFace(facing, drawTime, blinkEnabled);
    }
  }

  /**
   * Release this avatar's textures and decal materials. Shared geometries
   * and cached toon materials belong to all avatars and are kept. Calling
   * update afterwards does nothing.
   * @returns {void}
   */
  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;
    faceTexture.dispose();
    bellyTexture.dispose();
    faceMaterial.dispose();
    bellyMaterial.dispose();
    hat.dispose();
    accessory.dispose();
  }

  drawBellySymbol();
  update({});

  return { object, update, dispose };
}

export default createAvatar3d;
