import * as THREE from '../../assets/vendor/three/three.module.js';
import { palette, tint } from '../gfx/palette.js';
import { toThreeColor } from './toon.js';

/**
 * Add the standard lighting preset to a scene: one near-white key light
 * from the upper left plus a soft hemisphere fill, tuned so the lit toon
 * band reproduces the palette color exactly as in 2D (a saturated warm
 * key would starve the blue channel and dull every fill color). No
 * shadow maps are enabled anywhere; use blob shadows (see helpers.js)
 * to ground objects instead.
 * @param {THREE.Scene} scene - The scene to light.
 * @param {object} [opts] - Optional key/fill colors and intensities.
 * @returns {{key: THREE.DirectionalLight, fill: THREE.HemisphereLight}} The lights.
 */
export function addLighting(scene, opts = {}) {
  const keyColor = opts.keyColor ?? tint(palette.text, 0.55);
  const key = new THREE.DirectionalLight(
    toThreeColor(keyColor),
    opts.keyIntensity ?? 3.0,
  );
  key.position.set(-7, 15, 9);
  key.name = 'key-light';

  const fill = new THREE.HemisphereLight(
    toThreeColor(opts.skyColor ?? 'textMuted'),
    toThreeColor(opts.groundColor ?? 'surface2'),
    opts.fillIntensity ?? 0.9,
  );
  fill.name = 'fill-light';

  scene.add(key);
  scene.add(fill);
  return { key, fill };
}
