// Scenery showcase: every model of the props library's scenery family on
// one page. V (or ?view=2d) switches between 3D and 2D, the arrow keys turn
// the page of variants, ?turn=0 stops the turntable.
import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { palette } from '../src/gfx/palette.js';
import { createRenderer3d } from '../src/gfx3d/renderer3d.js';
import { createProps3d } from '../src/gfx3d/props/index.js';
import { drawSceneryModel, sceneryVariants } from '../src/gfx/props/index.js';
import { createProps, SCENERY, SCENERY_MODELS } from '../src/props/index.js';
import { clear2dFor3d } from '../src/scenes/match-3d.js';

const params = new URLSearchParams(window.location.search);
const COLUMNS = 12;
let view = params.get('view') === '2d' ? '2d' : '3d';
let variant = Number.parseInt(params.get('variant') || '0', 10) || 0;
const turning = params.get('turn') !== '0';

const r = createRenderer(document.getElementById('game'));
const r3d = createRenderer3d(document.getElementById('game3d'));
loadFonts();
// A long lens from far away, so the front row is not bigger than the back.
r3d.camera.fov = 14;
r3d.camera.far = 300;
r3d.camera.updateProjectionMatrix();
r3d.camera.position.set(0, 77, 103);
r3d.camera.lookAt(0, 0.6, 0);
r3d.scene.fog = null;

const CELL = 3.7;
const places = SCENERY_MODELS.map((model, index) => ({
  model,
  col: index % COLUMNS,
  row: Math.floor(index / COLUMNS),
}));
const rows = Math.max(...places.map((place) => place.row)) + 1;

/**
 * The display scale of a model: everything fits its cell.
 * @param {string} model - Scenery model name.
 * @returns {number} The scale factor.
 */
function fit(model) {
  const info = SCENERY[model];
  return Math.min(3.1 / info.h, 1.5 / info.r);
}

let kit = null;
let props = [];

/**
 * Rebuild the 3D shelf for the current variant.
 * @returns {void}
 */
function rebuild() {
  if (kit) {
    r3d.scene.remove(kit.object);
    kit.dispose();
  }
  props = createProps(places.map(({ model, col, row }) => ({
    type: 'scenery',
    model,
    variant: variant % sceneryVariants(model),
    x: (col - (COLUMNS - 1) / 2) * CELL,
    z: (row - (rows - 1) / 2) * CELL * 2.7,
  })), { dimension: '3d' });
  kit = createProps3d(props);
  kit.object.children.forEach((child, index) => child.scale.setScalar(fit(places[index].model)));
  r3d.scene.add(kit.object);
}
rebuild();

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyV') view = view === '2d' ? '3d' : '2d';
  if (event.code === 'ArrowRight') { variant += 1; rebuild(); }
  if (event.code === 'ArrowLeft') { variant = Math.max(0, variant - 1); rebuild(); }
});

/**
 * Draw one frame.
 * @param {number} now - Timestamp in ms.
 * @returns {void}
 */
function frame(now) {
  const time = now / 1000;
  r.begin();
  if (view === '3d') {
    clear2dFor3d(r);
    kit.object.visible = true;
    for (const prop of props) prop.angle = turning ? -time * 0.5 : 0.5;
    kit.update(props, time, 1 / 60);
    const point = new r3d.three.Vector3();
    places.forEach(({ model }, index) => {
      point.set(props[index].x, 0, props[index].z + 2.6).project(r3d.camera);
      r.text(SCENERY[model].label, r.view.x + (point.x * 0.5 + 0.5) * r.view.w,
        r.view.y + (0.5 - point.y * 0.5) * r.view.h, { size: 19, weight: 700, align: 'center' });
    });
    r3d.render();
  } else {
    r.shape.rect(r.view.x, r.view.y, r.view.w, r.view.h, { fill: palette.surface, outline: null, width: 0 });
    places.forEach(({ model, col, row }) => {
      const x = 960 + (col - (COLUMNS - 1) / 2) * 158;
      const y = 225 + row * 258;
      drawSceneryModel(r, model, x, y, { scale: fit(model) * 54, variant });
      r.text(SCENERY[model].label, x, y + 58, { size: 19, weight: 700, align: 'center' });
    });
  }
  r.end();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
