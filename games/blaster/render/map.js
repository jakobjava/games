import { palette, shade, tint, mix } from '../../../src/gfx/palette.js';
import { blobShadow, toonMesh, createSkyBackground } from '../../../src/gfx3d/helpers.js';
import { toThreeColor, toonMaterial } from '../../../src/gfx3d/toon.js';
import { createRng } from '../../../src/engine/rng.js';
import { buildMapBlocks } from './map-geometry.js';

// Per-map look: sky and fog plus one palette color per block category.
const THEMES = {
  rooftops: {
    skyTop: shade(palette.water, 0.45),
    skyBottom: mix(palette.ice, palette.surface2, 0.45),
    fogColor: mix(palette.water, palette.surface2, 0.5),
    fogNear: 44,
    fogFar: 115,
    floor: shade(palette.stone, 0.26),
    wall: palette.surface2,
    platform: shade(palette.sand, 0.14),
    cover: shade(palette.grass, 0.12),
    ramp: shade(palette.wood, 0.08),
    block: shade(palette.grass, 0.02),
    trim: palette.accent,
    pad: palette.accent,
    backdrop: palette.surface2,
    ground: palette.void,
  },
  'toy-factory': {
    skyTop: 'night',
    skyBottom: shade(palette.wood, 0.42),
    fogColor: mix(palette.night, palette.wood, 0.4),
    fogNear: 46,
    fogFar: 115,
    floor: shade(palette.wood, 0.24),
    wall: palette.surface,
    platform: shade(palette.sand, 0.2),
    cover: tint(palette.wood, 0.16),
    ramp: shade(palette.sand, 0.04),
    block: shade(palette.lava, 0.1),
    trim: palette.text,
    pad: palette.accent,
    backdrop: palette.night,
    ground: palette.void,
  },
  'frost-yard': {
    skyTop: shade(palette.water, 0.42),
    skyBottom: mix(palette.ice, palette.surface2, 0.38),
    fogColor: mix(palette.ice, palette.surface2, 0.4),
    fogNear: 42,
    fogFar: 108,
    floor: shade(palette.ice, 0.32),
    wall: shade(palette.stone, 0.3),
    platform: shade(palette.ice, 0.12),
    cover: shade(palette.water, 0.08),
    ramp: tint(palette.water, 0.22),
    block: shade(palette.ice, 0.06),
    trim: palette.text,
    pad: palette.accent,
    backdrop: shade(palette.stone, 0.34),
    ground: shade(palette.ice, 0.45),
  },
};

// Shared unit geometries for pads, packs and backdrop props.
let unitGeometries = null;

/**
 * Get the shared prop geometries, creating them on first use.
 * @param {object} three - The three.js namespace.
 * @returns {object} The shared geometries.
 */
function propGeometries(three) {
  if (!unitGeometries) {
    unitGeometries = {
      box: new three.BoxGeometry(1, 1, 1),
      cylinder: new three.CylinderGeometry(1, 1, 1, 24),
      cone: new three.ConeGeometry(1, 1, 20),
      torus: new three.TorusGeometry(1, 0.07, 10, 36),
    };
  }
  return unitGeometries;
}

/**
 * Release the shared prop geometries at teardown.
 * @returns {void}
 */
export function disposeMapGeometries() {
  if (!unitGeometries) {
    return;
  }
  for (const geometry of Object.values(unitGeometries)) {
    geometry.dispose();
  }
  unitGeometries = null;
}

/**
 * Add a scaled shared-geometry prop part to a group.
 * @param {object} three - The three.js namespace.
 * @param {object} group - The group to add to.
 * @param {string} kind - Geometry kind in propGeometries.
 * @param {string} color - Palette token or derived hex.
 * @param {number[]} size - Scale applied to the unit geometry.
 * @param {number[]} position - Centre position.
 * @param {number[]} [rotation] - Euler rotation.
 * @param {number|false} [outlineWidth] - Outline width or false.
 * @returns {object} The mesh.
 */
function addPropPart(three, group, kind, color, size, position, rotation, outlineWidth) {
  const mesh = toonMesh(propGeometries(three)[kind], color, {
    outline: outlineWidth === undefined ? 3 : outlineWidth,
  });
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(position[0], position[1], position[2]);
  if (rotation) {
    mesh.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
  }
  group.add(mesh);
  return mesh;
}

/**
 * Build one animated jump pad: a dark base, a pulsing top disc and three
 * chevron cones pointing along the launch direction.
 * @param {object} three - The three.js namespace.
 * @param {string} padColor - The theme pad color.
 * @param {number} x - Pad centre x.
 * @param {number} y - Pad base height (feet height).
 * @param {number} z - Pad centre z.
 * @param {number} yaw - Launch yaw.
 * @returns {{group: object, update: Function, dispose: Function}} The pad record.
 */
export function makeJumpPad(three, padColor, x, y, z, yaw) {
  const group = new three.Group();
  group.position.set(x, y, z);
  addPropPart(three, group, 'cylinder', 'surface2', [1.12, 0.16, 1.12], [0, 0.08, 0], null, 3);
  const top = addPropPart(three, group, 'cylinder', padColor, [0.92, 0.12, 0.92], [0, 0.2, 0], null, false);
  const ringMat = new three.MeshBasicMaterial({
    color: toThreeColor(padColor),
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const ring = new three.Mesh(propGeometries(three).torus, ringMat);
  ring.name = 'pad-ring';
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.24;
  ring.raycast = () => undefined;
  group.add(ring);
  const arrows = new three.Group();
  const forwardX = -Math.sin(yaw || 0);
  const forwardZ = -Math.cos(yaw || 0);
  arrows.rotation.y = Math.atan2(forwardX, forwardZ);
  for (let index = 0; index < 3; index += 1) {
    const cone = addPropPart(three, arrows, 'cone', 'ink', [0.26, 0.44, 0.12],
      [0, 0.3, -0.42 + index * 0.42], [Math.PI / 2, 0, 0], false);
    cone.scale.set(0.26, 0.44, 0.12);
  }
  group.add(arrows);
  const phase = (x * 1.7 + z * 2.3) % (Math.PI * 2);
  return {
    group,
    /**
     * Pulse the pad top, ring and arrows.
     * @param {number} time - Render time in seconds.
     * @returns {void}
     */
    update(time) {
      const pulse = Math.sin(time * 5 + phase);
      top.position.y = 0.2 + pulse * 0.03;
      ringMat.opacity = 0.5 + pulse * 0.25;
      const arrowScale = 1 + pulse * 0.07;
      arrows.scale.set(arrowScale, 1, arrowScale);
    },
    /**
     * Release this pad's owned ring material.
     * @returns {void}
     */
    dispose() {
      ringMat.dispose();
    },
  };
}

/**
 * Build one animated health pack: a base disc and a floating white kit with
 * a red cross on top and sides.
 * @param {object} three - The three.js namespace.
 * @param {number} x - Pack centre x.
 * @param {number} y - Pack base height.
 * @param {number} z - Pack centre z.
 * @returns {{group: object, update: Function, dispose: Function}} The pack record.
 */
function makeHealthPack(three, x, y, z) {
  const group = new three.Group();
  group.position.set(x, y, z);
  addPropPart(three, group, 'cylinder', 'surface2', [0.78, 0.12, 0.78], [0, 0.06, 0], null, 3);
  const shadow = blobShadow(0.85);
  shadow.position.y = 0.13;
  group.add(shadow);
  const kit = new three.Group();
  kit.position.y = 0.8;
  group.add(kit);
  addPropPart(three, kit, 'box', 'text', [0.86, 0.6, 0.86], [0, 0, 0], null, 4);
  const crossMat = new three.MeshBasicMaterial({
    color: toThreeColor('danger'),
    transparent: true,
    opacity: 0.95,
  });
  const geos = propGeometries(three);
  const crossParts = [
    [[0.62, 0.08, 0.24], [0, 0.32, 0]],
    [[0.24, 0.08, 0.62], [0, 0.32, 0]],
    [[0.5, 0.18, 0.05], [0, 0, 0.45]],
    [[0.18, 0.5, 0.05], [0, 0, 0.45]],
    [[0.5, 0.18, 0.05], [0, 0, -0.45]],
    [[0.18, 0.5, 0.05], [0, 0, -0.45]],
    [[0.05, 0.18, 0.5], [0.45, 0, 0]],
    [[0.05, 0.5, 0.18], [0.45, 0, 0]],
    [[0.05, 0.18, 0.5], [-0.45, 0, 0]],
    [[0.05, 0.5, 0.18], [-0.45, 0, 0]],
  ];
  for (const [size, position] of crossParts) {
    const mesh = new three.Mesh(geos.box, crossMat);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.raycast = () => undefined;
    kit.add(mesh);
  }
  const phase = (x * 2.1 + z * 1.3) % (Math.PI * 2);
  return {
    group,
    /**
     * Bob and spin the kit while active; sink and dim it while cooling down.
     * @param {number} time - Render time in seconds.
     * @param {number} dt - Frame time in seconds.
     * @param {boolean} active - Whether the pack can be picked up.
     * @returns {void}
     */
    update(time, dt, active) {
      if (active) {
        kit.position.y = 0.8 + Math.sin(time * 2.4 + phase) * 0.09;
        kit.rotation.y += dt * 1.1;
        kit.scale.setScalar(1);
        crossMat.opacity = 0.95;
      } else {
        kit.position.y = 0.42;
        kit.scale.setScalar(0.72);
        crossMat.opacity = 0.3;
      }
    },
    /**
     * Release this pack's owned cross material.
     * @returns {void}
     */
    dispose() {
      crossMat.dispose();
    },
  };
}

/**
 * Add distant backdrop blocks beyond the arena walls for skyline depth.
 * @param {object} three - The three.js namespace.
 * @param {object} group - The map group.
 * @param {object} theme - The map theme.
 * @param {string} mapId - The map id.
 * @param {Array} disposables - Collects owned resources (none shared here).
 * @returns {void}
 */
function addBackdrop(three, group, theme, mapId, disposables) {
  void disposables;
  const rng = createRng(`backdrop-${mapId}`);
  const geos = propGeometries(three);
  for (let index = 0; index < 14; index += 1) {
    const angle = (index / 14) * Math.PI * 2 + rng.range(-0.06, 0.06);
    const distance = rng.range(58, 80);
    const width = rng.range(6, 11);
    const height = rng.range(5, 11);
    const x = Math.sin(angle) * distance;
    const z = Math.cos(angle) * distance;
    const mesh = new three.Mesh(geos.box, toonMeshMaterialForBackdrop(theme));
    mesh.scale.set(width, height, width * rng.range(0.7, 1));
    mesh.position.set(x, height / 2 - 1.2, z);
    mesh.rotation.y = rng.range(0, Math.PI);
    mesh.name = 'backdrop-block';
    mesh.raycast = () => undefined;
    group.add(mesh);
    if (mapId === 'rooftops' && index % 4 === 0) {
      const tank = new three.Mesh(geos.cylinder, toonMeshMaterialForBackdrop(theme));
      tank.scale.set(1.6, 2.6, 1.6);
      tank.position.set(x, height + 0.2, z);
      tank.name = 'backdrop-tank';
      tank.raycast = () => undefined;
      group.add(tank);
    }
    if (mapId === 'frost-yard' && index % 2 === 0) {
      // A pine standing beside its slab, clear of the box itself.
      const tree = new three.Mesh(geos.cone, toonMaterial(shade(palette.grass, 0.45)));
      const sideAngle = angle + 0.16;
      tree.scale.set(2.2, 6, 2.2);
      tree.position.set(Math.sin(sideAngle) * distance, 2, Math.cos(sideAngle) * distance);
      tree.name = 'backdrop-pine';
      tree.raycast = () => undefined;
      group.add(tree);
    }
  }
}

const backdropMaterials = new Map();

/**
 * Get a shared dark toon material for backdrop silhouettes of one theme.
 * @param {object} theme - The map theme.
 * @returns {object} The material.
 */
function toonMeshMaterialForBackdrop(theme) {
  if (!backdropMaterials.has(theme.backdrop)) {
    backdropMaterials.set(theme.backdrop, toonMaterial(theme.backdrop));
  }
  return backdropMaterials.get(theme.backdrop);
}

/**
 * Build the full 3D map: merged block meshes per category, trim, floor lane
 * markings, a ground disc, backdrop silhouettes, jump pads and health
 * packs, and apply the theme sky and fog to the scene.
 * @param {object} r3d - The 3D renderer kit.
 * @param {object} map - The map definition.
 * @returns {{group: object, update: Function, dispose: Function}} The map record.
 */
export function buildMap(r3d, map) {
  const { three, scene } = r3d;
  const theme = THEMES[map.id] || THEMES.rooftops;
  const group = new three.Group();
  group.name = `blaster-map-${map.id}`;
  const disposables = [];
  group.add(buildMapBlocks(three, map, theme, disposables));

  // Centre medallion and the dark ground the arena island sits on.
  const medallion = toonMesh(propGeometries(three).cylinder, theme.trim, { outline: false });
  medallion.scale.set(3.4, 0.06, 3.4);
  medallion.position.y = 0.03;
  medallion.name = 'centre-medallion';
  group.add(medallion);
  const ground = toonMesh(propGeometries(three).cylinder, theme.ground, { outline: false });
  ground.scale.set(95, 0.2, 95);
  ground.position.y = -1.12;
  ground.name = 'outer-ground';
  group.add(ground);

  addBackdrop(three, group, theme, map.id, disposables);

  const pads = map.jumpPads.map((pad) => makeJumpPad(three, theme.pad, pad.x, pad.y, pad.z, pad.yaw || 0));
  for (const pad of pads) {
    group.add(pad.group);
  }
  const packs = map.healthPacks.map((pack) => makeHealthPack(three, pack.x, pack.y, pack.z));
  for (const pack of packs) {
    group.add(pack.group);
  }

  const skyTexture = createSkyBackground(theme.skyTop, theme.skyBottom);
  scene.background = skyTexture;
  disposables.push(skyTexture);
  scene.fog = new three.Fog(toThreeColor(theme.fogColor), theme.fogNear, theme.fogFar);

  return {
    group,
    /**
     * Animate pads and packs for one frame.
     * @param {number} time - Render time in seconds.
     * @param {number} dt - Frame time in seconds.
     * @param {number[]} packFlags - Active flags aligned with map health packs.
     * @returns {void}
     */
    update(time, dt, packFlags) {
      for (const pad of pads) {
        pad.update(time);
      }
      packs.forEach((pack, index) => {
        pack.update(time, dt, !packFlags || packFlags[index] !== 0);
      });
    },
    /**
     * Release owned geometries, cloned materials and the sky texture.
     * @returns {void}
     */
    dispose() {
      for (const pad of pads) {
        pad.dispose();
      }
      for (const pack of packs) {
        pack.dispose();
      }
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

/**
 * The theme pad color for a map id, for placed bounce pads.
 * @param {string} mapId - The map id.
 * @returns {string} The pad color.
 */
export function padColorForMap(mapId) {
  const theme = THEMES[mapId] || THEMES.rooftops;
  return theme.pad;
}
