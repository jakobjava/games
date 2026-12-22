// 3D props: one three.js builder per prop type, mirroring the 2D look
// (same colors, patterns and animation, with depth). Builders return
// {object, update(state, time, dt)} like the 3D avatar; createProps3d
// manages a whole map's builders by prop id.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import {
  buildBoost3d, buildBumper3d, buildConveyor3d, buildJumpPad3d,
  buildMirror3d, buildMovingBlock3d, buildSpinner3d,
} from './movement.js';
import { buildBarrel3d, buildCrate3d, buildGlass3d } from './objects.js';
import {
  buildCapture3d, buildGate3d, buildPedestal3d, buildPlate3d,
  buildSwitch3d, buildTeleporter3d,
} from './control.js';
import {
  buildIce3d, buildMud3d, buildPit3d, buildSpikes3d, buildWater3d,
} from './surfaces.js';
import { buildScenery3d } from './scenery.js';

export { buildScenery3d, sceneryGeometry, sceneryOutlineGeometry } from './scenery.js';
export {
  buildJumpPad3d, buildBoost3d, buildConveyor3d, buildBumper3d,
  buildSpinner3d, buildMovingBlock3d, buildMirror3d,
} from './movement.js';
export { buildCrate3d, buildGlass3d, buildBarrel3d } from './objects.js';
export {
  buildTeleporter3d, buildSwitch3d, buildPlate3d, buildGate3d,
  buildCapture3d, buildPedestal3d,
} from './control.js';
export { buildIce3d, buildMud3d, buildWater3d, buildSpikes3d, buildPit3d } from './surfaces.js';

const BUILDERS = {
  jumpPad: buildJumpPad3d,
  boost: buildBoost3d,
  conveyor: buildConveyor3d,
  bumper: buildBumper3d,
  mirror: buildMirror3d,
  spinner: buildSpinner3d,
  movingBlock: buildMovingBlock3d,
  crate: buildCrate3d,
  glass: buildGlass3d,
  barrel: buildBarrel3d,
  teleporter: buildTeleporter3d,
  switch: buildSwitch3d,
  plate: buildPlate3d,
  gate: buildGate3d,
  capture: buildCapture3d,
  pedestal: buildPedestal3d,
  ice: buildIce3d,
  mud: buildMud3d,
  water: buildWater3d,
  spikes: buildSpikes3d,
  pit: buildPit3d,
  scenery: buildScenery3d,
};

/**
 * The 3D builder registry: prop type to builder function. Mirrors the 2D
 * drawer registry in src/gfx/props (parity is tested).
 */
export const PROP_BUILDERS_3D = BUILDERS;

/**
 * Dispose the geometries and owned materials under an object. Shared toon
 * materials from the cache are kept for other props.
 * @param {THREE.Object3D} object - The object to dispose.
 * @returns {void}
 */
function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) {
      child.geometry.dispose();
    }
    const materials = Array.isArray(child.material) ? child.material : (child.material ? [child.material] : []);
    for (const material of materials) {
      if (material.userData && material.userData.propOwned) {
        if (material.map) {
          material.map.dispose();
        }
        material.dispose();
      }
    }
  });
}

/**
 * Build the 3D representation of one prop.
 * @param {object} prop - The prop (from createProps with dimension '3d').
 * @returns {{object: THREE.Group, update: Function, dispose: Function}}
 *   The kit: add object to the scene, call update(state, time, dt) every
 *   frame with the live prop state, and dispose() when the map goes away.
 *   Unknown types (not in PROP_BUILDERS_3D) return an empty group.
 */
export function createProp3d(prop) {
  const build = prop ? BUILDERS[prop.type] : null;
  if (!build) {
    const empty = new THREE.Group();
    empty.name = prop ? `prop-${prop.type}` : 'prop-empty';
    return {
      object: empty,
      update() {},
      dispose() {},
    };
  }
  const kit = build(prop);
  let disposed = false;
  return {
    object: kit.object,
    update(state, time, dt) {
      if (!disposed && kit.update) {
        kit.update(state || prop, time || 0, dt || 1 / 60);
      }
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      disposeObject(kit.object);
    },
  };
}

/**
 * Build the 3D representations of a whole prop set.
 * @param {Array<object>} props - Props from createProps (dimension '3d').
 * @returns {{object: THREE.Group, update: Function, dispose: Function}}
 *   Add object to the scene once; call update(props, time, dt) each frame
 *   with the live prop state; dispose() when the map goes away.
 */
export function createProps3d(props) {
  const group = new THREE.Group();
  group.name = 'props3d';
  const kits = new Map();
  for (const prop of Array.isArray(props) ? props : []) {
    const kit = createProp3d(prop);
    kits.set(prop.id, kit);
    group.add(kit.object);
  }
  let disposed = false;
  return {
    object: group,
    update(liveProps, time, dt) {
      if (disposed) {
        return;
      }
      for (const prop of Array.isArray(liveProps) ? liveProps : []) {
        const kit = kits.get(prop.id);
        if (kit) {
          kit.update(prop, time, dt);
        }
      }
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const kit of kits.values()) {
        kit.dispose();
      }
      kits.clear();
    },
  };
}
