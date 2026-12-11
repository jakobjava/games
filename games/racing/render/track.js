// Track themes and precomputed ribbon geometry for Drift Derby. The
// static painting lives in track-paint.js, the tiled offscreen cache in
// track-cache.js and the animated pads in pads.js; this file owns the
// data all of them use.

import { createRng } from '../../../src/engine/rng.js';
import { palette, shade, tint, mix } from '../../../src/gfx/palette.js';
import { nearestOnTrack, sampleAtDistance } from '../track.js';

const CURB_WIDTH = 36;
const extrasCache = new Map();

/**
 * The spark and flame color for a boost level: 1 accent, 2 cyan, 3 purple.
 * @param {number} level - The boost level, 0 to 3.
 * @returns {string} A palette color.
 */
export function boostLevelColor(level) {
  if (level >= 3) return palette.p5;
  if (level === 2) return palette.p6;
  return palette.accent;
}

/**
 * Palette color for a track surface name.
 * @param {string} surface - The surface name.
 * @returns {string} A palette color.
 */
export function surfaceColor(surface) {
  if (surface === 'dirt') return shade(palette.sand, 0.18);
  if (surface === 'grass') return palette.grass;
  if (surface === 'sand') return palette.sand;
  if (surface === 'ice') return palette.ice;
  if (surface === 'snow') return palette.text;
  if (surface === 'mud') return shade(palette.wood, 0.22);
  if (surface === 'water') return palette.water;
  if (surface === 'lava') return palette.lava;
  return palette.stone;
}

/**
 * The color theme for a track, keyed by its declared theme.
 * @param {object} track - The runtime track.
 * @returns {object} The theme colors.
 */
export function themeForTrack(track) {
  if (track.theme === 'dune') {
    return {
      ground: tint(palette.sand, 0.06),
      groundLight: tint(palette.sand, 0.13),
      groundDark: shade(palette.sand, 0.05),
      outside: shade(palette.sand, 0.3),
      outsideDark: shade(palette.sand, 0.42),
      outsideLight: shade(palette.sand, 0.2),
      road: shade(palette.sand, 0.44),
      roadDark: shade(palette.sand, 0.56),
      roadLight: tint(shade(palette.sand, 0.44), 0.16),
      center: tint(palette.sand, 0.32),
      centerAlpha: 0.65,
      edgeLine: palette.text,
      edgeAlpha: 0.4,
      wall: palette.stone,
      wallDark: shade(palette.stone, 0.3),
      wallLight: tint(palette.stone, 0.28),
      curbA: palette.lava,
      curbB: palette.text,
    };
  }
  if (track.theme === 'ice') {
    return {
      ground: palette.text,
      groundLight: tint(palette.text, 0.3),
      groundDark: shade(palette.text, 0.08),
      outside: mix(palette.stone, palette.night, 0.42),
      outsideDark: mix(palette.stone, palette.night, 0.58),
      outsideLight: mix(palette.stone, palette.night, 0.3),
      road: shade(palette.ice, 0.17),
      roadDark: shade(palette.ice, 0.3),
      roadLight: tint(palette.ice, 0.3),
      center: palette.text,
      centerAlpha: 0.55,
      edgeLine: palette.water,
      edgeAlpha: 0.55,
      wall: mix(palette.stone, palette.water, 0.3),
      wallDark: shade(palette.stone, 0.28),
      wallLight: tint(palette.ice, 0.4),
      curbA: palette.water,
      curbB: palette.text,
    };
  }
  if (track.theme === 'canyon') {
    const rock = mix(palette.sand, palette.lava, 0.22);
    const basalt = mix(palette.stone, palette.night, 0.35);
    const asphalt = shade(palette.stone, 0.22);
    return {
      ground: rock,
      groundLight: tint(rock, 0.1),
      groundDark: shade(rock, 0.12),
      outside: basalt,
      outsideDark: shade(basalt, 0.18),
      outsideLight: tint(basalt, 0.12),
      road: asphalt,
      roadDark: shade(palette.stone, 0.34),
      roadLight: tint(asphalt, 0.18),
      center: tint(palette.sand, 0.1),
      centerAlpha: 0.55,
      edgeLine: palette.lava,
      edgeAlpha: 0.7,
      wall: mix(palette.stone, palette.sand, 0.25),
      wallDark: shade(palette.stone, 0.3),
      wallLight: tint(palette.stone, 0.24),
      curbA: palette.lava,
      curbB: palette.text,
    };
  }
  if (track.theme === 'city') {
    const blocks = mix(palette.night, palette.surface, 0.5);
    const pavement = shade(palette.surface2, 0.18);
    const asphalt = shade(palette.stone, 0.3);
    return {
      ground: pavement,
      groundLight: tint(pavement, 0.12),
      groundDark: shade(pavement, 0.16),
      outside: blocks,
      outsideDark: shade(blocks, 0.2),
      outsideLight: tint(blocks, 0.14),
      road: asphalt,
      roadDark: shade(palette.stone, 0.42),
      roadLight: tint(asphalt, 0.2),
      center: palette.accent,
      centerAlpha: 0.5,
      edgeLine: palette.text,
      edgeAlpha: 0.5,
      wall: palette.stone,
      wallDark: shade(palette.stone, 0.3),
      wallLight: tint(palette.stone, 0.3),
      curbA: palette.accent,
      curbB: palette.text,
    };
  }
  if (track.theme === 'backyard') {
    return {
      ground: palette.grass,
      groundLight: tint(palette.grass, 0.12),
      groundDark: shade(palette.grass, 0.1),
      outside: shade(palette.grass, 0.34),
      outsideDark: shade(palette.grass, 0.46),
      outsideLight: shade(palette.grass, 0.24),
      road: shade(palette.sand, 0.3),
      roadDark: shade(palette.sand, 0.44),
      roadLight: tint(shade(palette.sand, 0.3), 0.18),
      center: palette.text,
      centerAlpha: 0.5,
      edgeLine: palette.text,
      edgeAlpha: 0.5,
      wall: palette.wood,
      wallDark: shade(palette.wood, 0.32),
      wallLight: tint(palette.wood, 0.3),
      curbA: palette.danger,
      curbB: palette.text,
    };
  }
  if (track.theme === 'construction') {
    const gravel = mix(palette.sand, palette.stone, 0.35);
    return {
      ground: gravel,
      groundLight: tint(gravel, 0.12),
      groundDark: shade(gravel, 0.12),
      outside: shade(gravel, 0.28),
      outsideDark: shade(gravel, 0.4),
      outsideLight: shade(gravel, 0.18),
      road: shade(palette.stone, 0.24),
      roadDark: shade(palette.stone, 0.38),
      roadLight: tint(shade(palette.stone, 0.24), 0.18),
      center: palette.accent,
      centerAlpha: 0.55,
      edgeLine: palette.accent,
      edgeAlpha: 0.6,
      wall: palette.accent,
      wallDark: shade(palette.accent, 0.3),
      wallLight: tint(palette.accent, 0.25),
      curbA: palette.ink,
      curbB: palette.accent,
    };
  }
  if (track.theme === 'neon') {
    const blocks = mix(palette.night, palette.surface2, 0.45);
    const asphalt = shade(palette.stone, 0.36);
    return {
      ground: shade(palette.surface2, 0.16),
      groundLight: tint(shade(palette.surface2, 0.16), 0.14),
      groundDark: shade(palette.surface2, 0.26),
      outside: blocks,
      outsideDark: shade(blocks, 0.22),
      outsideLight: tint(blocks, 0.16),
      road: asphalt,
      roadDark: shade(palette.stone, 0.48),
      roadLight: tint(asphalt, 0.24),
      center: palette.p6,
      centerAlpha: 0.65,
      edgeLine: palette.p5,
      edgeAlpha: 0.75,
      wall: palette.stone,
      wallDark: shade(palette.stone, 0.34),
      wallLight: tint(palette.p6, 0.2),
      curbA: palette.p5,
      curbB: palette.p6,
    };
  }
  if (track.theme === 'glacier') {
    const rock = mix(palette.stone, palette.water, 0.22);
    return {
      ground: palette.text,
      groundLight: tint(palette.text, 0.2),
      groundDark: shade(palette.ice, 0.14),
      outside: mix(rock, palette.night, 0.3),
      outsideDark: mix(rock, palette.night, 0.45),
      outsideLight: mix(rock, palette.water, 0.12),
      road: shade(palette.stone, 0.22),
      roadDark: shade(palette.stone, 0.36),
      roadLight: tint(shade(palette.stone, 0.22), 0.2),
      center: palette.text,
      centerAlpha: 0.55,
      edgeLine: palette.ice,
      edgeAlpha: 0.7,
      wall: mix(palette.stone, palette.ice, 0.3),
      wallDark: shade(palette.stone, 0.3),
      wallLight: tint(palette.ice, 0.35),
      curbA: palette.water,
      curbB: palette.text,
    };
  }
  if (track.theme === 'lava') {
    const basalt = mix(palette.stone, palette.night, 0.42);
    const asphalt = shade(palette.stone, 0.3);
    const rock = mix(basalt, palette.lava, 0.14);
    return {
      ground: rock,
      groundLight: tint(rock, 0.12),
      groundDark: shade(rock, 0.16),
      outside: basalt,
      outsideDark: shade(basalt, 0.2),
      outsideLight: tint(basalt, 0.14),
      road: asphalt,
      roadDark: shade(palette.stone, 0.44),
      roadLight: tint(asphalt, 0.22),
      center: palette.lava,
      centerAlpha: 0.6,
      edgeLine: palette.lava,
      edgeAlpha: 0.8,
      wall: mix(palette.stone, palette.lava, 0.2),
      wallDark: shade(palette.stone, 0.34),
      wallLight: tint(palette.lava, 0.18),
      curbA: palette.lava,
      curbB: palette.ink,
    };
  }
  if (track.theme === 'pinball') {
    const floor = mix(palette.surface2, palette.p5, 0.22);
    return {
      ground: shade(floor, 0.14),
      groundLight: tint(floor, 0.06),
      groundDark: shade(floor, 0.26),
      outside: mix(palette.night, palette.p5, 0.3),
      outsideDark: mix(palette.night, palette.p5, 0.42),
      outsideLight: mix(palette.night, palette.p5, 0.2),
      road: shade(palette.stone, 0.28),
      roadDark: shade(palette.stone, 0.42),
      roadLight: tint(shade(palette.stone, 0.28), 0.2),
      center: palette.accent,
      centerAlpha: 0.6,
      edgeLine: palette.text,
      edgeAlpha: 0.6,
      wall: tint(palette.p5, 0.1),
      wallDark: shade(palette.p5, 0.3),
      wallLight: tint(palette.p5, 0.3),
      curbA: palette.accent,
      curbB: palette.p6,
    };
  }
  return {
    ground: palette.grass,
    groundLight: tint(palette.grass, 0.1),
    groundDark: shade(palette.grass, 0.09),
    outside: shade(palette.grass, 0.36),
    outsideDark: shade(palette.grass, 0.48),
    outsideLight: shade(palette.grass, 0.26),
    road: palette.stone,
    roadDark: shade(palette.stone, 0.18),
    roadLight: tint(palette.stone, 0.14),
    center: tint(palette.stone, 0.4),
    centerAlpha: 0.6,
    edgeLine: palette.text,
    edgeAlpha: 0.45,
    wall: palette.wood,
    wallDark: shade(palette.wood, 0.3),
    wallLight: tint(palette.wood, 0.26),
    curbA: palette.danger,
    curbB: palette.text,
  };
}

/**
 * Offset a polyline by a distance along its per-point normals.
 * @param {Array<object>} points - The polyline points.
 * @param {number} offset - The signed offset distance.
 * @returns {Array<object>} The offset points.
 */
function offsetPolyline(points, offset) {
  return points.map((point, index) => {
    const prev = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    return { x: point.x - dy * offset, y: point.y + dx * offset };
  });
}

/**
 * Cone positions along both edges of a shortcut corridor.
 * @param {object} shortcut - The runtime shortcut.
 * @returns {Array<object>} Cone points with outward normal and tangent.
 */
function shortcutCones(shortcut) {
  const cones = [];
  const points = shortcut.points;
  const edgeOffset = shortcut.w + shortcut.runoff * 0.45;
  let travelled = 0;
  let nextAt = 80;
  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const segLen = Math.hypot(dx, dy) || 1;
    const tx = dx / segLen;
    const ty = dy / segLen;
    while (nextAt < travelled + segLen - 40) {
      const t = (nextAt - travelled) / segLen;
      const centreX = from.x + dx * t;
      const centreY = from.y + dy * t;
      for (const side of [-1, 1]) {
        cones.push({
          x: centreX - ty * side * edgeOffset,
          y: centreY + tx * side * edgeOffset,
          nx: -ty * side,
          ny: tx * side,
          tx,
          ty,
        });
      }
      nextAt += 150;
    }
    travelled += segLen;
  }
  return cones;
}

/**
 * Soft ground patches scattered over the whole track bounds. They are
 * generated once per track (not per tile) so a patch crossing a tile
 * seam paints identically in both neighbouring tiles.
 * @param {object} track - The runtime track.
 * @param {string} suffix - The patch list name for the rng seed.
 * @param {number} count - How many patches to place.
 * @returns {Array<object>} The patch ellipses.
 */
function makePatches(track, suffix, count, margin = 80) {
  const rng = createRng(`${track.id}-patches-${suffix}`);
  const patches = [];
  for (let index = 0; index < count; index += 1) {
    patches.push({
      x: rng.range(-margin, track.bounds.width + margin),
      y: rng.range(-margin, track.bounds.height + margin),
      rx: rng.range(90, 240),
      ry: rng.range(38, 90),
      rot: rng.range(0, Math.PI),
      light: index % 2 === 0,
    });
  }
  return patches;
}

/**
 * Raised road segments (bridges, flyovers, crests) as point ribbons,
 * sampled from the centerline around each declared fraction.
 * @param {object} track - The runtime track.
 * @returns {Array<object>} Segment point lists with edge offsets.
 */
function elevatedSegmentsFor(track) {
  const bands = (track.elevatedBands && track.elevatedBands.length > 0)
    ? track.elevatedBands.map((band) => ({
      center: band.start + band.span / 2,
      span: band.span,
      level: band.level,
    }))
    : (track.elevated || []).map((section) => ({
      center: section.at * track.length,
      span: section.span || 950,
      level: 1,
    }));
  return bands.map((band) => {
    const { center, span } = band;
    const steps = 24;
    const points = [];
    for (let step = 0; step <= steps; step += 1) {
      const dist = center - span / 2 + (span * step) / steps;
      const at = sampleAtDistance(track, dist);
      points.push({ x: at.x, y: at.y, nx: at.nx, ny: at.ny, w: at.w });
    }
    return {
      points,
      level: band.level,
      midX: points[Math.floor(steps / 2)].x,
      midY: points[Math.floor(steps / 2)].y,
    };
  });
}

/**
 * Precomputed ribbon and pad data for a track, built once and reused.
 * @param {object} track - The runtime track.
 * @returns {object} The extras for the renderer.
 */
export function getTrackExtras(track) {
  const cached = extrasCache.get(track.id);
  if (cached) return cached;
  const samples = track.samples;
  const sidePoint = (sample, dist, side) => ({
    x: sample.x + sample.nx * dist * side,
    y: sample.y + sample.ny * dist * side,
  });
  const wallLeft = samples.map((sample) => sidePoint(sample, sample.wall, 1));
  const wallRight = samples.map((sample) => sidePoint(sample, sample.wall, -1));
  const roadLeft = samples.map((sample) => sidePoint(sample, sample.w, 1));
  const roadRight = samples.map((sample) => sidePoint(sample, sample.w, -1));
  const edgeLeft = samples.map((sample) => sidePoint(sample, Math.max(8, sample.w - 10), 1));
  const edgeRight = samples.map((sample) => sidePoint(sample, Math.max(8, sample.w - 10), -1));
  const curbOuterLeft = samples.map((sample) => sidePoint(sample, sample.w + CURB_WIDTH, 1));
  const curbOuterRight = samples.map((sample) => sidePoint(sample, sample.w + CURB_WIDTH, -1));
  const gate = track.checkpoints[0];
  const startSample = samples[gate.index] || samples[0];
  const extras = {
    wallLeft,
    wallRight,
    roadLeft,
    roadRight,
    edgeLeft,
    edgeRight,
    curbOuterLeft,
    curbOuterRight,
    center: samples.map((sample) => ({ x: sample.x, y: sample.y })),
    // Wrap both sides back to sample 0 so the two jump segments of the
    // ribbon polygon lie on the same radial line; otherwise a wedge
    // between them (at the start gate) fills with winding zero.
    wallPoly: [...wallLeft, wallLeft[0], ...wallRight.slice().reverse(), wallRight[0]],
    roadPoly: [...roadLeft, roadLeft[0], ...roadRight.slice().reverse(), roadRight[0]],
    curbWidth: CURB_WIDTH,
    gates: track.checkpoints.map((checkpoint) => ({
      left: {
        x: checkpoint.x + checkpoint.nx * checkpoint.half,
        y: checkpoint.y + checkpoint.ny * checkpoint.half,
      },
      right: {
        x: checkpoint.x - checkpoint.nx * checkpoint.half,
        y: checkpoint.y - checkpoint.ny * checkpoint.half,
      },
    })),
    start: {
      x: gate.x,
      y: gate.y,
      nx: gate.nx,
      ny: gate.ny,
      tx: gate.tx,
      ty: gate.ty,
      half: startSample.w,
    },
    // Outside patches reach well past the track bounds so a wider
    // window (which shows more world) never meets a patch-free edge.
    patchesOutside: makePatches(track, 'outside', 170, 1600),
    patchesInside: makePatches(track, 'inside', 60),
    shortcuts: track.shortcuts.map((shortcut) => {
      const outerLeft = offsetPolyline(shortcut.points, shortcut.w + shortcut.runoff);
      const outerRight = offsetPolyline(shortcut.points, -(shortcut.w + shortcut.runoff));
      const mainLeft = offsetPolyline(shortcut.points, shortcut.w);
      const mainRight = offsetPolyline(shortcut.points, -shortcut.w);
      return {
        ...shortcut,
        runoffPoly: [...outerLeft, ...outerRight.slice().reverse()],
        mainPoly: [...mainLeft, ...mainRight.slice().reverse()],
        trackLeft: offsetPolyline(shortcut.points, shortcut.w * 0.45),
        trackRight: offsetPolyline(shortcut.points, -shortcut.w * 0.45),
        edgeLeft: offsetPolyline(shortcut.points, shortcut.w + shortcut.runoff * 0.45),
        edgeRight: offsetPolyline(shortcut.points, -(shortcut.w + shortcut.runoff * 0.45)),
        cones: shortcutCones(shortcut),
      };
    }),
    pads: track.pads.map((pad) => {
      const nearest = nearestOnTrack(track, pad.x, pad.y);
      return { ...pad, angle: Math.atan2(nearest.ty, nearest.tx) };
    }),
    jumps: track.jumps.map((jump) => {
      const nearest = nearestOnTrack(track, jump.x, jump.y);
      return { ...jump, angle: Math.atan2(nearest.ty, nearest.tx) };
    }),
    elevatedSegments: elevatedSegmentsFor(track),
  };
  extrasCache.set(track.id, extras);
  while (extrasCache.size > 8) {
    extrasCache.delete(extrasCache.keys().next().value);
  }
  return extras;
}


/**
 * The visible world rectangle for the camera, expanded for culling.
 * @param {object} r - The renderer drawing kit.
 * @param {object} track - The runtime track.
 * @param {number} margin - The culling margin in world units.
 * @returns {object} The rectangle with x, y, w and h.
 */
export function cameraViewRect(r, track, margin) {
  if (r && r.camera && typeof r.camera.x === 'number' && typeof r.camera.y === 'number') {
    // The camera shows the renderer's whole view, so wider or taller
    // windows cull (and paint) more of the world.
    const viewW = r.view && Number.isFinite(r.view.w) ? r.view.w : 1920;
    const viewH = r.view && Number.isFinite(r.view.h) ? r.view.h : 1080;
    return {
      x: r.camera.x - margin,
      y: r.camera.y - margin,
      w: viewW + margin * 2,
      h: viewH + margin * 2,
    };
  }
  return { x: -margin, y: -margin, w: track.bounds.width + margin * 2, h: track.bounds.height + margin * 2 };
}
