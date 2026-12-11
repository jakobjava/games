import { clamp } from '../../../src/engine/math.js';
import { colorFor } from '../../../src/gfx/palette.js';
import { ordinal } from '../race.js';

// In-race HUD: position chip with the next checkpoint distance, the
// progress bar with a dot for every marble, the local dash status, speed
// and centre flash messages after checkpoints and finishes.

/**
 * Create the HUD feedback state carried between frames.
 * @returns {object} The HUD state.
 */
export function createHudState() {
  return { flashText: '', flashUntil: -1 };
}

/**
 * The visible logical rectangle (`r.view` on full-window rendering),
 * falling back to the 1920x1080 safe area for fakes without one.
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
 * Rank view marbles best first: finishers by place, then progress.
 * @param {Array<object>} marbles - View marble entries.
 * @returns {Array<object>} Ranked entries, best first.
 */
export function rankedMarbles(marbles) {
  // Discrete view fields (fin, cp) can sit fractionally between two
  // snapshots during interpolation; round them back to whole values.
  return marbles.slice().sort((a, b) => {
    const aFin = Math.round(a.fin || 0);
    const bFin = Math.round(b.fin || 0);
    if (aFin && bFin) return aFin - bFin;
    if (aFin !== bFin) return aFin ? -1 : 1;
    return (b.prog || 0) - (a.prog || 0);
  });
}

/**
 * Draw a rounded bar track with a filled fraction.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - Left x.
 * @param {number} y - Top y.
 * @param {number} w - Full width.
 * @param {number} h - Height.
 * @param {number} frac - Filled fraction 0..1.
 * @param {string} fillColor - Fill colour.
 * @returns {void}
 */
function drawBar(r, x, y, w, h, frac, fillColor) {
  r.shape.roundRect(x, y, w, h, h / 2, {
    fill: r.palette.surface2, outline: null, width: 0, alpha: 0.88,
  });
  const filled = Math.max(h, w * clamp(frac, 0, 1));
  r.shape.roundRect(x, y, filled, h, h / 2, {
    fill: fillColor, outline: null, width: 0, alpha: 0.95,
  });
}

/**
 * Draw the marble HUD over the 3D view.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} course - The course definition (for progress totals).
 * @param {Array<object>} ranked - Marbles ranked best first.
 * @param {object} hudState - HUD feedback state.
 * @returns {void}
 */
export function drawHud(r, view, ctx, course, ranked, hudState) {
  const marbles = view.marbles || [];
  if (marbles.length === 0 || !course) return;
  const infos = {};
  for (const info of ctx.players || []) infos[info.id] = info;
  const local = ranked.find((entry) => entry.id === ctx.myId) || null;
  const subject = local || ranked[0];
  const place = ranked.findIndex((entry) => entry.id === subject.id) + 1;
  const total = Math.max(1, course.finishProgress || course.totalLength || 1);
  const subjectProg = subject.prog || 0;
  const rect = visibleRect(r);
  const centerX = rect.x + rect.w / 2;

  // Position chip, top left of the visible area.
  const panelX = rect.x + 32;
  const panelY = rect.y + 32;
  r.shape.roundRect(panelX, panelY, 340, 112, 16, {
    fill: r.palette.surface, outline: null, width: 0, alpha: 0.88,
  });
  const placeColor = place === 1 ? r.palette.accent : r.palette.text;
  r.text(`${ordinal(place)}`, panelX + 24, panelY + 48, {
    font: 'display', size: 56, weight: 700, align: 'left', baseline: 'middle', color: placeColor,
  });
  r.text(`of ${marbles.length}`, panelX + 150, panelY + 62, {
    size: 26, weight: 700, align: 'left', baseline: 'middle', color: r.palette.textMuted,
  });
  let hint;
  const subjectCp = Math.round(subject.cp || 0);
  const subjectFin = Math.round(subject.fin || 0);
  if (subjectFin > 0) {
    hint = `Finished ${ordinal(subjectFin)}`;
  } else {
    const nextCp = course.checkpoints[subjectCp + 1];
    const target = nextCp ? nextCp.progress : total;
    const label = nextCp ? `Next checkpoint ${subjectCp + 1}` : 'Finish';
    hint = `${label} · ${Math.max(0, Math.round(target - subjectProg))} m`;
  }
  r.text(hint, panelX + 24, panelY + 96, {
    size: 23, weight: 700, align: 'left', baseline: 'middle',
    color: (subject.fin || 0) > 0 ? r.palette.success : r.palette.textMuted,
  });

  // Progress bar along the bottom with a dot for every marble.
  const barW = Math.min(940, rect.w - 160);
  const barX = centerX - barW / 2;
  const barY = rect.y + rect.h - 84;
  if (local) {
    drawBar(r, barX, barY, barW, 14, subjectProg / total, r.palette.accent);
  } else {
    r.shape.roundRect(barX, barY, barW, 14, 7, {
      fill: r.palette.surface2, outline: null, width: 0, alpha: 0.88,
    });
  }
  const dotY = barY + 7;
  const ordered = ranked.slice().reverse();
  for (const entry of ordered) {
    if (local && entry.id === local.id) continue;
    const info = infos[entry.id];
    const color = info ? colorFor(info, ctx.mode || 'ffa') : r.palette.p0;
    const frac = clamp((entry.prog || 0) / total, 0, 1);
    const x = barX + frac * barW;
    r.shape.circle(x, dotY, (entry.fin || 0) > 0 ? 11 : 9, {
      fill: color, outline: r.palette.ink, width: 3,
    });
  }
  if (local) {
    const frac = clamp((local.prog || 0) / total, 0, 1);
    const x = barX + frac * barW;
    r.shape.circle(x, dotY, 17, {
      fill: null, outline: r.palette.accent, width: 3,
    });
    const info = infos[local.id];
    const color = info ? colorFor(info, ctx.mode || 'ffa') : r.palette.p0;
    r.shape.circle(x, dotY, 11, {
      fill: color, outline: r.palette.ink, width: 3,
    });
  }
  r.text('Start', barX, barY + 34, {
    size: 20, weight: 700, align: 'left', baseline: 'middle', color: r.palette.textMuted,
  });
  r.text('Finish', barX + barW, barY + 34, {
    size: 20, weight: 700, align: 'right', baseline: 'middle', color: r.palette.textMuted,
  });
  // Mini chequered flag at the finish end of the bar.
  const flagX = barX + barW + 14;
  const flagY = barY - 8;
  r.shape.rect(flagX, flagY, 4, 34, { fill: r.palette.text, outline: null, width: 0 });
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      r.shape.rect(flagX + 4 + col * 9, flagY + row * 9, 9, 9, {
        fill: (row + col) % 2 ? r.palette.ink : r.palette.text, outline: null, width: 0,
      });
    }
  }

  // Dash status pill above the bar centre, plus local speed.
  if (local) {
    const pillW = 250;
    const pillX = centerX - pillW / 2;
    const pillY = barY - 54;
    const waiting = (local.wait || 0) > 0;
    const dashCd = local.dash || 0;
    r.shape.roundRect(pillX, pillY, pillW, 40, 20, {
      fill: r.palette.surface, outline: null, width: 0, alpha: 0.88,
    });
    if (waiting) {
      r.text(`Respawn ${Math.ceil(local.wait)}`, centerX, pillY + 21, {
        size: 24, weight: 800, align: 'center', baseline: 'middle', color: r.palette.danger,
      });
    } else if (dashCd > 0) {
      const frac = clamp(1 - dashCd / 3, 0, 1);
      r.shape.roundRect(pillX + 16, pillY + 27, (pillW - 32) * frac, 6, 3, {
        fill: r.palette.textMuted, outline: null, width: 0,
      });
      r.text(`Dash ${Math.ceil(dashCd)}`, centerX, pillY + 16, {
        size: 22, weight: 800, align: 'center', baseline: 'middle', color: r.palette.text,
      });
    } else {
      r.shape.roundRect(pillX + 6, pillY + 5, pillW - 12, 30, 15, {
        fill: r.palette.accent, outline: null, width: 0,
      });
      r.text('Dash ready', centerX, pillY + 21, {
        size: 24, weight: 800, align: 'center', baseline: 'middle', color: r.palette.ink,
      });
    }
    const speed = Math.hypot(local.vx || 0, local.vz || 0);
    r.text(`${Math.round(speed * 3.6)} km/h`, rect.x + rect.w - 40, barY - 34, {
      size: 28, weight: 800, align: 'right', baseline: 'middle', color: r.palette.textMuted,
      outline: { color: r.palette.ink, width: 5 },
    });
  }

  // Speed streaks at high speed: short lines streaming past the edges.
  if (local) {
    const speed = Math.hypot(local.vx || 0, local.vz || 0);
    if (speed > 13) {
      const strength = clamp((speed - 13) / 8, 0, 1);
      const cx = centerX;
      const cy = rect.y + rect.h * 0.42;
      r.ctx.save();
      r.ctx.globalAlpha = 0.1 + strength * 0.3;
      r.ctx.strokeStyle = r.palette.text;
      r.ctx.lineWidth = 5;
      r.ctx.lineCap = 'round';
      for (let i = 0; i < 10; i += 1) {
        const side = i % 2 === 0 ? -1 : 1;
        const frac = (i / 10) * 0.8 + 0.08;
        const y = rect.y + rect.h * (0.12 + frac * 0.55)
          + Math.sin(i * 12.9898 + Math.floor((ctx.time || 0) * 9) * 2.7) * 14;
        const len = 70 + strength * 190;
        const x0 = cx + side * (rect.w * 0.34 + Math.abs(Math.sin(i * 7.13)) * 90);
        r.ctx.beginPath();
        r.ctx.moveTo(x0, y);
        r.ctx.lineTo(x0 + side * len, y);
        r.ctx.stroke();
      }
      r.ctx.restore();
      void cy;
    }
  }

  // Centre flash message (checkpoint reached, finished).
  const now = ctx.time || 0;
  if (hudState.flashText && now < hudState.flashUntil) {
    const remain = clamp((hudState.flashUntil - now) / 1.6, 0, 1);
    r.ctx.save();
    r.ctx.globalAlpha = clamp(remain * 1.6, 0, 1);
    r.text(hudState.flashText, centerX, rect.y + rect.h * 0.27, {
      font: 'display', size: 64, weight: 700, align: 'center', baseline: 'middle',
      color: r.palette.accent, outline: { color: r.palette.ink, width: 8 },
    });
    r.ctx.restore();
  }
}
