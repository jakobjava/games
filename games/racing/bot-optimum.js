// Optimized bot driving data per track, generated offline by
// tools/optimize-racing.mjs from real simulated laps of the kart
// physics (search over racing line, braking and acceleration profile,
// drift start/release timing, boost-pad aim and shortcut use). Do not
// edit by hand: rerun the optimizer after changing a track or the kart
// handling. Hard and perfect bots follow this optimum (hard with tiny
// noise), normal follows it scaled back, easy keeps its own cautious
// settings on the same line.

export const BOT_OPTIMUM = {
  "meadow-loop": {"lapTime":10.35,"baselineLapTime":11.0833,"validatedLapTime":10.35,"baselineValidatedLapTime":11.0833,"line":{"limit":0.74,"cornerK":375},"driving":{"cornerScale":2.5156,"brakeDecel":1558,"accel":800,"lookaheadScale":1.1753,"driftStartScale":1.2236,"driftDurationScale":1.0852,"driftCooldownTicks":35,"driftMinSpeed":240,"driftMinBend":0.2509,"kappaThresh":0.0005,"padAimDist":287,"padAimRange":270,"shortcutMaxRatio":0.8779,"shortcutSpeedScale":1.0361}},
  "dune-run": {"lapTime":13.2667,"baselineLapTime":14,"validatedLapTime":13.2667,"baselineValidatedLapTime":14,"line":{"limit":0.74,"cornerK":366},"driving":{"cornerScale":1.7775,"brakeDecel":1280,"accel":782,"lookaheadScale":1.2472,"driftStartScale":1,"driftDurationScale":0.85,"driftCooldownTicks":34,"driftMinSpeed":191,"driftMinBend":0.3733,"kappaThresh":0.0008,"padAimDist":340,"padAimRange":297,"shortcutMaxRatio":1.0191,"shortcutSpeedScale":1.0119}},
  "ice-rink": {"lapTime":11.8333,"baselineLapTime":14.2833,"validatedLapTime":11.8333,"baselineValidatedLapTime":14.2833,"line":{"limit":0.7055,"cornerK":441},"driving":{"cornerScale":2.6,"brakeDecel":777,"accel":722,"lookaheadScale":1.45,"driftStartScale":1.5415,"driftDurationScale":0.9999,"driftCooldownTicks":17,"driftMinSpeed":160,"driftMinBend":0.426,"kappaThresh":0.0007,"padAimDist":391,"padAimRange":419,"shortcutMaxRatio":0.984,"shortcutSpeedScale":1.0372}},
  "magma-canyon": {"lapTime":20.1833,"baselineLapTime":21.3667,"validatedLapTime":20.1833,"baselineValidatedLapTime":21.3667,"line":{"limit":0.633,"cornerK":401},"driving":{"cornerScale":2.0725,"brakeDecel":1019,"accel":762,"lookaheadScale":1.036,"driftStartScale":0.7342,"driftDurationScale":0.9286,"driftCooldownTicks":58,"driftMinSpeed":264,"driftMinBend":0.2755,"kappaThresh":0.0008,"padAimDist":232,"padAimRange":409,"shortcutMaxRatio":0.9947,"shortcutSpeedScale":0.9234}},
  "city-night": {"lapTime":21.9167,"baselineLapTime":22.45,"validatedLapTime":21.9167,"baselineValidatedLapTime":22.45,"line":{"limit":0.68,"cornerK":220},"driving":{"cornerScale":1.8046,"brakeDecel":978,"accel":690,"lookaheadScale":1.1103,"driftStartScale":1.1242,"driftDurationScale":0.9931,"driftCooldownTicks":50,"driftMinSpeed":193,"driftMinBend":0.3278,"kappaThresh":0.0011,"padAimDist":336,"padAimRange":477,"shortcutMaxRatio":1.05,"shortcutSpeedScale":0.9331}},
  "frozen-summit": {"lapTime":21.25,"baselineLapTime":22.7333,"validatedLapTime":21.25,"baselineValidatedLapTime":22.7333,"line":{"limit":0.74,"cornerK":512},"driving":{"cornerScale":2.4386,"brakeDecel":846,"accel":792,"lookaheadScale":1.18,"driftStartScale":1.1912,"driftDurationScale":0.9501,"driftCooldownTicks":6,"driftMinSpeed":209,"driftMinBend":0.1761,"kappaThresh":0.0009,"padAimDist":370,"padAimRange":279,"shortcutMaxRatio":0.97,"shortcutSpeedScale":1.0044}},
};

/**
 * The optimized driving data for a track, if the optimizer has run.
 * @param {string} trackId - The track id.
 * @returns {?object} The optimum entry, or null.
 */
export function optimumForTrack(trackId) {
  return BOT_OPTIMUM[trackId] || null;
}
