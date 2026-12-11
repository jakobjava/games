// 3D breakable objects: crate (plank texture), glass panel (translucent
// sheet with a shine streak) and explosive barrel (striped drum, sparking
// fuse when lit). Hidden props disappear.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { palette, shade } from '../../gfx/palette.js';
import { toonMaterial } from '../toon.js';
import { toonMesh } from '../helpers.js';
import { addShadow, boxMesh, cylMesh, propGroup, syncGroup } from './helpers3d.js';
import { crateTexture, streakTexture } from './textures.js';
import { outline } from '../outlines.js';

let sharedCrateTexture = null;

/**
 * The crate texture, created once per page (null headless).
 * @returns {?THREE.CanvasTexture} The texture.
 */
function getCrateTexture() {
  if (sharedCrateTexture === null) {
    sharedCrateTexture = crateTexture();
  }
  return sharedCrateTexture;
}

/**
 * Build a crate.
 * @param {object} prop - The crate prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildCrate3d(prop) {
  const group = propGroup(prop);
  const texture = getCrateTexture();
  let mesh;
  if (texture) {
    const material = new THREE.MeshToonMaterial({ map: texture });
    material.userData.propOwned = true;
    mesh = new THREE.Mesh(new THREE.BoxGeometry(prop.w, prop.h, prop.d), material);
    outline(mesh, 5);
  } else {
    mesh = toonMesh(new THREE.BoxGeometry(prop.w, prop.h, prop.d), palette.wood, { outline: 5 });
  }
  mesh.position.y = prop.h / 2;
  group.add(mesh);
  addShadow(group, Math.max(prop.w, prop.d) * 0.62);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      group.visible = !state.hidden;
      const flash = state.flash || 0;
      group.scale.set(1 + flash * 0.07, 1 - flash * 0.13, 1 + flash * 0.07);
    },
  };
}

/**
 * Build a glass panel: translucent sheet in a pale frame.
 * @param {object} prop - The glass prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildGlass3d(prop) {
  const group = propGroup(prop);
  const panelH = prop.h || 1.5;
  const sheet = new THREE.Mesh(
    new THREE.BoxGeometry(prop.w, panelH, prop.d || 0.16),
    toonMaterial(palette.ice, { opacity: 0.45 }),
  );
  sheet.position.y = panelH / 2;
  outline(sheet, 3);
  group.add(sheet);
  const shineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(palette.text),
    transparent: true,
    opacity: 0.35,
  });
  shineMat.userData.propOwned = true;
  const shine = new THREE.Mesh(new THREE.PlaneGeometry(prop.w * 0.3, panelH * 0.85), shineMat);
  shine.position.set(-prop.w * 0.18, panelH / 2, (prop.d || 0.16) / 2 + 0.02);
  shine.rotation.z = 0.5;
  shine.raycast = () => undefined;
  group.add(shine);
  // Diagonal streaks on both faces, as in the 2D glass.
  const streaks = streakTexture();
  if (streaks) {
    for (const side of [-1, 1]) {
      const faceMat = new THREE.MeshBasicMaterial({
        map: streaks, transparent: true, opacity: 0.75,
      });
      faceMat.userData.propOwned = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(prop.w * 0.96, panelH * 0.92), faceMat);
      face.position.set(0, panelH / 2, side * ((prop.d || 0.16) / 2 + 0.015));
      if (side < 0) face.rotation.y = Math.PI;
      face.raycast = () => undefined;
      group.add(face);
    }
  }
  for (const fy of [0.06, panelH - 0.04]) {
    const rail = boxMesh(prop.w + 0.08, 0.12, (prop.d || 0.16) + 0.1, shade(palette.ice, 0.25), { y: fy });
    group.add(rail);
  }
  addShadow(group, prop.w * 0.4);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      group.visible = !state.hidden;
    },
  };
}

/**
 * Build an explosive barrel: danger drum with band stripes and a sparking
 * fuse while lit.
 * @param {object} prop - The barrel prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildBarrel3d(prop) {
  const group = propGroup(prop);
  const radius = prop.r || 0.55;
  const height = prop.h || 1.15;
  const body = cylMesh(radius, radius * 1.05, height, palette.props.danger, { y: height / 2, segments: 32 });
  group.add(body);
  for (const fy of [0.32, 0.68]) {
    const band = cylMesh(radius * 1.04, radius * 1.04, height * 0.14, shade(palette.props.danger, 0.32), {
      y: height * fy, outline: false, segments: 32,
    });
    group.add(band);
  }
  const lid = cylMesh(radius * 0.66, radius * 0.66, 0.08, shade(palette.props.danger, 0.16), {
    y: height + 0.03, segments: 32,
  });
  group.add(lid);
  // Fuse cord and spark at the lid edge.
  const fuse = cylMesh(0.035, 0.035, 0.34, palette.ink, { y: height + 0.16, outline: false, segments: 8 });
  fuse.position.x = radius * 0.4;
  fuse.rotation.z = -0.5;
  group.add(fuse);
  const sparkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.accent) });
  sparkMat.userData.propOwned = true;
  const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), sparkMat);
  spark.position.set(radius * 0.4 + 0.09, height + 0.3, 0);
  spark.visible = false;
  spark.raycast = () => undefined;
  group.add(spark);
  addShadow(group, radius * 1.3);
  const inner = new THREE.Group();
  inner.add(...group.children.slice());
  const root = new THREE.Group();
  root.add(inner);
  return {
    object: root,
    update(state, time) {
      syncGroup(root, state);
      root.visible = !state.hidden;
      const fusing = Boolean(state.fusing);
      spark.visible = fusing;
      if (fusing) {
        const pulse = 0.75 + Math.abs(Math.sin(time * 14)) * 0.5;
        spark.scale.set(pulse, pulse, pulse);
        spark.rotation.y = time * 9;
        sparkMat.color.set(
          Math.sin(time * 14) > 0 ? palette.accent : palette.text,
        );
        inner.rotation.z = Math.sin(time * 28) * 0.05;
        inner.position.x = Math.sin(time * 24) * 0.012;
      } else {
        inner.rotation.z = 0;
        inner.position.x = 0;
      }
      const flash = state.flash || 0;
      inner.scale.set(1 + flash * 0.06, 1 - flash * 0.1, 1 + flash * 0.06);
    },
  };
}
