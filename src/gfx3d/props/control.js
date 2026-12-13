// 3D control and travel props: teleporter ring with a turning swirl,
// switch lever, pressure plate, gate that sinks into the floor, capture
// ring and the pickup pedestal with a spinning item.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { palette, shade, tint } from '../../gfx/palette.js';
import { toonMaterial } from '../toon.js';
import { toonMesh } from '../helpers.js';
import { addShadow, boxMesh, cylMesh, discMesh, propGroup, syncGroup } from './helpers3d.js';
import { swirlTexture } from './textures.js';

const GOLD = palette.props.control;
const VIOLET = palette.props.travel;

/**
 * Build a teleporter: violet ring, turning swirl disc and a pulsing core ring.
 * @param {object} prop - The teleporter prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildTeleporter3d(prop) {
  const group = propGroup(prop);
  const radius = prop.r || 0.95;
  const ring = toonMesh(new THREE.TorusGeometry(radius, 0.14, 14, 48), VIOLET, { outline: 4 });
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.1;
  group.add(ring);
  const texture = swirlTexture();
  let discMat;
  if (texture) {
    texture.center.set(0.5, 0.5);
    discMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    discMat.userData.propOwned = true;
  } else {
    discMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(shade(VIOLET, 0.25)) });
    discMat.userData.propOwned = true;
  }
  discMat.transparent = true;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.95, 40), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.06;
  disc.raycast = () => undefined;
  group.add(disc);
  const core = toonMesh(new THREE.TorusGeometry(radius * 0.34, 0.05, 10, 32), tint(VIOLET, 0.5), { outline: false });
  core.rotation.x = Math.PI / 2;
  core.position.y = 0.09;
  group.add(core);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const stud = toonMesh(new THREE.SphereGeometry(0.09, 14, 10), palette.text, { outline: 3 });
    stud.position.set(Math.cos(angle) * radius, 0.12, Math.sin(angle) * radius);
    group.add(stud);
  }
  addShadow(group, radius * 1.2);
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      if (texture) {
        texture.rotation = time * 1.4;
      }
      const pulse = 1 + Math.sin(time * 2.6) * 0.08 + (state.flash || 0) * 0.18;
      core.scale.set(pulse, pulse, 1);
      ring.scale.setScalar(1 + (state.flash || 0) * 0.06);
      // Dim while the pad recharges, matching the 2D draw.
      const coolFrac = Math.max(0, Math.min(1, typeof state.coolFrac === 'number' ? state.coolFrac : 1));
      discMat.opacity = 0.3 + 0.7 * coolFrac;
      ring.material = toonMaterial(coolFrac < 1 ? shade(VIOLET, 0.38) : VIOLET);
    },
  };
}

/**
 * Build a switch: gold base with a lever that flips when on.
 * @param {object} prop - The switch prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildSwitch3d(prop) {
  const group = propGroup(prop);
  const radius = prop.r || 0.55;
  group.add(cylMesh(radius, radius * 1.08, 0.2, GOLD, { y: 0.1, segments: 32 }));
  group.add(cylMesh(radius * 0.72, radius * 0.72, 0.08, shade(GOLD, 0.15), { y: 0.22, outline: 3, segments: 32 }));
  const lever = new THREE.Group();
  lever.position.y = 0.24;
  const arm = boxMesh(radius * 1.25, 0.12, 0.2, palette.ink, { y: 0.05, outline: 3 });
  arm.position.x = radius * 0.25;
  lever.add(arm);
  const knob = toonMesh(new THREE.SphereGeometry(0.17, 20, 14), palette.text, { outline: 4 });
  knob.position.set(radius * 0.82, 0.16, 0);
  lever.add(knob);
  group.add(lever);
  addShadow(group, radius * 1.2);
  let leverAngle = prop.on ? -0.55 : 0.15;
  return {
    object: group,
    update(state, _time, dt = 1 / 60) {
      syncGroup(group, state);
      const target = state.on ? -0.55 : 0.15;
      leverAngle += (target - leverAngle) * Math.min(1, dt * 12);
      lever.rotation.z = leverAngle;
    },
  };
}

/**
 * Build a pressure plate: gold panel that sinks while pressed.
 * @param {object} prop - The plate prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildPlate3d(prop) {
  const group = propGroup(prop);
  const top = boxMesh(prop.w * 0.92, 0.07, prop.d * 0.92, shade(GOLD, 0.16), { outline: 3, y: (prop.h || 0.14) + 0.03 });
  const base = boxMesh(prop.w, prop.h || 0.14, prop.d, GOLD, { y: (prop.h || 0.14) / 2 });
  group.add(base);
  group.add(top);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      const sink = state.active ? -0.05 : 0;
      top.position.y = (state.h || 0.14) + 0.03 + sink;
      top.material = toonMaterial(state.active ? tint(GOLD, 0.22) : shade(GOLD, 0.16));
    },
  };
}

/**
 * Build a gate: gold posts and top beam with a slatted panel that sinks
 * into the floor as it opens.
 * @param {object} prop - The gate prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildGate3d(prop) {
  const group = propGroup(prop);
  const panelH = prop.panelH || 1.7;
  for (const side of [-1, 1]) {
    const post = boxMesh(0.34, panelH + 0.25, 0.44, GOLD, { y: (panelH + 0.25) / 2 });
    post.position.x = side * prop.w / 2;
    group.add(post);
    const cap = boxMesh(0.46, 0.16, 0.56, shade(GOLD, 0.2), { y: panelH + 0.3 });
    cap.position.x = side * prop.w / 2;
    group.add(cap);
  }
  const beam = boxMesh(prop.w + 0.5, 0.24, 0.4, GOLD, { y: panelH + 0.16 });
  group.add(beam);
  const panel = new THREE.Group();
  const slatCount = Math.max(3, Math.round(prop.w / 0.45));
  for (let i = 0; i < slatCount; i++) {
    const slatW = prop.w / slatCount;
    const slat = boxMesh(slatW - 0.09, panelH - 0.15, 0.16, shade(GOLD, 0.18), { y: panelH / 2, outline: 3 });
    slat.position.x = -prop.w / 2 + slatW * (i + 0.5);
    panel.add(slat);
  }
  const rail = boxMesh(prop.w - 0.05, 0.18, 0.22, GOLD, { y: 0.12, outline: 3 });
  panel.add(rail);
  group.add(panel);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      const open01 = Math.min(1, Math.max(0, state.open01 || 0));
      panel.position.y = -open01 * (panelH - 0.1);
    },
  };
}

/**
 * Build a capture zone: gold ring with orbiting dashes and a fill disc
 * that brightens for the holder.
 * @param {object} prop - The capture prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildCapture3d(prop) {
  const group = propGroup(prop);
  const radius = prop.r || 2.2;
  const discMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(GOLD),
    transparent: true,
    opacity: 0.14,
  });
  discMat.userData.propOwned = true;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.04;
  disc.raycast = () => undefined;
  group.add(disc);
  const ring = toonMesh(new THREE.TorusGeometry(radius, 0.07, 10, 64), GOLD, { outline: false });
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.07;
  group.add(ring);
  const orbit = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const dash = boxMesh(0.72, 0.12, 0.24, tint(GOLD, 0.3), { y: 0.1, outline: false });
    const angle = (i * Math.PI) / 4;
    dash.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    dash.rotation.y = -angle;
    orbit.add(dash);
  }
  group.add(orbit);
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      orbit.rotation.y = time * 0.5;
      const held = Boolean(state.holder);
      const contested = !held && Array.isArray(state.inside) && state.inside.length > 1;
      discMat.opacity = held ? 0.34 : contested ? 0.2 : 0.13;
      ring.material = toonMaterial(held ? GOLD : shade(GOLD, 0.2));
    },
  };
}

/**
 * Build one pedestal item mesh (health, shield, ammo, speed, or a reward gem).
 * @param {string} item - The item name.
 * @returns {THREE.Group} The item group.
 */
function buildItem3d(item) {
  const group = new THREE.Group();
  if (item === 'health') {
    const ball = toonMesh(new THREE.SphereGeometry(0.3, 24, 18), palette.text, { outline: 4 });
    group.add(ball);
    const plusMat = palette.props.reward;
    const barV = boxMesh(0.14, 0.42, 0.1, plusMat, { y: 0, outline: 3 });
    barV.position.z = 0.26;
    const barH = boxMesh(0.42, 0.14, 0.1, plusMat, { y: 0, outline: 3 });
    barH.position.z = 0.26;
    group.add(barV, barH);
  } else if (item === 'shield') {
    const shield = toonMesh(new THREE.SphereGeometry(0.36, 24, 18), palette.props.bounce, { outline: 4 });
    shield.scale.set(1, 1.15, 0.45);
    group.add(shield);
  } else if (item === 'ammo') {
    const shell = cylMesh(0.13, 0.13, 0.5, palette.accent, { y: 0, outline: 4, segments: 16 });
    shell.rotation.z = Math.PI / 2.4;
    group.add(shell);
    const tip = toonMesh(new THREE.ConeGeometry(0.13, 0.26, 16), shade(palette.accent, 0.25), { outline: 3 });
    tip.rotation.z = -Math.PI / 2.4;
    tip.position.set(0.3, 0.13, 0);
    group.add(tip);
  } else if (item === 'speed') {
    const cone = toonMesh(new THREE.ConeGeometry(0.26, 0.62, 20), palette.props.movement, { outline: 4 });
    cone.rotation.z = -Math.PI / 2;
    group.add(cone);
  } else {
    const gem = toonMesh(new THREE.OctahedronGeometry(0.34), palette.props.reward, { outline: 4 });
    gem.scale.set(1, 1.3, 1);
    group.add(gem);
  }
  return group;
}

/**
 * Build a pickup pedestal: stone column, reward ring and a spinning item.
 * @param {object} prop - The pedestal prop.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildPedestal3d(prop) {
  const group = propGroup(prop);
  const radius = prop.r || 0.55;
  group.add(cylMesh(radius * 0.72, radius, 0.85, palette.stone, { y: 0.42, segments: 28 }));
  const rim = toonMesh(new THREE.TorusGeometry(radius * 0.8, 0.07, 10, 36), palette.props.reward, { outline: 3 });
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.88;
  group.add(rim);
  const itemGroup = buildItem3d(prop.item || 'health');
  itemGroup.scale.setScalar(1.35);
  itemGroup.position.y = 1.42;
  group.add(itemGroup);
  const halo = discMesh(radius * 2.1, palette.props.reward, { opacity: 0.16, y: 0.035 });
  group.add(halo);
  addShadow(group, radius * 1.25);
  return {
    object: group,
    update(state, time) {
      syncGroup(group, state);
      const ready = Boolean(state.ready);
      itemGroup.visible = ready;
      halo.visible = ready;
      if (ready) {
        itemGroup.rotation.y = time * 1.8;
        itemGroup.position.y = 1.42 + Math.sin(time * 2.2) * 0.1;
      }
    },
  };
}
