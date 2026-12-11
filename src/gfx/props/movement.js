// Movement props: jump pad (teal plate, big arrow), boost strip (streaming
// chevrons), conveyor (moving rollers), spinner (rotating bar) and the
// moving block platform with its dashed path.
import { palette, shade, tint, alpha } from '../palette.js';
import {
  circlePath, cornerBolts, fillStroke, hazardStripes, inLocal,
  propShadow, roundedRectPath, streamingChevrons,
} from './helpers.js';

const TEAL = palette.props.movement;

/**
 * Draw a jump pad: teal plate that squashes when it launches someone,
 * with a bold arrow along its launch direction.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The jump pad prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawJumpPad(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  const flash = prop.flash || 0;
  propShadow(r, prop, Math.max(prop.w, prop.h) * 0.42, prop.h * 0.18);
  inLocal(r, prop, () => {
    ctx.save();
    ctx.scale(1 + flash * 0.1, 1 - flash * 0.16);
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 20);
    fillStroke(ctx, TEAL, palette.ink, 5);
    roundedRectPath(ctx, -prop.w / 2 + 12, -prop.h / 2 + 12, prop.w - 24, prop.h - 24, 14);
    fillStroke(ctx, shade(TEAL, 0.16), null, 0);
    // Arrow: shaft plus head, bobbing gently along its direction.
    const bob = Math.sin(time * 3) * 3;
    const aw = prop.w * 0.52;
    const ah = prop.h * 0.34;
    ctx.beginPath();
    ctx.moveTo(-aw / 2 + bob, -ah * 0.32);
    ctx.lineTo(aw * 0.08 + bob, -ah * 0.32);
    ctx.lineTo(aw * 0.08 + bob, -ah * 0.62);
    ctx.lineTo(aw / 2 + bob, 0);
    ctx.lineTo(aw * 0.08 + bob, ah * 0.62);
    ctx.lineTo(aw * 0.08 + bob, ah * 0.32);
    ctx.lineTo(-aw / 2 + bob, ah * 0.32);
    ctx.closePath();
    fillStroke(ctx, palette.text, palette.ink, 4);
    cornerBolts(ctx, prop.w, prop.h, 18);
    ctx.restore();
  });
}

/**
 * Draw a boost strip: teal strip with chevrons streaming along it.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The boost prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawBoost(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  inLocal(r, prop, () => {
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 16);
    fillStroke(ctx, shade(TEAL, 0.14), palette.ink, 5);
    ctx.save();
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 16);
    ctx.clip();
    streamingChevrons(ctx, prop.w, prop.h, time, 300, palette.text, 8);
    ctx.restore();
    ctx.fillStyle = tint(TEAL, 0.3);
    ctx.fillRect(-prop.w / 2 + 4, -prop.h / 2 + 4, prop.w - 8, 5);
    ctx.fillRect(-prop.w / 2 + 4, prop.h / 2 - 9, prop.w - 8, 5);
  });
}

/**
 * Draw a conveyor: dark belt with rollers scrolling along the belt and
 * side rails, so the drift direction reads at a glance.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The conveyor prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawConveyor(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  propShadow(r, prop, Math.max(prop.w, prop.h) * 0.4, prop.h * 0.16);
  inLocal(r, prop, () => {
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 18);
    fillStroke(ctx, shade(TEAL, 0.52), palette.ink, 5);
    ctx.save();
    roundedRectPath(ctx, -prop.w / 2 + 8, -prop.h / 2 + 8, prop.w - 16, prop.h - 16, 12);
    ctx.clip();
    const spacing = 30;
    const offset = (((time * (prop.speed || 230)) % spacing) + spacing) % spacing;
    ctx.strokeStyle = shade(TEAL, 0.3);
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = -prop.w / 2 + offset - spacing; x < prop.w / 2 + spacing; x += spacing) {
      ctx.moveTo(x, -prop.h / 2);
      ctx.lineTo(x, prop.h / 2);
    }
    ctx.stroke();
    streamingChevrons(ctx, prop.w, prop.h, time, (prop.speed || 230) * 0.8, tint(TEAL, 0.35), 6);
    ctx.restore();
    // Side rails.
    ctx.fillStyle = tint(TEAL, 0.22);
    ctx.fillRect(-prop.w / 2 + 2, -prop.h / 2 + 2, prop.w - 4, 9);
    ctx.fillRect(-prop.w / 2 + 2, prop.h / 2 - 11, prop.w - 4, 9);
  });
}

/**
 * Draw a spinner: a rotating teal bar with hazard tips and an accent hub.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The spinner prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawSpinner(r, prop, opts = {}) {
  const ctx = r.ctx;
  propShadow(r, prop, prop.w * 0.34, 10);
  inLocal(r, prop, () => {
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, prop.h / 2);
    fillStroke(ctx, TEAL, palette.ink, 5);
    // Hazard tips.
    hazardStripes(ctx, -prop.w / 2 + 3, -prop.h / 2 + 3, prop.w * 0.16, prop.h - 6, palette.props.danger, 18);
    hazardStripes(ctx, prop.w / 2 - prop.w * 0.16 - 3, -prop.h / 2 + 3, prop.w * 0.16, prop.h - 6, palette.props.danger, 18);
    // Direction arc around the hub.
    ctx.beginPath();
    ctx.arc(0, 0, prop.h * 0.95, -0.5, 1.1);
    ctx.strokeStyle = alpha(palette.text, 0.85);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
    const tipX = Math.cos(1.25) * prop.h * 0.95;
    const tipY = Math.sin(1.25) * prop.h * 0.95;
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(1.25 + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(7, 0);
    ctx.lineTo(-6, 4);
    ctx.closePath();
    ctx.fillStyle = palette.text;
    ctx.fill();
    ctx.restore();
    circlePath(ctx, 0, 0, prop.h * 0.58);
    fillStroke(ctx, palette.props.control, palette.ink, 5);
    circlePath(ctx, 0, 0, prop.h * 0.2);
    ctx.fillStyle = palette.ink;
    ctx.fill();
  });
}

/**
 * Draw a moving block: a stone platform on its dashed path, with a faint
 * arrow showing the travel direction.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The moving block prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawMovingBlock(r, prop, opts = {}) {
  void opts;
  const ctx = r.ctx;
  const sx = prop.sx ?? prop.x;
  const sy = prop.sy ?? prop.y;
  const tx = prop.tx ?? prop.x;
  const ty = prop.ty ?? prop.y;
  if (Math.hypot(tx - sx, ty - sy) > 12) {
    ctx.save();
    ctx.strokeStyle = alpha(palette.textMuted, 0.4);
    ctx.lineWidth = 5;
    ctx.setLineDash([16, 14]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  propShadow(r, prop, Math.max(prop.w, prop.h) * 0.44, prop.h * 0.22);
  inLocal(r, prop, () => {
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 16);
    fillStroke(ctx, palette.stone, palette.ink, 5);
    roundedRectPath(ctx, -prop.w / 2 + 14, -prop.h / 2 + 14, prop.w - 28, prop.h - 28, 12);
    fillStroke(ctx, tint(palette.stone, 0.18), shade(palette.stone, 0.3), 3);
    cornerBolts(ctx, prop.w, prop.h, 22);
    const pathAngle = Math.atan2(ty - sy, tx - sx);
    ctx.save();
    ctx.rotate(pathAngle);
    ctx.beginPath();
    ctx.moveTo(-18, -13);
    ctx.lineTo(4, 0);
    ctx.lineTo(-18, 13);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fillStyle = alpha(palette.ink, 0.35);
    ctx.fill();
    ctx.restore();
  });
}
