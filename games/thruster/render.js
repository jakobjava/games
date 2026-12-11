import { alpha, colorFor, palette, shade } from '../../src/gfx/palette.js';
import { createRng } from '../../src/engine/rng.js';
import { sfx } from '../../src/audio/sfx.js';
import { drawFinaleBanner } from '../../src/gfx/finale.js';

const SCREEN_W = 1920;
const SCREEN_H = 1080;
// The camera offset from the last rendered frame, used to place event
// particles in screen space (the placeholder render translates the
// world itself, so world-space bursts would drift away with camX).
let lastCamX = 0;

/**
 * Find a participant info object by id.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @returns {?object} The participant, or null.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || null;
}

/**
 * Play a soft sound at a screen x position.
 * @param {string} name - The sfx name.
 * @param {number} screenX - The screen x for panning.
 * @param {object} [opts] - Extra sfx options.
 * @returns {void}
 */
function playAt(name, screenX, opts = {}) {
  if (!sfx || typeof sfx.play !== 'function') {
    return;
  }
  const pan = Math.max(-1, Math.min(1, (screenX / SCREEN_W) * 2 - 1));
  sfx.play(name, { pan, ...opts });
}

/**
 * Emit a particle burst when the kit supports it, in world coordinates.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - World x.
 * @param {number} y - World y.
 * @param {object} opts - Burst options.
 * @returns {void}
 */
function burstAt(r, x, y, opts) {
  if (r.particles && typeof r.particles.burst === 'function') {
    r.particles.burst(x, y, opts);
  }
}

/**
 * Draw the placeholder scene: dark space, windowed course pieces and
 * simple rocket ships, translated by the simulation camera. The full
 * look (parallax planets, cockpit avatars, flame trails) lands in
 * part B; this keeps motion and readability right meanwhile.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderThruster(r, view, ctx) {
  if (!r || !view || !r.shape || !r.text) {
    return;
  }
  // The simulation camera owns the left edge; pin the framework camera
  // to identity so shake still works without a second smoothing lag.
  if (r.camera && typeof r.camera.setMode === 'function') {
    r.camera.setMode('fixed');
  }
  const camX = typeof view.camX === 'number' ? view.camX : 0;
  lastCamX = camX;
  const time = ctx && typeof ctx.time === 'number' ? ctx.time : (view.time || 0);

  r.shape.rect(0, 0, SCREEN_W, SCREEN_H, {
    fill: palette.night, outline: null, width: 0,
  });

  r.ctx.save();
  r.ctx.translate(-camX, 0);

  // Starfield with a slow parallax wrap.
  const stars = createRng(98765);
  for (let index = 0; index < 80; index += 1) {
    const starX = stars.range(0, SCREEN_W);
    const starY = stars.range(0, SCREEN_H);
    const radius = stars.range(1.5, 3.5);
    const wrapped = ((starX - camX * 0.25) % SCREEN_W + SCREEN_W) % SCREEN_W + camX;
    r.shape.circle(wrapped, starY, radius, {
      fill: alpha(palette.text, 0.75), outline: null, width: 0,
    });
  }

  // Soft force-field bands at the top and bottom.
  r.shape.rect(camX, 0, SCREEN_W, 52, {
    fill: alpha(palette.props.bounce, 0.18), outline: null, width: 0,
  });
  r.shape.rect(camX, SCREEN_H - 52, SCREEN_W, 52, {
    fill: alpha(palette.props.bounce, 0.18), outline: null, width: 0,
  });

  for (const row of view.walls || []) {
    r.shape.rect(row[0] - row[2] / 2, row[1] - row[3] / 2, row[2], row[3], {
      fill: palette.stone, outline: null, width: 0,
    });
  }
  for (const row of view.rocks || []) {
    r.shape.circle(row[0], row[1], row[2], {
      fill: shade(palette.stone, 0.12), outline: palette.ink, width: 3,
    });
  }
  for (const row of view.props || []) {
    if (row[0] === 0) {
      r.shape.rect(row[1] - row[3] / 2, row[2] - row[4] / 2, row[3], row[4], {
        fill: alpha(palette.props.movement, 0.55), outline: palette.ink, width: 3,
      });
    } else if (row[0] === 1) {
      r.shape.circle(row[1], row[2], row[3], {
        fill: alpha(palette.props.travel, 0.45), outline: palette.props.travel, width: 5,
      });
      r.shape.circle(row[1], row[2], row[3] * 0.45, {
        fill: null, outline: palette.text, width: 3,
      });
    } else {
      r.shape.rect(row[1] - row[3] / 2, row[2] - row[4] / 2, row[3], row[4], {
        fill: shade(palette.stone, 0.25), outline: palette.ink, width: 3,
      });
    }
  }
  for (const row of view.wells || []) {
    r.shape.circle(row[0], row[1], row[2], {
      fill: alpha(palette.props.bounce, 0.12), outline: palette.props.bounce, width: 3,
    });
  }
  for (const row of view.pickups || []) {
    r.shape.circle(row[1], row[2], 24, {
      fill: alpha(palette.success, 0.5), outline: palette.ink, width: 3,
    });
    r.text('S', row[1], row[2], {
      size: 26, weight: 800, align: 'center', baseline: 'middle', color: palette.text,
    });
  }

  // Ships: simple rockets in player or team colours (placeholder).
  let myShip = null;
  for (const ship of view.ships || []) {
    if (ship.out) {
      continue;
    }
    if (ctx && ctx.myId === ship.id) {
      myShip = ship;
    }
    const info = infoOf(ctx, ship.id);
    const color = info ? colorFor(info, (ctx && ctx.mode) || 'ffa') : palette.accent;
    r.ctx.save();
    r.ctx.translate(ship.x, ship.y);
    r.ctx.rotate(ship.ang || 0);
    r.shape.polygon([
      { x: 26, y: 0 }, { x: -14, y: -13 }, { x: -20, y: 0 }, { x: -14, y: 13 },
    ], { fill: color, outline: palette.ink, width: 3 });
    r.shape.circle(4, 0, 7, {
      fill: palette.text, outline: palette.ink, width: 2,
    });
    r.ctx.restore();
    if (ship.sh) {
      r.shape.circle(ship.x, ship.y, 34, {
        fill: null, outline: palette.success, width: 3,
      });
    }
  }
  if (myShip && typeof r.youMarker === 'function') {
    r.youMarker(myShip.x, myShip.y + 30, { time });
  }

  r.ctx.restore();

  // Danger glow at the left edge when the local ship is near it.
  if (myShip && view.phase === 'play') {
    const gap = myShip.x - camX;
    if (gap < 340) {
      const strength = 1 - Math.max(0, gap) / 340;
      const pulse = 0.75 + 0.25 * Math.sin(time * 6);
      r.shape.rect(0, 0, 26 + strength * 70, SCREEN_H, {
        fill: alpha(palette.danger, 0.22 * strength * pulse), outline: null, width: 0,
      });
    }
  }

  // Placeholder HUD in screen space.
  const drawHud = () => {
    const rect = (r.view && r.view.w) ? r.view : { x: 0, y: 0, w: SCREEN_W, h: SCREEN_H };
    const centreX = rect.x + rect.w / 2;
    r.text(`${Math.max(0, Math.ceil(view.timeLeft || 0))}`, centreX, 54, {
      font: 'display', size: 44, weight: 700, align: 'center', baseline: 'middle',
      color: palette.text, outline: { color: palette.ink, width: 8 },
    });
    r.text(`${view.alive || 0} flying · ${view.dist || 0} m`, rect.x + 36, 54, {
      size: 30, weight: 800, align: 'left', baseline: 'middle', color: palette.text,
      outline: { color: palette.ink, width: 6 },
    });
    if (myShip) {
      const status = myShip.sh ? 'Shield up' : 'No shield';
      r.text(status, centreX, rect.y + rect.h - 42, {
        size: 26, weight: 800, align: 'center', baseline: 'middle',
        color: myShip.sh ? palette.success : palette.textMuted,
      });
    }
  };
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(drawHud);
  } else {
    drawHud();
  }

  if (view.phase === 'finale' || view.phase === 'done') {
    drawFinaleBanner(r, {
      variant: view.endReason === 'time' ? 'time' : 'finish',
      elapsed: view.finaleTime || 0,
      duration: 1.4,
    });
  }
}

/**
 * React to thrust, bump, boost, wormhole, pickup and explosion events
 * with placeholder particles, small sounds and shake (part B refines).
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onThrusterEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') {
    return;
  }
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const eventX = typeof data.x === 'number' ? data.x - lastCamX : SCREEN_W / 2;
  const screenX = eventX;
  const isMine = ctx && ctx.myId && ctx.myId === data.playerId;

  if (event.type === 'thrust') {
    burstAt(r, eventX, data.y || 0, {
      count: 6,
      colors: [palette.accent, palette.lava, palette.text],
      shape: 'circle',
      speed: [70, 190],
      size: [4, 8],
      life: [0.25, 0.5],
      direction: Math.PI,
      spread: 1.1,
    });
    if (isMine) {
      playAt('putt', screenX, { volume: 0.22, pitch: 1.4 });
    }
    return;
  }
  if (event.type === 'bump' || event.type === 'shieldPop') {
    burstAt(r, eventX, data.y || 0, {
      count: 10,
      colors: [palette.accent, palette.text, palette.stone],
      shape: 'star',
      speed: [140, 320],
      size: [4, 8],
      life: [0.25, 0.5],
    });
    if (r.camera && typeof r.camera.shake === 'function') {
      r.camera.shake(event.type === 'shieldPop' ? 0.22 : 0.14);
    }
    return;
  }
  if (event.type === 'boost') {
    burstAt(r, eventX, data.y || 0, {
      count: 12,
      colors: [palette.props.movement, palette.text],
      shape: 'circle',
      speed: [120, 300],
      size: [4, 8],
      life: [0.3, 0.55],
      direction: 0,
      spread: 1.2,
    });
    if (isMine) {
      playAt('whoosh', screenX, { volume: 0.5 });
    }
    return;
  }
  if (event.type === 'teleport') {
    burstAt(r, eventX, data.y || 0, {
      count: 16,
      colors: [palette.props.travel, palette.text],
      shape: 'star',
      speed: [120, 340],
      size: [4, 9],
      life: [0.3, 0.6],
    });
    if (ctx && ctx.myId && ctx.myId === data.bodyId) {
      playAt('whoosh', screenX, { volume: 0.6, pitch: 1.3 });
    }
    return;
  }
  if (event.type === 'pickup') {
    burstAt(r, eventX, data.y || 0, {
      count: 12,
      colors: [palette.success, palette.text],
      shape: 'star',
      speed: [120, 280],
      size: [4, 8],
      life: [0.3, 0.55],
    });
    if (isMine) {
      playAt('pickup', screenX, { volume: 0.8 });
    }
    return;
  }
  if (event.type === 'explode') {
    burstAt(r, eventX, data.y || 0, {
      count: 26,
      colors: [palette.danger, palette.lava, palette.accent, palette.text],
      shape: 'star',
      speed: [220, 520],
      size: [5, 11],
      life: [0.4, 0.8],
      gravity: 420,
    });
    playAt('knockout', screenX, { volume: 0.9 });
    if (r.camera && typeof r.camera.shake === 'function') {
      r.camera.shake(0.35);
    }
  }
}
