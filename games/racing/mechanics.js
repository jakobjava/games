// Drift Derby race mechanics beyond plain laps: slipstream drafting
// and magnet pull, item boxes and the five items (boost, travelling
// shell, oil slick, shield, magnet), and boost-gated shortcuts.
// Split out of rules.js so the race tick stays readable; everything
// here is pure simulation over plain-data state.

import { applyBoost, applySpin } from './kart.js';
import { levelAtDistance, sampleAtDistance } from './track.js';
import { pointAlongShortcut, shortcutArcAtPoint } from './track-query.js';

// One-letter item codes keep snapshots small; the HUD and kart
// badges expand them back to names.
export const ITEM_CODE = {
  boost: 'b', shell: 's', oil: 'o', shield: 'h', magnet: 'm',
};
export const ITEM_BOX_RESPAWN = 6;
export const SLIPSTREAM_TIME = 1;
export const SLIPSTREAM_RANGE = 310;

/**
 * The item a kart draws from a box, weighted by race place so the
 * back of the field gets the exciting toys and the leader gets
 * useful but modest ones. No single item wins a race by itself.
 * @param {object} rng - The seeded simulation rng.
 * @param {number} place - The kart's current place, 1 is leading.
 * @returns {string} Item name: boost, shell, oil, shield or magnet.
 */
export function itemForPlace(rng, place) {
  if (place >= 6) return rng.pick(['boost', 'boost', 'shell', 'magnet']);
  if (place >= 3) return rng.pick(['boost', 'shell', 'shield', 'oil']);
  return rng.pick(['shield', 'oil', 'boost']);
}

/**
 * Spend a shield to block one hazard hit (shell or oil).
 * @param {object} kart - The kart that was hit.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the shield absorbed the hit.
 */
export function breakShield(kart, ctx) {
  if (!(kart.shieldTime > 0)) return false;
  kart.shieldTime = 0;
  ctx.emit('shieldHit', { playerId: kart.id, x: kart.x, y: kart.y });
  return true;
}

/**
 * Use the item a kart is holding, if the ability button was pressed.
 * @param {object} state - The game state.
 * @param {object} track - The runtime track.
 * @param {object} kart - The kart state.
 * @param {object} input - The kart's input this tick.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function useItem(state, track, kart, input, ctx) {
  if (!kart.item || kart.finished) return;
  if (!(input && input.pressed && input.pressed.ability === true)) return;
  const item = kart.item;
  kart.item = null;
  const base = { playerId: kart.id, item, x: kart.x, y: kart.y };
  if (item === 'boost') {
    const level = (kart.place || 1) >= 7 ? 3 : 2;
    applyBoost(kart, level);
    kart.boosts += 1;
    ctx.emit('boost', { ...base, level });
    ctx.emit('itemUse', base);
  } else if (item === 'shield') {
    kart.shieldTime = 4;
    ctx.emit('itemUse', base);
  } else if (item === 'oil') {
    state.oilSeq += 1;
    state.oils.push({
      id: state.oilSeq,
      x: kart.x - Math.cos(kart.angle) * 58,
      y: kart.y - Math.sin(kart.angle) * 58,
      level: kart.level || 0,
      ownerId: kart.id,
      armAt: ctx.time + 0.8,
      born: ctx.time,
    });
    ctx.emit('itemUse', base);
  } else if (item === 'shell') {
    state.shellSeq += 1;
    const at = sampleAtDistance(track, (kart.distAlong || 0) + 80);
    state.shells.push({
      id: state.shellSeq,
      x: at.x, y: at.y,
      distAlong: at.distAlong,
      level: kart.level || 0,
      ownerId: kart.id,
      born: ctx.time,
      age: 0,
    });
    ctx.emit('itemUse', base);
  } else if (item === 'magnet') {
    kart.magnetTime = 5;
    ctx.emit('itemUse', base);
  }
}

/**
 * Slipstream charging and payouts, plus the magnet pull. A kart
 * tucked close behind another for a full second earns a short
 * boost; a magnet kart is pulled toward the kart ahead of it.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
export function updateSlipstreamMagnet(state, ctx, dt) {
  for (const kart of state.karts) {
    kart.slipCd = Math.max(0, (kart.slipCd || 0) - dt);
    const speed = Math.hypot(kart.vx, kart.vy);
    let drafting = false;
    if (!kart.finished && kart.hopTime <= 0 && kart.slipCd <= 0 && speed > 240) {
      const hx = Math.cos(kart.angle);
      const hy = Math.sin(kart.angle);
      for (const other of state.karts) {
        if (other === kart || other.hopTime > 0) continue;
        if ((other.level || 0) !== (kart.level || 0)) continue;
        if (Boolean(other.inShortcut) !== Boolean(kart.inShortcut)) continue;
        if (Math.hypot(other.vx, other.vy) < 140) continue;
        const dx = other.x - kart.x;
        const dy = other.y - kart.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 70 || dist > SLIPSTREAM_RANGE) continue;
        if ((dx / dist) * hx + (dy / dist) * hy < 0.72) continue;
        const lateral = Math.abs(dx * -hy + dy * hx);
        if (lateral > 90) continue;
        drafting = true;
        break;
      }
    }
    if (drafting) {
      kart.slipTime = Math.min(SLIPSTREAM_TIME, (kart.slipTime || 0) + dt);
      if (kart.slipTime >= SLIPSTREAM_TIME) {
        kart.slipTime = 0;
        kart.slipCd = 1.6;
        applyBoost(kart, 1);
        kart.boosts += 1;
        ctx.emit('slipstream', { playerId: kart.id, x: kart.x, y: kart.y });
      }
    } else {
      kart.slipTime = Math.max(0, (kart.slipTime || 0) - dt * 1.5);
    }

    if (kart.magnetTime > 0 && !kart.finished) {
      let best = null;
      let bestGap = Infinity;
      for (const other of state.karts) {
        if (other === kart || other.finished) continue;
        if ((other.level || 0) !== (kart.level || 0)) continue;
        const gap = (other.totalProgress || 0) - (kart.totalProgress || 0);
        if (gap <= 20 || gap > 750 || gap >= bestGap) continue;
        bestGap = gap;
        best = other;
      }
      if (best) {
        const dx = best.x - kart.x;
        const dy = best.y - kart.y;
        const dist = Math.hypot(dx, dy) || 1;
        const pull = 680 * dt;
        kart.vx += (dx / dist) * pull;
        kart.vy += (dy / dist) * pull;
        const speedNow = Math.hypot(kart.vx, kart.vy);
        const cap = 760;
        if (speedNow > cap) {
          kart.vx *= cap / speedNow;
          kart.vy *= cap / speedNow;
        }
      }
    }
  }
}

/**
 * Advance dropped oils: spin out the first grounded kart that
 * drives over one (unless shielded), then the oil is spent.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateOils(state, ctx) {
  for (let i = state.oils.length - 1; i >= 0; i -= 1) {
    const oil = state.oils[i];
    if (ctx.time - oil.born > 20) {
      state.oils.splice(i, 1);
      continue;
    }
    if (ctx.time < oil.armAt) continue;
    for (const kart of state.karts) {
      if (kart.finished || kart.hopTime > 0 || kart.oilCd > 0) continue;
      if ((kart.level || 0) !== oil.level) continue;
      if (Math.hypot(kart.x - oil.x, kart.y - oil.y) > 50) continue;
      state.oils.splice(i, 1);
      if (breakShield(kart, ctx)) break;
      applySpin(kart, 0.7, ctx.rng.next() < 0.5 ? -1 : 1);
      kart.oilCd = 1.6;
      ctx.emit('oilHit', {
        playerId: kart.id, ownerId: oil.ownerId, x: oil.x, y: oil.y,
      });
      break;
    }
  }
}

/**
 * Advance fired shells along the centerline, bouncing side to side
 * between the walls. A shell spins out the first grounded kart it
 * meets (its owner is safe for the first half second).
 * @param {object} state - The game state.
 * @param {object} track - The runtime track.
 * @param {object} ctx - The simulation context.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
export function updateShells(state, track, ctx, dt) {
  for (let i = state.shells.length - 1; i >= 0; i -= 1) {
    const shell = state.shells[i];
    shell.age += dt;
    if (shell.age > 6) {
      state.shells.splice(i, 1);
      continue;
    }
    shell.distAlong = (shell.distAlong + 640 * dt) % track.length;
    const at = sampleAtDistance(track, shell.distAlong);
    const lateral = Math.sin(shell.distAlong * 0.018) * at.w * 0.5;
    shell.x = at.x + at.nx * lateral;
    shell.y = at.y + at.ny * lateral;
    shell.level = levelAtDistance(track, shell.distAlong);
    let spent = false;
    for (const kart of state.karts) {
      if (kart.finished || kart.hopTime > 0) continue;
      if ((kart.level || 0) !== shell.level) continue;
      if (kart.id === shell.ownerId && shell.age < 0.6) continue;
      if (Math.hypot(kart.x - shell.x, kart.y - shell.y) > 56) continue;
      spent = true;
      if (!breakShield(kart, ctx)) {
        applySpin(kart, 0.8, ctx.rng.next() < 0.5 ? -1 : 1);
        ctx.emit('shellHit', {
          playerId: shell.ownerId, victimId: kart.id, x: shell.x, y: shell.y,
        });
      }
      break;
    }
    if (spent) state.shells.splice(i, 1);
  }
}

/**
 * Collect an item box when a grounded kart with an empty hand
 * drives over it; the box respawns after a few seconds.
 * @param {object} state - The game state.
 * @param {object} kart - The kart state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function collectItemBox(state, kart, ctx) {
  if (kart.item || kart.finished || kart.hopTime > 0) return;
  for (const box of state.itemBoxes) {
    if (ctx.time < box.readyAt) continue;
    if ((box.trackLevel || 0) !== (kart.level || 0)) continue;
    if (Math.hypot(kart.x - box.x, kart.y - box.y) > (box.r || 58) + 14) continue;
    kart.item = itemForPlace(ctx.rng, kart.place || 1);
    box.readyAt = ctx.time + ITEM_BOX_RESPAWN;
    ctx.emit('itemPickup', {
      playerId: kart.id, item: kart.item, x: box.x, y: box.y,
    });
    return;
  }
}

/**
 * Enforce boost gates on gated shortcuts: a grounded, unboosted
 * kart crossing the gate line bounces back before it; boosted or
 * airborne karts pass straight through.
 * @param {object} state - The game state.
 * @param {object} track - The runtime track.
 * @param {object} kart - The kart state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateBoostGate(track, kart, ctx) {
  if (!kart.inShortcut) {
    kart.cutId = null;
    kart.cutArc = -1;
    return;
  }
  let current = null;
  let bestDist = Infinity;
  for (const candidate of track.shortcuts) {
    if (typeof candidate.boostGateArc !== 'number') continue;
    const arc = shortcutArcAtPoint(candidate, kart.x, kart.y);
    const point = pointAlongShortcut(candidate, arc);
    const dist = Math.hypot(kart.x - point.x, kart.y - point.y);
    if (dist < bestDist) {
      bestDist = dist;
      current = { shortcut: candidate, arc };
    }
  }
  if (!current || bestDist > (current.shortcut.w + current.shortcut.runoff)) {
    kart.cutId = null;
    kart.cutArc = -1;
    return;
  }
  const { shortcut: gated, arc } = current;
  if (kart.cutId !== gated.id) {
    kart.cutId = gated.id;
    kart.cutArc = arc;
    return;
  }
  const gateArc = gated.boostGateArc;
  if (kart.cutArc < gateArc && arc >= gateArc && kart.boostTime <= 0 && kart.hopTime <= 0) {
    const back = pointAlongShortcut(gated, Math.max(0, gateArc - 36));
    kart.x = back.x;
    kart.y = back.y;
    const along = kart.vx * back.tx + kart.vy * back.ty;
    if (along > 0) {
      kart.vx -= 1.45 * along * back.tx;
      kart.vy -= 1.45 * along * back.ty;
    }
    kart.cutArc = gateArc - 36;
    ctx.emit('boostGate', {
      playerId: kart.id, x: kart.x, y: kart.y, speed: Math.round(Math.abs(along)),
    });
    return;
  }
  kart.cutArc = arc;
}

