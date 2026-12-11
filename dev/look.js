import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { palette } from '../src/gfx/palette.js';
import { createInput } from '../src/engine/input.js';
import { BUTTONS } from '../src/engine/input-state.js';

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const text = renderer.text;
const input = createInput({
  pointerTarget: canvas,
  pointerLock: true,
  toLogical: (x, y) => renderer.toLogical(x, y),
});

const yawValue = document.getElementById('yaw-value');
const pitchValue = document.getElementById('pitch-value');
const lockedValue = document.getElementById('locked-value');
const moveValue = document.getElementById('move-value');
const buttonsValue = document.getElementById('buttons-value');
const sensitivitySlider = document.getElementById('sensitivity');
const sensitivityValue = document.getElementById('sensitivity-value');
const invertCheckbox = document.getElementById('invert-y');

const margin = 48;
const tickSpacing = 240;

/**
 * Format an angle in radians and degrees for the readout.
 * @param {number} radians - The angle in radians.
 * @returns {string} The formatted angle.
 */
function formatAngle(radians) {
  const degrees = radians * 180 / Math.PI;
  return `${radians.toFixed(3)} rad (${degrees.toFixed(0)} deg)`;
}

/**
 * Set an element's text only when it changed.
 * @param {HTMLElement} element - The element to update.
 * @param {string} value - The new text.
 * @returns {void}
 */
function setText(element, value) {
  if (element && element.textContent !== value) {
    element.textContent = value;
  }
}

/**
 * Build the button readout lines from a raw input.
 * @param {object} raw - The raw input from the input reader.
 * @returns {string} One line per button, with held state and press count.
 */
function buttonsText(raw) {
  return BUTTONS.map((button) => {
    const state = raw.buttons[button] ? 'down' : 'up';
    return `${button.padEnd(10)} ${state}  presses ${raw.presses[button]}`;
  }).join('\n');
}

/**
 * Update the panel readout from a raw input.
 * @param {object} raw - The raw input from the input reader.
 * @returns {void}
 */
function updatePanel(raw) {
  setText(yawValue, formatAngle(raw.look.yaw));
  setText(pitchValue, formatAngle(raw.look.pitch));
  setText(lockedValue, input.locked ? 'Yes' : 'No');
  setText(moveValue, `${raw.move.x.toFixed(2)}, ${raw.move.y.toFixed(2)}`);
  setText(buttonsValue, buttonsText(raw));
}

/**
 * Draw sky, ground and yaw ticks that move with the look angles.
 * @param {{yaw: number, pitch: number}} look - The current look angles.
 * @returns {void}
 */
function drawView(look) {
  const horizonY = renderer.height / 2 + look.pitch * 320;
  renderer.shape.rect(0, 0, renderer.width, horizonY, {
    fill: palette.surface2,
    outline: null,
  });
  renderer.shape.rect(0, horizonY, renderer.width, renderer.height - horizonY, {
    fill: palette.grass,
    outline: null,
  });
  const yawOffset = -look.yaw * 180;
  const startX = ((yawOffset % tickSpacing) + tickSpacing) % tickSpacing;
  for (let x = startX - tickSpacing; x < renderer.width; x += tickSpacing) {
    renderer.shape.line([{ x, y: 0 }, { x, y: renderer.height }], {
      outline: renderer.alpha(palette.text, 0.35),
      width: 3,
    });
  }
  renderer.shape.line(
    [{ x: 0, y: horizonY }, { x: renderer.width, y: horizonY }],
    { outline: palette.accent, width: 4 },
  );
}

/**
 * Draw the centre crosshair.
 * @param {boolean} locked - Whether pointer lock is engaged.
 * @returns {void}
 */
function drawCrosshair(locked) {
  const centerX = renderer.width / 2;
  const centerY = renderer.height / 2;
  const gap = 10;
  const length = 18;
  const color = locked ? palette.accent : palette.text;
  const segments = [
    [{ x: centerX - gap - length, y: centerY }, { x: centerX - gap, y: centerY }],
    [{ x: centerX + gap, y: centerY }, { x: centerX + gap + length, y: centerY }],
    [{ x: centerX, y: centerY - gap - length }, { x: centerX, y: centerY - gap }],
    [{ x: centerX, y: centerY + gap }, { x: centerX, y: centerY + gap + length }],
  ];
  for (const segment of segments) {
    renderer.shape.line(segment, { outline: color, width: 4 });
  }
  renderer.shape.circle(centerX, centerY, 4, {
    fill: palette.accent,
    outline: palette.ink,
    width: 3,
  });
}

/**
 * Draw one frame of the look check page.
 * @param {object} raw - The raw input from the input reader.
 * @returns {void}
 */
function drawFrame(raw) {
  renderer.begin();
  drawView(raw.look);
  text('First-person look check', margin, margin, {
    font: 'display',
    size: 56,
    baseline: 'top',
  });
  if (!input.locked) {
    text('Click to lock', renderer.width / 2, renderer.height / 2 + 80, {
      font: 'display',
      size: 40,
      align: 'center',
      color: palette.accent,
    });
  }
  drawCrosshair(input.locked);
  renderer.end();
}

/**
 * Read the input, update the panel and draw a frame.
 * @returns {void}
 */
function drawCurrentFrame() {
  const raw = input.read();
  updatePanel(raw);
  drawFrame(raw);
}

/**
 * Run the animation loop.
 * @returns {void}
 */
function animate() {
  drawCurrentFrame();
  requestAnimationFrame(animate);
}

sensitivitySlider.value = String(input.sensitivity);
setText(sensitivityValue, input.sensitivity.toFixed(2));
invertCheckbox.checked = input.invertY;

sensitivitySlider.addEventListener('input', () => {
  const value = Number(sensitivitySlider.value);
  input.setSensitivity(value);
  setText(sensitivityValue, input.sensitivity.toFixed(2));
});
sensitivitySlider.addEventListener('change', () => {
  sensitivitySlider.blur();
});
invertCheckbox.addEventListener('change', () => {
  input.setInvertY(invertCheckbox.checked);
  invertCheckbox.blur();
});
canvas.addEventListener('mousedown', () => {
  const active = document.activeElement;
  if (active === sensitivitySlider || active === invertCheckbox) {
    active.blur();
  }
});

loadFonts().then(() => {
  drawCurrentFrame();
  requestAnimationFrame(animate);
});
