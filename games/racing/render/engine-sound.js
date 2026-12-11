// Soft engine hum for the local kart in Drift Derby. One low sawtooth
// through a lowpass filter plus a sine sub-octave, following the kart
// speed, at a whisper under the shared sfx volume and mute. It lives
// here (not in sfx.js) because only this game needs a continuous loop;
// in Node there is no AudioContext and every call is a silent no-op.

import { clamp } from '../../../src/engine/math.js';
import { sfx } from '../../../src/audio/sfx.js';

let audioCtx = null;
let humOsc = null;
let humSub = null;
let humGain = null;
let gestureHeard = false;

/**
 * Engine pitch in hertz for a kart speed: an idle putter rising to a
 * brisk hum at top racing speed.
 * @param {number} speed - Kart speed in px/s.
 * @returns {number} The oscillator frequency in hertz.
 */
export function enginePitchForSpeed(speed) {
  const fraction = clamp((typeof speed === 'number' ? speed : 0) / 1050, 0, 1);
  return 52 + fraction * 80;
}

/**
 * Engine loudness for a kart speed, before the shared volume scaling.
 * Silent below crawling pace, then a gentle rise with speed.
 * @param {number} speed - Kart speed in px/s.
 * @returns {number} The gain, at most about 0.06.
 */
export function engineLevelForSpeed(speed) {
  const value = typeof speed === 'number' && Number.isFinite(speed) ? speed : 0;
  if (value < 25) return 0;
  const fraction = clamp(value / 1050, 0, 1);
  return 0.026 + fraction * 0.034;
}

/**
 * Create the hum nodes on first use, or return null without WebAudio.
 * @returns {?object} The audio context, or null when unavailable.
 */
function ensureHum() {
  if (audioCtx) return audioCtx;
  const Ctor = typeof AudioContext !== 'undefined'
    ? AudioContext
    : (typeof globalThis !== 'undefined' ? globalThis.webkitAudioContext : null);
  if (typeof Ctor !== 'function') return null;
  try {
    audioCtx = new Ctor();
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    humGain = audioCtx.createGain();
    humGain.gain.value = 0;
    filter.connect(humGain);
    humGain.connect(audioCtx.destination);
    humOsc = audioCtx.createOscillator();
    humOsc.type = 'sawtooth';
    humOsc.frequency.value = 52;
    const oscGain = audioCtx.createGain();
    oscGain.gain.value = 0.55;
    humOsc.connect(oscGain);
    oscGain.connect(filter);
    humSub = audioCtx.createOscillator();
    humSub.type = 'sine';
    humSub.frequency.value = 26;
    const subGain = audioCtx.createGain();
    subGain.gain.value = 0.9;
    humSub.connect(subGain);
    subGain.connect(filter);
    humOsc.start();
    humSub.start();
    const host = typeof globalThis !== 'undefined' ? globalThis : null;
    if (host && typeof host.addEventListener === 'function') {
      const onGesture = () => {
        gestureHeard = true;
        if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
          const resumed = audioCtx.resume();
          if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
        }
      };
      host.addEventListener('pointerdown', onGesture, { once: true });
      host.addEventListener('keydown', onGesture, { once: true });
    }
  } catch {
    audioCtx = null;
    humOsc = null;
    humSub = null;
    humGain = null;
    return null;
  }
  return audioCtx;
}

/**
 * Point the engine hum at a kart speed (0 for silence). The pitch
 * follows speed and the loudness follows the shared sfx volume and
 * mute, so the hum never plays over a muted game.
 * @param {number} speed - The local kart speed in px/s, or 0.
 * @returns {boolean} True when a hum is sounding or fading out.
 */
export function updateEngineHum(speed) {
  const value = typeof speed === 'number' && Number.isFinite(speed) ? speed : 0;
  const level = engineLevelForSpeed(value);
  if (!ensureHum()) return false;
  try {
    if (audioCtx.state === 'suspended') {
      if (gestureHeard && typeof audioCtx.resume === 'function') {
        const resumed = audioCtx.resume();
        if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
      } else if (level <= 0) {
        return false;
      }
    }
    const now = typeof audioCtx.currentTime === 'number' ? audioCtx.currentTime : 0;
    const shared = sfx.muted ? 0 : (typeof sfx.volume === 'number' ? sfx.volume : 0.6);
    const target = level * clamp(shared, 0, 1);
    if (humGain && humGain.gain && typeof humGain.gain.setTargetAtTime === 'function') {
      humGain.gain.setTargetAtTime(target, now, 0.09);
    } else if (humGain && humGain.gain) {
      humGain.gain.value = target;
    }
    const pitch = enginePitchForSpeed(value);
    if (humOsc && humOsc.frequency && typeof humOsc.frequency.setTargetAtTime === 'function') {
      humOsc.frequency.setTargetAtTime(pitch, now, 0.06);
    }
    if (humSub && humSub.frequency && typeof humSub.frequency.setTargetAtTime === 'function') {
      humSub.frequency.setTargetAtTime(Math.max(20, pitch * 0.5), now, 0.06);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Silence the hum (race over, scene left). Nodes stay created so the
 * next race can reuse them without a fresh gesture.
 * @returns {void}
 */
export function stopEngineHum() {
  if (!audioCtx || !humGain || !humGain.gain) return;
  try {
    const now = typeof audioCtx.currentTime === 'number' ? audioCtx.currentTime : 0;
    if (typeof humGain.gain.setTargetAtTime === 'function') {
      humGain.gain.setTargetAtTime(0, now, 0.08);
    } else {
      humGain.gain.value = 0;
    }
  } catch {
    // The hum is cosmetic; ignore a closing context.
  }
}
