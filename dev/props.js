// Props library showcase: every prop animated in 2D and in 3D, with a
// keyboard-driven test body and test shells so each prop can be tried.
// Open dev/props.html, or dev/props.html?view=3d for the 3D view.
// The 3D half lives in dev/props3d.js.
import { createRenderer } from '../src/gfx/renderer.js';
import { palette } from '../src/gfx/palette.js';
import { loadFonts } from '../src/gfx/text.js';
import { createRenderer3d } from '../src/gfx3d/renderer3d.js';
import { createRng } from '../src/engine/rng.js';
import { sfx } from '../src/audio/sfx.js';
import {
  createProps, damageProp, stepProps, surfaceAt, takePedestal,
} from '../src/props/index.js';
import { drawProps as drawProps2d, propEventFx } from '../src/gfx/props/index.js';
import { createShowcase3d } from './props3d.js';

const DT = 1 / 60;
const params = new URLSearchParams(window.location.search);
const viewParam = params.get('view');
let mode = viewParam === '3d' || viewParam === 'split' ? viewParam : '2d';
// ?at=<seconds> starts both clocks there (pure-time props pose instantly),
// which makes still screenshots show the animated state.
const startAt = Number.parseFloat(params.get('at') || '0');
const startTick = Number.isFinite(startAt) && startAt > 0 ? Math.round(startAt * 60) : 0;

const canvas2d = document.getElementById('game');
const canvas3d = document.getElementById('game3d');
const splitCanvas = document.getElementById('game3doverlay');
const r2 = createRenderer(canvas2d);
const rSplit = createRenderer(splitCanvas);
const renderer3d = createRenderer3d(canvas3d);
const { three, scene, camera } = renderer3d;

const feedEl = document.getElementById('feed');
const btn2d = document.getElementById('btn2d');
const btnSplit = document.getElementById('btnSplit');
const btn3d = document.getElementById('btn3d');
const keys = new Set();

/**
 * Set the line in the HUD panel.
 * @param {string} text - The message.
 * @returns {void}
 */
function setFeed(text) {
  feedEl.textContent = text;
}

/**
 * A fake simulation context whose events queue up for the frame-end flush.
 * @returns {object} The context.
 */
function makeCtx() {
  const ctx = {
    time: 0,
    tick: 0,
    dt: DT,
    rng: createRng('props-showcase'),
    queue: [],
  };
  ctx.emit = (type, data) => ctx.queue.push({ type, ...data });
  return ctx;
}

/**
 * Short HUD text for a prop event.
 * @param {object} event - The event.
 * @returns {string} The line.
 */
function describeEvent(event) {
  switch (event.type) {
    case 'teleport': return 'Teleported — speed kept.';
    case 'explode': return 'Boom!';
    case 'break': return `${event.propType === 'glass' ? 'Glass' : 'Crate'} smashed.`;
    case 'switch': return event.on ? 'Switch on — gate opening.' : 'Switch off — gate closing.';
    case 'plate': return event.on ? 'Plate pressed.' : 'Plate released.';
    case 'gate': return event.open ? 'Gate opening.' : 'Gate closing.';
    case 'pickupReady': return `A ${event.item} is ready on the pedestal.`;
    case 'pedestalTaken': return `Picked up the ${event.item}.`;
    case 'capture': return event.bodyId ? `${event.bodyId} holds the zone.` : 'Zone contested.';
    case 'spikeHit': return 'Spikes!';
    case 'pitFall': return 'Down the pit!';
    case 'respawn': return 'A prop respawned.';
    case 'propHit':
      if (event.kind === 'jump') return 'Jump pad!';
      if (event.kind === 'bumper') return 'Boing!';
      if (event.kind === 'fuse' || event.kind === 'chain') return 'Barrel fuse lit…';
      if (event.kind === 'mirror') return 'Mirrored!';
      return 'Hit!';
    default: return event.type;
  }
}

// --------------------------------------------------------------------- 2D

const ARENA = { x: 50, y: 140, w: 1820, h: 900 };
const props2d = createProps([
  { type: 'jumpPad', x: 170, y: 285, angle: -Math.PI / 2 },
  { type: 'boost', x: 470, y: 285 },
  { type: 'conveyor', x: 770, y: 285, w: 280 },
  { type: 'teleporter', id: 'tpA', x: 1070, y: 285, link: 'pair' },
  { type: 'teleporter', id: 'tpB', x: 1370, y: 285, link: 'pair' },
  { type: 'bumper', x: 1670, y: 285 },
  { type: 'crate', id: 'crateA', x: 140, y: 498 },
  { type: 'crate', id: 'crateB', x: 240, y: 498 },
  { type: 'barrel', id: 'barrelA', x: 430, y: 498, respawn: 2.5, blastRadius: 140 },
  { type: 'barrel', id: 'barrelB', x: 585, y: 498, respawn: 2.5, blastRadius: 140 },
  { type: 'spinner', x: 770, y: 498, w: 240 },
  { type: 'mirror', x: 1070, y: 498, angle: Math.PI / 2, w: 200 },
  { type: 'switch', id: 'sw1', x: 1310, y: 498, link: 'gateA' },
  { type: 'gate', id: 'gateA', x: 1470, y: 498, angle: Math.PI / 2, w: 200, link: 'gateA' },
  { type: 'plate', id: 'plate1', x: 1635, y: 498, link: 'gateB' },
  { type: 'gate', id: 'gateB', x: 1790, y: 498, angle: Math.PI / 2, w: 190, link: 'gateB' },
  { type: 'movingBlock', x: 170, y: 711, x2: 340, y2: 711, period: 5, w: 170, h: 170 },
  { type: 'pedestal', id: 'pedestal1', x: 470, y: 711, item: 'health' },
  { type: 'capture', id: 'cap1', x: 770, y: 711, r: 95 },
  { type: 'glass', x: 1070, y: 711, angle: Math.PI / 2, w: 170 },
  { type: 'ice', x: 1370, y: 711, w: 260, h: 165 },
  { type: 'mud', x: 1670, y: 711, w: 260, h: 165 },
  { type: 'water', x: 200, y: 924, w: 260, h: 165 },
  { type: 'spikes', x: 500, y: 924, w: 260, h: 140 },
  { type: 'pit', x: 800, y: 924, r: 85 },
]);
props2d.find((p) => p.id === 'crateB').hp = 1;
const ctx2 = makeCtx();
ctx2.tick = startTick;
const body2d = { id: 'tester', x: 1370, y: 924, vx: 0, vy: 0, r: 34 };
let facing2d = -Math.PI / 2;
const shells2d = [];
let shellSeq = 0;
let nextBoomAt2d = 4.5;

// One label per cell, below its prop.
const LABELS_2D = [
  ['Jump pad', 170, 385], ['Boost strip', 470, 385], ['Conveyor', 770, 385],
  ['Teleporter pair', 1220, 385], ['Bumper', 1670, 385],
  ['Crates — shoot them', 190, 598], ['Explosive barrels', 505, 598],
  ['Spinner', 770, 598], ['Mirror wall', 1150, 598],
  ['Switch + gate', 1390, 598], ['Plate + gate', 1710, 598],
  ['Moving block', 255, 811], ['Pickup pedestal', 470, 811],
  ['Capture zone', 770, 811], ['Glass panel', 1070, 811],
  ['Ice', 1370, 811], ['Mud', 1670, 811],
  ['Water', 200, 1024], ['Spike strip', 500, 1024], ['Pit', 800, 1024],
  ['Test area — Space fires a shell', 1370, 924],
];

/**
 * Drive the 2D tester from the keys, with surface grip applied.
 * @param {number} dt - Tick length.
 * @returns {void}
 */
function drive2d(dt) {
  let wishX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
    - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  let wishY = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
    - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  const len = Math.hypot(wishX, wishY);
  if (len > 0) {
    wishX /= len;
    wishY /= len;
    facing2d = Math.atan2(wishY, wishX);
  }
  const surf = surfaceAt(props2d, body2d.x, body2d.y);
  const speed = 440 * (surf ? surf.speedMul : 1);
  const rate = surf && surf.type === 'ice' ? 2.2 : 9;
  const blend = Math.min(1, rate * dt);
  body2d.vx += (wishX * speed - body2d.vx) * blend;
  body2d.vy += (wishY * speed - body2d.vy) * blend;
  body2d.x += body2d.vx * dt;
  body2d.y += body2d.vy * dt;
  const minX = ARENA.x + body2d.r;
  const maxX = ARENA.x + ARENA.w - body2d.r;
  const minY = ARENA.y + body2d.r;
  const maxY = ARENA.y + ARENA.h - body2d.r;
  if (body2d.x < minX) { body2d.x = minX; body2d.vx = 0; }
  if (body2d.x > maxX) { body2d.x = maxX; body2d.vx = 0; }
  if (body2d.y < minY) { body2d.y = minY; body2d.vy = 0; }
  if (body2d.y > maxY) { body2d.y = maxY; body2d.vy = 0; }
}

/**
 * Fire a 2D test shell along the facing.
 * @returns {void}
 */
function fire2d() {
  if (shells2d.length > 14) return;
  shellSeq += 1;
  shells2d.push({
    id: `shell${shellSeq}`,
    x: body2d.x + Math.cos(facing2d) * 56,
    y: body2d.y + Math.sin(facing2d) * 56,
    vx: Math.cos(facing2d) * 720,
    vy: Math.sin(facing2d) * 720,
    r: 12,
    projectile: true,
    age: 0,
  });
}

/**
 * One 2D sim tick: move bodies, run props, tidy shells.
 * @returns {void}
 */
function step2dOnce() {
  ctx2.time = ctx2.tick * DT;
  drive2d(DT);
  for (let i = shells2d.length - 1; i >= 0; i--) {
    const shell = shells2d[i];
    shell.age += DT;
    shell.x += shell.vx * DT;
    shell.y += shell.vy * DT;
    if (shell.x < ARENA.x + 12) { shell.x = ARENA.x + 12; shell.vx = Math.abs(shell.vx); }
    if (shell.x > ARENA.x + ARENA.w - 12) { shell.x = ARENA.x + ARENA.w - 12; shell.vx = -Math.abs(shell.vx); }
    if (shell.y < ARENA.y + 12) { shell.y = ARENA.y + 12; shell.vy = Math.abs(shell.vy); }
    if (shell.y > ARENA.y + ARENA.h - 12) { shell.y = ARENA.y + ARENA.h - 12; shell.vy = -Math.abs(shell.vy); }
    if (shell.age > 4) shells2d.splice(i, 1);
  }
  const barrel = props2d.find((p) => p.id === 'barrelA');
  if (ctx2.time >= nextBoomAt2d && barrel && !barrel.hidden && !barrel.fusing) {
    damageProp(props2d, ctx2, 'barrelA', 1, { kind: 'hit' });
    nextBoomAt2d = ctx2.time + 8;
  }
  stepProps(props2d, ctx2, [body2d, ...shells2d]);
  const pedestal = props2d.find((p) => p.id === 'pedestal1');
  if (pedestal && pedestal.ready
    && Math.hypot(body2d.x - pedestal.x, body2d.y - pedestal.y) < 78) {
    takePedestal(props2d, ctx2, pedestal, { bodyId: 'tester' });
  }
  ctx2.tick += 1;
}

/**
 * Draw the 2D showcase.
 * @param {number} frameDt - Real frame seconds for particles.
 * @returns {void}
 */
function render2d(frameDt) {
  const time = ctx2.time;
  r2.begin();
  const ctx = r2.ctx;
  r2.shape.roundRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 24, {
    fill: palette.surface, outline: palette.ink, width: 4,
  });
  ctx.save();
  ctx.fillStyle = r2.alpha(palette.text, 0.05);
  for (let gx = ARENA.x + 45; gx < ARENA.x + ARENA.w; gx += 90) {
    for (let gy = ARENA.y + 45; gy < ARENA.y + ARENA.h; gy += 90) {
      ctx.beginPath();
      ctx.arc(gx, gy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  const tpA = props2d.find((p) => p.id === 'tpA');
  const tpB = props2d.find((p) => p.id === 'tpB');
  ctx.save();
  ctx.strokeStyle = r2.alpha(palette.props.travel, 0.55);
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 12]);
  ctx.lineDashOffset = -time * 40;
  ctx.beginPath();
  ctx.moveTo(tpA.x, tpA.y);
  ctx.lineTo(tpB.x, tpB.y);
  ctx.stroke();
  ctx.restore();
  drawProps2d(r2, props2d, { time });
  for (const shell of shells2d) {
    r2.shape.circle(shell.x, shell.y, shell.r, { fill: palette.accent, outline: palette.ink, width: 3 });
    r2.shape.circle(shell.x, shell.y, 4, { fill: palette.ink, outline: null });
  }
  r2.youMarker.ground(body2d.x, body2d.y + 34, { time });
  r2.avatar(body2d.x, body2d.y + 34, {
    player: { slot: 0 }, facing: facing2d, time,
  });
  r2.youMarker.top(body2d.x, body2d.y + 34, { time });
  for (const [text, lx, ly] of LABELS_2D) {
    r2.text(text, lx, ly, { size: 23, align: 'center', color: palette.textMuted });
  }
  r2.update(frameDt || DT);
  r2.drawEffects();
  r2.end();
}

/**
 * Drain queued 2D events: particles, sound and the HUD feed line.
 * @returns {void}
 */
function flushEvents2d() {
  const queued = ctx2.queue.splice(0, ctx2.queue.length);
  for (const event of queued) {
    const sound = propEventFx(r2, event);
    if (sound) {
      try {
        sfx.play(sound);
      } catch {
        // Sound is decoration; never break the showcase over it.
      }
    }
    setFeed(describeEvent(event));
  }
}

// ------------------------------------------------------------------ main

const showcase3d = createShowcase3d({
  three, scene, camera, renderer3d, r2, canvas2d, keys, setFeed,
  makeCtx, describeEvent, startTick,
});

const MODE_ORDER = ['2d', 'split', '3d'];

/**
 * Resize a canvas backing store to its CSS box (the renderers recompute
 * their logical mapping from the backing size on the next frame). Needed
 * on view switches, which change the CSS layout without a window resize.
 * @param {HTMLCanvasElement} canvas - The canvas to fit.
 * @returns {void}
 */
function fitCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
    canvas.width = w;
    canvas.height = h;
  }
}

/**
 * Switch between the 2D view, side-by-side comparison and the 3D view.
 * @param {string} next - '2d', 'split' or '3d'.
 * @returns {void}
 */
function setMode(next) {
  mode = next;
  document.body.classList.toggle('split', mode === 'split');
  if (mode === '3d' || mode === 'split') {
    showcase3d.ensureBuilt();
  }
  fitCanvas(canvas2d);
  fitCanvas(splitCanvas);
  renderer3d.resize();
  btn2d.classList.toggle('btn-primary', mode === '2d');
  btnSplit.classList.toggle('btn-primary', mode === 'split');
  btn3d.classList.toggle('btn-primary', mode === '3d');
  if (mode === 'split') {
    setFeed('Side by side — one WASD drives both testers.');
  } else if (mode === '3d') {
    setFeed('3D view — WASD drives, Space fires.');
  } else {
    setFeed('2D view — WASD drives, Space fires.');
  }
}

btn2d.addEventListener('click', () => setMode('2d'));
btnSplit.addEventListener('click', () => setMode('split'));
btn3d.addEventListener('click', () => setMode('3d'));

window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === 'Space') {
    if (mode === '2d') fire2d();
    else if (mode === 'split') {
      fire2d();
      showcase3d.fire();
    } else showcase3d.fire();
  }
  if (event.code === 'KeyV') {
    const index = MODE_ORDER.indexOf(mode);
    setMode(MODE_ORDER[(index + 1) % MODE_ORDER.length]);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

let lastTimestamp = 0;
let accumulator = 0;

/**
 * The animation frame: fixed-step the active mode, then render it.
 * @param {number} timestamp - rAF timestamp in ms.
 * @returns {void}
 */
function frame(timestamp) {
  const frameDt = Math.min(0.05, lastTimestamp ? (timestamp - lastTimestamp) / 1000 : DT);
  lastTimestamp = timestamp;
  accumulator += frameDt;
  let steps = 0;
  while (accumulator >= DT && steps < 5) {
    if (mode === '2d') {
      step2dOnce();
    } else if (mode === 'split') {
      step2dOnce();
      showcase3d.stepOnce();
    } else {
      showcase3d.stepOnce();
    }
    accumulator -= DT;
    steps += 1;
  }
  if (mode === '2d') {
    flushEvents2d();
    render2d(frameDt);
  } else if (mode === 'split') {
    flushEvents2d();
    showcase3d.flushEvents();
    render2d(frameDt);
    showcase3d.render(frameDt, { r: rSplit, canvas: splitCanvas });
  } else {
    showcase3d.flushEvents();
    showcase3d.render(frameDt);
  }
  window.__renderedFrames = (window.__renderedFrames || 0) + 1;
  requestAnimationFrame(frame);
}

loadFonts();
setMode(mode);
requestAnimationFrame(frame);
