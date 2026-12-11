// Shared helpers for the 3D prop builders: groups placed from prop state,
// simple toon meshes, and flat canvas-textured tops. A prop group sits at
// (x, y, z) — y is its base height — and local +x is the prop angle.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { toonMaterial } from '../toon.js';
import { toonMesh, blobShadow } from '../helpers.js';

/**
 * Create a group for a prop and place it from the prop state.
 * @param {object} prop - The prop.
 * @returns {THREE.Group} The placed group.
 */
export function propGroup(prop) {
  const group = new THREE.Group();
  group.name = `prop-${prop.type}`;
  syncGroup(group, prop);
  return group;
}

/**
 * Place a prop group from live prop state (position plus yaw from angle).
 * @param {THREE.Group} group - The group.
 * @param {object} prop - The prop.
 * @returns {void}
 */
export function syncGroup(group, prop) {
  group.position.set(prop.x || 0, prop.y || 0, prop.z || 0);
  group.rotation.y = -(prop.angle || 0);
}

/**
 * A toon box centered at the group origin, raised by y.
 * @param {number} w - Width (local x).
 * @param {number} h - Height (local y).
 * @param {number} d - Depth (local z).
 * @param {string} color - Palette token or derived hex.
 * @param {object} [opts] - {outline (default 4, false for none), y}.
 * @returns {THREE.Mesh} The box mesh.
 */
export function boxMesh(w, h, d, color, opts = {}) {
  const mesh = toonMesh(new THREE.BoxGeometry(w, h, d), color, {
    outline: opts.outline ?? 4,
  });
  mesh.position.y = opts.y ?? h / 2;
  return mesh;
}

/**
 * A toon cylinder raised by y.
 * @param {number} radiusTop - Top radius.
 * @param {number} radiusBottom - Bottom radius.
 * @param {number} h - Height.
 * @param {string} color - Palette token or derived hex.
 * @param {object} [opts] - {outline (default 4), y, segments}.
 * @returns {THREE.Mesh} The cylinder mesh.
 */
export function cylMesh(radiusTop, radiusBottom, h, color, opts = {}) {
  const mesh = toonMesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, h, opts.segments ?? 28),
    color,
    { outline: opts.outline ?? 4 },
  );
  mesh.position.y = opts.y ?? h / 2;
  return mesh;
}

/**
 * A flat toon disc lying on the ground (no outline, like a floor).
 * @param {number} radius - Disc radius.
 * @param {string} color - Palette token or derived hex.
 * @param {object} [opts] - {opacity, y}.
 * @returns {THREE.Mesh} The disc mesh.
 */
export function discMesh(radius, color, opts = {}) {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 40),
    toonMaterial(color, { opacity: opts.opacity ?? 1 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = opts.y ?? 0.03;
  mesh.raycast = () => undefined;
  return mesh;
}

/**
 * A flat textured plane on top of a prop (belts, chevrons, arrows).
 * @param {number} w - Plane width (local x).
 * @param {number} d - Plane depth (local z).
 * @param {?THREE.CanvasTexture} texture - The tile (repeat set here).
 * @param {number} repeatX - Texture repeats along x.
 * @param {number} repeatY - Texture repeats along z.
 * @param {object} [opts] - {y, opacity}.
 * @returns {THREE.Mesh} The plane mesh (basic material, unlit).
 */
export function topPlane(w, d, texture, repeatX, repeatY, opts = {}) {
  let material;
  if (texture) {
    texture.repeat.set(repeatX, repeatY);
    material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
    });
    material.userData.propOwned = true;
  } else {
    material = new THREE.MeshBasicMaterial({ color: 0x888888 });
    material.userData.propOwned = true;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = opts.y ?? 0.2;
  mesh.raycast = () => undefined;
  return mesh;
}

/**
 * Add a soft blob shadow to a prop group.
 * @param {THREE.Group} group - The prop group.
 * @param {number} radius - Shadow radius in meters.
 * @param {number} [y=0.02] - Height of the shadow disc.
 * @returns {void}
 */
export function addShadow(group, radius, y = 0.02) {
  // Blob shadows need a canvas texture; headless (Node tests) they are
  // skipped instead of failing the whole builder.
  if (typeof document === 'undefined') {
    return;
  }
  const shadow = blobShadow(radius);
  shadow.position.y = y;
  group.add(shadow);
}
