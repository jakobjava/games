// Optimized bot driving data per track, generated offline by
// tools/optimize-racing.mjs from real simulated laps of the kart
// physics (search over racing line, braking and acceleration profile,
// drift start/release timing, boost-pad aim and shortcut use). Do not
// edit by hand: rerun the optimizer after changing a track or the kart
// handling. Hard and perfect bots follow this optimum (hard with tiny
// noise), normal follows it scaled back, easy keeps its own cautious
// settings on the same line.

export const BOT_OPTIMUM = {
  "backyard-rally": {"lapTime":45.1667,"baselineLapTime":48.8333,"validatedLapTime":45.1667,"baselineValidatedLapTime":48.8333,"boundLapTime":48.3474,"boundGapPct":-6.6,"candidates":439,"line":{"limit":0.74,"cornerK":220},"driving":{"cornerScale":2.4644,"brakeDecel":1691,"accel":539,"lookaheadScale":1.45,"driftStartScale":1.7,"driftDurationScale":1.1253,"driftCooldownTicks":77,"driftMinSpeed":160,"driftMinBend":0.2549,"kappaThresh":0.001,"padAimDist":130,"padAimRange":600,"shortcutMaxRatio":0.3473,"shortcutSpeedScale":1.0706,"teleportMaxRatio":0.7993,"hazardRange":276,"hazardSlow":0.3525,"driftCorners":{"229":{"start":1.69,"dur":0.85},"269":{"start":1,"dur":0.8},"395":{"start":1,"dur":1.25},"398":{"start":0.45,"dur":1},"465":{"start":1.69,"dur":0.85},"529":{"start":1.69,"dur":0.85}}}},
  "construction-site": {"lapTime":36.8333,"baselineLapTime":40.15,"validatedLapTime":36.8333,"baselineValidatedLapTime":40.15,"boundLapTime":35.3092,"boundGapPct":4.3,"candidates":554,"line":{"limit":0.5946,"cornerK":446},"driving":{"cornerScale":2.6,"brakeDecel":1777,"accel":429,"lookaheadScale":1.45,"driftStartScale":0.9675,"driftDurationScale":0.85,"driftCooldownTicks":28,"driftMinSpeed":199,"driftMinBend":0.2628,"kappaThresh":0.0005,"padAimDist":499,"padAimRange":600,"shortcutMaxRatio":0.872,"shortcutSpeedScale":0.9863,"teleportMaxRatio":1.05,"hazardRange":604,"hazardSlow":0.535,"driftCorners":{"83":{"start":1,"dur":0.8},"326":{"start":1,"dur":1.25}}}},
  "neon-city": {"lapTime":50.3,"baselineLapTime":50.4167,"validatedLapTime":50.3,"baselineValidatedLapTime":50.4167,"boundLapTime":54.194,"boundGapPct":-7.2,"candidates":388,"line":{"limit":0.74,"cornerK":450},"driving":{"cornerScale":1.75,"brakeDecel":1100,"accel":640,"lookaheadScale":1.235,"driftStartScale":1,"driftDurationScale":1,"driftCooldownTicks":42,"driftMinSpeed":240,"driftMinBend":0.28,"kappaThresh":0.0009,"padAimDist":340,"padAimRange":390,"shortcutMaxRatio":0.97,"shortcutSpeedScale":1,"teleportMaxRatio":0.98,"hazardRange":420,"hazardSlow":0.5633}},
  "glacier-pass": {"lapTime":46.9667,"baselineLapTime":47.95,"validatedLapTime":46.9667,"baselineValidatedLapTime":47.95,"boundLapTime":48.981,"boundGapPct":-4.1,"candidates":509,"line":{"limit":0.5253,"cornerK":220},"driving":{"cornerScale":2.374,"brakeDecel":600,"accel":451,"lookaheadScale":1.4122,"driftStartScale":0.55,"driftDurationScale":0.8702,"driftCooldownTicks":74,"driftMinSpeed":253,"driftMinBend":0.1609,"kappaThresh":0.0005,"padAimDist":380,"padAimRange":563,"shortcutMaxRatio":1.0013,"shortcutSpeedScale":0.8547,"teleportMaxRatio":0.3211,"hazardRange":384,"hazardSlow":0.5336}},
  "lava-foundry": {"lapTime":46.5,"baselineLapTime":50.4,"validatedLapTime":46.5,"baselineValidatedLapTime":50.4,"boundLapTime":45.5333,"boundGapPct":2.1,"candidates":445,"line":{"limit":0.5,"cornerK":410},"driving":{"cornerScale":1.9483,"brakeDecel":1298,"accel":858,"lookaheadScale":1.2822,"driftStartScale":1.4653,"driftDurationScale":0.9528,"driftCooldownTicks":49,"driftMinSpeed":284,"driftMinBend":0.3508,"kappaThresh":0.0011,"padAimDist":168,"padAimRange":585,"shortcutMaxRatio":0.9522,"shortcutSpeedScale":0.82,"teleportMaxRatio":0.7514,"hazardRange":297,"hazardSlow":0.95,"driftCorners":{"111":{"start":1.35,"dur":1},"144":{"start":0.8,"dur":1.2}}}},
  "pinball-park": {"lapTime":45.0667,"baselineLapTime":48.95,"validatedLapTime":45.0667,"baselineValidatedLapTime":48.95,"boundLapTime":40.8992,"boundGapPct":10.2,"candidates":487,"line":{"limit":0.74,"cornerK":275},"driving":{"cornerScale":2.0111,"brakeDecel":827,"accel":550,"lookaheadScale":1.2307,"driftStartScale":1.0078,"driftDurationScale":0.9128,"driftCooldownTicks":42,"driftMinSpeed":240,"driftMinBend":0.2951,"kappaThresh":0.001,"padAimDist":272,"padAimRange":474,"shortcutMaxRatio":0.7895,"shortcutSpeedScale":1.0033,"teleportMaxRatio":0.7273,"hazardRange":420,"hazardSlow":0.755,"driftCorners":{"436":{"start":1.25,"dur":0.85}}}},
};

/**
 * The optimized driving data for a track, if the optimizer has run.
 * @param {string} trackId - The track id.
 * @returns {?object} The optimum entry, or null.
 */
export function optimumForTrack(trackId) {
  return BOT_OPTIMUM[trackId] || null;
}
