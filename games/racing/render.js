// Placeholder rendering for Drift Derby (full look comes with the next
// task): flat track ribbon, chunky kart bodies with the driver avatar on
// top, the follow camera, a position/lap HUD, boost meter and minimap.

import { alpha, colorFor, palette, shade } from '../../src/gfx/palette.js';
import { sfx } from '../../src/audio/sfx.js';
import { clamp } from '../../src/engine/math.js';
import { getTrack } from './tracks/index.js';
import { DRIFT_BOOST_THRESHOLDS, HOP_TIME } from './kart.js';

const SURFACE_TOKENS = {
  road: () => palette.stone,
  dirt: () => shade(palette.sand, 0.18),
  grass: () => palette.grass,
  sand: () => palette.sand,
  ice: () => palette.ice,
  snow: () => palette.text,
};

/**
 * Palette color for a surface name.
 * @param {string} surface - The surface name.
 * @returns {string} A palette color.
 */
function surfaceColor(surface) {
  const make = SURFACE_TOKENS[surface];
  return make ? make() : palette.stone;
}

/**
 * Ordinal label for a place.
 * @param {number} place - The 1-based place.
 * @returns {string} The ordinal label.
 */
function ordinal(place) {
  if (place === 11 || place === 12 || place === 13) return `${place}th`;
  if (place % 10 === 1) return `${place}st`;
  if (place % 10 === 2) return `${place}nd`;
  if (place % 10 === 3) return `${place}rd`;
  return `${place}th`;
}

/**
 * Format seconds as m:ss.
 * @param {number} seconds - Seconds left.
 * @returns {string} The formatted time.
 */
function formatTime(seconds) {
  const whole = Math.max(0, Math.ceil(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Find participant info for a kart id.
 * @param {object} ctx - The render context.
 * @param {string} id - The kart id.
 * @returns {object} The player info, or a slot 0 fallback.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || { id, slot: 0, team: null };
}

/**
 * Draw the track ground, runoff, road, pads, jump pads and start line.
 * @param {object} r - The renderer drawing kit.
 * @param {object} track - The runtime track.
 * @returns {void}
 */
function drawTrack(r, track) {
  const ground = track.theme === 'dune' ? palette.sand : track.theme === 'ice' ? palette.ice : palette.grass;
  r.ctx.fillStyle = ground;
  r.ctx.fillRect(0, 0, track.bounds.width, track.bounds.height);

  const ribbon = (halfOf) => {
    const left = [];
    const right = [];
    for (let index = 0; index < track.samples.length; index += 3) {
      const sample = track.samples[index];
      const half = halfOf(sample);
      left.push({ x: sample.x + sample.nx * half, y: sample.y + sample.ny * half });
      right.push({ x: sample.x - sample.nx * half, y: sample.y - sample.ny * half });
    }
    return [...left, ...right.reverse()];
  };
  r.shape.polygon(ribbon((sample) => sample.wall), {
    fill: shade(surfaceColor(track.offSurface), 0.12), outline: null, width: 0,
  });
  r.shape.polygon(ribbon((sample) => sample.w), {
    fill: surfaceColor(track.roadSurface), outline: null, width: 0,
  });

  for (const shortcut of track.shortcuts) {
    for (let index = 0; index < shortcut.points.length - 1; index += 1) {
      r.shape.line([shortcut.points[index], shortcut.points[index + 1]], {
        outline: surfaceColor(shortcut.surface), width: shortcut.w * 2,
      });
    }
  }
  for (const zone of track.zones) {
    r.shape.circle(zone.x, zone.y, zone.r, {
      fill: surfaceColor(zone.surface), outline: null, width: 0, alpha: 0.75,
    });
  }
  for (const pad of track.pads) {
    r.shape.circle(pad.x, pad.y, pad.r, { fill: palette.accent, outline: palette.ink, width: 4, alpha: 0.9 });
    r.shape.circle(pad.x, pad.y, pad.r * 0.45, { fill: palette.lava, outline: null, width: 0 });
  }
  for (const jump of track.jumps) {
    r.shape.circle(jump.x, jump.y, jump.r, { fill: palette.danger, outline: palette.ink, width: 4, alpha: 0.8 });
  }

  const gate = track.checkpoints[0];
  if (gate) {
    r.shape.line([
      { x: gate.x - gate.nx * gate.half, y: gate.y - gate.ny * gate.half },
      { x: gate.x + gate.nx * gate.half, y: gate.y + gate.ny * gate.half },
    ], { outline: palette.text, width: 12 });
  }
}

/**
 * Draw one kart: shadow, colored body in the heading direction, driver.
 * @param {object} r - The renderer drawing kit.
 * @param {object} kart - The view kart.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawKart(r, kart, ctx) {
  const info = infoOf(ctx, kart.id);
  const color = colorFor(info, ctx.mode);
  const angle = typeof kart.a === 'number' ? kart.a : 0;
  const hopLift = clamp((kart.h || 0) / HOP_TIME, 0, 1) * 22;
  r.shadow(kart.x, kart.y + 12, 34, { alpha: 0.25 - hopLift * 0.004 });
  if (kart.id === ctx.myId) {
    r.shape.circle(kart.x, kart.y, 48, { fill: null, outline: palette.accent, width: 5, alpha: 0.9 });
  }
  r.ctx.save();
  r.ctx.translate(kart.x, kart.y);
  r.ctx.rotate(angle);
  r.shape.roundRect(-40, -27, 80, 54, 18, { fill: color, outline: palette.ink, width: 5 });
  r.shape.circle(26, -24, 11, { fill: palette.ink, outline: null, width: 0 });
  r.shape.circle(26, 24, 11, { fill: palette.ink, outline: null, width: 0 });
  r.shape.circle(-26, -24, 11, { fill: palette.ink, outline: null, width: 0 });
  r.shape.circle(-26, 24, 11, { fill: palette.ink, outline: null, width: 0 });
  r.ctx.restore();

  r.avatar(kart.x, kart.y + 20 - hopLift, {
    player: { slot: info.slot, team: info.team },
    mode: ctx.mode,
    facing: angle,
    expression: kart.fin ? 'happy' : 'determined',
    scale: 0.55,
  });
}

/**
 * Draw the placeholder HUD in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @param {object} track - The runtime track.
 * @returns {void}
 */
function drawHud(r, view, ctx, track) {
  const me = (view.karts || []).find((kart) => kart.id === ctx.myId) || (view.karts || [])[0];
  r.screenSpace(() => {
    r.shape.roundRect(24, 24, 330, 72, 16, {
      fill: alpha(palette.surface, 0.92), outline: null, width: 0,
    });
    if (me) {
      const label = `${ordinal(me.pos || 1)} · Lap ${me.lap}/${view.laps || 3}`;
      r.text(label, 48, 60, {
        size: 36, weight: 700, font: 'display', align: 'left', baseline: 'middle', color: palette.text,
      });
    }
    r.text(formatTime(view.timeLeft), 960, 58, {
      size: 40, weight: 700, font: 'display', align: 'center', baseline: 'middle', color: palette.text,
    });

    // Minimap panel with every kart as a dot in its player color.
    const mapW = 280;
    const mapH = 190;
    const mapX = 1920 - mapW - 24;
    const mapY = 24;
    r.shape.roundRect(mapX, mapY, mapW, mapH, 16, {
      fill: alpha(palette.surface, 0.85), outline: null, width: 0,
    });
    if (track) {
      const scaleX = (mapW - 32) / track.bounds.width;
      const scaleY = (mapH - 32) / track.bounds.height;
      for (const kart of view.karts || []) {
        const info = infoOf(ctx, kart.id);
        r.shape.circle(mapX + 16 + kart.x * scaleX, mapY + 16 + kart.y * scaleY, kart.id === ctx.myId ? 8 : 6, {
          fill: colorFor(info, ctx.mode), outline: palette.ink, width: 2,
        });
      }
    }

    // Boost meter: drift charge, or the remaining boost while boosting.
    if (me) {
      const meterW = 340;
      const meterX = 960 - meterW / 2;
      const meterY = 1080 - 56;
      let fraction = 0;
      let color = palette.accent;
      if (me.drift) {
        fraction = clamp(me.d / DRIFT_BOOST_THRESHOLDS[2], 0, 1);
        color = me.d >= DRIFT_BOOST_THRESHOLDS[2]
          ? palette.danger
          : me.d >= DRIFT_BOOST_THRESHOLDS[1] ? palette.lava : palette.accent;
      } else if (me.b > 0) {
        fraction = clamp(me.b / 1.35, 0, 1);
        color = palette.accent;
      }
      r.shape.roundRect(meterX, meterY, meterW, 24, 12, {
        fill: alpha(palette.surface, 0.92), outline: null, width: 0,
      });
      if (fraction > 0) {
        r.shape.roundRect(meterX + 4, meterY + 4, (meterW - 8) * fraction, 16, 8, {
          fill: color, outline: null, width: 0,
        });
      }
    }
  });
}

/**
 * Draw the track and karts from the follow camera, then the HUD.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderRace(r, view, ctx) {
  if (!r || !view) return;
  const track = getTrack(view.trackId);
  if (r.camera && track) {
    r.camera.setBounds(track.bounds.width, track.bounds.height);
  }
  const me = (view.karts || []).find((kart) => kart.id === ctx.myId) || (view.karts || [])[0];
  if (r.camera && me) {
    r.camera.follow(me.x, me.y);
  }
  if (track) drawTrack(r, track);
  for (const kart of view.karts || []) {
    drawKart(r, kart, ctx);
  }
  drawHud(r, view, ctx, track);
}

/**
 * React to boost, bump, wall, lap and finish events with particles,
 * sound and a light shake. Feed lines are handled by the framework.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onRaceEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') return;
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const burst = (x, y, opts) => {
    if (r.particles && typeof r.particles.burst === 'function' && typeof x === 'number') {
      r.particles.burst(x, y, opts);
    }
  };
  const mine = data.playerId === (ctx && ctx.myId) || data.otherId === (ctx && ctx.myId);
  if (event.type === 'boost') {
    const level = clamp(data.level || 1, 1, 3);
    sfx.play(level >= 3 ? 'whoosh' : 'pickup', { volume: mine ? 0.9 : 0.4 });
    burst(data.x, data.y, {
      count: 8 + level * 5,
      colors: [palette.accent, palette.lava, palette.text],
      shape: 'spark',
      speed: [160, 380],
      size: [4, 8],
      life: [0.3, 0.55],
    });
    if (mine) r.camera.shake(0.12 + level * 0.05);
  } else if (event.type === 'bump') {
    sfx.play('hit', { volume: mine ? 0.8 : 0.35 });
    burst(data.x, data.y, {
      count: 10, colors: [palette.text, palette.accent], shape: 'star',
      speed: [160, 340], size: [4, 8], life: [0.25, 0.45],
    });
    if (mine) r.camera.shake(0.18);
  } else if (event.type === 'wallHit') {
    sfx.play('bounce', { volume: mine ? 0.7 : 0.3 });
    burst(data.x, data.y, {
      count: 7, colors: [palette.stone, palette.text], shape: 'spark',
      speed: [120, 280], size: [3, 6], life: [0.2, 0.4],
    });
    if (mine) r.camera.shake(0.14);
  } else if (event.type === 'driftStart') {
    sfx.play('whoosh', { volume: mine ? 0.5 : 0.2 });
  } else if (event.type === 'lap') {
    sfx.play('cup', { volume: mine ? 0.8 : 0.35 });
    if (mine) r.camera.shake(0.1);
  } else if (event.type === 'finish') {
    sfx.play('cheer', { volume: 0.9 });
    burst(data.x, data.y, {
      count: 26, colors: [palette.accent, palette.success, palette.text], shape: 'star',
      speed: [220, 480], size: [5, 10], life: [0.4, 0.8], gravity: 320,
    });
    if (mine) r.camera.shake(0.25);
  }
}
