// Control props (accent gold): switch lever, pressure plate, the gate it
// drives, the capture ring, and the reward pedestal with its item glyph.
import { palette, shade, tint, alpha } from '../palette.js';
import {
  circlePath, cornerBolts, fillStroke, inLocal, propShadow, roundedRectPath,
} from './helpers.js';

const GOLD = palette.props.control;

/**
 * Draw a switch: gold base plate with a lever knob that flips between its
 * off and on ends.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The switch prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawSwitch(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  const radius = prop.r || 38;
  propShadow(r, prop, radius * 1.1, radius * 0.4);
  inLocal(r, prop, () => {
    if (prop.on) {
      circlePath(ctx, 0, 0, radius * 1.28 + Math.sin(time * 3) * 2);
      ctx.fillStyle = alpha(tint(GOLD, 0.35), 0.18);
      ctx.fill();
    }
    circlePath(ctx, 0, 0, radius);
    fillStroke(ctx, GOLD, palette.ink, 5);
    circlePath(ctx, 0, 0, radius * 0.7);
    fillStroke(ctx, shade(GOLD, 0.14), palette.ink, 3);
    // Lever slot and knob; the knob rests at the far end when on.
    const knobX = prop.on ? radius * 0.42 : -radius * 0.42;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.48, 0);
    ctx.lineTo(radius * 0.48, 0);
    ctx.stroke();
    circlePath(ctx, knobX, 0, radius * 0.34);
    fillStroke(ctx, palette.text, palette.ink, 4);
    circlePath(ctx, knobX - 3, -3, radius * 0.1);
    ctx.fillStyle = alpha(palette.text, 0.9);
    ctx.fill();
  });
}

/**
 * Draw a pressure plate: gold panel that sinks and darkens while pressed.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The plate prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawPlate(r, prop, opts = {}) {
  void opts;
  const ctx = r.ctx;
  const active = Boolean(prop.active);
  inLocal(r, prop, () => {
    ctx.save();
    const shrink = active ? 0.94 : 1;
    ctx.scale(shrink, shrink);
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 16);
    fillStroke(ctx, active ? shade(GOLD, 0.22) : GOLD, palette.ink, 5);
    roundedRectPath(ctx, -prop.w / 2 + 13, -prop.h / 2 + 13, prop.w - 26, prop.h - 26, 10);
    fillStroke(ctx, active ? tint(GOLD, 0.18) : shade(GOLD, 0.16), null, 0);
    // Down arrows printed on the plate.
    ctx.fillStyle = alpha(palette.ink, 0.55);
    for (const fx of [-0.22, 0.22]) {
      const cx = prop.w * fx;
      ctx.beginPath();
      ctx.moveTo(cx - 7, -prop.h * 0.16);
      ctx.lineTo(cx + 7, -prop.h * 0.16);
      ctx.lineTo(cx, prop.h * 0.18);
      ctx.closePath();
      ctx.fill();
    }
    cornerBolts(ctx, prop.w, prop.h, 17);
    ctx.restore();
  });
}

/**
 * Draw a gate: gold-framed slatted panel that sinks into its floor slot as
 * open01 rises. The frame posts stay put so the opening reads clearly.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The gate prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawGate(r, prop, opts = {}) {
  void opts;
  const ctx = r.ctx;
  const open01 = Math.min(1, Math.max(0, prop.open01 || 0));
  propShadow(r, prop, prop.w * 0.36, 8);
  inLocal(r, prop, () => {
    // Floor slot.
    roundedRectPath(ctx, -prop.w / 2, -prop.h * 0.75, prop.w, prop.h * 1.5, 10);
    fillStroke(ctx, alpha(shade(GOLD, 0.5), 0.75), null, 0);
    // Sinking slats, anchored at the near edge of the slot.
    const panelH = prop.h * 1.5 * (1 - open01);
    if (panelH > 3) {
      const top = prop.h * 0.75 - panelH;
      const count = Math.max(2, Math.round(prop.w / 38));
      for (let i = 0; i < count; i++) {
        const slatW = prop.w / count;
        const x = -prop.w / 2 + i * slatW + 3;
        roundedRectPath(ctx, x, top, slatW - 6, panelH, 5);
        fillStroke(ctx, shade(GOLD, 0.18), palette.ink, 3.5);
      }
      // Bottom rail of the panel.
      roundedRectPath(ctx, -prop.w / 2 + 2, prop.h * 0.75 - Math.min(16, panelH), prop.w - 4, Math.min(16, panelH), 5);
      fillStroke(ctx, GOLD, palette.ink, 4);
    }
    // Frame posts with accent caps.
    for (const side of [-1, 1]) {
      roundedRectPath(ctx, side * prop.w / 2 - 13, -prop.h, 26, prop.h * 2, 9);
      fillStroke(ctx, GOLD, palette.ink, 5);
      circlePath(ctx, side * prop.w / 2, -prop.h + 12, 5);
      ctx.fillStyle = palette.ink;
      ctx.fill();
    }
  });
}

/**
 * Draw a capture zone: gold ring with rotating dashes; fills while a
 * single body holds it, flickers between segments while contested.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The capture prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawCapture(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  const radius = prop.r || 130;
  const holder = prop.holder || null;
  const contested = !holder && Array.isArray(prop.inside) && prop.inside.length > 1;
  inLocal(r, prop, () => {
    circlePath(ctx, 0, 0, radius);
    ctx.fillStyle = alpha(GOLD, holder ? 0.34 : 0.2);
    ctx.fill();
    circlePath(ctx, 0, 0, radius);
    ctx.strokeStyle = shade(GOLD, 0.25);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.save();
    circlePath(ctx, 0, 0, radius - 7);
    ctx.strokeStyle = holder ? GOLD : tint(GOLD, 0.25);
    ctx.lineWidth = 9;
    ctx.lineCap = 'butt';
    ctx.setLineDash(contested ? [34, 30] : [52, 26]);
    ctx.lineDashOffset = contested ? -time * 90 : -time * 45;
    ctx.stroke();
    ctx.restore();
    circlePath(ctx, 0, 0, 9);
    fillStroke(ctx, GOLD, palette.ink, 3.5);
    if (holder) {
      // Small star above the centre marks a held zone.
      ctx.save();
      ctx.translate(0, -radius * 0.52 + Math.sin(time * 3) * 3);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? 15 : 6.5;
        const px = Math.cos(angle) * rad;
        const py = Math.sin(angle) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      fillStroke(ctx, palette.accent, palette.ink, 3);
      ctx.restore();
    }
  });
}

/**
 * Draw one pedestal item glyph (health cross, shield, shell, lightning,
 * or a reward star for game-defined items).
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {string} item - Item name from the map ('health' default).
 * @param {number} x - Centre x (world space).
 * @param {number} y - Centre y.
 * @param {number} size - Glyph size.
 * @returns {void}
 */
function drawItemGlyph(ctx, item, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  if (item === 'health') {
    circlePath(ctx, 0, 0, size * 0.62);
    fillStroke(ctx, palette.text, palette.ink, 3.5);
    ctx.fillStyle = palette.props.reward;
    ctx.fillRect(-size * 0.42, -size * 0.14, size * 0.84, size * 0.28);
    ctx.fillRect(-size * 0.14, -size * 0.42, size * 0.28, size * 0.84);
  } else if (item === 'shield') {
    ctx.beginPath();
    ctx.moveTo(-size * 0.45, -size * 0.4);
    ctx.lineTo(size * 0.45, -size * 0.4);
    ctx.lineTo(size * 0.45, size * 0.08);
    ctx.quadraticCurveTo(size * 0.45, size * 0.42, 0, size * 0.62);
    ctx.quadraticCurveTo(-size * 0.45, size * 0.42, -size * 0.45, size * 0.08);
    ctx.closePath();
    fillStroke(ctx, palette.props.bounce, palette.ink, 3.5);
    ctx.beginPath();
    ctx.moveTo(-size * 0.22, -size * 0.16);
    ctx.lineTo(size * 0.22, -size * 0.16);
    ctx.strokeStyle = palette.text;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (item === 'ammo') {
    ctx.rotate(-0.6);
    roundedRectPath(ctx, -size * 0.18, -size * 0.1, size * 0.62, size * 0.2, size * 0.1);
    fillStroke(ctx, palette.accent, palette.ink, 3.5);
    ctx.beginPath();
    ctx.moveTo(size * 0.44, -size * 0.1);
    ctx.lineTo(size * 0.68, 0);
    ctx.lineTo(size * 0.44, size * 0.1);
    ctx.closePath();
    fillStroke(ctx, shade(palette.accent, 0.2), palette.ink, 3);
  } else if (item === 'speed') {
    ctx.beginPath();
    ctx.moveTo(size * 0.18, -size * 0.62);
    ctx.lineTo(-size * 0.34, size * 0.08);
    ctx.lineTo(-size * 0.02, size * 0.08);
    ctx.lineTo(-size * 0.18, size * 0.62);
    ctx.lineTo(size * 0.34, -size * 0.08);
    ctx.lineTo(size * 0.02, -size * 0.08);
    ctx.closePath();
    fillStroke(ctx, palette.props.movement, palette.ink, 3.5);
  } else {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? size * 0.58 : size * 0.26;
      const px = Math.cos(angle) * rad;
      const py = Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    fillStroke(ctx, palette.props.reward, palette.ink, 3.5);
  }
  ctx.restore();
}

/**
 * Draw a pickup pedestal: stone column base with a bobbing item when
 * ready, or a respawn progress ring while it recharges.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The pedestal prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawPedestal(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  const radius = prop.r || 42;
  propShadow(r, prop, radius * 1.1, radius * 0.4);
  inLocal(r, prop, () => {
    circlePath(ctx, 0, 0, radius);
    fillStroke(ctx, palette.stone, palette.ink, 5);
    circlePath(ctx, 0, 0, radius * 0.78);
    fillStroke(ctx, tint(palette.stone, 0.2), shade(palette.stone, 0.3), 3);
    circlePath(ctx, 0, 0, radius * 0.9);
    ctx.strokeStyle = palette.props.reward;
    ctx.lineWidth = 5;
    ctx.stroke();
    if (prop.ready) {
      const bobY = -radius * 0.62 + Math.sin(time * 2.4) * 4;
      circlePath(ctx, 0, bobY + radius * 0.34, radius * 0.42);
      ctx.fillStyle = alpha(palette.props.reward, 0.22);
      ctx.fill();
      drawItemGlyph(ctx, prop.item || 'health', 0, bobY, radius * 0.95);
    } else {
      const frac = Math.min(1, Math.max(0, prop.spawnFrac || 0));
      circlePath(ctx, 0, 0, radius * 0.55);
      ctx.strokeStyle = alpha(palette.props.reward, 0.25);
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.55, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.strokeStyle = palette.props.reward;
      ctx.stroke();
    }
  });
}
