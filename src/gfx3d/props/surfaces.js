// 3D surface props: ice, mud and water slabs (no outline, like floors),
// a spike strip, and the pit (dark disc with a stone rim).
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { palette, shade, tint } from '../../gfx/palette.js';
import { toonMesh } from '../helpers.js';
import { toonMaterial } from '../toon.js';
import { boxMesh, propGroup, syncGroup, topPlane } from './helpers3d.js';
import { iceTexture, rippleTexture } from './textures.js';

/**
 * Build a surface slab (ice, mud or water) with its family look.
 * @param {object} prop - The surface prop.
 * @param {'ice'|'mud'|'water'} kind - The surface kind.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
function buildSurface3d(prop, kind) {
  const group = propGroup(prop);
  const height = prop.h || 0.08;
  let color;
  let opacity = 1;
  if (kind === 'ice') {
    color = palette.ice;
    opacity = 0.85;
  } else if (kind === 'mud') {
    color = shade(palette.wood, 0.38);
  } else {
    color = palette.water;
    opacity = 0.82;
  }
  const slab = boxMesh(prop.w, height, prop.d, color, { outline: false, y: height / 2 });
  if (opacity < 1) {
    slab.material = slab.material.clone();
    slab.material.transparent = true;
    slab.material.opacity = opacity;
    slab.material.userData.propOwned = true;
  }
  group.add(slab);
  let ripples = null;
  if (kind === 'ice') {
    // Same streaks and sparkle as the 2D ice, as a top texture.
    const top = topPlane(prop.w * 0.98, prop.d * 0.98, iceTexture(), 1.5, 1.5, { y: height + 0.015 });
    group.add(top);
  }
  if (kind === 'water') {
    const texture = rippleTexture();
    ripples = topPlane(prop.w * 0.95, prop.d * 0.95, texture, 2, 2, { y: height + 0.02, opacity: 0.9 });
    ripples.userData.texture = texture;
    group.add(ripples);
  }
  if (kind === 'mud') {
    const blotchMaterial = toonMaterial(shade(palette.wood, 0.58));
    for (let i = 0; i < 6; i++) {
      const blotch = new THREE.Mesh(
        new THREE.CircleGeometry(0.3 + (i % 3) * 0.13, 20),
        blotchMaterial,
      );
      blotch.rotation.x = -Math.PI / 2;
      blotch.position.set(
        Math.sin(i * 2.4) * prop.w * 0.32,
        height + 0.015,
        Math.cos(i * 1.9) * prop.d * 0.3,
      );
      blotch.raycast = () => undefined;
      group.add(blotch);
    }
  }
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      if (ripples && ripples.userData.texture) {
        ripples.userData.texture.offset.set(((time * 0.03) % 1), ((time * 0.02) % 1));
      }
    },
  };
}

/**
 * Build an ice slab.
 * @param {object} prop - The ice prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildIce3d(prop) {
  return buildSurface3d(prop, 'ice');
}

/**
 * Build a mud slab.
 * @param {object} prop - The mud prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildMud3d(prop) {
  return buildSurface3d(prop, 'mud');
}

/**
 * Build a water slab.
 * @param {object} prop - The water prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildWater3d(prop) {
  return buildSurface3d(prop, 'water');
}

/**
 * Build a spike strip: dark base with a grid of metal cones.
 * @param {object} prop - The spikes prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildSpikes3d(prop) {
  const group = propGroup(prop);
  group.add(boxMesh(prop.w, 0.18, prop.d, shade(palette.props.danger, 0.5), { y: 0.09 }));
  const cols = Math.max(2, Math.floor(prop.w / 0.68));
  const rows = Math.max(1, Math.floor(prop.d / 0.68));
  const coneGeometry = new THREE.ConeGeometry(0.24, 0.62, 14);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const spike = toonMesh(coneGeometry, tint(palette.stone, 0.25), { outline: 3 });
      spike.position.set(
        -prop.w / 2 + ((col + 0.5) * prop.w) / cols,
        0.18 + 0.31,
        -prop.d / 2 + ((row + 0.5) * prop.d) / rows,
      );
      group.add(spike);
    }
  }
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
    },
  };
}

/**
 * Build a pit: dark hole disc with a stone rim and danger dashes.
 * @param {object} prop - The pit prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildPit3d(prop) {
  const group = propGroup(prop);
  const radius = prop.r || (Math.max(prop.w, prop.d) / 2) || 1.4;
  const hole = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.8, 0.3, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.void) }),
  );
  hole.material.userData.propOwned = true;
  hole.position.y = 0.02;
  group.add(hole);
  const rim = toonMesh(new THREE.TorusGeometry(radius, 0.1, 10, 48), shade(palette.stone, 0.2), { outline: 3 });
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.05;
  rim.scale.set(1, 1, 0.55);
  group.add(rim);
  // Warning ring on the rim, with hazard dashes seated on it (as in 2D).
  const ring = toonMesh(new THREE.TorusGeometry(radius + 0.2, 0.09, 10, 48), palette.props.danger, { outline: 3 });
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  ring.scale.set(1, 1, 0.5);
  group.add(ring);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const dash = boxMesh(0.58, 0.08, 0.2, shade(palette.props.danger, 0.35), { y: 0.09, outline: false });
    dash.position.set(Math.cos(angle) * (radius + 0.2), 0, Math.sin(angle) * (radius + 0.2));
    dash.rotation.y = -angle;
    group.add(dash);
  }
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
    },
  };
}
