// Drift Derby bot difficulty settings and how the generated optimum
// (bot-optimum.js) merges into them per difficulty. Split out of
// bot.js so the driving logic stays readable.

import { optimumForTrack } from './bot-optimum.js';

export const SETTINGS = {
  easy: {
    delayTicks: 26, speedUse: 0.82, cornerScale: 1.0, brakeDecel: 600, accel: 470,
    lineBias: 64, lookaheadScale: 0.84,
    driftChance: 0.45, driftLevelCap: 1, driftMinBend: 0.55, kappaThresh: 0.0016,
    driftMinSpeed: 300, driftStartScale: 0.6, driftDurationScale: 1, driftCooldownTicks: 72,
    reverseTicks: 38, recoverTicks: 54, recoverSlow: 0.62,
    padAimDist: 220, padAimRange: 230,
    boxAimRange: 200, itemChance: 0.45, trickChance: 0.3, draftChance: 0.3,
    overtakeRange: 320, overtakeOffset: 110,
    shortcutMaxRatio: 0, shortcutSpeedScale: 0.9,
    teleportMaxRatio: 0, hazardRange: 240, hazardSlow: 0.8,
  },
  normal: {
    delayTicks: 14, speedUse: 0.94, cornerScale: 1.45, brakeDecel: 860, accel: 560,
    lineBias: 38, lookaheadScale: 0.96,
    driftChance: 0.8, driftLevelCap: 2, driftMinBend: 0.4, kappaThresh: 0.0012,
    driftMinSpeed: 270, driftStartScale: 0.82, driftDurationScale: 1, driftCooldownTicks: 56,
    reverseTicks: 48, recoverTicks: 36, recoverSlow: 0.74,
    padAimDist: 300, padAimRange: 300,
    boxAimRange: 280, itemChance: 0.8, trickChance: 0.7, draftChance: 0.7,
    overtakeRange: 380, overtakeOffset: 125,
    shortcutMaxRatio: 0.86, shortcutSpeedScale: 0.94,
    teleportMaxRatio: 0.9, hazardRange: 330, hazardSlow: 0.68,
  },
  hard: {
    delayTicks: 4, speedUse: 1, cornerScale: 1.75, brakeDecel: 1100, accel: 640,
    lineBias: 8, lookaheadScale: 1.08,
    driftChance: 0.97, driftLevelCap: 3, driftMinBend: 0.28, kappaThresh: 0.0009,
    driftMinSpeed: 240, driftStartScale: 1, driftDurationScale: 1, driftCooldownTicks: 42,
    reverseTicks: 58, recoverTicks: 24, recoverSlow: 0.86,
    padAimDist: 340, padAimRange: 330,
    boxAimRange: 340, itemChance: 1, trickChance: 1, draftChance: 0.9,
    overtakeRange: 430, overtakeOffset: 140,
    shortcutMaxRatio: 0.97, shortcutSpeedScale: 1,
    teleportMaxRatio: 0.98, hazardRange: 420, hazardSlow: 0.55,
  },
  perfect: {
    delayTicks: 3, speedUse: 1, cornerScale: 1.75, brakeDecel: 1100, accel: 640,
    lineBias: 0, lookaheadScale: 1.08,
    driftChance: 1, driftLevelCap: 3, driftMinBend: 0.28, kappaThresh: 0.0009,
    driftMinSpeed: 240, driftStartScale: 1, driftDurationScale: 1, driftCooldownTicks: 42,
    reverseTicks: 58, recoverTicks: 24, recoverSlow: 0.9,
    padAimDist: 340, padAimRange: 330,
    boxAimRange: 340, itemChance: 1, trickChance: 1, draftChance: 0.9,
    overtakeRange: 430, overtakeOffset: 140,
    shortcutMaxRatio: 0.97, shortcutSpeedScale: 1,
    teleportMaxRatio: 0.98, hazardRange: 420, hazardSlow: 0.55,
  },
};

/**
 * Pick the bot settings for a difficulty on a track. Hard and perfect
 * merge the offline-optimized driving for the track (tiny noise kept
 * for hard); normal follows the same optimum scaled clearly back;
 * easy keeps its cautious base settings on the optimized line.
 * @param {string} difficulty - 'easy', 'normal', 'hard' or 'perfect'.
 * @param {string} [trackId] - The track being raced.
 * @returns {object} The settings row.
 */
export function settingsFor(difficulty, trackId) {
  const base = SETTINGS[difficulty] || SETTINGS.normal;
  const entry = trackId ? optimumForTrack(trackId) : null;
  if (!entry || !entry.driving) return base;
  const driving = entry.driving;
  if (difficulty === 'hard' || difficulty === 'perfect') {
    return { ...base, ...driving };
  }
  if (difficulty === 'normal') {
    return {
      ...base,
      speedUse: 0.9,
      cornerScale: (driving.cornerScale || base.cornerScale) * 0.76,
      brakeDecel: (driving.brakeDecel || base.brakeDecel) * 0.8,
      accel: (driving.accel || base.accel) * 0.85,
      lookaheadScale: driving.lookaheadScale || base.lookaheadScale,
      driftStartScale: driving.driftStartScale || base.driftStartScale,
      driftDurationScale: driving.driftDurationScale || 1,
      padAimDist: driving.padAimDist || base.padAimDist,
      padAimRange: driving.padAimRange || base.padAimRange,
      shortcutMaxRatio: Math.min(
        base.shortcutMaxRatio,
        typeof driving.shortcutMaxRatio === 'number' ? driving.shortcutMaxRatio : 0.97,
      ),
    };
  }
  return base;
}

/**
 * Perfect-line settings with candidate overrides merged over them.
 * The offline optimizer evaluates candidates through this row.
 * @param {object} override - Settings fields to override.
 * @returns {object} The merged settings.
 */
export function settingsWithOverride(override) {
  return { ...SETTINGS.perfect, ...override };
}
