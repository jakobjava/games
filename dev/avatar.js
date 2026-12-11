import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { SLOT_SYMBOLS } from '../src/gfx/palette.js';
import { ease } from '../src/engine/math.js';

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const text = renderer.text;

const margin = 48;
const innerWidth = renderer.width - margin * 2;
const row1Ground = 266;
const row2Ground = 476;
const row3Ground = 736;
const row4Ground = 946;

let mouse = { x: 1500, y: 180 };

/**
 * Return the centre x of a column in an evenly divided row.
 * @param {number} index - The column index.
 * @param {number} count - The number of columns.
 * @returns {number} The centre x.
 */
function columnCenter(index, count) {
  const cellWidth = innerWidth / count;
  return margin + cellWidth * index + cellWidth / 2;
}

/**
 * Draw a centered caption below an avatar.
 * @param {string} label - The caption text.
 * @param {number} x - The centre x.
 * @param {number} groundY - The avatar ground y.
 * @returns {void}
 */
function drawLabel(label, x, groundY) {
  text(label, x, groundY + 10, {
    size: 20,
    align: 'center',
    baseline: 'top',
  });
}

/**
 * Draw one animated frame of the avatar check page.
 * @param {number} time - The time in seconds.
 * @returns {void}
 */
function drawFrame(time) {
  renderer.begin();

  text('Avatar check', margin, margin, {
    font: 'display',
    size: 56,
    baseline: 'top',
  });

  for (let slot = 0; slot < 8; slot += 1) {
    const x = columnCenter(slot, 8);
    const facing = Math.atan2(mouse.y - (row1Ground - 55), mouse.x - x);
    renderer.avatar(x, row1Ground, {
      player: { slot, team: null },
      mode: 'ffa',
      facing,
      expression: 'normal',
      time,
    });
    drawLabel(`${slot} ${SLOT_SYMBOLS[slot]}`, x, row1Ground);
  }

  const expressions = ['normal', 'happy', 'hurt', 'dizzy', 'ko', 'determined'];
  expressions.forEach((expression, index) => {
    const x = columnCenter(index, expressions.length);
    renderer.avatar(x, row2Ground, {
      player: { slot: 0, team: null },
      mode: 'ffa',
      expression,
      time,
    });
    drawLabel(expression, x, row2Ground);
  });

  const scales = [1.5, 1, 0.75, 0.5];
  scales.forEach((scale, index) => {
    const x = columnCenter(index, 8);
    renderer.avatar(x, row3Ground, {
      player: { slot: 1, team: null },
      mode: 'ffa',
      scale,
      time,
    });
    drawLabel(`scale ${scale}`, x, row3Ground);
  });

  const teamPlayers = [
    { slot: 2, team: 't0' },
    { slot: 3, team: 't0' },
    { slot: 4, team: 't1' },
    { slot: 5, team: 't1' },
  ];
  teamPlayers.forEach((player, index) => {
    const x = columnCenter(index + 4, 8);
    renderer.avatar(x, row3Ground, {
      player,
      mode: 'teams',
      time,
    });
    drawLabel(`${player.team} slot ${player.slot}`, x, row3Ground);
  });

  const bounceCycle = ((time + 0.4) % 1.6) / 1.6;
  let bounceSquash = 0;
  if (bounceCycle < 0.5) {
    bounceSquash = -1 + ease.inOutQuad(bounceCycle * 2) * 2;
  } else {
    bounceSquash = 1 - ease.inOutQuad((bounceCycle - 0.5) * 2) * 2;
  }
  const tilt = Math.sin(time * 1.6) * 0.18;

  const bounceX = columnCenter(0, 3);
  renderer.avatar(bounceX, row4Ground, {
    player: { slot: 4, team: null },
    mode: 'ffa',
    squash: bounceSquash,
    time,
  });
  drawLabel('bouncing', bounceX, row4Ground);

  const tiltX = columnCenter(1, 3);
  renderer.avatar(tiltX, row4Ground, {
    player: { slot: 6, team: null },
    mode: 'ffa',
    tilt,
    time,
  });
  drawLabel('tilting', tiltX, row4Ground);

  const alphaX = columnCenter(2, 3);
  renderer.avatar(alphaX, row4Ground, {
    player: { slot: 7, team: null },
    mode: 'ffa',
    alpha: 0.5,
    time,
  });
  drawLabel('alpha 0.5', alphaX, row4Ground);

  renderer.end();
}

/**
 * Run the animation loop.
 * @param {number} timestamp - The requestAnimationFrame timestamp in milliseconds.
 * @returns {void}
 */
function animate(timestamp) {
  drawFrame(timestamp / 1000);
  requestAnimationFrame(animate);
}

window.addEventListener('pointermove', (event) => {
  mouse = renderer.toLogical(event.clientX, event.clientY);
});

loadFonts().then(() => {
  drawFrame(0.4);
  requestAnimationFrame(animate);
});
