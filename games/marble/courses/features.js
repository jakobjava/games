// Course features attached to a builder: shortcut ribbons beside the main
// line, props-library placements and disc/seesaw/moving-block platforms,
// all anchored to samples that already exist.

import { clamp } from '../../../src/engine/math.js';
import { profileHeight } from '../track.js';

const EPS = 1e-9;

/**
 * Quintic smootherstep on [0,1] (zero slope at both ends).
 * @param {number} x - Input fraction.
 * @returns {number} Smoothed fraction.
 */
function smoother(x) {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Attach shortcut, prop and platform placement methods to a builder.
 * @param {object} builder - The course builder.
 * @returns {void}
 */
export function attachFeatures(builder) {
  /**
   * Remember the current sample as a shortcut entry; author the main
   * segments beside the shortcut, then call shortcutEnd().
   * @param {object} opts - {side (1 right, -1 left), offset, up, width}.
   * @returns {object} The shortcut state.
   */
  builder.shortcutBegin = (opts = {}) => {
    builder.shortcutState = {
      startIndex: builder.samples.length - 1,
      side: opts.side !== undefined ? opts.side : 1,
      offset: opts.offset || 3.2,
      up: opts.up || 1.1,
      width: opts.width || 2.1,
    };
    return builder.shortcutState;
  };

  /**
   * Build the shortcut ribbon beside the main segments since shortcutBegin.
   * @returns {object} The alt track record.
   */
  builder.shortcutEnd = () => {
    const state = builder.shortcutState;
    if (!state) throw new Error('shortcutEnd without shortcutBegin');
    const main = builder.samples;
    const samples = [];
    let length = 0;
    let prev = null;
    for (let i = state.startIndex; i < main.length; i += 1) {
      const m = main[i];
      const distFromStart = m.s - main[state.startIndex].s;
      const distToEnd = main[main.length - 1].s - m.s;
      const rampF = smoother(Math.min(1, Math.min(distFromStart, distToEnd) / 6));
      const lat = state.side * state.offset * rampF;
      const sample = {
        x: m.x + m.rx * lat,
        y: m.y + state.up * rampF,
        z: m.z + m.rz * lat,
        hx: m.hx, hz: m.hz, rx: m.rx, rz: m.rz, yaw: m.yaw,
        halfW: m.halfW + (state.width / 2 - m.halfW) * rampF,
        bank: m.bank, sideRise: 0, profilePow: 2, guard: false,
        token: m.token, noSurf: false,
        s: 0, mainProg: m.s, mainIndex: i,
      };
      if (prev) length += Math.hypot(sample.x - prev.x, sample.y - prev.y, sample.z - prev.z);
      sample.s = length;
      samples.push(sample);
      prev = sample;
    }
    const record = {
      samples,
      entryIndex: state.startIndex,
      exitIndex: main.length - 1,
      entryProg: main[state.startIndex].s,
      exitProg: main[main.length - 1].s,
      side: state.side, offset: state.offset, up: state.up, width: state.width,
    };
    builder.altTracks.push(record);
    builder.shortcuts.push(record);
    builder.shortcutState = null;
    return record;
  };

  /**
   * Interpolated main-track frame at an arc-length position.
   * @param {number} sTarget - Arc length along the main track.
   * @param {number} lateral - Lateral offset (meters to the right).
   * @returns {object} {x, y (surface), z, hx, hz, rx, rz, yaw, index}.
   */
  builder.sampleAt = (sTarget, lateral = 0) => {
    const samples = builder.samples;
    let index = samples.length - 2;
    for (let i = 0; i < samples.length - 1; i += 1) {
      if (sTarget <= samples[i + 1].s || i === samples.length - 2) {
        index = i;
        break;
      }
    }
    const a = samples[index];
    const b = samples[index + 1] || a;
    const span = Math.max(EPS, b.s - a.s);
    const f = clamp((sTarget - a.s) / span, 0, 1);
    const lerp = (p, q) => p + (q - p) * f;
    let rx = lerp(a.rx, b.rx);
    let rz = lerp(a.rz, b.rz);
    let hx = lerp(a.hx, b.hx);
    let hz = lerp(a.hz, b.hz);
    const rl = Math.hypot(rx, rz) || 1;
    const hl = Math.hypot(hx, hz) || 1;
    rx /= rl; rz /= rl; hx /= hl; hz /= hl;
    const params = {
      halfW: lerp(a.halfW, b.halfW), bank: lerp(a.bank, b.bank),
      sideRise: lerp(a.sideRise, b.sideRise), profilePow: lerp(a.profilePow, b.profilePow),
    };
    const cx = lerp(a.x, b.x);
    const cy = lerp(a.y, b.y);
    const cz = lerp(a.z, b.z);
    return {
      x: cx + rx * lateral,
      y: cy + profileHeight(params, lateral),
      z: cz + rz * lateral,
      hx, hz, rx, rz,
      yaw: Math.atan2(-hx, -hz),
      index, params,
    };
  };

  /**
   * Place a props-library prop on the track.
   * @param {string} type - Prop type (jumpPad, boost, conveyor, bumper, spinner, ice).
   * @param {object} [opts] - {ds (along from cursor), lateral, angleOffset, ...prop params}.
   * @returns {object} The prop definition.
   */
  builder.prop = (type, opts = {}) => {
    const ds = opts.ds || 0;
    const lateral = opts.lateral || 0;
    const here = builder.samples[builder.samples.length - 1];
    const at = builder.sampleAt(here.s + ds, lateral);
    const { ds: _ds, lateral: _lat, angleOffset, ...params } = opts;
    void _ds; void _lat;
    const angle = Math.atan2(at.hz, at.hx) + (angleOffset || 0);
    const def = {
      type,
      id: `${type}${builder.propDefs.length}`,
      x: at.x, y: at.y, z: at.z, angle,
      ...params,
    };
    builder.propDefs.push(def);
    return def;
  };

  /**
   * Place a rotating disc platform on the track.
   * @param {object} [opts] - {ds, lateral, r, omega, topOffset}.
   * @returns {object} The disc record.
   */
  builder.disc = (opts = {}) => {
    const here = builder.samples[builder.samples.length - 1];
    const at = builder.sampleAt(here.s + (opts.ds || 0), opts.lateral || 0);
    const disc = {
      x: at.x, z: at.z, topY: at.y + (opts.topOffset || 0),
      hx: at.hx, hz: at.hz, rx: at.rx, rz: at.rz,
      r: opts.r || 3.4, omega: opts.omega !== undefined ? opts.omega : 0.7,
    };
    builder.discs.push(disc);
    return disc;
  };

  /**
   * Place a seesaw plank across the track.
   * @param {object} [opts] - {ds, lateral, len, width, period, phase, tilt}.
   * @returns {object} The seesaw record.
   */
  builder.seesaw = (opts = {}) => {
    const here = builder.samples[builder.samples.length - 1];
    const at = builder.sampleAt(here.s + (opts.ds || 0), opts.lateral || 0);
    const plank = {
      x: at.x, z: at.z, y: at.y + 0.1,
      hx: at.hx, hz: at.hz, rx: at.rx, rz: at.rz,
      halfLen: (opts.len || 7) / 2, halfW: (opts.width || 3.4) / 2,
      period: opts.period || 4.5, phase: opts.phase || 0, tilt: opts.tilt || 0.17,
    };
    builder.seesaws.push(plank);
    return plank;
  };

  /**
   * Place a moving block (props library) ferrying between two track points.
   * opts: {ds, lateral, toDs, toLateral, toDy, w, d, h, period, phase}.
   * @param {object} [opts] - Placement and size options.
   * @returns {object} The prop definition.
   */
  builder.movingBlock = (opts = {}) => {
    const here = builder.samples[builder.samples.length - 1];
    const from = builder.sampleAt(here.s + (opts.ds || 0), opts.lateral || 0);
    const to = builder.sampleAt(
      here.s + (opts.ds || 0) + (opts.toDs || 0),
      (opts.lateral || 0) + (opts.toLateral || 0),
    );
    const h = opts.h || 0.9;
    const def = {
      type: 'movingBlock',
      id: `movingBlock${builder.propDefs.length}`,
      x: from.x, y: from.y - h, z: from.z,
      x2: to.x, y2: to.y + (opts.toDy || 0) - h, z2: to.z,
      w: opts.w || 4.4, d: opts.d || 4.4, h,
      period: opts.period || 5, phase: opts.phase || 0,
      angle: Math.atan2(from.hz, from.hx),
    };
    builder.propDefs.push(def);
    return def;
  };

}
