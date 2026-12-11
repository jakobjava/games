// Optimized bot driving data per track, generated offline by
// tools/optimize-racing.mjs from real simulated laps of the kart
// physics (search over racing line, braking and acceleration profile,
// drift start/release timing, boost-pad aim and shortcut use). Do not
// edit by hand: rerun the optimizer after changing a track or the kart
// handling. Hard and perfect bots follow this optimum (hard with tiny
// noise), normal follows it scaled back, easy keeps its own cautious
// settings on the same line.

export const BOT_OPTIMUM = {
  "backyard-rally": {"lapTime":47,"baselineLapTime":50.55,"validatedLapTime":47,"baselineValidatedLapTime":50.55,"boundLapTime":48.3474,"boundGapPct":-2.8,"candidates":439,"line":{"limit":0.74,"cornerK":220},"driving":{"cornerScale":2.2559,"brakeDecel":1691,"accel":577,"lookaheadScale":1.45,"driftStartScale":1.7,"driftDurationScale":1.2413,"driftCooldownTicks":85,"driftMinSpeed":160,"driftMinBend":0.1574,"kappaThresh":0.0011,"padAimDist":301,"padAimRange":600,"shortcutMaxRatio":0.429,"shortcutSpeedScale":1.0106,"teleportMaxRatio":0.7993,"hazardRange":276,"hazardSlow":0.4569,"driftCorners":{"229":{"start":1.69,"dur":0.85},"269":{"start":1,"dur":0.8},"398":{"start":0.65,"dur":1},"465":{"start":1.69,"dur":0.85},"529":{"start":1.25,"dur":0.85}}}},
  "construction-site": {"lapTime":38.65,"baselineLapTime":40.2167,"validatedLapTime":38.65,"baselineValidatedLapTime":40.2167,"boundLapTime":35.2583,"boundGapPct":9.6,"candidates":504,"line":{"limit":0.74,"cornerK":358},"driving":{"cornerScale":2.1264,"brakeDecel":1810,"accel":551,"lookaheadScale":1.3777,"driftStartScale":0.8651,"driftDurationScale":0.9757,"driftCooldownTicks":0,"driftMinSpeed":262,"driftMinBend":0.3214,"kappaThresh":0.0008,"padAimDist":503,"padAimRange":429,"shortcutMaxRatio":0.9245,"shortcutSpeedScale":0.995,"teleportMaxRatio":1.0367,"hazardRange":463,"hazardSlow":0.3628}},
  "neon-city": {"lapTime":50.1833,"baselineLapTime":50.6833,"validatedLapTime":50.1833,"baselineValidatedLapTime":50.6833,"boundLapTime":54.194,"boundGapPct":-7.4,"candidates":375,"line":{"limit":0.6257,"cornerK":439},"driving":{"cornerScale":1.7137,"brakeDecel":810,"accel":972,"lookaheadScale":1.4238,"driftStartScale":1.4685,"driftDurationScale":0.9404,"driftCooldownTicks":44,"driftMinSpeed":169,"driftMinBend":0.2907,"kappaThresh":0.0011,"padAimDist":560,"padAimRange":600,"shortcutMaxRatio":0.9494,"shortcutSpeedScale":1.08,"teleportMaxRatio":0.8612,"hazardRange":339,"hazardSlow":0.35}},
  "glacier-pass": {"lapTime":48.4833,"baselineLapTime":49.5333,"validatedLapTime":48.4833,"baselineValidatedLapTime":49.5333,"boundLapTime":48.9005,"boundGapPct":-0.9,"candidates":515,"line":{"limit":0.6124,"cornerK":220},"driving":{"cornerScale":1.8838,"brakeDecel":1102,"accel":526,"lookaheadScale":1.45,"driftStartScale":0.5952,"driftDurationScale":0.9725,"driftCooldownTicks":61,"driftMinSpeed":238,"driftMinBend":0.2121,"kappaThresh":0.0005,"padAimDist":423,"padAimRange":459,"shortcutMaxRatio":0.8784,"shortcutSpeedScale":1.021,"teleportMaxRatio":0.6758,"hazardRange":496,"hazardSlow":0.4223}},
  "lava-foundry": {"lapTime":47.2667,"baselineLapTime":50.6,"validatedLapTime":47.2667,"baselineValidatedLapTime":50.6,"boundLapTime":45.53,"boundGapPct":3.8,"candidates":456,"line":{"limit":0.5044,"cornerK":246},"driving":{"cornerScale":1.9994,"brakeDecel":1479,"accel":730,"lookaheadScale":1.235,"driftStartScale":1.3081,"driftDurationScale":0.85,"driftCooldownTicks":88,"driftMinSpeed":226,"driftMinBend":0.2927,"kappaThresh":0.001,"padAimDist":60,"padAimRange":579,"shortcutMaxRatio":1.05,"shortcutSpeedScale":0.8201,"teleportMaxRatio":0.8675,"hazardRange":408,"hazardSlow":0.95,"driftCorners":{"111":{"start":1.35,"dur":1},"144":{"start":0.8,"dur":1.2}}}},
  "pinball-park": {"lapTime":45.75,"baselineLapTime":51.1,"validatedLapTime":45.75,"baselineValidatedLapTime":51.1,"boundLapTime":40.9025,"boundGapPct":11.9,"candidates":487,"line":{"limit":0.7352,"cornerK":275},"driving":{"cornerScale":1.93,"brakeDecel":913,"accel":550,"lookaheadScale":1.235,"driftStartScale":1.134,"driftDurationScale":0.9128,"driftCooldownTicks":42,"driftMinSpeed":240,"driftMinBend":0.28,"kappaThresh":0.0009,"padAimDist":272,"padAimRange":391,"shortcutMaxRatio":0.7869,"shortcutSpeedScale":0.9702,"teleportMaxRatio":0.9507,"hazardRange":420,"hazardSlow":0.7454,"driftCorners":{"436":{"start":1.25,"dur":0.85}}}},
};

/**
 * The optimized driving data for a track, if the optimizer has run.
 * @param {string} trackId - The track id.
 * @returns {?object} The optimum entry, or null.
 */
export function optimumForTrack(trackId) {
  return BOT_OPTIMUM[trackId] || null;
}
