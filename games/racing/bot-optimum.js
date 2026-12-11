// Optimized bot driving data per track, generated offline by
// tools/optimize-racing.mjs from real simulated laps of the kart
// physics (search over racing line, braking and acceleration profile,
// drift start/release timing, boost-pad aim and shortcut use). Do not
// edit by hand: rerun the optimizer after changing a track or the kart
// handling. Hard and perfect bots follow this optimum (hard with tiny
// noise), normal follows it scaled back, easy keeps its own cautious
// settings on the same line.

export const BOT_OPTIMUM = {
  "backyard-rally": {"lapTime":46.7333,"baselineLapTime":50.2,"validatedLapTime":46.7333,"baselineValidatedLapTime":50.2,"boundLapTime":48.3474,"boundGapPct":-3.3,"candidates":439,"line":{"limit":0.74,"cornerK":220},"driving":{"cornerScale":2.4359,"brakeDecel":1691,"accel":667,"lookaheadScale":1.45,"driftStartScale":1.7,"driftDurationScale":1.2413,"driftCooldownTicks":85,"driftMinSpeed":160,"driftMinBend":0.1574,"kappaThresh":0.0011,"padAimDist":301,"padAimRange":600,"shortcutMaxRatio":0.429,"shortcutSpeedScale":1.0106,"teleportMaxRatio":0.7993,"hazardRange":276,"hazardSlow":0.4569,"driftCorners":{"229":{"start":1.69,"dur":0.85},"269":{"start":1,"dur":0.8},"398":{"start":0.45,"dur":1},"465":{"start":1.69,"dur":0.85},"529":{"start":1.25,"dur":0.85}}}},
  "construction-site": {"lapTime":38.2167,"baselineLapTime":40.75,"validatedLapTime":38.2167,"baselineValidatedLapTime":40.75,"boundLapTime":35.2557,"boundGapPct":8.4,"candidates":592,"line":{"limit":0.6735,"cornerK":290},"driving":{"cornerScale":2.4854,"brakeDecel":1777,"accel":434,"lookaheadScale":1.3863,"driftStartScale":0.8175,"driftDurationScale":0.8879,"driftCooldownTicks":14,"driftMinSpeed":268,"driftMinBend":0.2628,"kappaThresh":0.0005,"padAimDist":499,"padAimRange":491,"shortcutMaxRatio":0.6649,"shortcutSpeedScale":0.9863,"teleportMaxRatio":0.9158,"hazardRange":554,"hazardSlow":0.35}},
  "neon-city": {"lapTime":50.1833,"baselineLapTime":50.6833,"validatedLapTime":50.1833,"baselineValidatedLapTime":50.6833,"boundLapTime":54.194,"boundGapPct":-7.4,"candidates":375,"line":{"limit":0.6257,"cornerK":439},"driving":{"cornerScale":1.7137,"brakeDecel":810,"accel":972,"lookaheadScale":1.4238,"driftStartScale":1.4685,"driftDurationScale":0.9404,"driftCooldownTicks":44,"driftMinSpeed":169,"driftMinBend":0.2907,"kappaThresh":0.0011,"padAimDist":560,"padAimRange":600,"shortcutMaxRatio":0.9494,"shortcutSpeedScale":1.08,"teleportMaxRatio":0.8612,"hazardRange":339,"hazardSlow":0.35}},
  "glacier-pass": {"lapTime":48.4,"baselineLapTime":49.5667,"validatedLapTime":48.4,"baselineValidatedLapTime":49.5667,"boundLapTime":48.9005,"boundGapPct":-1,"candidates":486,"line":{"limit":0.6124,"cornerK":220},"driving":{"cornerScale":2.2438,"brakeDecel":1102,"accel":451,"lookaheadScale":1.4353,"driftStartScale":0.5952,"driftDurationScale":0.9725,"driftCooldownTicks":61,"driftMinSpeed":238,"driftMinBend":0.2121,"kappaThresh":0.0007,"padAimDist":423,"padAimRange":459,"shortcutMaxRatio":0.8784,"shortcutSpeedScale":1.021,"teleportMaxRatio":0.6758,"hazardRange":496,"hazardSlow":0.4223,"driftCorners":{"211":{"start":1,"dur":0.8}}}},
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
