import { clamp, wrapAngle } from '../../../src/engine/math.js';
import {
  colorFor, palette, shade, tint, SLOT_SYMBOLS,
} from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { surfaceHeightAt } from '../track.js';
import { blobShadow, toonMesh } from '../../../src/gfx3d/helpers.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';
import { createAvatar3d } from '../../../src/gfx3d/avatar3d.js';
import { makeCanvas } from '../../../src/gfx3d/avatar3dFace.js';
import { RADIUS } from '../movement.js';
import { screenFadeFactor } from './camera.js';

// One marble rig per player: a glossy toon sphere that rolls with the
// interpolated position, its pattern texture turning with the roll so
// speed reads at a glance. The shared-avatar rider sits inside the
// slightly transparent shell facing the chase camera, upright while
// the shell rolls around it, so its face and belly symbol read through
// the shell in every frame. A specular highlight patch, a blob shadow
// on the surface below, and the local accent ring/chevron live here too.

const ballTextures = new Map();

/**
 * Pattern texture for a marble ball: player colour with diagonal swirl
 * bands, a pale equator band and slot-symbol stamps, so the roll reads
 * clearly as the ball turns. Cached per colour and slot.
 * @param {object} three - The three.js namespace.
 * @param {string} colorHex - Player colour hex from the palette.
 * @param {number} slot - Player slot 0..7.
 * @returns {object} The canvas texture.
 */
function ballTextureFor(three, colorHex, slot) {
  const key = `${colorHex}:${slot}`;
  let texture = ballTextures.get(key);
  if (texture) return texture;
  const { canvas, ctx: ctx2d } = makeCanvas(512, 256);
  ctx2d.fillStyle = colorHex;
  ctx2d.fillRect(0, 0, 512, 256);
  // Diagonal swirl bands (pattern repeats every 128 px, so the wrap seam
  // at the texture edges matches).
  ctx2d.fillStyle = shade(colorHex, 0.34);
  ctx2d.globalAlpha = 0.22;
  for (let k = -4; k < 9; k += 1) {
    const x0 = k * 128;
    ctx2d.beginPath();
    ctx2d.moveTo(x0, 256);
    ctx2d.lineTo(x0 + 54, 256);
    ctx2d.lineTo(x0 + 54 + 110, 0);
    ctx2d.lineTo(x0 + 110, 0);
    ctx2d.closePath();
    ctx2d.fill();
  }
  // Pale equator band with ink edges.
  ctx2d.globalAlpha = 0.65;
  ctx2d.fillStyle = tint(colorHex, 0.45);
  ctx2d.fillRect(0, 110, 512, 36);
  ctx2d.globalAlpha = 0.75;
  ctx2d.fillStyle = palette.ink;
  ctx2d.fillRect(0, 110, 512, 3);
  ctx2d.fillRect(0, 143, 512, 3);
  // Slot-symbol stamps on the band at two longitudes.
  ctx2d.globalAlpha = 1;
  for (const cx of [128, 384]) {
    ctx2d.fillStyle = palette.text;
    ctx2d.beginPath();
    ctx2d.arc(cx, 128, 29, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.lineWidth = 5;
    ctx2d.strokeStyle = palette.ink;
    ctx2d.stroke();
    drawSymbol(ctx2d, SLOT_SYMBOLS[slot] || 'circle', cx, 128, 38, palette.ink);
  }
  // Sparse speckles for surface breakup.
  ctx2d.globalAlpha = 0.14;
  ctx2d.fillStyle = shade(colorHex, 0.4);
  for (let index = 0; index < 42; index += 1) {
    const x = (index * 137 + 41) % 512;
    const y = (index * 89 + 17) % 256;
    ctx2d.beginPath();
    ctx2d.arc(x, y, 2 + (index % 3), 0, Math.PI * 2);
    ctx2d.fill();
  }
  ctx2d.globalAlpha = 1;
  texture = new three.CanvasTexture(canvas);
  texture.wrapS = three.RepeatWrapping;
  texture.colorSpace = three.SRGBColorSpace;
  texture.anisotropy = 4;
  ballTextures.set(key, texture);
  return texture;
}

/**
 * Collect this record's materials for fading, cloning shared ones (the
 * shared toon cache and outline shaders) so fading one marble never
 * fades another. Outline shader clones gain a uOpacity uniform.
 * @param {object} record - The marble record.
 * @returns {void}
 */
function ensureFadeMaterials(record) {
  if (!record.fadeMaterials) record.fadeMaterials = new Map();
  const owned = new Set([record.ballMaterial, record.highlightMaterial]);
  record.holder.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    materials.forEach((mat, index) => {
      if (record.fadeMaterials.has(mat)) return;
      const isOwn = owned.has(mat) || obj.name === 'face' || obj.name === 'belly-symbol';
      let use = mat;
      let cloned = false;
      if (!isOwn) {
        use = mat.clone();
        cloned = true;
        if (use.isShaderMaterial && use.uniforms && use.uniforms.uColor) {
          use.fragmentShader = use.fragmentShader
            .replace('uniform vec3 uColor;', 'uniform vec3 uColor;\nuniform float uOpacity;')
            .replace('vec4(uColor, 1.0)', 'vec4(uColor, uOpacity)');
          use.uniforms.uOpacity = { value: 1 };
          use.transparent = true;
        } else {
          use.transparent = true;
          use.depthWrite = false;
        }
        use.needsUpdate = true;
        if (Array.isArray(obj.material)) obj.material[index] = use;
        else obj.material = use;
      }
      record.fadeMaterials.set(use, {
        base: mat.opacity === undefined ? 1 : mat.opacity,
        shader: Boolean(use.uniforms && use.uniforms.uOpacity),
        cloned,
      });
    });
  });
}

/**
 * Apply a fade factor (1 = solid, 0.35 = ghost) to a marble's materials.
 * @param {object} record - The marble record.
 * @param {number} fade - Opacity multiplier 0..1.
 * @returns {void}
 */
function applyFade(record, fade) {
  if (fade < 0.999) ensureFadeMaterials(record);
  if (!record.fadeMaterials) return;
  for (const [mat, entry] of record.fadeMaterials) {
    if (entry.shader) mat.uniforms.uOpacity.value = fade;
    else mat.opacity = entry.base * fade;
  }
}

/**
 * Create one marble record.
 * @param {object} three - The three.js namespace.
 * @param {object} info - Participant info {id, slot, team}.
 * @param {string} mode - Match mode.
 * @param {object} shared - Shared geometries {sphere, highlight}.
 * @param {object} actorGroup - Group for marble holders.
 * @param {object} shadowGroup - Group for ground shadows.
 * @returns {object} The marble record.
 */
export function createMarbleRecord(three, info, mode, shared, actorGroup, shadowGroup) {
  const holder = new three.Group();
  holder.name = `marble-${info.id}`;
  const slotIndex = Math.min(7, Math.max(0, Math.trunc(info.slot || 0)));
  const ballColor = colorFor(info, mode);
  const ball = toonMesh(shared.sphere, ballColor, { outline: 3 });
  const ballMaterial = ball.material.clone();
  ballMaterial.map = ballTextureFor(three, ballColor, slotIndex);
  ballMaterial.transparent = true;
  ballMaterial.opacity = 0.4;
  ballMaterial.depthWrite = false;
  ballMaterial.needsUpdate = true;
  ball.material = ballMaterial;
  ball.renderOrder = 10;
  holder.add(ball);

  const highlightMaterial = new three.MeshBasicMaterial({
    color: toThreeColor('text'),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const highlight = new three.Mesh(shared.highlight, highlightMaterial);
  highlight.name = 'marble-highlight';
  highlight.renderOrder = 11;
  highlight.scale.set(1.25, 0.65, 1);
  highlight.raycast = () => undefined;
  holder.add(highlight);


  // Passenger: the shared 3D avatar standing on the shell's inner floor.
  const avatar = createAvatar3d({ player: info, mode });
  const rider = new three.Group();
  rider.name = 'marble-passenger';
  rider.scale.setScalar(0.5);
  const riderBaseY = -RADIUS * 0.62;
  rider.position.y = riderBaseY;
  rider.add(avatar.object);
  holder.add(rider);
  actorGroup.add(holder);

  const shadow = blobShadow(RADIUS * 1.9);
  shadowGroup.add(shadow);

  return {
    info,
    holder,
    ball,
    rider,
    avatar,
    shadow,
    highlight,
    highlightMaterial,
    ballMaterial,
    riderBaseY,
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    hasPrev: false,
    riderYaw: 0,
    squash: 0,
    dizzyUntil: -1,
    hurtUntil: -1,
    groundY: null,
    disposed: false,
    fade: 1,
    fadeMaterials: null,
    axis: new three.Vector3(),
    quat: new three.Quaternion(),
    scratch: new three.Vector3(),
    scratchTarget: new three.Vector3(),
  };
}

/**
 * React to a gameplay event on one marble: squash, hurt or dizzy rider.
 * @param {object} record - The marble record.
 * @param {string} kind - Reaction kind: land, bounce, bump, spinner, bumper, boost, dash, fall.
 * @param {number} time - Current rig time in seconds.
 * @returns {void}
 */
export function reactMarble(record, kind, time) {
  if (!record || record.disposed) return;
  if (kind === 'land') record.squash = Math.max(record.squash, 0.7);
  else if (kind === 'bounce' || kind === 'bumper') record.squash = Math.max(record.squash, 0.55);
  else if (kind === 'bump') {
    record.squash = Math.max(record.squash, 0.8);
    record.hurtUntil = time + 0.35;
  } else if (kind === 'spinner') {
    record.squash = Math.max(record.squash, 0.9);
    record.hurtUntil = time + 0.4;
    record.dizzyUntil = time + 0.7;
  } else if (kind === 'boost' || kind === 'dash') {
    record.squash = Math.min(record.squash, -0.35);
  } else if (kind === 'fall') {
    record.dizzyUntil = time + 1;
  }
}

/**
 * Pose one marble from its view entry.
 * @param {object} record - The marble record.
 * @param {object} entry - View marble entry {x, y, z, vx, vy, vz, yawAngle, g, wait}.
 * @param {object} opts - {dt, time, world, cameraPos}.
 * @returns {void}
 */
export function updateMarbleRecord(record, entry, opts) {
  const { dt, time, course, cameraPos } = opts;
  const waiting = (entry.wait || 0) > 0;
  record.holder.visible = !waiting;
  record.shadow.visible = false;
  record.groundY = null;
  if (waiting) {
    record.hasPrev = false;
    record.fade = 1;
    applyFade(record, 1);
    return;
  }

  const x = entry.x || 0;
  const y = entry.y || 0;
  const z = entry.z || 0;
  record.holder.position.set(x, y, z);

  // Fade marbles sitting between the camera and the local marble so the
  // view stays open. Two tests, take the stronger: the old lateral-line
  // test, and a screen-space cone test (projected near the local marble
  // on screen) which also catches marbles below the camera-to-local line
  // that loom large in the foreground.
  let targetFade = 1;
  if (!opts.isLocal && opts.localPos && cameraPos) {
    const dx = opts.localPos.x - cameraPos.x;
    const dy = opts.localPos.y - cameraPos.y;
    const dz = opts.localPos.z - cameraPos.z;
    const distLocal = Math.hypot(dx, dy, dz);
    const distMarble = Math.hypot(x - cameraPos.x, y - cameraPos.y, z - cameraPos.z);
    if (distLocal > 0.5) {
      const ux = dx / distLocal;
      const uy = dy / distLocal;
      const uz = dz / distLocal;
      const along = clamp(
        ((x - cameraPos.x) * ux + (y - cameraPos.y) * uy + (z - cameraPos.z) * uz) / distLocal,
        0, 1,
      );
      const lateral = Math.hypot(
        x - (cameraPos.x + ux * along * distLocal),
        y - (cameraPos.y + uy * along * distLocal),
        z - (cameraPos.z + uz * along * distLocal),
      );
      if (lateral < 1.35 && distMarble < distLocal - 0.4 && distMarble < 5.5) {
        targetFade = 1 - clamp((5.5 - distMarble) / 3.5, 0, 1) * 0.65;
      }
      if (opts.camera && distMarble < distLocal - 0.3) {
        const localNdc = record.scratch.set(
          opts.localPos.x, opts.localPos.y, opts.localPos.z,
        ).project(opts.camera);
        const marbleNdc = record.scratchTarget.set(x, y, z).project(opts.camera);
        if (localNdc.z < 1 && marbleNdc.z < 1) {
          const localX = record.scratch.x;
          const localY = record.scratch.y;
          const screenFade = screenFadeFactor(
            { x: localX, y: localY },
            { x: record.scratchTarget.x, y: record.scratchTarget.y },
            distMarble,
            distLocal,
          );
          targetFade = Math.min(targetFade, screenFade);
        }
      }
    }
  }
  record.fade += (targetFade - record.fade) * Math.min(1, dt * 10);
  if (Math.abs(targetFade - record.fade) < 0.01) record.fade = targetFade;
  applyFade(record, record.fade);

  // Roll the ball by the horizontal travel since the last frame. Big
  // jumps (respawns) snap without rolling so the ball does not spin in place.
  if (record.hasPrev) {
    const dx = x - record.prevX;
    const dz = z - record.prevZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 1e-4 && dist < 3) {
      record.axis.set(dz / dist, 0, -dx / dist);
      record.quat.setFromAxisAngle(record.axis, dist / RADIUS);
      record.ball.quaternion.premultiply(record.quat);
    }
  }
  record.prevX = x;
  record.prevY = y;
  record.prevZ = z;
  record.hasPrev = true;

  // Rider faces travel direction (or the camera yaw at rest), easing round.
  const vx = entry.vx || 0;
  const vz = entry.vz || 0;
  const speed = Math.hypot(vx, vz);
  const targetYaw = speed > 0.8
    ? Math.atan2(vx, vz)
    : wrapAngle((entry.yawAngle || 0) + Math.PI);
  const turn = clamp(wrapAngle(targetYaw - record.riderYaw), -dt * 7, dt * 7);
  record.riderYaw = wrapAngle(record.riderYaw + turn);
  record.rider.rotation.y = record.riderYaw + Math.PI;
  const bob = Math.sin(time * 9 + (record.info.slot || 0)) * 0.02 * clamp(speed / 8, 0, 1);
  record.rider.position.y = record.riderBaseY + bob * 0.4;

  // Rider pose: squash decays quickly; expressions from recent events.
  record.squash *= Math.exp(-dt * 7);
  let expression = 'normal';
  if (time < record.dizzyUntil) expression = 'dizzy';
  else if (time < record.hurtUntil) expression = 'hurt';
  else if ((entry.dash || 0) > 0 || speed > 10) expression = 'determined';
  record.avatar.update({
    expression,
    squash: record.squash,
    time,
    look: { x: 0, y: 0 },
  });

  // Ground shadow on the surface below the marble.
  if (course) {
    const groundY = surfaceHeightAt(
      course, x, z, y + 0.4,
      typeof entry.mi === 'number' ? entry.mi : -1,
    );
    record.groundY = groundY;
    if (groundY !== null) {
      const above = (y - RADIUS) - groundY;
      if (above > -0.6 && above < 8) {
        const fade = clamp(1.05 - above * 0.09, 0.4, 1.05);
        record.shadow.visible = true;
        record.shadow.position.set(x, groundY + 0.045, z);
        record.shadow.scale.set(RADIUS * 1.9 * fade, RADIUS * 1.9 * fade, 1);
      }
    }
  }

  // Highlight patch on the camera-facing upper surface of the ball.
  if (cameraPos) {
    record.scratch.set(cameraPos.x - x, cameraPos.y - y, cameraPos.z - z);
    const camLen = record.scratch.length() || 1;
    record.scratch.multiplyScalar(1 / camLen);
    record.scratch.y += 0.55;
    const len = record.scratch.length() || 1;
    record.scratch.multiplyScalar((RADIUS * 0.97) / len);
    record.highlight.position.copy(record.scratch);
    record.scratchTarget.set(
      x + record.scratch.x * 2,
      y + record.scratch.y * 2,
      z + record.scratch.z * 2,
    );
    record.highlight.lookAt(record.scratchTarget);
  }
}

/**
 * Create the local player's you-marker: accent ground ring plus chevron.
 * @param {object} three - The three.js namespace.
 * @param {object} group - Parent group to add the marker to.
 * @returns {object} Marker {group, chevron, ringGeo, material, dispose()}.
 */
export function createYouMarker(three, group) {
  const holder = new three.Group();
  holder.name = 'you-marker';
  const material = new three.MeshBasicMaterial({
    color: toThreeColor('accent'),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: three.DoubleSide,
  });
  const ringGeo = new three.RingGeometry(0.66, 0.84, 36);
  const ring = new three.Mesh(ringGeo, material);
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 2;
  ring.raycast = () => undefined;
  holder.add(ring);
  const chevronGeo = new three.ConeGeometry(0.24, 0.44, 4);
  const chevron = new three.Mesh(chevronGeo, material);
  chevron.rotation.x = Math.PI;
  chevron.rotation.y = Math.PI / 4;
  chevron.name = 'you-chevron';
  chevron.raycast = () => undefined;
  holder.add(chevron);
  group.add(holder);
  return {
    group: holder,
    chevron,
    ring,
    dispose() {
      ringGeo.dispose();
      chevronGeo.dispose();
      material.dispose();
    },
  };
}

/**
 * Pose the you-marker under a marble at a ground height.
 * @param {object} marker - Marker from createYouMarker.
 * @param {object} entry - View marble entry.
 * @param {number} groundY - Ground height under the marble.
 * @param {number} time - Rig time in seconds.
 * @returns {void}
 */
export function updateYouMarker(marker, entry, groundY, time) {
  if (!entry || groundY === null || groundY === undefined || (entry.wait || 0) > 0) {
    marker.group.visible = false;
    return;
  }
  marker.group.visible = true;
  marker.group.position.set(entry.x || 0, groundY + 0.07, entry.z || 0);
  const above = (entry.y || 0) - groundY;
  marker.chevron.position.y = above + 1.35 + Math.sin(time * 3.2) * 0.09;
  marker.chevron.rotation.y = Math.PI / 4 + time * 0.8;
  const pulse = 1 + Math.sin(time * 3.2) * 0.05;
  marker.ring.scale.set(pulse, pulse, pulse);
}

/**
 * Remove a marble record's meshes and release its rider textures.
 * @param {object} record - The marble record.
 * @returns {void}
 */
export function disposeMarbleRecord(record) {
  if (!record || record.disposed) return;
  record.disposed = true;
  record.avatar.dispose();
  if (record.fadeMaterials) {
    for (const [mat, entry] of record.fadeMaterials) {
      if (entry.cloned) mat.dispose();
    }
  }
  record.ballMaterial.dispose();
  record.highlightMaterial.dispose();
  if (record.holder.parent) record.holder.parent.remove(record.holder);
  if (record.shadow.parent) record.shadow.parent.remove(record.shadow);
}
