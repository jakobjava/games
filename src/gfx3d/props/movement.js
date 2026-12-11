// 3D movement props: jump pad, boost strip, conveyor, bumper, spinner and
// moving block. Local +x is the prop angle; sizes are meters from the prop.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { palette, shade, tint } from '../../gfx/palette.js';
import { toonMesh } from '../helpers.js';
import { addShadow, boxMesh, cylMesh, propGroup, syncGroup, topPlane } from './helpers3d.js';
import { arrowTexture, beltTexture, chevronTexture } from './textures.js';

const TEAL = palette.props.movement;

/**
 * Build a jump pad: teal platform with a bold arrow top.
 * @param {object} prop - The jump pad prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildJumpPad3d(prop) {
  const group = propGroup(prop);
  const base = boxMesh(prop.w, 0.18, prop.d, TEAL, { y: 0.09 });
  group.add(base);
  const lip = boxMesh(prop.w * 0.96, 0.07, prop.d * 0.9, shade(TEAL, 0.2), { outline: false, y: 0.2 });
  group.add(lip);
  const top = topPlane(
    prop.w * 0.9, prop.d * 0.86,
    arrowTexture(shade(TEAL, 0.16), palette.text),
    1, 1, { y: 0.245 },
  );
  group.add(top);
  addShadow(group, Math.max(prop.w, prop.d) * 0.55);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      const flash = state.flash || 0;
      group.scale.set(1 + flash * 0.07, 1 - flash * 0.25, 1 + flash * 0.07);
    },
  };
}

/**
 * Build a boost strip: teal strip with streaming chevrons on top.
 * @param {object} prop - The boost prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildBoost3d(prop) {
  const group = propGroup(prop);
  group.add(boxMesh(prop.w, 0.12, prop.d, shade(TEAL, 0.14), { y: 0.06 }));
  const texture = chevronTexture(shade(TEAL, 0.14), palette.text);
  const top = topPlane(prop.w * 0.97, prop.d * 0.9, texture, Math.max(1, prop.w / 1.5), 1, { y: 0.13 });
  group.add(top);
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      if (texture) {
        texture.offset.x = -((time * 0.55) % 1);
      }
    },
  };
}

/**
 * Build a conveyor: framed belt with rollers scrolling along it.
 * @param {object} prop - The conveyor prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildConveyor3d(prop) {
  const group = propGroup(prop);
  group.add(boxMesh(prop.w, 0.2, prop.d, shade(TEAL, 0.42), { y: 0.1 }));
  const texture = beltTexture(shade(TEAL, 0.48), shade(TEAL, 0.22));
  const belt = topPlane(prop.w * 0.94, prop.d * 0.78, texture, Math.max(1, prop.w / 1.1), 1, { y: 0.21 });
  group.add(belt);
  for (const side of [-1, 1]) {
    const rail = boxMesh(prop.w, 0.14, 0.16, tint(TEAL, 0.2), { y: 0.22 });
    rail.position.z = side * (prop.d / 2 - 0.08);
    group.add(rail);
  }
  addShadow(group, Math.max(prop.w, prop.d) * 0.55);
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      if (texture) {
        texture.offset.x = -(((time * (state.speed || 3.4)) / 1.1) % 1);
      }
    },
  };
}

/**
 * Build a bumper: blue ball on a short stem that squashes on hit.
 * @param {object} prop - The bumper prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildBumper3d(prop) {
  const group = propGroup(prop);
  const radius = prop.r || 0.8;
  const stem = cylMesh(0.16, 0.24, 0.35, palette.ink, { y: 0.17, outline: 3 });
  group.add(stem);
  const ball = toonMesh(new THREE.SphereGeometry(radius, 32, 24), palette.props.bounce, { outline: 5 });
  ball.position.y = radius * 0.92 + 0.28;
  group.add(ball);
  const band = toonMesh(new THREE.TorusGeometry(radius * 0.98, radius * 0.12, 12, 40), tint(palette.props.bounce, 0.3), { outline: 3 });
  band.rotation.x = Math.PI / 2;
  band.position.y = ball.position.y;
  group.add(band);
  addShadow(group, radius * 1.25);
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      const flash = state.flash || 0;
      const bob = Math.sin(time * 2) * 0.03;
      ball.scale.set(1 + flash * 0.16, 1 - flash * 0.18, 1 + flash * 0.16);
      ball.position.y = radius * 0.92 + 0.28 + bob - flash * radius * 0.12;
      band.scale.set(1 + flash * 0.16, 1 + flash * 0.16, 1);
      band.position.y = ball.position.y;
    },
  };
}

/**
 * Build a spinner: rotating bar with hazard tips around a gold hub.
 * @param {object} prop - The spinner prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildSpinner3d(prop) {
  const group = propGroup(prop);
  const bar = new THREE.Group();
  bar.position.y = 0.62;
  const beam = boxMesh(prop.w, 0.26, Math.max(0.3, prop.h || 0.45), TEAL, { y: 0 });
  bar.add(beam);
  for (const side of [-1, 1]) {
    const tip = boxMesh(prop.w * 0.14, 0.3, Math.max(0.34, prop.h || 0.45) + 0.04, palette.props.danger, { y: 0 });
    tip.position.x = side * (prop.w / 2 - prop.w * 0.07);
    bar.add(tip);
  }
  group.add(bar);
  const hub = cylMesh(0.3, 0.36, 0.85, palette.props.control, { y: 0.42 });
  group.add(hub);
  const cap = toonMesh(new THREE.SphereGeometry(0.2, 20, 14), palette.ink, { outline: 3 });
  cap.position.y = 0.92;
  group.add(cap);
  addShadow(group, prop.w * 0.36);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      // The group itself is unrotated here: only the bar turns.
      group.rotation.y = 0;
      bar.rotation.y = -(state.angle || 0);
      const flash = state.flash || 0;
      bar.scale.set(1, 1 - flash * 0.15, 1 + flash * 0.1);
    },
  };
}

/**
 * Build a moving block: stone platform following the prop state position.
 * @param {object} prop - The moving block prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildMovingBlock3d(prop) {
  const group = propGroup(prop);
  const base = boxMesh(prop.w, prop.h, prop.d, palette.stone, { y: prop.h / 2 });
  group.add(base);
  const top = boxMesh(prop.w * 0.86, 0.1, prop.d * 0.86, tint(palette.stone, 0.18), { outline: 3, y: prop.h + 0.05 });
  group.add(top);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bolt = cylMesh(0.09, 0.09, 0.08, palette.ink, { y: prop.h + 0.1, outline: false, segments: 12 });
      bolt.position.x = sx * (prop.w / 2 - 0.22);
      bolt.position.z = sz * (prop.d / 2 - 0.22);
      group.add(bolt);
    }
  }
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
    },
  };
}
