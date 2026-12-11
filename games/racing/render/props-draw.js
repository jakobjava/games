// Props library drawing for Drift Derby: the static layout is rebuilt
// from the track definition on this client (the same code builds it on
// the host), and the compact dynamic rows in each snapshot update the
// moving pieces, so snapshots stay small.

import { createProps, propExtent } from '../../../src/props/index.js';
import { drawProp } from '../../../src/gfx/props/index.js';

const propsCache = new Map();

// Solid props that should occlude a kart passing behind them; drawn
// after the ground karts. Everything else is floor dressing drawn
// before them.
const SOLID_TYPES = new Set([
  'movingBlock', 'spinner', 'bumper', 'barrel', 'crate', 'glass', 'gate', 'mirror',
]);

/**
 * The merged, draw-ready props for a track: static layout from the
 * definition with this snapshot's dynamic rows applied in place.
 * @param {object} track - The runtime track.
 * @param {Array} rows - Compact rows from the view (or null).
 * @returns {Array<object>} Props to draw.
 */
export function trackPropsForView(track, rows) {
  let props = propsCache.get(track.id);
  if (!props) {
    props = createProps(track.propDefs || [], { dimension: '2d' });
    propsCache.set(track.id, props);
    while (propsCache.size > 4) propsCache.delete(propsCache.keys().next().value);
  }
  if (!Array.isArray(rows)) return props;
  rows.forEach((row, index) => {
    const prop = props[index];
    if (!row || !prop) return;
    prop.x = row[1];
    prop.y = row[2];
    prop.angle = row[4];
    prop.flash = row[7] || 0;
    if (prop.type === 'barrel') {
      prop.fusing = row[5] === 1;
      prop.hidden = row[6] === 1;
    } else if (prop.type === 'crate' || prop.type === 'glass') {
      prop.hp = row[5];
      prop.hidden = row[6] === 1;
    }
  });
  return props;
}

/**
 * Draw the props on one driving level that fall near the view.
 * @param {object} r - The renderer drawing kit.
 * @param {Array<object>} props - Merged props.
 * @param {object} viewRect - The world rectangle being viewed.
 * @param {number} now - The render time in seconds.
 * @param {number} level - Driving level to draw.
 * @param {boolean} solidsOnly - Draw only occluding solids (after karts).
 * @returns {void}
 */
export function drawRaceProps(r, props, viewRect, now, level, solidsOnly) {
  if (!r || !Array.isArray(props)) return;
  for (const prop of props) {
    if ((prop.trackLevel || 0) !== level) continue;
    if (solidsOnly !== SOLID_TYPES.has(prop.type)) continue;
    if (prop.hidden) continue;
    const reach = Math.max(propExtent(prop), Math.hypot(prop.w || 0, prop.h || 0)) + 260;
    const px = prop.type === 'movingBlock' ? (prop.sx ?? prop.x) : prop.x;
    const py = prop.type === 'movingBlock' ? (prop.sy ?? prop.y) : prop.y;
    const inView = px >= viewRect.x - reach && px <= viewRect.x + viewRect.w + reach
      && py >= viewRect.y - reach && py <= viewRect.y + viewRect.h + reach;
    if (!inView) continue;
    drawProp(r, prop, { time: now });
  }
}
