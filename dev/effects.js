import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { palette } from '../src/gfx/palette.js';

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const ctx = renderer.ctx;
const text = renderer.text;

const margin = 48;
const groundY = 660;
const avatarScale = 1.8;
const smallWorldWidth = 1920;
const smallWorldHeight = 1080;
const bigWorldWidth = 3840;
const bigWorldHeight = 2160;
const gridStep = 120;

const players = [
  { slot: 0, name: 'Maya', team: null, isMe: true, expression: 'happy', x: 320 },
  { slot: 1, name: 'Leo', team: null, isMe: false, expression: 'normal', x: 800 },
  { slot: 2, name: 'A very long player name', team: null, isMe: false, expression: 'determined', x: 1280 },
  { slot: 3, name: 'Priya', team: null, isMe: false, expression: 'normal', x: 1760 },
];

let mouse = { x: 1500, y: 300 };
let followMode = false;
let worldWidth = smallWorldWidth;
let worldHeight = smallWorldHeight;
let elapsed = 0;
let lastTime = null;

/**
 * Draw the surface2 grid over the current world, in world (camera) space.
 * @returns {void}
 */
function drawWorldGrid() {
  ctx.save();
  ctx.beginPath();
  for (let x = 0; x <= worldWidth; x += gridStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, worldHeight);
  }
  for (let y = 0; y <= worldHeight; y += gridStep) {
    ctx.moveTo(0, y);
    ctx.lineTo(worldWidth, y);
  }
  ctx.strokeStyle = palette.surface2;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  renderer.shape.rect(0, 0, worldWidth, worldHeight, {
    fill: null,
    outline: palette.surface2,
    width: 6,
  });
}

/**
 * Return the point the follow camera patrols around the big world.
 * @param {number} time - The animation time in seconds.
 * @returns {{x: number, y: number}} The patrol point in world coordinates.
 */
function patrolTarget(time) {
  return {
    x: bigWorldWidth / 2 + Math.sin(time * 0.4) * 1400,
    y: bigWorldHeight / 2 + Math.sin(time * 0.27 + 1.3) * 720,
  };
}

/**
 * Draw the four avatars with shadows and name tags, in world space. The
 * local player gets the shared "you" marker instead of a name tag, with
 * the ground ring under the avatar and the chevron after it.
 * @param {number} time - The animation time in seconds.
 * @returns {void}
 */
function drawPlayers(time) {
  const mouseWorld = renderer.camera.toWorld(mouse.x, mouse.y);
  players.forEach((player, index) => {
    const facing = Math.atan2(mouseWorld.y - (groundY - 80), mouseWorld.x - player.x);
    const squash = Math.sin(time * 2.2 + index * 1.3) * 0.07;
    renderer.shadow(player.x, groundY + 10, 68);
    if (player.isMe) {
      renderer.youMarker.ground(player.x, groundY, { scale: avatarScale, alpha: 1, time });
    }
    renderer.avatar(player.x, groundY, {
      player: { slot: player.slot, team: player.team },
      mode: 'ffa',
      facing,
      expression: player.expression,
      scale: avatarScale,
      squash,
      time,
    });
    if (player.isMe) {
      renderer.youMarker.top(player.x, groundY, { scale: avatarScale, alpha: 1, time });
    } else {
      renderer.nameTag(player.x, groundY - 84 * avatarScale - 18, {
        name: player.name,
        slot: player.slot,
        team: player.team,
        mode: 'ffa',
        isMe: false,
      });
    }
  });
}

/**
 * Draw the title and HUD line in screen space, so they ignore the camera.
 * @returns {void}
 */
function drawScreenSpace() {
  renderer.screenSpace(() => {
    text('Effects check', margin, margin, {
      font: 'display',
      size: 56,
      baseline: 'top',
    });
    text(followMode ? 'Follow camera' : 'Fixed camera', renderer.width - margin, margin, {
      size: 24,
      weight: 700,
      align: 'right',
      baseline: 'top',
      color: palette.textMuted,
    });
    const hudText = `Click: star burst · 1 shake 0.3 · 2 shake 0.7 · 3 confetti · 4 sparks · 5 follow · Particles: ${renderer.particles.count}`;
    const hudWidth = text.measure(hudText, { size: 24, weight: 700 });
    const pillWidth = hudWidth + 48;
    const pillHeight = 48;
    const pillX = (renderer.width - pillWidth) / 2;
    const pillY = renderer.height - 24 - pillHeight;
    renderer.shape.roundRect(pillX, pillY, pillWidth, pillHeight, pillHeight / 2, {
      fill: renderer.alpha(palette.ink, 0.65),
      outline: null,
    });
    text(hudText, renderer.width / 2, pillY + pillHeight / 2, {
      size: 24,
      weight: 700,
      align: 'center',
      baseline: 'middle',
    });
  });
}

/**
 * Draw one frame: world and effects in camera space, HUD in screen space.
 * @param {number} time - The animation time in seconds.
 * @returns {void}
 */
function drawFrame(time) {
  renderer.begin();
  drawWorldGrid();
  drawPlayers(time);
  renderer.drawEffects();
  drawScreenSpace();
  renderer.end();
}

/**
 * Return the world point at the centre of the current view.
 * @returns {{x: number, y: number}} The view centre in world coordinates.
 */
function viewCentre() {
  return renderer.camera.toWorld(renderer.width / 2, renderer.height / 2);
}

/**
 * Toggle between the fixed 1920x1080 view and following over the big world.
 * @returns {void}
 */
function toggleFollow() {
  if (!followMode) {
    followMode = true;
    worldWidth = bigWorldWidth;
    worldHeight = bigWorldHeight;
    renderer.camera.setMode('follow');
    renderer.camera.setBounds(worldWidth, worldHeight);
  } else {
    followMode = false;
    renderer.camera.setMode('fixed');
    worldWidth = smallWorldWidth;
    worldHeight = smallWorldHeight;
    renderer.camera.setBounds(worldWidth, worldHeight);
  }
}

/**
 * Run the animation loop.
 * @param {number} timestamp - The requestAnimationFrame timestamp in milliseconds.
 * @returns {void}
 */
function animate(timestamp) {
  const now = timestamp / 1000;
  const dt = lastTime === null ? 0 : Math.min(0.05, now - lastTime);
  lastTime = now;
  elapsed += dt;
  if (followMode) {
    const target = patrolTarget(elapsed);
    renderer.camera.follow(target.x, target.y);
  }
  renderer.update(dt);
  drawFrame(elapsed);
  requestAnimationFrame(animate);
}

window.addEventListener('pointermove', (event) => {
  mouse = renderer.toLogical(event.clientX, event.clientY);
});

window.addEventListener('pointerdown', (event) => {
  const logical = renderer.toLogical(event.clientX, event.clientY);
  const world = renderer.camera.toWorld(logical.x, logical.y);
  renderer.particles.burst(world.x, world.y, {
    count: 22,
    colors: [palette.accent, palette.p4, palette.text],
    shape: 'star',
    speed: [120, 340],
    size: [5, 10],
    life: [0.45, 0.85],
  });
  renderer.camera.shake(0.25);
});

window.addEventListener('keydown', (event) => {
  if (event.key === '1') {
    renderer.camera.shake(0.3);
  } else if (event.key === '2') {
    renderer.camera.shake(0.7);
  } else if (event.key === '3') {
    const centre = viewCentre();
    renderer.particles.burst(centre.x, centre.y + 160, {
      count: 80,
      colors: [palette.p0, palette.p1, palette.p2, palette.p3, palette.p4, palette.p5, palette.p6, palette.p7],
      shape: 'square',
      direction: -Math.PI / 2,
      spread: Math.PI * 0.75,
      speed: [380, 720],
      size: [5, 9],
      life: [0.9, 1.6],
      gravity: 600,
      drag: 1,
      spin: 6,
    });
  } else if (event.key === '4') {
    const centre = viewCentre();
    renderer.particles.burst(centre.x, centre.y, {
      count: 40,
      colors: [palette.accent, palette.p2],
      shape: 'spark',
      speed: [420, 900],
      size: [5, 8],
      life: [0.25, 0.5],
    });
  } else if (event.key === '5') {
    toggleFollow();
  }
});

// A small opening burst, pre-rolled a little so a still screenshot shows it.
// Nothing is drawn yet: the first frame waits for loadFonts below, so the
// title and HUD use the real fonts instead of a fallback.
renderer.particles.burst(960, 400, {
  count: 26,
  colors: [palette.accent, palette.p4, palette.text],
  shape: 'star',
  speed: [120, 340],
  size: [5, 10],
  life: [0.5, 0.9],
});
renderer.update(0.15);

loadFonts().then(() => {
  drawFrame(0);
  lastTime = null;
  requestAnimationFrame(animate);
});
