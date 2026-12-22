// Soft synthesized sound effects through WebAudio. No audio files: every
// sound is a few oscillators or a noise burst shaped by an envelope, all
// mixed through one master gain and a gentle compressor. In Node there is
// no AudioContext, so play() is a silent no-op there.
import { createRng } from '../engine/rng.js';
import { clamp } from '../engine/math.js';

const STORAGE_KEY = 'games.volume';
const DEFAULT_VOLUME = 0.6;
const MAX_ACTIVE = 24;
const MAX_PER_NAME = 4;
const PER_NAME_WINDOW_MS = 50;

function finiteOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampedOption(value, min, max, fallback) {
  return clamp(finiteOr(value, fallback), min, max);
}

function setParamValue(param, value) {
  if (param && typeof param === 'object') {
    param.value = value;
  }
}

// Each definition receives { tone, noise } helpers bound to one play of the
// sound and returns its length in seconds (used for the "at most 24 at
// once" limit). Frequencies are multiplied by pitch and random detune.
const DEFINITIONS = {
  click({ tone }) {
    tone({ type: 'triangle', freq: 880, freqEnd: 620, dur: 0.06, gain: 0.16, attack: 0.003 }); return 0.06;
  },
  hover({ tone }) {
    tone({ freq: 1250, dur: 0.035, gain: 0.045, attack: 0.004 }); return 0.04;
  },
  tick({ tone }) {
    tone({ type: 'triangle', freq: 980, dur: 0.07, gain: 0.14, attack: 0.002 }); return 0.07;
  },
  go({ tone }) {
    tone({ type: 'triangle', freq: 660, freqEnd: 990, dur: 0.2, gain: 0.2 });
    tone({ freq: 1320, at: 0.08, dur: 0.12, gain: 0.08 }); return 0.22;
  },
  hit({ tone, noise }) {
    noise({ dur: 0.09, gain: 0.2, filterFreq: 1800, filterFreqEnd: 400 });
    tone({ freq: 190, freqEnd: 75, dur: 0.13, gain: 0.26, attack: 0.002 }); return 0.14;
  },
  bigHit({ tone, noise }) {
    noise({ dur: 0.2, gain: 0.26, filterFreq: 2400, filterFreqEnd: 300 });
    tone({ freq: 150, freqEnd: 48, dur: 0.28, gain: 0.34, attack: 0.003 });
    tone({ type: 'triangle', freq: 320, freqEnd: 90, at: 0.02, dur: 0.18, gain: 0.11 }); return 0.3;
  },
  knockout({ tone, noise }) {
    tone({ type: 'sawtooth', freq: 620, freqEnd: 70, dur: 0.42, gain: 0.2, filterFreq: 1200 });
    noise({ dur: 0.4, gain: 0.11, filterType: 'bandpass', filterFreq: 900, filterFreqEnd: 200, q: 1.2 });
    tone({ freq: 120, freqEnd: 40, at: 0.05, dur: 0.3, gain: 0.26, attack: 0.003 }); return 0.5;
  },
  pickup({ tone }) {
    tone({ freq: 720, dur: 0.08, gain: 0.16, attack: 0.003 });
    tone({ freq: 1080, at: 0.07, dur: 0.11, gain: 0.17, attack: 0.003 }); return 0.18;
  },
  whoosh({ noise }) {
    noise({ dur: 0.13, gain: 0.18, filterType: 'bandpass', filterFreq: 350, filterFreqEnd: 1800, q: 1.4 });
    noise({ at: 0.11, dur: 0.16, gain: 0.15, filterType: 'bandpass', filterFreq: 1800, filterFreqEnd: 450, q: 1.4 }); return 0.27;
  },
  bounce({ tone }) {
    tone({ freq: 280, freqEnd: 170, dur: 0.07, gain: 0.2, attack: 0.003 });
    tone({ freq: 170, freqEnd: 330, at: 0.06, dur: 0.11, gain: 0.16, attack: 0.003 }); return 0.17;
  },
  splash({ tone, noise }) {
    noise({ dur: 0.32, gain: 0.18, filterFreq: 3000, filterFreqEnd: 600 });
    tone({ freq: 900, freqEnd: 350, at: 0.08, dur: 0.07, gain: 0.06, attack: 0.003 });
    tone({ freq: 700, freqEnd: 300, at: 0.2, dur: 0.08, gain: 0.045, attack: 0.003 }); return 0.4;
  },
  putt({ tone, noise }) {
    noise({ dur: 0.04, gain: 0.2, filterType: 'highpass', filterFreq: 1800, attack: 0.001 });
    tone({ type: 'triangle', freq: 210, freqEnd: 120, dur: 0.09, gain: 0.26, attack: 0.002 }); return 0.11;
  },
  shootZapper({ tone, noise }) {
    noise({ dur: 0.09, gain: 0.1, filterFreq: 900, filterFreqEnd: 250, attack: 0.003 });
    tone({ freq: 190, freqEnd: 85, dur: 0.1, gain: 0.15, attack: 0.003 }); return 0.11;
  },
  shootBoomer({ tone, noise }) {
    noise({ dur: 0.2, gain: 0.15, filterFreq: 650, filterFreqEnd: 180, attack: 0.005 });
    tone({ freq: 130, freqEnd: 48, dur: 0.22, gain: 0.19, attack: 0.004 }); return 0.23;
  },
  shootLongshot({ tone, noise }) {
    noise({ dur: 0.22, gain: 0.12, filterFreq: 1400, filterFreqEnd: 300, attack: 0.004 });
    tone({ freq: 240, freqEnd: 65, dur: 0.24, gain: 0.16, attack: 0.004 });
    tone({ type: 'triangle', freq: 480, freqEnd: 180, at: 0.01, dur: 0.12, gain: 0.05, attack: 0.004 }); return 0.25;
  },
  shootPop({ tone, noise }) {
    tone({ type: 'triangle', freq: 320, freqEnd: 150, dur: 0.07, gain: 0.12, attack: 0.003 });
    noise({ dur: 0.05, gain: 0.07, filterFreq: 1100, filterFreqEnd: 400, attack: 0.003 }); return 0.08;
  },
  hitConfirm({ tone, noise }) {
    tone({ type: 'triangle', freq: 660, freqEnd: 520, dur: 0.06, gain: 0.12, attack: 0.002 });
    noise({ dur: 0.03, gain: 0.04, filterFreq: 1200, attack: 0.002 }); return 0.07;
  },
  headshotConfirm({ tone }) {
    tone({ type: 'triangle', freq: 740, dur: 0.07, gain: 0.11, attack: 0.002 });
    tone({ type: 'triangle', freq: 1108, at: 0.045, dur: 0.09, gain: 0.09, attack: 0.002 }); return 0.14;
  },
  koConfirm({ tone, noise }) {
    tone({ freq: 170, freqEnd: 55, dur: 0.25, gain: 0.2, attack: 0.004 });
    tone({ type: 'triangle', freq: 520, freqEnd: 240, at: 0.02, dur: 0.18, gain: 0.11, attack: 0.003 });
    noise({ dur: 0.16, gain: 0.09, filterFreq: 900, filterFreqEnd: 250, attack: 0.004 }); return 0.26;
  },
  heartbeat({ tone }) {
    tone({ freq: 68, freqEnd: 50, dur: 0.13, gain: 0.2, attack: 0.006 });
    tone({ freq: 62, freqEnd: 48, at: 0.19, dur: 0.11, gain: 0.13, attack: 0.006 }); return 0.31;
  },
  reloadStart({ tone, noise }) {
    noise({ dur: 0.04, gain: 0.1, filterFreq: 900, attack: 0.002 });
    noise({ at: 0.07, dur: 0.04, gain: 0.11, filterFreq: 700, attack: 0.002 });
    tone({ type: 'triangle', freq: 240, freqEnd: 180, at: 0.07, dur: 0.05, gain: 0.06, attack: 0.002 }); return 0.13;
  },
  reloadDone({ tone, noise }) {
    noise({ dur: 0.04, gain: 0.11, filterFreq: 1100, attack: 0.002 });
    tone({ type: 'triangle', freq: 380, freqEnd: 260, at: 0.03, dur: 0.06, gain: 0.09, attack: 0.002 }); return 0.1;
  },
  emptyClick({ tone, noise }) {
    tone({ type: 'triangle', freq: 340, freqEnd: 260, dur: 0.045, gain: 0.09, attack: 0.001 });
    noise({ dur: 0.025, gain: 0.05, filterFreq: 1600, attack: 0.001 }); return 0.05;
  },
  footstep({ tone, noise }) {
    noise({ dur: 0.06, gain: 0.11, filterFreq: 420, filterFreqEnd: 180, attack: 0.004 });
    tone({ freq: 95, freqEnd: 65, dur: 0.07, gain: 0.045, attack: 0.004 }); return 0.08;
  },
  cup({ tone, noise }) {
    // A little metal rattle, then a hollow plop as the ball drops in.
    for (const at of [0, 0.045, 0.09]) {
      noise({ at, dur: 0.03, gain: 0.11, filterType: 'bandpass', filterFreq: 2600, q: 4, attack: 0.001 });
    }
    tone({ freq: 420, freqEnd: 140, at: 0.16, dur: 0.22, gain: 0.24, attack: 0.004 }); return 0.39;
  },
  cheer({ tone, noise }) {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone({ type: 'triangle', freq, at: i * 0.07, dur: 0.2, gain: 0.16, attack: 0.004 });
    });
    noise({ dur: 0.25, gain: 0.03, filterType: 'highpass', filterFreq: 5000, attack: 0.01 }); return 0.42;
  },
  win({ tone, noise }) {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093];
    notes.forEach((freq, i) => {
      const last = i === notes.length - 1;
      tone({ type: 'triangle', freq, at: i * 0.11, dur: last ? 0.54 : 0.22, gain: last ? 0.19 : 0.15 });
    });
    noise({ dur: 0.8, gain: 0.015, filterType: 'highpass', filterFreq: 6000, attack: 0.05 }); return 1.2;
  },
  lose({ tone }) {
    tone({ type: 'triangle', freq: 392, freqEnd: 370, dur: 0.16, gain: 0.17 });
    tone({ type: 'triangle', freq: 329.63, freqEnd: 300, at: 0.14, dur: 0.2, gain: 0.17 }); return 0.34;
  },
  drumroll({ tone, noise }) {
    // A building roll for the finale reveal: soft taps that quicken and
    // grow over just over a second, over a low drum bed. Kept low and
    // mellow so it builds tension without drilling.
    for (let step = 0; step < 14; step += 1) {
      const at = (step / 14) * 0.95 + (step * step) * 0.002;
      const gain = 0.05 + (step / 14) * 0.13;
      noise({ at, dur: 0.05, gain, filterType: 'bandpass', filterFreq: 900, q: 1.1, attack: 0.002 });
    }
    tone({ type: 'triangle', freq: 120, freqEnd: 85, dur: 1.15, gain: 0.1, attack: 0.25 });
    return 1.2;
  },
  revealHit({ tone, noise }) {
    // The winner-lands hit: a deep thump under a bright, short clang.
    tone({ freq: 150, freqEnd: 45, dur: 0.32, gain: 0.3, attack: 0.003 });
    tone({ type: 'triangle', freq: 660, freqEnd: 520, dur: 0.16, gain: 0.14, attack: 0.002 });
    tone({ type: 'triangle', freq: 990, at: 0.03, dur: 0.12, gain: 0.08, attack: 0.002 });
    noise({ dur: 0.12, gain: 0.1, filterType: 'bandpass', filterFreq: 2400, q: 1.4, attack: 0.002 });
    return 0.36;
  },
  // Prop sounds (see src/props/README.md). Short and soft like the rest;
  // the repeating ones stay low, quiet and pitch-varied by the detune.
  propLaunch({ tone }) {
    tone({ type: 'triangle', freq: 280, freqEnd: 720, dur: 0.18, gain: 0.16, attack: 0.004 });
    tone({ freq: 150, freqEnd: 320, dur: 0.16, gain: 0.09, attack: 0.004 }); return 0.2;
  },
  propTeleport({ tone, noise }) {
    noise({ dur: 0.16, gain: 0.12, filterType: 'bandpass', filterFreq: 500, filterFreqEnd: 2200, q: 1.6 });
    tone({ freq: 900, freqEnd: 1500, dur: 0.15, gain: 0.08, attack: 0.004 }); return 0.18;
  },
  propBoom({ tone, noise }) {
    noise({ dur: 0.45, gain: 0.28, filterFreq: 1000, filterFreqEnd: 180 });
    tone({ freq: 140, freqEnd: 42, dur: 0.42, gain: 0.28, attack: 0.003 });
    tone({ type: 'triangle', freq: 260, freqEnd: 80, at: 0.02, dur: 0.25, gain: 0.1 }); return 0.48;
  },
  propCrack({ tone, noise }) {
    for (const at of [0, 0.04, 0.09]) {
      noise({ at, dur: 0.035, gain: 0.13, filterType: 'bandpass', filterFreq: 1300, q: 2.5, attack: 0.001 });
    }
    tone({ freq: 220, freqEnd: 85, dur: 0.14, gain: 0.16, attack: 0.002 }); return 0.2;
  },
  propClunk({ tone, noise }) {
    noise({ dur: 0.04, gain: 0.12, filterType: 'bandpass', filterFreq: 900, q: 1.5, attack: 0.001 });
    tone({ type: 'triangle', freq: 250, freqEnd: 130, dur: 0.11, gain: 0.16, attack: 0.002 }); return 0.13;
  },
  propBoing({ tone }) {
    tone({ freq: 210, freqEnd: 520, dur: 0.16, gain: 0.17, attack: 0.003 });
    tone({ type: 'triangle', freq: 320, freqEnd: 640, at: 0.03, dur: 0.14, gain: 0.07, attack: 0.003 }); return 0.19;
  },
  // Swallowing (Bottomless): a soft, round gulp that rises with a combo
  // (pitch option), a deep one for buildings, and the size-up chord.
  gulp({ tone }) {
    tone({ freq: 190, freqEnd: 330, dur: 0.075, gain: 0.13, attack: 0.006 });
    tone({ type: 'triangle', freq: 330, freqEnd: 250, at: 0.045, dur: 0.05, gain: 0.05, attack: 0.004 }); return 0.1;
  },
  gulpBig({ tone, noise }) {
    noise({ dur: 0.34, gain: 0.13, filterFreq: 520, filterFreqEnd: 120, attack: 0.012 });
    tone({ freq: 130, freqEnd: 46, dur: 0.36, gain: 0.24, attack: 0.008 });
    tone({ freq: 150, freqEnd: 260, at: 0.27, dur: 0.12, gain: 0.12, attack: 0.008 }); return 0.42;
  },
  sizeUp({ tone }) {
    [261.63, 329.63, 392, 523.25].forEach((freq, i) => {
      tone({ type: 'triangle', freq, at: i * 0.055, dur: 0.24, gain: 0.12, attack: 0.006 });
    });
    tone({ freq: 98, freqEnd: 131, dur: 0.3, gain: 0.14, attack: 0.02 }); return 0.44;
  },
  burp({ tone, noise }) {
    tone({ type: 'sawtooth', freq: 105, freqEnd: 72, dur: 0.38, gain: 0.13, attack: 0.02, filterFreq: 420 });
    tone({ freq: 88, freqEnd: 60, at: 0.05, dur: 0.34, gain: 0.12, attack: 0.02 });
    noise({ dur: 0.3, gain: 0.05, filterFreq: 380, filterFreqEnd: 160, attack: 0.03 }); return 0.42;
  },
  propFuse({ noise }) {
    noise({ dur: 0.3, gain: 0.06, filterType: 'highpass', filterFreq: 2600, attack: 0.01 }); return 0.32;
  },
};

function readStoredVolume(storage) {
  if (!storage || typeof storage.getItem !== 'function') {
    return DEFAULT_VOLUME;
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const value = Number(raw);
    return raw == null || !Number.isFinite(value) ? DEFAULT_VOLUME : clamp(value, 0, 1);
  } catch {
    return DEFAULT_VOLUME;
  }
}

/**
 * Create a sound-effects player. The shared `sfx` below is one instance
 * wired to the browser; tests build their own with fakes.
 * @param {object} [options={}] - Injectable dependencies: now (clock in
 *   ms), audioContextClass (pass null for silence), storage and
 *   eventTarget (pass null to disable), rng (seeded, from engine/rng.js).
 *   Defaults come from the browser globals when available.
 * @returns {{play: Function, setVolume: Function, mute: Function,
 *   volume: number, muted: boolean, names: string[]}} The player.
 */
export function createSfx(options = {}) {
  const nowFn = typeof options.now === 'function' ? options.now : () => performance.now();
  const rng = options.rng && typeof options.rng.next === 'function'
    ? options.rng
    : createRng('sfx-detune');

  let storage = options.storage !== undefined ? options.storage : null;
  if (options.storage === undefined && typeof window !== 'undefined') {
    try {
      storage = window.localStorage ?? null;
    } catch {
      storage = null;
    }
  }

  const eventTarget = options.eventTarget !== undefined
    ? options.eventTarget
    : typeof window !== 'undefined'
      ? window
      : globalThis;

  let currentVolume = readStoredVolume(storage);
  let muted = false;
  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let gestureHandled = false;
  const activeUntil = [];
  const recentByName = new Map();

  function applyVolume() {
    if (!masterGain || !ctx) {
      return;
    }
    const param = masterGain.gain;
    if (param && typeof param.setTargetAtTime === 'function' && typeof ctx.currentTime === 'number') {
      param.setTargetAtTime(muted ? 0 : currentVolume, ctx.currentTime, 0.015);
    } else if (param) {
      param.value = muted ? 0 : currentVolume;
    }
  }

  function persistVolume() {
    if (!storage || typeof storage.setItem !== 'function') {
      return;
    }
    try {
      storage.setItem(STORAGE_KEY, String(currentVolume));
    } catch {
      // The in-memory volume still applies for this session.
    }
  }

  function resumeContext() {
    if (!ctx || ctx.state !== 'suspended' || typeof ctx.resume !== 'function') {
      return;
    }
    try {
      const result = ctx.resume();
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch {
      // Stay suspended; the next play tries again.
    }
  }

  // Create the context and its chain on first use: one master gain into a
  // gentle compressor into the destination. Null when WebAudio is absent.
  function ensureContext() {
    if (ctx) {
      return ctx;
    }
    const Ctor = options.audioContextClass !== undefined
      ? options.audioContextClass
      : globalThis.AudioContext || globalThis.webkitAudioContext || null;
    if (typeof Ctor !== 'function') {
      return null;
    }
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    try {
      masterGain = ctx.createGain();
      if (masterGain.gain) {
        masterGain.gain.value = muted ? 0 : currentVolume;
      }
      const compressor = ctx.createDynamicsCompressor();
      setParamValue(compressor.threshold, -18);
      setParamValue(compressor.knee, 20);
      setParamValue(compressor.ratio, 4);
      setParamValue(compressor.attack, 0.005);
      setParamValue(compressor.release, 0.2);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
    } catch {
      ctx = null;
      masterGain = null;
      return null;
    }
    return ctx;
  }

  function getNoiseBuffer() {
    if (noiseBuffer) {
      return noiseBuffer;
    }
    const sampleRate = ctx.sampleRate || 44100;
    noiseBuffer = ctx.createBuffer(1, Math.max(1, Math.floor(sampleRate)), sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = rng.next() * 2 - 1;
    }
    return noiseBuffer;
  }

  // Per-play synth helpers. Frequencies are scaled by factor (pitch times
  // detune) before they reach oscillators and filters.
  function makeKit(destination, factor, startTime) {
    function envelope(param, at, peak, dur, attack) {
      param.setValueAtTime(0.0001, at);
      param.linearRampToValueAtTime(Math.max(0.0001, peak), at + Math.min(attack, dur * 0.5));
      param.exponentialRampToValueAtTime(0.0001, at + dur);
    }

    function tone(opts) {
      const at = startTime + (opts.at || 0);
      const dur = opts.dur || 0.1;
      const osc = ctx.createOscillator();
      osc.type = opts.type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, opts.freq * factor), at);
      if (opts.freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd * factor), at + dur);
      }
      const gainNode = ctx.createGain();
      envelope(gainNode.gain, at, opts.gain ?? 0.2, dur, opts.attack ?? 0.005);
      osc.connect(gainNode);
      if (opts.filterFreq) {
        const filter = ctx.createBiquadFilter();
        filter.type = opts.filterType || 'lowpass';
        filter.frequency.setValueAtTime(Math.max(20, opts.filterFreq * factor), at);
        setParamValue(filter.Q, opts.q ?? 0.8);
        gainNode.connect(filter);
        filter.connect(destination);
      } else {
        gainNode.connect(destination);
      }
      osc.start(at);
      osc.stop(at + dur + 0.02);
    }

    function noise(opts) {
      const at = startTime + (opts.at || 0);
      const dur = opts.dur || 0.1;
      const source = ctx.createBufferSource();
      source.buffer = getNoiseBuffer();
      source.loop = true;
      if (source.playbackRate) {
        source.playbackRate.value = opts.rate || 1;
      }
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType || 'lowpass';
      filter.frequency.setValueAtTime(Math.max(20, (opts.filterFreq || 1000) * factor), at);
      if (opts.filterFreqEnd) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filterFreqEnd * factor), at + dur);
      }
      setParamValue(filter.Q, opts.q ?? 0.8);
      const gainNode = ctx.createGain();
      envelope(gainNode.gain, at, opts.gain ?? 0.2, dur, opts.attack ?? 0.004);
      source.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(destination);
      source.start(at);
      source.stop(at + dur + 0.02);
    }

    return { tone, noise };
  }

  /**
   * Play a named sound; unknown names and over-limit bursts are dropped.
   * @param {string} name - Sound name, one of sfx.names.
   * @param {object} [opts={}] - volume (0..1), pitch (multiplier), pan (-1..1).
   * @returns {boolean} True when the sound was started.
   */
  function playSound(name, opts = {}) {
    const definition = DEFINITIONS[name];
    if (!definition || muted || currentVolume <= 0) {
      return false;
    }
    const playOpts = opts && typeof opts === 'object' ? opts : {};
    const volume = clampedOption(playOpts.volume, 0, 1, 1);
    if (volume <= 0) {
      return false;
    }
    const pitch = clampedOption(playOpts.pitch, 0.25, 4, 1);
    const pan = clampedOption(playOpts.pan, -1, 1, 0);
    if (!ensureContext()) {
      return false;
    }
    resumeContext();

    const nowMs = nowFn();
    for (let i = activeUntil.length - 1; i >= 0; i--) {
      if (activeUntil[i] <= nowMs) {
        activeUntil.splice(i, 1);
      }
    }
    if (activeUntil.length >= MAX_ACTIVE) {
      return false;
    }
    const recent = (recentByName.get(name) || []).filter((time) => nowMs - time < PER_NAME_WINDOW_MS);
    if (recent.length >= MAX_PER_NAME) {
      recentByName.set(name, recent);
      return false;
    }

    const detune = typeof rng.range === 'function'
      ? clamp(finiteOr(rng.range(0.97, 1.03), 1), 0.97, 1.03)
      : 1;
    const startTime = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    const soundGain = ctx.createGain();
    if (soundGain.gain) {
      soundGain.gain.value = volume;
    }
    let output = soundGain;
    if (typeof ctx.createStereoPanner === 'function') {
      try {
        const panner = ctx.createStereoPanner();
        if (panner.pan) {
          panner.pan.value = pan;
        }
        soundGain.connect(panner);
        output = panner;
      } catch {
        output = soundGain;
      }
    }
    output.connect(masterGain);

    const duration = finiteOr(definition(makeKit(output, pitch * detune, startTime)), 0.1);
    activeUntil.push(nowMs + Math.max(0.01, duration) * 1000);
    recent.push(nowMs);
    recentByName.set(name, recent);
    return true;
  }

  /**
   * Set the shared volume, clamped to [0, 1], and store it.
   * @param {number} value - New volume.
   * @returns {number} The volume now in effect.
   */
  function setVolume(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return currentVolume;
    }
    currentVolume = clamp(value, 0, 1);
    persistVolume();
    applyVolume();
    return currentVolume;
  }

  /**
   * Mute or unmute all sounds. Called without arguments it toggles.
   * @param {boolean} [value] - True to mute, false to unmute.
   * @returns {boolean} The mute state now in effect.
   */
  function muteSound(value) {
    muted = value === undefined ? !muted : Boolean(value);
    applyVolume();
    return muted;
  }

  // Resume on the first user gesture, registered once ({ once: true }
  // plus the flag). The context is still created lazily by the first play,
  // and play() also tries to resume, so a click that plays is covered.
  function onGesture() {
    if (gestureHandled) {
      return;
    }
    gestureHandled = true;
    resumeContext();
  }

  if (eventTarget && typeof eventTarget.addEventListener === 'function') {
    try {
      eventTarget.addEventListener('pointerdown', onGesture, { once: true });
      eventTarget.addEventListener('keydown', onGesture, { once: true });
    } catch {
      // No gesture listener available; play() still tries to resume.
    }
  }

  return {
    play: playSound,
    setVolume,
    mute: muteSound,
    get volume() {
      return currentVolume;
    },
    get muted() {
      return muted;
    },
    names: Object.freeze(Object.keys(DEFINITIONS)),
  };
}

// The shared sound player for the app, wired to the browser's
// localStorage, window events and AudioContext.
export const sfx = createSfx();
