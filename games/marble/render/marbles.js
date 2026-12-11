import { clamp, wrapAngle } from '../../../src/engine/math.js';
import { colorFor, palette, SLOT_SYMBOLS } from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { groundHeightAt } from '../../../src/engine/world3d.js';
import { blobShadow, toonMesh } from '../../../src/gfx3d/helpers.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';
import { createAvatar3d } from '../../../src/gfx3d/avatar3d.js';
import { makeCanvas } from '../../../src/gfx3d/avatar3dFace.js';
import { RADIUS } from '../movement.js';

// One marble rig per player: a glossy toon sphere that rolls with the
// interpolated position, a tiny shared-avatar rider standing on top (face
// and slot symbol stay readable because the rider does not tumble), a
// specular highlight patch, and a blob shadow projected on the surface
// below. The local player's accent ring and chevron live here too.
// A white slot-symbol disc rides on the camera-facing surface of each
// ball so players stay identifiable from the chase camera (riders face
// forward, away from the camera, so their own symbols rarely show).

const symbolTextures = new Map();

/**
 * Shared white-disc texture with one slot symbol, created lazily per slot.
 * @param {object} three - The three.js namespace.
 * @param {number} slot - Player slot 0..7.
 * @returns {object} The canvas texture.
 */
function symbolTextureFor(three, slot) {
  let texture = symbolTextures.get(slot);
  if (texture) return texture;
  const { canvas, ctx: ctx2d } = makeCanvas(128, 128);
  ctx2d.fillStyle = palette.text;
  ctx2d.beginPath();
  ctx2d.arc(64, 64, 60, 0, Math.PI * 2);
  ctx2d.fill();
  ctx2d.lineWidth = 7;
  ctx2d.strokeStyle = palette.ink;
  ctx2d.stroke();
  drawSymbol(ctx2d, SLOT_SYMBOLS[slot] || 'circle', 64, 64, 62, palette.ink);
  texture = new three.CanvasTexture(canvas);
  texture.colorSpace = three.SRGBColorSpace;
  symbolTextures.set(slot, texture);
  return texture;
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
  const ball = toonMesh(shared.sphere, colorFor(info, mode), { outline: 3 });
  holder.add(ball);

  const highlightMaterial = new three.MeshBasicMaterial({
    color: toThreeColor('text'),
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  const highlight = new three.Mesh(shared.highlight, highlightMaterial);
  highlight.name = 'marble-highlight';
  highlight.renderOrder = 4;
  highlight.raycast = () => undefined;
  holder.add(highlight);

  const slotIndex = Math.min(7, Math.max(0, Math.trunc(info.slot || 0)));
  const symbolMaterial = new three.MeshBasicMaterial({
    map: symbolTextureFor(three, slotIndex),
    transparent: true,
    depthWrite: false,
  });
  const symbol = new three.Mesh(shared.symbol, symbolMaterial);
  symbol.name = 'marble-symbol';
  symbol.renderOrder = 5;
  symbol.raycast = () => undefined;
  holder.add(symbol);

  // Tiny rider: the shared 3D avatar scaled down, feet on the ball top.
  const avatar = createAvatar3d({ player: info, mode });
  const rider = new three.Group();
  rider.name = 'marble-rider';
  rider.scale.setScalar(0.37);
  rider.position.y = RADIUS * 0.94;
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
    symbol,
    symbolMaterial,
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
  const { dt, time, world, cameraPos } = opts;
  const waiting = (entry.wait || 0) > 0;
  record.holder.visible = !waiting;
  record.shadow.visible = false;
  record.groundY = null;
  if (waiting) {
    record.hasPrev = false;
    return;
  }

  const x = entry.x || 0;
  const y = entry.y || 0;
  const z = entry.z || 0;
  record.holder.position.set(x, y, z);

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
  record.rider.rotation.y = record.riderYaw;
  const bob = Math.sin(time * 9 + (record.info.slot || 0)) * 0.02 * clamp(speed / 8, 0, 1);
  record.rider.position.y = RADIUS * 0.94 + bob;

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
  if (world) {
    const groundY = groundHeightAt(world, x, z, y + 0.4);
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

  // Slot-symbol disc on the camera-facing surface, and a highlight patch
  // on the camera-facing upper surface of the ball.
  if (cameraPos) {
    record.scratch.set(cameraPos.x - x, cameraPos.y - y, cameraPos.z - z);
    const camLen = record.scratch.length() || 1;
    record.scratch.multiplyScalar(1 / camLen);
    record.symbol.position.copy(record.scratch).multiplyScalar(RADIUS * 0.99);
    record.scratchTarget.set(
      x + record.scratch.x * 3,
      y + record.scratch.y * 3,
      z + record.scratch.z * 3,
    );
    record.symbol.lookAt(record.scratchTarget);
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
  record.highlightMaterial.dispose();
  record.symbolMaterial.dispose();
  if (record.holder.parent) record.holder.parent.remove(record.holder);
  if (record.shadow.parent) record.shadow.parent.remove(record.shadow);
}
