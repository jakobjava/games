// 3D movement props: jump pad, boost strip, conveyor, bumper, spinner and
// moving block. Local +x is the prop angle; sizes are meters from the prop.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { palette, shade, tint } from '../../gfx/palette.js';
import { toonMesh } from '../helpers.js';
import { addShadow, boxMesh, cylMesh, propGroup, syncGroup, topPlane } from './helpers3d.js';
import { arrowTexture, beltTexture, chevronTexture, streakTexture } from './textures.js';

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
    update(state, time) {
      syncGroup(group, state);
      const flash = state.flash || 0;
      const pulse = 1 + Math.sin(time * 3) * 0.035;
      group.scale.set(
        pulse * (1 + flash * 0.07),
        pulse * (1 - flash * 0.25),
        pulse * (1 + flash * 0.07),
      );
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
  const top = topPlane(prop.w * 0.97, prop.d * 0.9, texture, Math.max(1, prop.w / 1.15), 1, { y: 0.13 });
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
  const belt = topPlane(prop.w * 0.94, prop.d * 0.78, texture, Math.max(1, prop.w / 0.9), 1, { y: 0.21 });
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
        texture.offset.x = -(((time * (state.speed || 3.4)) / 0.9) % 1);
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
  // Rivets slowly orbiting the band, as in the 2D bumper.
  const rivets = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const rivet = toonMesh(new THREE.SphereGeometry(radius * 0.11, 12, 10), palette.text, { outline: false });
    const angle = (i * Math.PI) / 2;
    rivet.position.set(Math.cos(angle) * radius * 0.98, 0, Math.sin(angle) * radius * 0.98);
    rivets.add(rivet);
  }
  rivets.position.y = ball.position.y;
  group.add(rivets);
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
      rivets.position.y = ball.position.y;
      rivets.rotation.y = time * 0.7 + (state.angle || 0);
      rivets.scale.set(1 + flash * 0.16, 1, 1 + flash * 0.16);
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
  // Direction arc over the hub, turning with the bar as in 2D.
  const arc = toonMesh(new THREE.TorusGeometry(0.58, 0.05, 8, 24, 2.1), palette.text, { outline: false });
  arc.rotation.x = Math.PI / 2;
  arc.rotation.z = 0.4;
  arc.position.y = 0.24;
  bar.add(arc);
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
  // Dashed path on the floor (as in 2D) plus a chevron on top pointing
  // along the travel direction. The path subgroup is re-anchored at the
  // path start every frame, in the block group's local frame.
  const pathGroup = new THREE.Group();
  const pathDx = (prop.tx ?? prop.x) - (prop.sx ?? prop.x);
  const pathDz = (prop.tz ?? prop.z ?? 0) - (prop.sz ?? prop.z ?? 0);
  const pathLen = Math.hypot(pathDx, pathDz);
  const baseAngle = prop.angle || 0;
  const localDx = pathDx * Math.cos(baseAngle) + pathDz * Math.sin(baseAngle);
  const localDz = -pathDx * Math.sin(baseAngle) + pathDz * Math.cos(baseAngle);
  if (pathLen > 0.6) {
    const dashCount = Math.max(2, Math.floor(pathLen / 0.9));
    for (let i = 0; i <= dashCount; i++) {
      const frac = i / dashCount;
      const dash = boxMesh(0.5, 0.04, 0.18, palette.textMuted, { outline: false, y: 0.02 });
      dash.position.set(localDx * frac, 0, localDz * frac);
      dash.rotation.y = -Math.atan2(localDz, localDx);
      pathGroup.add(dash);
    }
    const chevron = new THREE.Group();
    for (const side of [-1, 1]) {
      const arm = boxMesh(0.55, 0.06, 0.16, palette.ink, { outline: false, y: 0 });
      arm.position.set(0.16, 0, side * 0.18);
      arm.rotation.y = side * 0.7;
      chevron.add(arm);
    }
    chevron.position.y = prop.h + 0.13;
    chevron.rotation.y = baseAngle - Math.atan2(pathDz, pathDx);
    group.add(chevron);
  }
  group.add(pathGroup);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      const angle = state.angle || 0;
      const dx = (state.sx ?? state.x) - state.x;
      const dz = (state.sz ?? state.z ?? 0) - (state.z || 0);
      pathGroup.position.set(
        dx * Math.cos(angle) + dz * Math.sin(angle),
        (state.sy ?? state.y) - state.y + 0.04,
        -dx * Math.sin(angle) + dz * Math.cos(angle),
      );
    },
  };
}

/**
 * Build a mirror wall: polished blue-steel panel with shine streaks, end
 * posts and a travelling glint — the 2D mirror given depth. The sim
 * reflects projectiles and balls perfectly in the XZ plane.
 * @param {object} prop - The mirror prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildMirror3d(prop) {
  const group = propGroup(prop);
  const panelH = prop.panelH || 1.6;
  const thickness = Math.max(0.12, prop.h || 0.18);
  const panel = boxMesh(prop.w, panelH, thickness, tint(palette.props.bounce, 0.5), { y: panelH / 2 });
  group.add(panel);
  const texture = streakTexture();
  const glints = [];
  for (const side of [-1, 1]) {
    let faceMat;
    if (texture) {
      faceMat = new THREE.MeshBasicMaterial({
        map: texture, transparent: true, opacity: 0.85, side: THREE.FrontSide,
      });
      faceMat.userData.propOwned = true;
    } else {
      faceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(tint(palette.props.bounce, 0.6)) });
      faceMat.userData.propOwned = true;
    }
    const face = new THREE.Mesh(new THREE.PlaneGeometry(prop.w * 0.97, panelH * 0.92), faceMat);
    face.position.set(0, panelH / 2, side * (thickness / 2 + 0.02));
    if (side < 0) face.rotation.y = Math.PI;
    face.raycast = () => undefined;
    group.add(face);
    const glintMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.text), transparent: true, opacity: 0.4, side: THREE.DoubleSide,
    });
    glintMat.userData.propOwned = true;
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.34, panelH * 0.8), glintMat);
    glint.position.set(0, panelH / 2, side * (thickness / 2 + 0.045));
    glint.rotation.z = 0.5;
    glint.raycast = () => undefined;
    group.add(glint);
    glints.push(glint);
  }
  for (const side of [-1, 1]) {
    const post = cylMesh(0.14, 0.16, panelH + 0.3, palette.props.bounce, { y: (panelH + 0.3) / 2 });
    post.position.x = side * prop.w / 2;
    group.add(post);
    const knob = toonMesh(new THREE.SphereGeometry(0.1, 14, 10), palette.text, { outline: 3 });
    knob.position.set(side * prop.w / 2, panelH + 0.32, 0);
    group.add(knob);
  }
  addShadow(group, prop.w * 0.42);
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      const gx = Math.sin(time * 0.9) * Math.max(0.3, prop.w / 2 - 0.35);
      for (const glint of glints) {
        glint.position.x = gx;
      }
      const flash = state.flash || 0;
      panel.scale.set(1, 1 - flash * 0.06, 1 + flash * 0.2);
    },
  };
}
