// Tanks: chunky top-down hulls with treads in the player color, a
// driver avatar seated beside the turret, turret and barrel that track
// the aim, and burnt wrecks for knocked-out tanks. No name tags: the
// HUD list carries the names, colors and slot symbols apart.

import { alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { SLOT_SYMBOLS } from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { clamp } from '../../../src/engine/math.js';
import { MAX_TANK_HP, TANK_RADIUS } from '../movement.js';
import { RELOAD_SECONDS } from '../shells.js';
import {
  effectDue, firePulse, hitPulse, reloadGlowPulse, tankVisual,
} from './state.js';

const HULL_LENGTH = 68;
const HULL_WIDTH = 52;
const BARREL_LENGTH = 54;
const AVATAR_SCALE = 0.42;
const MARKER_Y = TANK_RADIUS + 4;
const MARKER_SCALE = 0.78;

/**
 * Participant info for a tank id, with a slot 0 fallback.
 * @param {object} ctx - The render context.
 * @param {string} id - The tank id.
 * @returns {object} The player info.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || { id, slot: 0, team: null, name: '' };
}

/**
 * Draw the two tread bands in hull-local space, ticks scrolling with travel.
 * @param {object} r - The renderer drawing kit.
 * @param {boolean} wreck - True for a burnt wreck.
 * @param {number} travelled - Distance travelled this round in pixels.
 * @returns {void}
 */
function drawTreads(r, wreck, travelled) {
  const fill = wreck ? shade(palette.stone, 0.42) : palette.ink;
  const tickFill = wreck ? shade(palette.stone, 0.2) : alpha(palette.textMuted, 0.6);
  const phase = (travelled % 13) - 6.5;
  for (const side of [-1, 1]) {
    const centerY = side * (HULL_WIDTH / 2 - 2);
    r.shape.roundRect(-32, centerY - 8, 64, 16, 8, {
      fill, outline: palette.ink, width: 3,
    });
    for (let step = -2; step <= 2; step += 1) {
      const tickX = step * 13 + phase;
      if (tickX < -26 || tickX > 26) {
        continue;
      }
      r.shape.roundRect(tickX - 3, centerY - 4, 6, 8, 2.5, {
        fill: tickFill, outline: null, width: 0,
      });
    }
  }
}

/**
 * Draw hull details in hull-local space: rear deck with the slot symbol,
 * a front plate, a center stripe and headlights.
 * @param {object} r - The renderer drawing kit.
 * @param {string} color - The hull base color.
 * @param {number} slot - The player slot for the symbol.
 * @param {boolean} wreck - True for a burnt wreck.
 * @returns {void}
 */
function drawHullDetails(r, color, slot, wreck) {
  const body = wreck ? shade(palette.stone, 0.3) : color;
  r.shape.roundRect(-30, -14, 20, 28, 8, {
    fill: shade(body, 0.26), outline: null, width: 0, alpha: 0.9,
  });
  r.shape.roundRect(17, -15, 14, 30, 7, {
    fill: tint(body, 0.2), outline: null, width: 0, alpha: 0.9,
  });
  r.shape.roundRect(-8, -5, 24, 10, 5, {
    fill: shade(body, 0.3), outline: null, width: 0, alpha: 0.45,
  });
  const symbol = SLOT_SYMBOLS[slot] || 'circle';
  drawSymbol(r.ctx, symbol, -20, 0, 17, wreck ? alpha(palette.ink, 0.5) : alpha(palette.ink, 0.72));
  if (!wreck) {
    for (const side of [-1, 1]) {
      r.shape.circle(27, side * 13, 3.2, {
        fill: palette.accent, outline: palette.ink, width: 2,
      });
    }
  }
  for (const side of [-1, 1]) {
    r.shape.circle(-28, side * 10, 3, {
      fill: palette.ink, outline: null, width: 0, alpha: 0.8,
    });
  }
}

/**
 * Draw barrel and turret dome in turret-local space, recoiling briefly
 * after a shot.
 * @param {object} r - The renderer drawing kit.
 * @param {string} color - The turret base color.
 * @param {boolean} wreck - True for a burnt wreck.
 * @param {number} recoil - Barrel recoil in pixels.
 * @returns {void}
 */
function drawTurret(r, color, wreck, recoil) {
  const body = wreck ? shade(palette.stone, 0.34) : color;
  r.shape.polygon([
    { x: 4 - recoil, y: -6 },
    { x: BARREL_LENGTH - recoil, y: -4.5 },
    { x: BARREL_LENGTH - recoil, y: 4.5 },
    { x: 4 - recoil, y: 6 },
  ], { fill: shade(body, 0.28), outline: palette.ink, width: 3 });
  r.shape.roundRect(BARREL_LENGTH - 11 - recoil, -5.5, 9, 11, 3, {
    fill: palette.ink, outline: null, width: 0,
  });
  r.shape.circle(BARREL_LENGTH - 1 - recoil, 0, 3, {
    fill: palette.ink, outline: null, width: 0,
  });
  r.shape.circle(-recoil * 0.5, 0, 18, {
    fill: tint(body, 0.16), outline: palette.ink, width: 5,
  });
  r.shape.circle(-5 - recoil * 0.5, 0, 7.5, {
    fill: shade(body, 0.24), outline: palette.ink, width: 3,
  });
}

/**
 * Reload ring around the turret dome: a faint track while the shell
 * count blocks the barrel, an accent arc filling with the reload,
 * and a short success glow the moment the barrel loads.
 * @param {object} r - The renderer drawing kit.
 * @param {object} tank - The view tank.
 * @param {boolean} isMine - True for the local tank (drawn clearest).
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawReloadRing(r, tank, isMine, time) {
  const radius = 25;
  const width = isMine ? 5 : 3;
  const cd = typeof tank.cd === 'number' ? tank.cd : 0;
  if (cd > 0) {
    const fraction = clamp(1 - cd / RELOAD_SECONDS, 0.03, 1);
    r.shape.circle(tank.x, tank.y, radius, {
      fill: null,
      outline: alpha(palette.text, isMine ? 0.3 : 0.16),
      width,
    });
    const steps = Math.max(2, Math.ceil(fraction * 28));
    const points = [];
    for (let step = 0; step <= steps; step += 1) {
      const angle = -Math.PI / 2 + (step / steps) * fraction * Math.PI * 2;
      points.push({
        x: tank.x + Math.cos(angle) * radius,
        y: tank.y + Math.sin(angle) * radius,
      });
    }
    r.shape.line(points, {
      outline: isMine ? palette.accent : alpha(palette.accent, 0.8),
      width,
    });
    return;
  }
  const glow = reloadGlowPulse(tank.id, time);
  if (glow > 0) {
    r.shape.circle(tank.x, tank.y, radius + (1 - glow) * 5, {
      fill: null,
      outline: alpha(palette.success, (isMine ? 0.95 : 0.65) * glow),
      width,
    });
    return;
  }
  const cap = typeof tank.tr === 'number' && tank.tr > 0 ? 3 : 2;
  if ((tank.own || 0) >= cap) {
    r.shape.circle(tank.x, tank.y, radius, {
      fill: null,
      outline: alpha(palette.textMuted, isMine ? 0.4 : 0.2),
      width,
    });
  }
}

/**
 * Emit tread dust while driving fast, or smoke from a wreck.
 * @param {object} r - The renderer drawing kit.
 * @param {object} tank - The view tank.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function emitTankEffects(r, tank, time) {
  if (!r.particles || typeof r.particles.burst !== 'function') {
    return;
  }
  const speed = Math.hypot(tank.vx || 0, tank.vy || 0);
  if (tank.out) {
    if (effectDue(tank.id, 'smoke', time, 0.34)) {
      r.particles.burst(tank.x, tank.y - 6, {
        count: 2,
        colors: [shade(palette.stone, 0.3), shade(palette.stone, 0.46)],
        shape: 'circle',
        speed: [26, 70],
        size: [6, 11],
        life: [0.8, 1.35],
        direction: -Math.PI / 2,
        spread: 0.7,
        gravity: -60,
      });
    }
    return;
  }
  if (speed > 190 && effectDue(tank.id, 'dust', time, 0.16)) {
    const side = Math.floor(time * 6) % 2 === 0 ? 1 : -1;
    const perpX = -Math.sin(tank.hull || 0);
    const perpY = Math.cos(tank.hull || 0);
    const rearX = tank.x - Math.cos(tank.hull || 0) * 28 + perpX * side * 20;
    const rearY = tank.y - Math.sin(tank.hull || 0) * 28 + perpY * side * 20;
    r.particles.burst(rearX, rearY, {
      count: 2,
      colors: [tint(palette.stone, 0.1), shade(palette.stone, 0.18)],
      shape: 'circle',
      speed: [40, 110],
      size: [4, 8],
      life: [0.3, 0.55],
      direction: (tank.hull || 0) + Math.PI,
      spread: 1.1,
    });
  }
}

/**
 * Draw the homing lock warning on a targeted tank: corner brackets spin
 * slowly while the missile locks, with a ring closing in as lock nears.
 * @param {object} r - The renderer drawing kit.
 * @param {object} tank - The view tank.
 * @param {number} lock - Lock fraction 0 to 1 from the missile view.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawLockWarning(r, tank, lock, time) {
  const radius = 52;
  const spinSpeed = lock < 1 ? 2.6 : 0.8;
  const base = time * spinSpeed;
  const ink = palette.danger;
  for (let corner = 0; corner < 4; corner += 1) {
    const angle = base + (corner * Math.PI) / 2 + Math.PI / 4;
    const cx = tank.x + Math.cos(angle) * radius;
    const cy = tank.y + Math.sin(angle) * radius;
    const tangentX = -Math.sin(angle);
    const tangentY = Math.cos(angle);
    const radialX = Math.cos(angle);
    const radialY = Math.sin(angle);
    const arm = 15;
    r.shape.line([
      { x: cx - tangentX * arm + radialX * 6, y: cy - tangentY * arm + radialY * 6 },
      { x: cx + radialX * 6, y: cy + radialY * 6 },
      { x: cx + tangentX * arm + radialX * 6, y: cy + tangentY * arm + radialY * 6 },
    ], { outline: ink, width: 4 });
  }
  if (lock < 1) {
    const ringR = 92 - 40 * lock;
    r.shape.circle(tank.x, tank.y, ringR, {
      fill: null,
      outline: alpha(palette.danger, 0.35 + 0.4 * lock),
      width: 3,
    });
  }
}

/**
 * Draw one tank (or wreck) and its driver. Returns the local you-marker
 * top point when this is the local tank.
 * @param {object} r - The renderer drawing kit.
 * @param {object} tank - The view tank.
 * @param {object} ctx - The render context.
 * @param {number} time - The render time in seconds.
 * @param {Array<object>} missiles - Missile view entries targeting tanks.
 * @returns {?{x: number, y: number}} The marker top point, or null.
 */
function drawTank(r, tank, ctx, time, missiles) {
  const info = infoOf(ctx, tank.id);
  const color = colorFor(info, ctx.mode);
  const wreck = Boolean(tank.out);
  const isMine = Boolean(ctx && ctx.myId === tank.id);
  const visual = tankVisual(tank.id);
  const speed = Math.hypot(tank.vx || 0, tank.vy || 0);
  const slotPhase = (typeof info.slot === 'number' ? info.slot : 0) * 1.37;
  const hull = typeof tank.hull === 'number' ? tank.hull : 0;
  const turret = (typeof tank.turret === 'number' ? tank.turret : 0) + (wreck ? 0.55 : 0);
  const perpVelocity = (tank.vx || 0) * -Math.sin(hull) + (tank.vy || 0) * Math.cos(hull);
  const lean = wreck ? 0 : clamp(perpVelocity * 0.0004, -0.07, 0.07);

  emitTankEffects(r, tank, time);

  if (typeof r.shadow === 'function') {
    r.shadow(tank.x + 4, tank.y + 11, 35, { alpha: wreck ? 0.2 : 0.26 });
  }
  if (isMine && r.youMarker && typeof r.youMarker.ground === 'function') {
    r.youMarker.ground(tank.x, tank.y + MARKER_Y, { scale: MARKER_SCALE, time });
  } else if (isMine && typeof r.youMarker === 'function') {
    r.youMarker(tank.x, tank.y + MARKER_Y, { scale: MARKER_SCALE, time });
  }

  if (!wreck && ((typeof tank.sh === 'number' && tank.sh > 0)
    || (typeof tank.ss === 'number' && tank.ss > 0))) {
    const pulse = 0.55 + 0.3 * Math.sin(time * 4 + slotPhase);
    r.shape.circle(tank.x, tank.y, 42, {
      fill: null,
      outline: alpha(palette.props.bounce, pulse),
      width: 4,
    });
    r.shape.circle(tank.x, tank.y, 46, {
      fill: null,
      outline: alpha(palette.props.bounce, pulse * 0.4),
      width: 2,
    });
  }
  if (!wreck && typeof tank.inv === 'number' && tank.inv > 0) {
    // Post-hit invulnerability blinks at 2 flashes a second.
    const blink = 0.5 + 0.5 * Math.sin(time * Math.PI * 4);
    r.shape.circle(tank.x, tank.y, 36, {
      fill: null,
      outline: alpha(palette.text, 0.15 + 0.4 * blink),
      width: 3,
    });
  }
  if (!wreck && missiles) {
    for (const missile of missiles) {
      if (missile.targetId === tank.id) {
        drawLockWarning(r, tank, typeof missile.lock === 'number' ? missile.lock : 1, time);
      }
    }
  }
  if (!wreck) {
    const hp = typeof tank.hp === 'number' ? tank.hp : MAX_TANK_HP;
    const showHp = hp < MAX_TANK_HP || isMine;
    if (showHp) {
      for (let index = 0; index < MAX_TANK_HP; index += 1) {
        const pipX = tank.x + (index - (MAX_TANK_HP - 1) / 2) * 15;
        const alive = index < hp;
        r.shape.circle(pipX, tank.y - 44, 5, {
          fill: alive
            ? (hp === 1 ? palette.danger : palette.success)
            : alpha(palette.ink, 0.55),
          outline: palette.ink, width: 2,
        });
      }
    }
    const pips = [];
    if (typeof tank.tr === 'number' && tank.tr > 0) pips.push(palette.accent);
    if (typeof tank.bo === 'number' && tank.bo > 0) pips.push(palette.props.movement);
    if (tank.hm) pips.push(palette.danger);
    const pipY = showHp ? -64 : -46;
    pips.forEach((pip, index) => {
      const pipX = tank.x + (index - (pips.length - 1) / 2) * 18;
      r.shape.circle(pipX, tank.y + pipY, 5, {
        fill: pip, outline: palette.ink, width: 2,
      });
    });
  }

  const ctx2d = r.ctx;
  ctx2d.save();
  ctx2d.translate(tank.x, tank.y);
  ctx2d.rotate(hull + lean);
  if (!wreck && speed > 30) {
    ctx2d.translate(0, Math.sin(time * 36 + slotPhase) * 0.8);
  }
  const body = wreck ? shade(palette.stone, 0.3) : shade(color, 0.28);
  r.shape.roundRect(-HULL_LENGTH / 2, -HULL_WIDTH / 2, HULL_LENGTH, HULL_WIDTH, 13, {
    fill: body, outline: palette.ink, width: 5, alpha: wreck ? 0.92 : 1,
  });
  // Treads sit on the hull sides so their bands stay visible from above.
  drawTreads(r, wreck, visual.travelled);
  r.shape.roundRect(-27, -15, 52, 30, 10, {
    fill: wreck ? shade(palette.stone, 0.38) : shade(color, 0.16),
    outline: null, width: 0, alpha: 0.85,
  });
  drawHullDetails(r, color, info.slot || 0, wreck);
  if (wreck) {
    r.shape.line([
      { x: -14, y: -12 },
      { x: -4, y: -2 },
      { x: 4, y: -6 },
      { x: 14, y: 4 },
    ], { outline: alpha(palette.ink, 0.55), width: 3 });
  }
  ctx2d.restore();

  ctx2d.save();
  ctx2d.translate(tank.x, tank.y);
  ctx2d.rotate(turret);
  drawTurret(r, color, wreck, wreck ? 0 : firePulse(tank.id, time) * 10);
  ctx2d.restore();

  if (!wreck) {
    drawReloadRing(r, tank, isMine, time);
    const speedFrac = clamp(speed / 270, 0, 1);
    let squash = Math.sin(time * 2 + slotPhase) * 0.03 + Math.sin(time * 17 + slotPhase) * 0.04 * speedFrac;
    const pulse = hitPulse(tank.id, time);
    if (pulse > 0) {
      squash = Math.max(squash, 0.5 * pulse);
    }
    const firing = firePulse(tank.id, time);
    let expression = 'normal';
    if (pulse > 0.35) {
      expression = 'hurt';
    } else if (firing > 0.45) {
      expression = 'determined';
    }
    if (pulse > 0) {
      r.shape.circle(tank.x, tank.y, 32, {
        fill: alpha(palette.text, pulse * 0.32), outline: null, width: 0,
      });
    }
    const invBlink = typeof tank.inv === 'number' && tank.inv > 0
      ? 0.6 + 0.35 * Math.sin(time * Math.PI * 4)
      : 1;
    // The upright driver sits beside the barrel, in screen space like
    // the racing karts, so the shared avatar stays readable and clear
    // of the turret line whichever way the guns point.
    const turretAngle = typeof tank.turret === 'number' ? tank.turret : 0;
    const aimX = Math.cos(turretAngle);
    const aimY = Math.sin(turretAngle);
    const feetX = tank.x - aimX * 4 - aimY * 13;
    const feetY = tank.y - aimY * 4 + aimX * 13 + 9;
    r.avatar(feetX, feetY, {
      player: { slot: info.slot, team: info.team },
      mode: ctx ? ctx.mode : 'ffa',
      facing: tank.turret,
      expression,
      scale: AVATAR_SCALE,
      squash,
      alpha: invBlink,
      tilt: clamp(perpVelocity * 0.0005, -0.12, 0.12),
      highlight: isMine ? 'accent' : undefined,
      time: time + slotPhase,
    });
  }

  if (!isMine) {
    return null;
  }
  return { x: tank.x, y: tank.y + MARKER_Y };
}

/**
 * Draw every tank: wrecks first, then live tanks back to front with the
 * local tank last, and its you-marker chevron above the effects.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawTanks(r, view, ctx, time) {
  const tanks = (view && view.tanks) || [];
  const missiles = ((view && view.shells) || []).filter((shell) => shell && shell.missile);
  const wrecks = tanks.filter((tank) => tank.out);
  const alive = tanks
    .filter((tank) => !tank.out)
    .slice()
    .sort((a, b) => a.y - b.y);
  const localIndex = alive.findIndex((tank) => Boolean(ctx) && ctx.myId === tank.id);
  let localAlive = null;
  if (localIndex >= 0) {
    const [entry] = alive.splice(localIndex, 1);
    localAlive = entry;
  }
  let markerTop = null;
  for (const tank of wrecks) {
    const marker = drawTank(r, tank, ctx, time, missiles);
    if (marker) {
      markerTop = marker;
    }
  }
  for (const tank of alive) {
    drawTank(r, tank, ctx, time, missiles);
  }
  if (localAlive) {
    markerTop = drawTank(r, localAlive, ctx, time, missiles);
  }
  if (!markerTop || !r.youMarker || typeof r.youMarker.top !== 'function') {
    return;
  }
  const drawTop = () => {
    r.youMarker.top(markerTop.x, markerTop.y, { scale: MARKER_SCALE, time });
  };
  if (typeof r.afterEffects === 'function') {
    r.afterEffects(drawTop);
  } else {
    drawTop();
  }
}
