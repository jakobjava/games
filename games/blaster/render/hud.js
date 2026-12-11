import { clamp } from '../../../src/engine/math.js';
import { alpha as paletteAlpha } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { ABILITY_COOLDOWN, WEAPONS } from '../weapons.js';
import { drawScoreRace, drawTimer } from './scoreboard.js';

const CROSSHAIRS = {
  zapper: { gap: 10, length: 16, circle: 0 },
  boomer: { gap: 24, length: 18, circle: 30 },
  longshot: { gap: 9, length: 20, circle: 27 },
  pop: { gap: 12, length: 14, circle: 18 },
};

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: (r && r.width) || 1920, h: (r && r.height) || 1080 };
}

/**
 * Create the HUD effect state carried between frames.
 * @returns {object} The HUD state.
 */
export function createHudState() {
  return {
    hitmarkT: 0,
    hitmarkHead: false,
    hitmarkKo: false,
    dmgNumbers: [],
    eliminated: null,
    heartT: 0,
    damageT: 0,
    damageAngle: 0,
    hurtT: 0,
    finalePhase: null,
    finaleRevealed: 0,
    finaleWinnerPlayed: false,
  };
}

/**
 * Draw a rounded progress bar.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - Left x.
 * @param {number} y - Top y.
 * @param {number} w - Full width.
 * @param {number} h - Height.
 * @param {number} frac - Filled fraction 0 to 1.
 * @param {string} fillColor - Fill color.
 * @returns {void}
 */
function drawBar(r, x, y, w, h, frac, fillColor) {
  r.shape.roundRect(x, y, w, h, h / 2, {
    fill: r.palette.surface2,
    outline: null,
    width: 0,
  });
  const filled = Math.max(h, w * clamp(frac, 0, 1));
  r.shape.roundRect(x, y, filled, h, h / 2, {
    fill: fillColor,
    outline: null,
    width: 0,
  });
}

/**
 * Draw the bottom-left health and bounce-pad cooldown panel.
 * @param {object} r - The renderer drawing kit.
 * @param {object} me - The local view entry.
 * @returns {void}
 */
function drawHealthPanel(r, me) {
  const rect = visibleRect(r);
  const x = rect.x + 32;
  const y = rect.y + rect.h - 116;
  const w = 368;
  const h = 100;
  r.shape.roundRect(x, y, w, h, 16, {
    fill: r.palette.surface,
    outline: null,
    width: 0,
    alpha: 0.88,
  });
  const hp = clamp(me.hp || 0, 0, 100);
  const hpColor = hp > 35 ? r.palette.success : r.palette.danger;
  r.text('Health', x + 24, y + 22, {
    size: 22,
    weight: 700,
    align: 'left',
    baseline: 'middle',
    color: r.palette.textMuted,
  });
  drawBar(r, x + 24, y + 34, 210, 18, hp / 100, hpColor);
  r.text(`${Math.round(hp)}`, x + 248, y + 44, {
    font: 'display',
    size: 34,
    weight: 700,
    align: 'left',
    baseline: 'middle',
    color: hpColor,
  });

  const cooldown = me.ability || 0;
  const ready = cooldown <= 0;
  const frac = ready ? 1 : 1 - cooldown / ABILITY_COOLDOWN;
  r.text('Bounce pad', x + 24, y + 80, {
    size: 22,
    weight: 700,
    align: 'left',
    baseline: 'middle',
    color: r.palette.textMuted,
  });
  drawBar(r, x + 160, y + 72, 110, 14, frac, ready ? r.palette.accent : r.palette.textMuted);
  r.text(ready ? 'Ready' : `${Math.ceil(cooldown)}`, x + w - 24, y + 80, {
    size: 24,
    weight: 800,
    align: 'right',
    baseline: 'middle',
    color: ready ? r.palette.accent : r.palette.text,
  });
}

/**
 * Draw the bottom-right blaster panel: name, ammo, reload and charge state.
 * @param {object} r - The renderer drawing kit.
 * @param {object} me - The local view entry.
 * @returns {void}
 */
function drawWeaponPanel(r, me) {
  const rect = visibleRect(r);
  const x = rect.x + rect.w - 400;
  const y = rect.y + rect.h - 116;
  const w = 368;
  const h = 100;
  r.shape.roundRect(x, y, w, h, 16, {
    fill: r.palette.surface,
    outline: null,
    width: 0,
    alpha: 0.88,
  });
  const def = WEAPONS[me.weapon] || WEAPONS.zapper;
  const label = me.weapon === 'pop' ? 'Pop pistol' : def.label;
  r.text(label, x + 24, y + 30, {
    font: 'display',
    size: 34,
    weight: 700,
    align: 'left',
    baseline: 'middle',
    color: r.palette.text,
    maxWidth: 200,
  });
  const ammo = me.ammo || 0;
  const lowAmmo = ammo <= Math.max(1, Math.floor(def.magazine * 0.25));
  r.text(`${ammo} / ${def.magazine}`, x + w - 24, y + 32, {
    font: 'display',
    size: 40,
    weight: 700,
    align: 'right',
    baseline: 'middle',
    color: lowAmmo && !me.reload ? r.palette.danger : r.palette.accent,
  });

  if (me.reload > 0) {
    const frac = clamp(1 - me.reload / def.reloadTime, 0, 1);
    drawBar(r, x + 24, y + 58, w - 48, 14, frac, r.palette.accent);
    r.text('Reloading', x + 24, y + 84, {
      size: 22,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: r.palette.textMuted,
    });
  } else if (me.weapon === 'longshot' && (me.charge || 0) > 0) {
    const frac = clamp(me.charge / 0.8, 0, 1);
    drawBar(r, x + 24, y + 58, w - 48, 14, frac, r.palette.accent);
    r.text(frac >= 1 ? 'Full charge' : 'Charging', x + 24, y + 84, {
      size: 22,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: frac >= 1 ? r.palette.accent : r.palette.textMuted,
    });
  } else if (lowAmmo) {
    r.text('Low ammo — press R', x + 24, y + 74, {
      size: 24,
      weight: 800,
      align: 'left',
      baseline: 'middle',
      color: r.palette.danger,
    });
  } else {
    r.text(me.weapon === 'pop' ? 'Q swaps back' : 'Q swaps sidearm', x + 24, y + 74, {
      size: 22,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: r.palette.textMuted,
    });
  }
}

/**
 * Draw the per-blaster crosshair, the Longshot charge arc and the hitmarker.
 * @param {object} r - The renderer drawing kit.
 * @param {object} me - The local view entry.
 * @param {object} state - The HUD effect state.
 * @returns {void}
 */
function drawCrosshair(r, me, state) {
  const rect = visibleRect(r);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const spec = CROSSHAIRS[me.weapon] || CROSSHAIRS.zapper;
  const zoomScale = me.zoom ? 0.6 : 1;
  let gap = spec.gap * zoomScale;
  if (me.weapon === 'longshot' && me.charge > 0) {
    gap += clamp(me.charge / 0.8, 0, 1) * 7;
  }
  // Sustained fire opens the crosshair up, matching the recoil pattern.
  gap += clamp(me.recoil || 0, 0, 8) * 2;
  const length = spec.length * zoomScale;
  const color = r.palette.text;
  const tick = (x1, y1, x2, y2) => {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], { outline: color, width: 4, alpha: 0.95 });
  };
  tick(cx - gap - length, cy, cx - gap, cy);
  tick(cx + gap, cy, cx + gap + length, cy);
  tick(cx, cy - gap - length, cx, cy - gap);
  tick(cx, cy + gap, cx, cy + gap + length);
  if (spec.circle > 0) {
    r.shape.circle(cx, cy, spec.circle * zoomScale, {
      fill: null,
      outline: paletteAlpha(r.palette.text, 0.55),
      width: 3,
    });
  }
  r.shape.circle(cx, cy, 3.5, { fill: color, outline: null, width: 0 });

  if (me.weapon === 'longshot' && me.charge > 0) {
    const frac = clamp(me.charge / 0.8, 0, 1);
    r.ctx.save();
    r.ctx.beginPath();
    r.ctx.arc(cx, cy, spec.circle * zoomScale + 14, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    r.ctx.strokeStyle = r.palette.accent;
    r.ctx.lineWidth = 6;
    r.ctx.lineCap = 'round';
    r.ctx.stroke();
    r.ctx.restore();
  }

  if (state.hitmarkT > 0) {
    const ko = Boolean(state.hitmarkKo);
    const fade = clamp(state.hitmarkT / (ko ? 0.45 : 0.2), 0, 1);
    const scale = ko ? 1.55 : 1;
    const inner = (22 + (1 - fade) * 10) * scale;
    const outer = inner + 16 * scale;
    const hitColor = ko || state.hitmarkHead ? r.palette.accent : r.palette.text;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      r.shape.line([
        { x: cx + sx * inner * 0.72, y: cy + sy * inner * 0.72 },
        { x: cx + sx * outer * 0.72, y: cy + sy * outer * 0.72 },
      ], { outline: hitColor, width: ko ? 8 : 6, alpha: fade });
    }
  }
}

/**
 * Draw the small floating damage numbers for the local player's own hits,
 * stacked beside the crosshair and drifting up as they fade.
 * @param {object} r - The renderer drawing kit.
 * @param {object} state - The HUD effect state.
 * @returns {void}
 */
function drawDamageNumbers(r, state) {
  if (!Array.isArray(state.dmgNumbers) || state.dmgNumbers.length === 0) {
    return;
  }
  const rect = visibleRect(r);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  state.dmgNumbers.forEach((entry, index) => {
    const frac = clamp(entry.t / 0.7, 0, 1);
    const rise = (1 - frac) * 24;
    r.text(`${entry.value}`, cx + 66 + index * 8, cy - 58 - index * 34 - rise, {
      font: 'display',
      size: entry.head ? 32 : 27,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: entry.head ? r.palette.accent : r.palette.text,
      outline: { color: r.palette.ink, width: 4 },
      alpha: frac,
    });
  });
}

/**
 * Draw the damage direction wedge at the screen edge plus a hurt frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} state - The HUD effect state.
 * @returns {void}
 */
function drawDamageFeedback(r, state) {
  const rect = visibleRect(r);
  if (state.hurtT > 0) {
    const fade = clamp(state.hurtT / 0.55, 0, 1);
    r.shape.roundRect(rect.x + 8, rect.y + 8, rect.w - 16, rect.h - 16, 26, {
      fill: null,
      outline: r.palette.danger,
      width: 12,
      alpha: fade * 0.55,
    });
    r.shape.roundRect(rect.x + 30, rect.y + 30, rect.w - 60, rect.h - 60, 22, {
      fill: null,
      outline: r.palette.danger,
      width: 26,
      alpha: fade * 0.16,
    });
  }
  if (state.damageT <= 0) {
    return;
  }
  const fade = clamp(state.damageT / 0.9, 0, 1);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const angle = state.damageAngle;
  const edgeX = cx + Math.sin(angle) * (rect.w / 2 - 46);
  const edgeY = cy - Math.cos(angle) * (rect.h / 2 - 46);
  const inwardX = -Math.sin(angle);
  const inwardY = Math.cos(angle);
  const perpX = Math.cos(angle);
  const perpY = Math.sin(angle);
  const tipX = edgeX + inwardX * 42;
  const tipY = edgeY + inwardY * 42;
  const baseHalf = 34;
  r.shape.polygon([
    { x: tipX, y: tipY },
    { x: edgeX + perpX * baseHalf, y: edgeY + perpY * baseHalf },
    { x: edgeX - perpX * baseHalf, y: edgeY - perpY * baseHalf },
  ], {
    fill: r.palette.danger,
    outline: r.palette.ink,
    width: 3,
    alpha: fade * 0.95,
  });
}

/**
 * Draw the full in-play HUD (not the respawn screen): score race, timer,
 * health and weapon panels, crosshair and damage feedback. Timers in the
 * HUD state decay by dt here.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @param {object} state - The HUD effect state from createHudState.
 * @param {number} dt - Frame time in seconds.
 * @returns {void}
 */
export function drawHud(r, view, ctx, state, dt) {
  const step = clamp(dt || 0, 0, 0.05);
  state.hitmarkT = Math.max(0, state.hitmarkT - step);
  if (state.hitmarkT <= 0) {
    state.hitmarkKo = false;
  }
  state.damageT = Math.max(0, state.damageT - step);
  state.hurtT = Math.max(0, state.hurtT - step);
  if (Array.isArray(state.dmgNumbers)) {
    for (const entry of state.dmgNumbers) {
      entry.t -= step;
    }
    state.dmgNumbers = state.dmgNumbers.filter((entry) => entry.t > 0);
  }

  drawScoreRace(r, view, ctx);
  drawTimer(r, view);

  const me = ctx.myId
    ? (view.players || []).find((player) => player.id === ctx.myId) || null
    : null;
  if (!me || !me.alive) {
    return;
  }
  drawHealthPanel(r, me);
  drawWeaponPanel(r, me);
  drawCrosshair(r, me, state);
  drawDamageNumbers(r, state);
  drawDamageFeedback(r, state);
  // Subtle low-health heartbeat, faster and a touch louder as health drops.
  state.heartT = Math.max(0, (state.heartT || 0) - step);
  if (me.hp > 0 && me.hp <= 35) {
    if (state.heartT <= 0) {
      const urgency = clamp(1 - me.hp / 35, 0, 1);
      sfx.play('heartbeat', { volume: 0.25 + urgency * 0.3 });
      state.heartT = me.hp < 20 ? 0.75 : 0.95;
    }
  } else if (me.hp > 35) {
    state.heartT = 0;
  }
  if (me.prot) {
    const rect = visibleRect(r);
    r.text('Shielded', rect.x + rect.w / 2, rect.y + rect.h / 2 + 76, {
      size: 24,
      weight: 800,
      align: 'center',
      baseline: 'middle',
      color: r.palette.accent,
      outline: { color: r.palette.ink, width: 5 },
    });
  }
  if (me.over) {
    const rect = visibleRect(r);
    r.text(`Overcharged ${Math.ceil(me.over)}`, rect.x + rect.w / 2, rect.y + rect.h / 2 + (me.prot ? 112 : 82), {
      size: 24,
      weight: 800,
      align: 'center',
      baseline: 'middle',
      color: r.palette.accent,
      outline: { color: r.palette.ink, width: 5 },
    });
  }
}
