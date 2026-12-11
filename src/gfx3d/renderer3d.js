import * as THREE from '../../assets/vendor/three/three.module.js';
import { addLighting } from './lights.js';
import { addSkyAndFog } from './helpers.js';
import { setOutlineViewport } from './outlines.js';

/**
 * Create a WebGL renderer layered under the 2D canvas, sized like the 2D
 * renderer: full window, pixel ratio capped at 2. The returned scene
 * comes with the standard lighting preset and gradient sky unless the
 * caller opts out. Game render code should use the returned `three`
 * instead of importing three.js directly.
 * @param {HTMLCanvasElement} canvas - The WebGL canvas (id "game3d").
 * @param {object} [opts] - Optional fov, lighting and sky overrides;
 *   pass `{ lighting: false }` or `{ sky: false }` to skip a preset.
 * @returns {{three: object, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
 *   render: Function, resize: Function, destroy: Function}} The renderer kit.
 */
export function createRenderer3d(canvas, opts = {}) {
  const view = typeof window !== 'undefined' ? window : globalThis;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(opts.fov ?? 55, 1, 0.1, 300);
  camera.position.set(12, 9, 14);
  camera.lookAt(0, 1, 0);

  if (opts.lighting !== false) {
    addLighting(scene, opts.lighting ?? {});
  }
  if (opts.sky !== false) {
    addSkyAndFog(scene, opts.sky ?? {});
  }

  /**
   * Size the drawing buffer to the canvas CSS size, pixel ratio capped
   * at 2, and refresh the camera aspect and outline thickness basis.
   * @returns {void}
   */
  function resize() {
    let cssWidth = 0;
    let cssHeight = 0;
    if (typeof canvas.getBoundingClientRect === 'function') {
      const rect = canvas.getBoundingClientRect();
      cssWidth = rect.width || 0;
      cssHeight = rect.height || 0;
    }
    const clientWidth = cssWidth || canvas.clientWidth || view.innerWidth || canvas.width || 1920;
    const clientHeight = cssHeight || canvas.clientHeight || view.innerHeight || canvas.height || 1080;
    const pixelRatio = Math.min(view.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    const bufferSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    setOutlineViewport(bufferSize.x, bufferSize.y);
  }

  /**
   * Handle a window resize by resizing the drawing buffer.
   * @returns {void}
   */
  function handleResize() {
    resize();
  }

  if (typeof view.addEventListener === 'function') {
    view.addEventListener('resize', handleResize);
  }
  resize();

  /**
   * Draw the scene from the current camera.
   * @returns {void}
   */
  function render() {
    renderer.render(scene, camera);
  }

  /**
   * Remove the resize listener and dispose of the WebGL renderer.
   * @returns {void}
   */
  function destroy() {
    if (typeof view.removeEventListener === 'function') {
      view.removeEventListener('resize', handleResize);
    }
    renderer.dispose();
  }

  return { three: THREE, scene, camera, render, resize, destroy };
}
