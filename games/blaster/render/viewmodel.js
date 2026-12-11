import { clamp, lerp } from '../../../src/engine/math.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';
import { LONGSHOT_CHARGE_TIME, WEAPONS } from '../weapons.js';
import { buildBlaster, disposeBlasterBuilt } from './blaster.js';

const RECOIL_BY_WEAPON = { zapper: 0.55, boomer: 1, longshot: 0.9, pop: 0.7 };
const BASE_POSITION = { x: 0.44, y: -0.47, z: -0.72 };
const ZOOM_POSITION = { x: 0.16, y: -0.34, z: -0.62 };

/**
 * Create the first-person viewmodel: the local player's blaster attached to
 * the camera, with bob, recoil, muzzle flash, charge glow, reload and swap
 * animation, sprint carry and a zoom pose.
 * @param {object} three - The three.js namespace.
 * @param {object} camera - The perspective camera to attach to.
 * @returns {object} The viewmodel kit.
 */
export function createViewmodel(three, camera) {
  const group = new three.Group();
  group.name = 'viewmodel';
  camera.add(group);
  const kick = new three.Group();
  kick.name = 'viewmodel-kick';
  group.add(kick);
  const mount = new three.Group();
  mount.name = 'viewmodel-mount';
  // The builder points along +Z; the camera looks down -Z. Yawing past the
  // half turn shows the gun's side profile from the shoulder instead of
  // staring straight at the stock butt.
  mount.rotation.y = Math.PI + 0.1;
  mount.rotation.z = 0;
  mount.scale.setScalar(0.52);
  kick.add(mount);

  const flashGroup = new three.Group();
  flashGroup.name = 'muzzle-flash';
  const flashPlaneGeometry = new three.PlaneGeometry(0.55, 0.55);
  const flashCoreMaterial = new three.MeshBasicMaterial({
    color: toThreeColor('text'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: three.DoubleSide,
  });
  const flashGlowMaterial = new three.MeshBasicMaterial({
    color: toThreeColor('accent'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: three.DoubleSide,
  });
  const planeA = new three.Mesh(flashPlaneGeometry, flashCoreMaterial);
  const planeB = new three.Mesh(flashPlaneGeometry, flashGlowMaterial);
  planeB.rotation.z = Math.PI / 4;
  planeB.scale.setScalar(1.35);
  planeA.raycast = () => undefined;
  planeB.raycast = () => undefined;
  flashGroup.add(planeA);
  flashGroup.add(planeB);
  const flashConeGeometry = new three.ConeGeometry(0.15, 0.5, 12);
  const flashCone = new three.Mesh(flashConeGeometry, flashGlowMaterial);
  flashCone.rotation.x = Math.PI / 2;
  flashCone.position.z = 0.22;
  flashCone.raycast = () => undefined;
  flashGroup.add(flashCone);
  flashGroup.visible = false;

  const light = new three.PointLight(toThreeColor('accent'), 0, 6, 1.6);
  light.name = 'muzzle-light';
  flashGroup.add(light);

  const state = {
    built: null,
    weaponId: '',
    colorHex: '',
    recoil: 0,
    flash: 0,
    swapTimer: 0,
    sprintPose: 0,
    zoomFrac: 0,
    bobPhase: 0,
    landTimer: 0,
    wasGrounded: true,
  };

  /**
   * Rebuild the held blaster when the weapon or owner color changed.
   * @param {string} weaponId - The current weapon id.
   * @param {string} colorHex - The local player's color.
   * @returns {void}
   */
  function setWeapon(weaponId, colorHex) {
    const nextWeapon = weaponId || 'zapper';
    if (state.built && state.weaponId === nextWeapon && state.colorHex === colorHex) {
      return;
    }
    if (state.built) {
      if (flashGroup.parent) {
        flashGroup.parent.remove(flashGroup);
      }
      mount.remove(state.built.group);
      disposeBlasterBuilt(state.built);
    }
    state.weaponId = nextWeapon;
    state.colorHex = colorHex;
    state.built = buildBlaster(three, nextWeapon, colorHex);
    // Push the gun forward so its stock stays in front of the near plane.
    state.built.group.position.set(0, 0, 0.38);
    mount.add(state.built.group);
    state.built.muzzle.add(flashGroup);
    light.color = toThreeColor(colorHex);
  }

  /**
   * Fire the recoil kick and muzzle flash for one shot.
   * @param {string} weaponId - The weapon that fired.
   * @returns {void}
   */
  function trigger(weaponId) {
    state.recoil = Math.max(state.recoil, RECOIL_BY_WEAPON[weaponId] || 0.6);
    state.flash = 1;
  }

  /**
   * Play the swap dip animation.
   * @returns {void}
   */
  function triggerSwap() {
    state.swapTimer = 0.35;
  }

  /**
   * Write the world position of the current muzzle into out.
   * @param {object} out - THREE.Vector3 to fill.
   * @returns {boolean} True when a blaster is built.
   */
  function getMuzzleWorld(out) {
    if (!state.built) {
      return false;
    }
    state.built.muzzle.getWorldPosition(out);
    return true;
  }

  /**
   * Pose the viewmodel for one frame from the local player's view entry.
   * @param {?object} entry - The local view entry, or null when hidden.
   * @param {number} dt - Frame time in seconds.
   * @param {string} colorHex - The local player's color.
   * @returns {void}
   */
  function update(entry, dt, colorHex) {
    group.visible = Boolean(entry && entry.alive);
    if (!entry || !entry.alive) {
      state.zoomFrac = 0;
      state.sprintPose = 0;
      return;
    }
    setWeapon(entry.weapon, colorHex);
    const step = clamp(dt, 0, 0.05);

    const speed = Math.hypot(entry.vx || 0, entry.vz || 0);
    const grounded = Boolean(entry.grounded);
    if (grounded && !state.wasGrounded) {
      state.landTimer = 0.18;
    }
    state.wasGrounded = grounded;
    state.landTimer = Math.max(0, state.landTimer - step);
    if (grounded && speed > 0.4) {
      state.bobPhase += step * speed * 1.35;
    }
    const zoomTarget = entry.zoom && entry.weapon === 'longshot' ? 1 : 0;
    state.zoomFrac += (zoomTarget - state.zoomFrac) * Math.min(1, step * 10);
    const sprintTarget = entry.sprint ? 1 : 0;
    state.sprintPose += (sprintTarget - state.sprintPose) * Math.min(1, step * 8);
    state.recoil = Math.max(0, state.recoil - step * (entry.weapon === 'boomer' ? 3.0 : 5.0));
    state.flash = Math.max(0, state.flash - step * 13);
    state.swapTimer = Math.max(0, state.swapTimer - step);

    const bobAmp = clamp(speed / 9, 0, 1.15) * (1 - state.zoomFrac * 0.75);
    const bobX = grounded ? Math.sin(state.bobPhase) * 0.018 * bobAmp : 0;
    let bobY = grounded ? -Math.abs(Math.cos(state.bobPhase)) * 0.016 * bobAmp : 0;
    if (state.landTimer > 0) {
      bobY -= (state.landTimer / 0.18) * 0.07;
    }

    const sprint = state.sprintPose;
    group.position.set(
      lerp(BASE_POSITION.x, ZOOM_POSITION.x, state.zoomFrac) + bobX + sprint * 0.1,
      lerp(BASE_POSITION.y, ZOOM_POSITION.y, state.zoomFrac) + bobY - sprint * 0.17,
      lerp(BASE_POSITION.z, ZOOM_POSITION.z, state.zoomFrac) + state.recoil * 0.13,
    );
    group.rotation.z = (grounded ? Math.sin(state.bobPhase) * 0.012 * bobAmp : 0) - sprint * 0.1;

    let kickX = state.recoil * 0.16;
    let kickY = -sprint * 0.12;
    // Sprinting carries the blaster low and angled across the body.
    let kickRotY = sprint * 0.65;
    let kickRotX = kickX + sprint * 0.35;

    if ((entry.reload || 0) > 0 && WEAPONS[entry.weapon]) {
      const reloadTime = WEAPONS[entry.weapon].reloadTime || 1;
      const frac = clamp(1 - entry.reload / reloadTime, 0, 1);
      const dip = Math.sin(frac * Math.PI);
      kickRotX -= dip * 0.5;
      kickRotY += dip * 0.18;
      kickY -= dip * 0.1;
    }
    if (state.swapTimer > 0) {
      const frac = 1 - state.swapTimer / 0.35;
      const dip = Math.sin(frac * Math.PI);
      kickRotX -= dip * 0.45;
      kickY -= dip * 0.26;
    }
    kick.position.set(0, kickY, 0);
    kick.rotation.set(kickRotX, kickRotY, 0);

    if (state.built && state.built.glowMat && entry.weapon === 'longshot') {
      const frac = clamp((entry.charge || 0) / LONGSHOT_CHARGE_TIME, 0, 1);
      state.built.glowMat.opacity = 0.3 + frac * 0.7;
    }

    flashGroup.visible = state.flash > 0.02;
    if (flashGroup.visible) {
      const grow = 0.55 + (1 - state.flash) * 0.7;
      flashGroup.scale.setScalar(grow);
      flashGroup.rotation.z += step * 16;
      flashCoreMaterial.opacity = state.flash * 0.95;
      flashGlowMaterial.opacity = state.flash * 0.8;
      light.intensity = state.flash * 3.5;
    } else {
      light.intensity = 0;
    }
  }

  /**
   * Remove the viewmodel from the camera and release owned resources.
   * @returns {void}
   */
  function dispose() {
    if (group.parent) {
      group.parent.remove(group);
    }
    if (state.built) {
      disposeBlasterBuilt(state.built);
      state.built = null;
    }
    flashPlaneGeometry.dispose();
    flashConeGeometry.dispose();
    flashCoreMaterial.dispose();
    flashGlowMaterial.dispose();
  }

  return { group, setWeapon, trigger, triggerSwap, getMuzzleWorld, update, dispose };
}
