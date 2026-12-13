// The music engine: a small Web Audio synthesizer and step sequencer
// playing the song timelines from songs.js, scheduled against the
// shared host clock so every machine hears the same song at the same
// moment. Voices run through a gentle compressor at the shared sfx
// volume with soft envelopes. In Node playback is a silent no-op.

import { sfx } from './sfx.js';
import { expandSong, getSong, getSongTimeline, parseChord } from './songs.js';
import { clamp } from '../engine/math.js';

const LOOKAHEAD_SECONDS = 0.35;
const PUMP_MS = 80;
const MUSIC_GAIN = 0.5;

function finiteOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function midiToFreq(midi) {
  return 440 * (2 ** ((midi - 69) / 12));
}

/**
 * Create a music player. The shared `music` player below is one
 * instance wired to the browser; tests build their own with fakes.
 * @param {object} [options={}] - Injectable dependencies:
 *   audioContextClass (pass null for silence), getVolume (shared volume
 *   reader, defaults to the sfx volume and mute), setTimeoutFn and
 *   clearTimeoutFn (for tests), and a seeded rng for noise buffers.
 * @returns {{playSong: Function, playClicks: Function, playFinaleChord: Function, stop: Function,
 *   unlock: Function, playing: boolean, audioBlocked: boolean,
 *   songId: string|null}} The player.
 */
export function createMusicPlayer(options = {}) {
  const setTimeoutFn = options.setTimeoutFn || ((fn, ms) => setTimeout(fn, ms));
  const clearTimeoutFn = options.clearTimeoutFn || ((id) => clearTimeout(id));
  const getVolume = typeof options.getVolume === 'function'
    ? options.getVolume
    : () => (sfx.muted ? 0 : sfx.volume);

  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let session = null;

  function ensureContext() {
    if (ctx) return ctx;
    const Ctor = options.audioContextClass !== undefined
      ? options.audioContextClass
      : globalThis.AudioContext || globalThis.webkitAudioContext || null;
    if (typeof Ctor !== 'function') return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    try {
      masterGain = ctx.createGain();
      if (masterGain.gain) masterGain.gain.value = getVolume() * MUSIC_GAIN;
      const compressor = ctx.createDynamicsCompressor();
      if (compressor.threshold) compressor.threshold.value = -20;
      if (compressor.knee) compressor.knee.value = 24;
      if (compressor.ratio) compressor.ratio.value = 4;
      if (compressor.attack) compressor.attack.value = 0.008;
      if (compressor.release) compressor.release.value = 0.25;
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
    } catch {
      ctx = null;
      masterGain = null;
      return null;
    }
    return ctx;
  }

  function resumeContext() {
    if (!ctx || ctx.state !== 'suspended' || typeof ctx.resume !== 'function') return;
    try {
      const result = ctx.resume();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Stay suspended; the next play tries again.
    }
  }

  function getNoise() {
    if (noiseBuffer) return noiseBuffer;
    const sampleRate = ctx.sampleRate || 44100;
    noiseBuffer = ctx.createBuffer(1, Math.max(1, Math.floor(sampleRate)), sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    return noiseBuffer;
  }

  function applyVolume() {
    if (!session || !session.gain || !session.gain.gain) return;
    const value = clamp(finiteOr(getVolume(), 0.6), 0, 1) * MUSIC_GAIN;
    const param = session.gain.gain;
    if (param && typeof param.setTargetAtTime === 'function'
      && typeof ctx.currentTime === 'number') {
      param.setTargetAtTime(value, ctx.currentTime, 0.05);
    } else if (param) {
      param.value = value;
    }
  }

  // Wrap a destination so an optional lowpass filter sits in the chain.
  function through(destination, filterFreq, at) {
    if (!filterFreq || typeof ctx.createBiquadFilter !== 'function') return destination;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    if (filter.frequency && typeof filter.frequency.setValueAtTime === 'function') {
      filter.frequency.setValueAtTime(filterFreq, at);
    } else if (filter.frequency) {
      filter.frequency.value = filterFreq;
    }
    filter.connect(destination);
    return filter;
  }

  // One shaped oscillator voice: soft attack, held middle, soft release.
  function voice(dest, opts) {
    const osc = ctx.createOscillator();
    osc.type = opts.type || 'sine';
    const freq = Math.max(20, opts.freq);
    if (osc.frequency && typeof osc.frequency.setValueAtTime === 'function') {
      osc.frequency.setValueAtTime(freq, opts.at);
      if (opts.freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), opts.at + opts.dur);
      }
    } else if (osc.frequency) {
      osc.frequency.value = freq;
    }
    const gainNode = ctx.createGain();
    const param = gainNode.gain;
    const peak = Math.max(0.0001, opts.gain ?? 0.2);
    const attack = Math.min(opts.attack ?? 0.008, opts.dur * 0.4);
    const releaseAt = opts.at + Math.max(opts.dur * 0.75, opts.dur - 0.04);
    if (param && typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(0.0001, opts.at);
      param.linearRampToValueAtTime(peak, opts.at + attack);
      param.setValueAtTime(peak * (opts.sustain ?? 0.65), releaseAt);
      param.exponentialRampToValueAtTime(0.0001, opts.at + opts.dur + 0.03);
    } else if (param) {
      param.value = peak;
    }
    osc.connect(gainNode);
    gainNode.connect(through(dest, opts.filterFreq, opts.at));
    osc.start(opts.at);
    osc.stop(opts.at + opts.dur + 0.08);
  }

  // One shaped noise burst through a filter (hats, snare body, claps).
  function noiseVoice(dest, opts) {
    const source = ctx.createBufferSource();
    source.buffer = getNoise();
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'lowpass';
    if (filter.frequency && typeof filter.frequency.setValueAtTime === 'function') {
      filter.frequency.setValueAtTime(opts.filterFreq || 1000, opts.at);
      if (opts.filterFreqEnd) {
        filter.frequency.exponentialRampToValueAtTime(opts.filterFreqEnd, opts.at + opts.dur);
      }
    } else if (filter.frequency) {
      filter.frequency.value = opts.filterFreq || 1000;
    }
    if (filter.Q && typeof filter.Q.setValueAtTime === 'function') {
      filter.Q.setValueAtTime(opts.q ?? 0.9, opts.at);
    }
    const gainNode = ctx.createGain();
    const param = gainNode.gain;
    const peak = Math.max(0.0001, opts.gain ?? 0.2);
    if (param && typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(0.0001, opts.at);
      param.linearRampToValueAtTime(peak, opts.at + Math.min(opts.attack ?? 0.003, opts.dur * 0.4));
      param.exponentialRampToValueAtTime(0.0001, opts.at + opts.dur);
    } else if (param) {
      param.value = peak;
    }
    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(dest);
    source.start(opts.at);
    source.stop(opts.at + opts.dur + 0.04);
  }

  // Schedule one timeline event at an absolute audio time.
  function scheduleEvent(event, at, song) {
    const dest = session.gain;
    const dur = Math.max(0.03, event.dur || 0.1);
    switch (event.type) {
      case 'kick':
        voice(dest, { type: 'sine', freq: 145, freqEnd: 46, at, dur: 0.24, gain: 0.85, attack: 0.002, sustain: 0.25 });
        noiseVoice(dest, { at, dur: 0.03, gain: 0.18, filterType: 'highpass', filterFreq: 1800 });
        break;
      case 'snare':
        noiseVoice(dest, { at, dur: 0.16, gain: 0.5, filterType: 'bandpass', filterFreq: 1900, filterFreqEnd: 700, q: 0.8 });
        voice(dest, { type: 'triangle', freq: 185, freqEnd: 120, at, dur: 0.1, gain: 0.3, attack: 0.002, sustain: 0.3 });
        break;
      case 'clap':
        for (const offset of [0, 0.018, 0.038]) {
          noiseVoice(dest, { at: at + offset, dur: 0.09, gain: 0.32, filterType: 'bandpass', filterFreq: 1300, q: 1.6 });
        }
        break;
      case 'hat':
        noiseVoice(dest, { at, dur: 0.045, gain: 0.16, filterType: 'highpass', filterFreq: 7500 });
        break;
      case 'openHat':
        noiseVoice(dest, { at, dur: 0.22, gain: 0.14, filterType: 'highpass', filterFreq: 7000 });
        break;
      case 'bass':
        voice(dest, {
          type: song.bassType || 'sawtooth', freq: midiToFreq(event.midi), at,
          dur: Math.max(dur, 0.09), gain: 0.5, attack: 0.006, sustain: 0.55, filterFreq: 650,
        });
        break;
      case 'chord':
        for (const midi of event.notes || []) {
          voice(dest, {
            type: song.padType || 'triangle', freq: midiToFreq(midi), at,
            dur: Math.max(dur, 0.15), gain: 0.16, attack: 0.07, sustain: 0.6, filterFreq: 1500,
          });
        }
        break;
      case 'arp':
        voice(dest, {
          type: song.leadType || 'square', freq: midiToFreq(event.midi), at,
          dur: 0.09, gain: 0.13, attack: 0.004, sustain: 0.4, filterFreq: song.leadFilter || 3200,
        });
        break;
      case 'lead':
        voice(dest, {
          type: song.leadType || 'square', freq: midiToFreq(event.midi), at,
          dur: Math.max(dur * 0.92, 0.08), gain: 0.34, attack: 0.01, sustain: 0.72,
          filterFreq: song.leadFilter || 3200,
        });
        break;
      default:
        break;
    }
  }

  function clearTimer() {
    if (session && session.timer !== null && session.timer !== undefined) {
      clearTimeoutFn(session.timer);
      session.timer = null;
    }
  }

  /**
   * Stop playback now: pending notes fade with the session gain.
   * @returns {void}
   */
  function stop() {
    if (!session) return;
    clearTimer();
    const gainNode = session.gain;
    session = null;
    if (gainNode && gainNode.gain) {
      const param = gainNode.gain;
      if (param && typeof param.setTargetAtTime === 'function'
        && ctx && typeof ctx.currentTime === 'number') {
        param.setTargetAtTime(0, ctx.currentTime, 0.03);
      } else if (param) {
        param.value = 0;
      }
    }
  }

  function pump() {
    if (!session) return;
    session.timer = null;
    applyVolume();
    const audioNow = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    const horizon = audioNow + LOOKAHEAD_SECONDS;
    while (session.index < session.events.length) {
      const event = session.events[session.index];
      const at = session.startAudio + event.t;
      if (at > horizon) break;
      scheduleEvent(event, Math.max(at, audioNow), session.song);
      session.index += 1;
    }
    if (session.index >= session.events.length) {
      const endAt = session.startAudio + session.durationSec + 0.6;
      if (audioNow >= endAt) {
        const done = session;
        session = null;
        if (done.gain && done.gain.gain) done.gain.gain.value = clamp(finiteOr(getVolume(), 0.6), 0, 1) * MUSIC_GAIN;
        return;
      }
    }
    if (session) session.timer = setTimeoutFn(pump, PUMP_MS);
  }

  function beginSession(kind, song, events, durationSec, startAudio, atHostMs) {
    const gainNode = ctx.createGain();
    if (gainNode.gain) gainNode.gain.value = clamp(finiteOr(getVolume(), 0.6), 0, 1) * MUSIC_GAIN;
    gainNode.connect(masterGain);
    session = {
      kind, song, events, durationSec, startAudio,
      gain: gainNode, index: 0, timer: null, atHostMs,
    };
    // Join mid-song when the call arrives after the start time: skip the
    // events that are already past instead of bursting them at once.
    const elapsed = audioSecondsFor(atHostMs);
    while (session.index < events.length && events[session.index].t < elapsed - LOOKAHEAD_SECONDS) {
      session.index += 1;
    }
    session.timer = setTimeoutFn(pump, 0);
    return session;
  }

  function audioSecondsFor(atHostMs) {
    if (!session || !Number.isFinite(atHostMs)) return 0;
    return (typeof ctx.currentTime === 'number' ? ctx.currentTime : 0) - session.startAudio;
  }

  /**
   * Start a song so its first event lands exactly at the given
   * host-clock time (ms). Calling again replaces the current playback
   * (this is also how a late joiner catches up mid-song); callers that
   * only want to start once should check `playing`/`songId` first.
   * @param {string|object} songOrId - Catalog id or song definition.
   * @param {object} [opts] - startAtHostMs and hostNowMs on the shared clock.
   * @returns {boolean} True when playback was (or already is) running.
   */
  function playSong(songOrId, opts = {}) {
    const song = typeof songOrId === 'string' ? getSong(songOrId) : songOrId;
    if (!song || !ensureContext()) return false;
    resumeContext();
    stop();
    const timeline = typeof songOrId === 'string'
      ? getSongTimeline(song.id)
      : expandSong(song);
    if (!timeline) return false;
    const hostNowMs = finiteOr(opts.hostNowMs, finiteOr(opts.nowMs, 0));
    const startAtHostMs = finiteOr(opts.startAtHostMs, hostNowMs);
    const deltaSeconds = (startAtHostMs - hostNowMs) / 1000;
    const audioNow = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    const startAudio = audioNow + deltaSeconds;
    beginSession('song', song, timeline.events, timeline.durationSec, startAudio, startAtHostMs);
    return true;
  }

  /**
   * Schedule a short click track for audio-offset calibration: one
   * click per interval, accented every fourth, starting at the given
   * host-clock time. Returns the click times on the host clock (ms),
   * which the calibration compares taps against.
   * @param {object} [opts] - startAtHostMs, hostNowMs, intervalMs, count.
   * @returns {Array<number>} The scheduled click times in host-clock ms.
   */
  function playClicks(opts = {}) {
    if (!ensureContext()) return [];
    resumeContext();
    stop();
    const hostNowMs = finiteOr(opts.hostNowMs, 0);
    const startAtHostMs = finiteOr(opts.startAtHostMs, hostNowMs + 600);
    const intervalMs = finiteOr(opts.intervalMs, 600);
    const count = Math.max(1, Math.floor(finiteOr(opts.count, 14)));
    const audioNow = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    const startAudio = audioNow + (startAtHostMs - hostNowMs) / 1000;
    const events = [];
    const times = [];
    for (let i = 0; i < count; i++) {
      times.push(startAtHostMs + i * intervalMs);
      events.push({ t: (i * intervalMs) / 1000, type: 'click', accent: i % 4 === 0 });
    }
    const gainNode = ctx.createGain();
    if (gainNode.gain) gainNode.gain.value = clamp(finiteOr(getVolume(), 0.6), 0, 1) * MUSIC_GAIN;
    gainNode.connect(masterGain);
    session = {
      kind: 'clicks', song: {}, events, durationSec: (count * intervalMs) / 1000,
      startAudio, gain: gainNode, index: 0, timer: null, atHostMs: startAtHostMs,
    };
    const pumpClicks = () => {
      if (!session || session.kind !== 'clicks') return;
      session.timer = null;
      applyVolume();
      const nowAudio = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
      while (session && session.index < session.events.length) {
        const event = session.events[session.index];
        const at = session.startAudio + event.t;
        if (at > nowAudio + LOOKAHEAD_SECONDS) break;
        voice(session.gain, {
          type: 'sine', freq: event.accent ? 1560 : 1040, at: Math.max(at, nowAudio),
          dur: 0.06, gain: event.accent ? 0.5 : 0.34, attack: 0.002, sustain: 0.2,
        });
        session.index += 1;
      }
      if (session && session.index < session.events.length) {
        session.timer = setTimeoutFn(pumpClicks, PUMP_MS);
      } else if (session) {
        session = null;
      }
    };
    session.timer = setTimeoutFn(pumpClicks, 0);
    return times;
  }

  /**
   * Play the song's final chord: the tonic chord in two octaves over
   * a soft kick and a gentle crash, ringing for a few seconds. Used
   * when the finale begins; replaces any song playback still running.
   * @param {string|object} songOrId - Catalog id or song definition.
   * @returns {boolean} True when the chord was scheduled.
   */
  function playFinaleChord(songOrId) {
    const song = typeof songOrId === 'string' ? getSong(songOrId) : songOrId;
    if (!song || !ensureContext()) return false;
    resumeContext();
    stop();
    const chord = parseChord((song.progression || ['C'])[0], song.voiceTarget || 62);
    const rootLow = chord.tones[0] - 12;
    const gainNode = ctx.createGain();
    if (gainNode.gain) gainNode.gain.value = clamp(finiteOr(getVolume(), 0.6), 0, 1) * MUSIC_GAIN;
    gainNode.connect(masterGain);
    const at = (typeof ctx.currentTime === 'number' ? ctx.currentTime : 0) + 0.02;
    session = {
      kind: 'finale', song, events: [], durationSec: 3.2, startAudio: at,
      gain: gainNode, index: 0, timer: null, atHostMs: 0,
    };
    // Deep root, the chord itself, and one octave of sparkle on top.
    voice(gainNode, {
      type: 'sine', freq: midiToFreq(rootLow), at, dur: 3, gain: 0.42,
      attack: 0.02, sustain: 0.7,
    });
    for (const midi of chord.tones) {
      voice(gainNode, {
        type: song.padType || 'triangle', freq: midiToFreq(midi), at,
        dur: 3, gain: 0.2, attack: 0.05, sustain: 0.7, filterFreq: 1600,
      });
    }
    for (const midi of chord.tones) {
      voice(gainNode, {
        type: song.padType || 'triangle', freq: midiToFreq(midi + 12), at,
        dur: 2.4, gain: 0.07, attack: 0.08, sustain: 0.6, filterFreq: 2000,
      });
    }
    voice(gainNode, {
      type: 'sine', freq: 120, freqEnd: 44, at, dur: 0.5, gain: 0.5,
      attack: 0.002, sustain: 0.25,
    });
    noiseVoice(gainNode, {
      at, dur: 1.5, gain: 0.1, filterType: 'highpass', filterFreq: 5500,
    });
    session.timer = setTimeoutFn(() => {
      if (session && session.kind === 'finale') session = null;
    }, 4200);
    return true;
  }

  /**
   * Unlock the audio context from a user gesture (a key press or a
   * click): create it if needed and ask the browser to run it. Browsers
   * start contexts suspended until a gesture resumes them, which is
   * why a song can otherwise be scheduled in perfect silence.
   * @returns {boolean} True when a context exists and resume was asked for.
   */
  function unlock() {
    if (!ensureContext()) return false;
    resumeContext();
    return true;
  }

  return {
    playSong,
    playClicks,
    playFinaleChord,
    stop,
    unlock,
    get playing() {
      return session !== null;
    },
    get audioBlocked() {
      return Boolean(ctx && session && ctx.state !== 'running');
    },
    get songId() {
      return session && session.song ? session.song.id || null : null;
    },
  };
}

// The shared music player for the app, wired to the browser through
// the same shared volume as the sound effects.
export const music = createMusicPlayer();
