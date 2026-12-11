import { palette, shade, tint, mix } from '../../../src/gfx/palette.js';
import { toonMesh, createSkyBackground } from '../../../src/gfx3d/helpers.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';
import { createProps3d, createProp3d } from '../../../src/gfx3d/props/index.js';
import { applyPropsView, createProps } from '../../../src/props/index.js';
import { createMapProps } from '../props-step.js';
import { buildMapBlocks } from './map-geometry.js';
import { addMapDecals } from './decals.js';
import { buildMapProps } from './props.js';
import { addBackdrop } from './backdrop.js';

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
    patterns: { floor: 'gravel', wall: 'panels', platform: 'tiles', cover: 'planks', ramp: 'planks', block: 'tiles' },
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
    crate: tint(palette.wood, 0.08),
    pipeMetal: shade(palette.stone, 0.22),
    trim: palette.text,
    pad: palette.accent,
    patterns: { floor: 'planks', wall: 'panels', platform: 'tiles', cover: 'planks', ramp: 'tiles', block: 'panels' },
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
    hedge: shade(palette.grass, 0.45),
    snow: tint(palette.ice, 0.35),
    iceWall: shade(palette.water, 0.18),
    trim: palette.text,
    pad: palette.accent,
    patterns: { floor: 'snow', wall: 'tiles', platform: 'snow', cover: 'tiles', ramp: 'snow', block: 'tiles' },
    backdrop: shade(palette.stone, 0.34),
    ground: shade(palette.ice, 0.45),
  },
  'pocket-yard': {
    skyTop: shade(palette.water, 0.35),
    skyBottom: mix(palette.grass, palette.surface2, 0.45),
    fogColor: mix(palette.water, palette.surface2, 0.5),
    fogNear: 40,
    fogFar: 105,
    floor: shade(palette.stone, 0.22),
    wall: palette.surface2,
    platform: shade(palette.sand, 0.12),
    cover: shade(palette.grass, 0.1),
    ramp: shade(palette.wood, 0.06),
    block: shade(palette.grass, 0.04),
    trim: palette.accent,
    pad: palette.accent,
    patterns: { floor: 'gravel', wall: 'panels', platform: 'tiles', cover: 'planks', ramp: 'planks', block: 'tiles' },
    backdrop: palette.surface2,
    ground: palette.void,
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
 * Build one thrown bounce pad record using the shared library jump pad
 * (its fixed look, whatever the map theme). The pad keeps the game's
 * yaw-based call signature.
 * @param {object} three - The three.js namespace.
 * @param {string} padColor - Unused: the library pad has one fixed look.
 * @param {number} x - Pad centre x.
 * @param {number} y - Pad base height (feet height).
 * @param {number} z - Pad centre z.
 * @param {number} yaw - Launch yaw.
 * @returns {{group: object, update: Function, dispose: Function}} The pad record.
 */
export function makeJumpPad(three, padColor, x, y, z, yaw) {
  void three;
  void padColor;
  const angle = Math.atan2(-Math.cos(yaw || 0), -Math.sin(yaw || 0));
  const props = createProps([{ type: 'jumpPad', x, y, z, angle }], { dimension: '3d' });
  const kit = createProp3d(props[0]);
  return {
    group: kit.object,
    /**
     * Pulse the library pad for one frame.
     * @param {number} time - Render time in seconds.
     * @returns {void}
     */
    update(time) {
      kit.update(props[0], time, 1 / 60);
    },
    /**
     * Release the library pad.
     * @returns {void}
     */
    dispose() {
      kit.dispose();
    },
  };
}

/**
 * Build the full 3D map: merged block meshes per category, theme props,
 * trim, floor lane markings, a ground disc, backdrop silhouettes and
 * the shared library props, and apply the theme sky and fog.
 * @param {object} r3d - The 3D renderer kit.
 * @param {object} map - The map definition.
 * @returns {{group: object, update: Function, dispose: Function, liveProps: Array}} The map record.
 */
export function buildMap(r3d, map) {
  const { three, scene } = r3d;
  const theme = THEMES[map.id] || THEMES.rooftops;
  const group = new three.Group();
  group.name = `blaster-map-${map.id}`;
  const disposables = [];
  group.add(buildMapBlocks(three, map, theme, disposables));
  group.add(buildMapProps(three, map, theme, disposables));
  group.add(addMapDecals(three, map, theme, disposables));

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

  // Interactive map props come from the shared library: static layout
  // from the map definition, live state from the snapshot rows.
  const baseProps = createMapProps(map);
  const propsKit = createProps3d(baseProps);
  group.add(propsKit.object);
  let liveProps = baseProps;

  const skyTexture = createSkyBackground(theme.skyTop, theme.skyBottom);
  scene.background = skyTexture;
  disposables.push(skyTexture);
  scene.fog = new three.Fog(toThreeColor(theme.fogColor), theme.fogNear, theme.fogFar);

  return {
    group,
    /**
     * Latest live props after applying snapshot rows (for event fx
     * positions by prop id).
     */
    get liveProps() {
      return liveProps;
    },
    /**
     * Animate library props for one frame from the snapshot rows.
     * @param {number} time - Render time in seconds.
     * @param {number} dt - Frame time in seconds.
     * @param {Array} propRows - Compact rows aligned with the propDefs.
     * @returns {void}
     */
    update(time, dt, propRows) {
      // Rows are absolute values (null = static, keep the base prop),
      // applied on top of the live props carried between frames.
      liveProps = applyPropsView(liveProps, propRows || []);
      propsKit.update(liveProps, time, dt);
    },
    /**
     * Release owned geometries, cloned materials and the sky texture.
     * @returns {void}
     */
    dispose() {
      propsKit.dispose();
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
