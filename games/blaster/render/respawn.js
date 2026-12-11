import { clamp } from '../../../src/engine/math.js';
import { MAIN_WEAPONS, WEAPONS } from '../weapons.js';
import { RESPAWN_TIME } from '../rules.js';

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

const DESCRIPTIONS = {
  zapper: 'All-rounder. Nine body hits pop.',
  boomer: 'Eight pellets up close. Two blasts pop.',
  longshot: 'Charge up. A full headshot pops.',
};

// Simple gun silhouettes in a 260 by 100 box, pointing right.
const ICONS = {
  zapper: [
    [18, 34], [150, 28], [205, 40], [248, 44], [248, 60], [168, 64],
    [160, 72], [122, 72], [120, 96], [86, 96], [92, 66], [26, 64],
  ],
  boomer: [
    [14, 26], [150, 18], [232, 26], [232, 52], [158, 58], [164, 78],
    [118, 84], [114, 98], [74, 98], [80, 70], [18, 68],
  ],
  longshot: [
    [6, 46], [58, 40], [108, 38], [122, 22], [182, 22], [188, 38],
    [256, 45], [256, 55], [122, 59], [118, 71], [80, 71], [76, 93],
    [50, 93], [54, 63], [10, 59],
  ],
};

/**
 * Draw one selectable blaster icon inside a card.
 * @param {object} r - The renderer drawing kit.
 * @param {string} weaponId - The blaster id.
 * @param {number} cx - Icon centre x.
 * @param {number} cy - Icon centre y.
 * @param {string} color - Icon fill color.
 * @returns {void}
 */
function drawBlasterIcon(r, weaponId, cx, cy, color) {
  const points = (ICONS[weaponId] || ICONS.zapper).map(([x, y]) => ({
    x: cx - 130 + x,
    y: cy - 50 + y,
  }));
  r.shape.polygon(points, {
    fill: color,
    outline: r.palette.ink,
    width: 5,
  });
  if (weaponId === 'boomer') {
    for (const dy of [-13, 13]) {
      r.shape.circle(cx + 100, cy + dy - 8, 11, {
        fill: r.palette.ink,
        outline: null,
        width: 0,
      });
    }
  }
  if (weaponId === 'longshot') {
    r.shape.circle(cx + 24, cy - 28, 10, {
      fill: r.palette.accent,
      outline: r.palette.ink,
      width: 3,
    });
  }
}

/**
 * Draw a small keycap with a single letter.
 * @param {object} r - The renderer drawing kit.
 * @param {string} letter - The key label.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @returns {void}
 */
function drawKeycap(r, letter, x, y) {
  r.shape.roundRect(x - 27, y - 6, 54, 52, 12, {
    fill: r.palette.surface2,
    outline: r.palette.ink,
    width: 3,
  });
  r.text(letter, x, y + 32, {
    font: 'display',
    size: 30,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.text,
  });
}

/**
 * Draw the respawn screen: a dimming overlay, who popped you, the countdown,
 * and three blaster cards with the selected one highlighted.
 * @param {object} r - The renderer drawing kit.
 * @param {object} me - The local view entry (dead, with respawn and loadout).
 * @param {string} colorHex - The local player's color for the icons.
 * @param {?object} [eliminated] - Killer card data {name, label, hp, headshot}
 *   or {fall: true} when the arena itself did it.
 * @returns {void}
 */
export function drawRespawn(r, me, colorHex, eliminated = null) {
  const rect = visibleRect(r);
  const topY = rect.y;
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: r.palette.ink,
    outline: null,
    width: 0,
    alpha: 0.62,
  });

  const cx = rect.x + rect.w / 2;
  r.text('Popped!', cx, topY + 156, {
    font: 'display',
    size: 80,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.text,
    outline: { color: r.palette.ink, width: 10 },
  });
  r.text('Choose a blaster for your next life.', cx, topY + 216, {
    size: 30,
    align: 'center',
    baseline: 'middle',
    color: r.palette.textMuted,
    outline: { color: r.palette.ink, width: 6 },
  });

  if (eliminated) {
    const panelW = Math.min(800, rect.w - 80);
    const panelY = topY + 254;
    r.shape.roundRect(cx - panelW / 2, panelY - 23, panelW, 46, 16, {
      fill: r.palette.surface2,
      outline: null,
      width: 0,
      alpha: 0.95,
    });
    const line = eliminated.fall
      ? 'You fell out of the arena.'
      : `Popped by ${eliminated.name} with a ${eliminated.label || 'blaster'}`
        + `${eliminated.headshot ? ' headshot' : ''}`
        + `${typeof eliminated.hp === 'number' ? ` · ${eliminated.hp} health left.` : '.'}`;
    r.text(line, cx, panelY, {
      size: 25,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: r.palette.accent,
      maxWidth: panelW - 36,
    });
  }

  const cardWidth = 430;
  const cardHeight = 330;
  const gap = 28;
  const totalWidth = cardWidth * 3 + gap * 2;
  const startX = cx - totalWidth / 2;
  const cardY = topY + 290;

  MAIN_WEAPONS.forEach((weaponId, index) => {
    const x = startX + index * (cardWidth + gap);
    const selected = me.loadout === weaponId;
    const def = WEAPONS[weaponId];
    r.shape.roundRect(x, cardY, cardWidth, cardHeight, 16, {
      fill: selected ? r.palette.surface2 : r.palette.surface,
      outline: selected ? r.palette.accent : null,
      width: selected ? 6 : 0,
      alpha: selected ? 1 : 0.92,
    });
    r.shape.rect(x + 24, cardY + 22, cardWidth - 48, 14, {
      fill: colorHex,
      outline: null,
      width: 0,
      alpha: selected ? 1 : 0.55,
    });
    drawBlasterIcon(r, weaponId, x + cardWidth / 2, cardY + 118, colorHex);
    r.text(def.label, x + cardWidth / 2, cardY + 208, {
      font: 'display',
      size: 42,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: selected ? r.palette.accent : r.palette.text,
    });
    r.text(DESCRIPTIONS[weaponId], x + cardWidth / 2, cardY + 244, {
      size: 25,
      align: 'center',
      baseline: 'middle',
      color: r.palette.textMuted,
      maxWidth: cardWidth - 48,
    });
    const stats = weaponId === 'boomer'
      ? '8 pellets · 2 shots'
      : `${def.label === 'Longshot' ? 'Charge shot' : 'Auto'} · ${def.magazine} rounds`;
    r.text(stats, x + cardWidth / 2, cardY + 272, {
      size: 23,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: r.palette.textMuted,
    });
    if (selected) {
      const pillWidth = 150;
      r.shape.roundRect(x + cardWidth / 2 - pillWidth / 2, cardY + cardHeight - 42, pillWidth, 34, 17, {
        fill: r.palette.accent,
        outline: null,
        width: 0,
      });
      r.text('Selected', x + cardWidth / 2, cardY + cardHeight - 24, {
        size: 22,
        weight: 800,
        align: 'center',
        baseline: 'middle',
        color: r.palette.ink,
      });
    }
  });

  const remaining = Math.max(0, me.respawn || 0);
  r.text(`Back in ${Math.ceil(remaining)}`, cx, topY + 700, {
    font: 'display',
    size: 52,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.accent,
  });
  const barWidth = 560;
  const frac = clamp(1 - remaining / RESPAWN_TIME, 0, 1);
  r.shape.roundRect(cx - barWidth / 2, topY + 742, barWidth, 16, 8, {
    fill: r.palette.surface2,
    outline: null,
    width: 0,
  });
  r.shape.roundRect(cx - barWidth / 2, topY + 742, Math.max(16, barWidth * frac), 16, 8, {
    fill: r.palette.accent,
    outline: null,
    width: 0,
  });

  drawKeycap(r, 'A', cx - 118, topY + 812);
  drawKeycap(r, 'D', cx - 44, topY + 812);
  r.text('to change blaster', cx - 2, topY + 838, {
    size: 28,
    weight: 700,
    align: 'left',
    baseline: 'middle',
    color: r.palette.textMuted,
  });
}
