// Ships: chunky rounded rockets in the player (or team) colour with the
// shared avatar's face in the cockpit window, a slot symbol on the hull,
// a flame that breathes with each tap, exhaust trails, shield bubbles
// and the you-marker on the local ship.

import { alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { SLOT_SYMBOLS } from '../../../src/gfx/palette.js';
import { fx, hitAge, shipFx } from './state.js';

const THRUST_CD_MAX = 0.12;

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
 * Update one ship's flame record from its cooldown in the snapshot and
 * decay it by the frame delta.
 * @param {object} ship - The ship snapshot entity.
 * @param {number} dt - Frame delta in seconds.
 * @returns {object} The updated record.
 */
function updateFlame(ship, dt) {
  const record = shipFx(ship.id);
  const cd = typeof ship.cd === 'number' ? ship.cd : 0;
  if (cd > record.prevCd + 0.02) {
    record.flame = 1;
  }
  record.prevCd = cd;
  // A thrust tap leaves a clearly readable flame for about half a
  // second, long enough to connect tap -> flame -> climb.
  record.flame = Math.max(0, record.flame - dt * 1.9);
  return record;
}

/**
 * Expression for a ship this frame: hurt just after a bump, determined
 * near the left edge, happy for the finale loop ship, else normal.
 * @param {object} ship - The ship snapshot entity.
 * @param {object} view - The snapshot.
 * @param {number} camX - The camera left edge.
 * @returns {string} An avatar expression name.
 */
function expressionFor(ship, view, camX) {
  if (hitAge(ship.id) < 0.45) {
    return 'hurt';
  }
  if (view.phase !== 'play' && view.loopId === ship.id) {
    return 'happy';
  }
  if (ship.x - camX < 300) {
    return 'determined';
  }
  return 'normal';
}

/**
 * Emit exhaust trail particles behind a ship whose flame is fresh.
 * Particles live in screen space (the world is translated by hand), so
 * the tail position is converted with the camera offset.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ship - The ship snapshot entity.
 * @param {object} record - The ship's flame record.
 * @param {number} camX - The camera left edge.
 * @returns {void}
 */
function emitTrail(r, ship, record, camX) {
  if (!r.particles || typeof r.particles.burst !== 'function') {
    return;
  }
  if (record.flame < 0.3 || fx.clock - record.trailAt < 0.03) {
    return;
  }
  const angle = ship.ang || 0;
  const tailX = ship.x - Math.cos(angle) * 32 - camX;
  const tailY = ship.y - Math.sin(angle) * 32;
  if (tailX < -80 || tailX > 2000) {
    return;
  }
  record.trailAt = fx.clock;
  const boosted = ship.vx > 680;
  r.particles.burst(tailX, tailY, {
    count: 1,
    colors: boosted
      ? [palette.props.movement, palette.text]
      : [palette.accent, palette.lava, palette.text],
    shape: 'circle',
    speed: [40, 110],
    size: [3, 6],
    life: [0.2, 0.42],
    direction: angle + Math.PI,
    spread: 0.8,
  });
}

/**
 * Draw one rocket ship in its local frame (nose toward +x).
 * @param {object} r - The renderer drawing kit.
 * @param {object} ship - The ship snapshot entity.
 * @param {object} ctx - The render context.
 * @param {object} view - The snapshot.
 * @param {number} time - The render clock in seconds.
 * @returns {void}
 */
function drawShip(r, ship, ctx, view, time) {
  const info = infoOf(ctx, ship.id);
  const mode = (ctx && ctx.mode) || 'ffa';
  const color = info ? colorFor(info, mode) : palette.accent;
  const record = shipFx(ship.id);
  const flame = record.flame;
  const hitSquash = Math.exp(-hitAge(ship.id) * 7) * (hitAge(ship.id) < 0.5 ? 1 : 0);
  const angle = ship.ang || 0;
  const flicker = 1 + Math.sin(time * 13 + (info ? info.slot : 0)) * 0.14;
  const flameLen = (14 + 46 * flame + (ship.vx > 680 ? 16 : 0)) * flicker;

  r.ctx.save();
  r.ctx.translate(ship.x, ship.y);
  r.ctx.rotate(angle);
  // Stretch on thrust, squash on impact (local axes ride with the ship).
  // Ships draw larger than their collision radius so faces and colours
  // stay readable in an eight-ship pack.
  const bulk = 1.35;
  r.ctx.scale(
    bulk * (1 + 0.12 * flame - 0.14 * hitSquash),
    bulk * (1 - 0.07 * flame + 0.12 * hitSquash),
  );

  // Flame behind the tail: heat layers, longest on a fresh tap.
  if (flameLen > 4) {
    r.shape.polygon([
      { x: -18, y: -7 }, { x: -18 - flameLen, y: 0 }, { x: -18, y: 7 },
    ], { fill: palette.lava, outline: palette.ink, width: 2.5 });
    r.shape.polygon([
      { x: -18, y: -4 }, { x: -18 - flameLen * 0.62, y: 0 }, { x: -18, y: 4 },
    ], { fill: palette.accent, outline: null, width: 0 });
    r.shape.polygon([
      { x: -18, y: -2 }, { x: -18 - flameLen * 0.34, y: 0 }, { x: -18, y: 2 },
    ], { fill: palette.text, outline: null, width: 0 });
  }

  // Fins.
  const fin = shade(color, 0.28);
  r.shape.polygon([
    { x: -6, y: -9 }, { x: -24, y: -21 }, { x: -25, y: -4 },
  ], { fill: fin, outline: palette.ink, width: 3 });
  r.shape.polygon([
    { x: -6, y: 9 }, { x: -24, y: 21 }, { x: -25, y: 4 },
  ], { fill: fin, outline: palette.ink, width: 3 });

  // Hull: a sleek rounded rocket body.
  r.shape.polygon([
    { x: 30, y: 0 }, { x: 16, y: -11 }, { x: -8, y: -13 },
    { x: -19, y: -8 }, { x: -20, y: 0 }, { x: -19, y: 8 },
    { x: -8, y: 13 }, { x: 16, y: 11 },
  ], { fill: color, outline: palette.ink, width: 4 });
  // Pale stripe behind the cockpit glass.
  r.shape.polygon([
    { x: -14, y: -11 }, { x: -7, y: -12 }, { x: -7, y: 12 }, { x: -14, y: 11 },
  ], { fill: tint(color, 0.45), outline: null, width: 0 });

  // Slot symbol on the hull (team mates differ by symbol, not colour).
  if (info && typeof info.slot === 'number') {
    const symbol = SLOT_SYMBOLS[info.slot] || 'circle';
    drawSymbol(r.ctx, symbol, -11, 0, 13, palette.ink);
  }

  // Cockpit window with the pilot's face inside.
  r.shape.circle(8, 0, 16, {
    fill: palette.ice, outline: palette.ink, width: 4,
  });
  if (info) {
    r.avatar(8, 15, {
      player: info,
      mode,
      facing: 0,
      expression: expressionFor(ship, view, view.camX || 0),
      scale: 0.38,
      time,
    });
  }
  r.shape.circle(8, 0, 16, {
    fill: alpha(palette.ice, 0.28), outline: null, width: 0,
  });
  r.ctx.save();
  r.ctx.beginPath();
  r.ctx.ellipse(2, -7, 6, 3, -0.5, 0, Math.PI * 2);
  r.ctx.fillStyle = alpha(palette.text, 0.8);
  r.ctx.fill();
  r.ctx.restore();

  r.ctx.restore();

  // A short expanding ring on each tap, so the thrust reads even when
  // the flame is behind a rock or another ship.
  if (flame > 0.04) {
    r.shape.circle(ship.x, ship.y, 36 + (1 - flame) * 30, {
      fill: null,
      outline: alpha(palette.accent, 0.45 * flame),
      width: 4,
    });
  }

  // Shield bubble rides outside the squash so it stays a calm circle.
  if (ship.sh) {
    const pulse = 1 + Math.sin(time * 3) * 0.04;
    r.shape.circle(ship.x, ship.y, 46 * pulse, {
      fill: alpha(palette.ice, 0.1), outline: palette.ice, width: 3,
    });
    r.ctx.save();
    r.ctx.beginPath();
    r.ctx.arc(ship.x, ship.y, 46 * pulse, Math.PI * 1.05, Math.PI * 1.55);
    r.ctx.strokeStyle = alpha(palette.text, 0.75);
    r.ctx.lineWidth = 3;
    r.ctx.lineCap = 'round';
    r.ctx.stroke();
    r.ctx.restore();
  }
}

/**
 * Draw every ship in world space (own ship last, on top) and return the
 * local ship's screen position for the HUD and danger glow.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {number} dt - Frame delta in seconds.
 * @returns {?{ship: object, screenX: number, screenY: number, gap: number}} Mine, or null.
 */
export function drawShips(r, view, ctx, dt) {
  const camX = typeof view.camX === 'number' ? view.camX : 0;
  const ships = (view.ships || []).filter((ship) => !ship.out);
  let mine = null;
  const ordered = ships.slice().sort((a, b) => {
    const aMine = ctx && ctx.myId === a.id ? 1 : 0;
    const bMine = ctx && ctx.myId === b.id ? 1 : 0;
    return aMine - bMine;
  });
  for (const ship of ordered) {
    const record = updateFlame(ship, dt);
    emitTrail(r, ship, record, camX);
    // Soft blob shadow under the hull grounds the ship a touch.
    r.shadow(ship.x, ship.y + 32, 38, { alpha: 0.16 });
    const isMine = Boolean(ctx && ctx.myId === ship.id);
    if (isMine && typeof r.youMarker === 'function' && r.youMarker.ground) {
      r.youMarker.ground(ship.x, ship.y + 40, { scale: 0.55, time: fx.clock });
    }
    drawShip(r, ship, ctx, view, fx.clock);
    if (isMine) {
      mine = {
        ship,
        screenX: ship.x - camX,
        screenY: ship.y,
        gap: ship.x - camX,
      };
      fx.myScreenX = mine.screenX;
      fx.myScreenY = mine.screenY;
      fx.hasMine = true;
      if (typeof r.youMarker === 'function' && r.youMarker.top) {
        r.youMarker.top(ship.x, ship.y + 40, { scale: 0.55, time: fx.clock });
      }
    }
  }
  if (!mine) {
    fx.hasMine = false;
  }
  return mine;
}
