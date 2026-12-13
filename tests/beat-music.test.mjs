import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, expandSong, getSong, noteNameToMidi, parseChord } from '../src/audio/songs.js';
import { createMusicPlayer } from '../src/audio/music.js';

/**
 * A fake AudioContext recording scheduled nodes, on a manual clock.
 * @param {object} harness - Mutable {nowMs, instances} record.
 * @returns {Function} The fake AudioContext class.
 */
function fakeAudioContextClass(harness) {
  function param(initial) {
    return {
      value: initial,
      setValueAtTime(value) { this.value = value; },
      linearRampToValueAtTime(value) { this.value = value; },
      exponentialRampToValueAtTime(value) { this.value = value; },
      setTargetAtTime(value) { this.value = value; },
    };
  }
  function node(extra = {}) {
    return {
      ...extra,
      connectedTo: null,
      connect(target) { this.connectedTo = target; },
      disconnect() {},
    };
  }
  return class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.sampleRate = 44100;
      this.destination = { name: 'destination' };
      this.gains = [];
      this.oscillators = [];
      this.bufferSources = [];
      this.filters = [];
      this.compressors = [];
      harness.instances.push(this);
    }

    get currentTime() {
      return harness.nowMs / 1000;
    }

    resume() {
      this.state = 'running';
      return Promise.resolve();
    }

    createGain() {
      const gain = node({ gain: param(1) });
      this.gains.push(gain);
      return gain;
    }

    createOscillator() {
      const osc = node({
        type: '',
        frequency: param(440),
        startedAt: null,
        start(at) { this.startedAt = at; },
        stop() {},
      });
      this.oscillators.push(osc);
      return osc;
    }

    createBufferSource() {
      const source = node({
        buffer: null,
        loop: false,
        playbackRate: param(1),
        startedAt: null,
        start(at) { this.startedAt = at; },
        stop() {},
      });
      this.bufferSources.push(source);
      return source;
    }

    createBiquadFilter() {
      const filter = node({ type: '', frequency: param(1000), Q: param(1) });
      this.filters.push(filter);
      return filter;
    }

    createDynamicsCompressor() {
      const compressor = node({
        threshold: param(-50), knee: param(0), ratio: param(12),
        attack: param(0.003), release: param(0.25),
      });
      this.compressors.push(compressor);
      return compressor;
    }

    createBuffer(channels, length, sampleRate) {
      return {
        duration: length / sampleRate,
        getChannelData: () => new Float32Array(length),
      };
    }
  };
}

/**
 * Build a music player on fakes, with manual timers the test pumps.
 * @returns {object} The harness {player, timers, pump, ctx, now}.
 */
function musicHarness() {
  const harness = { nowMs: 0, instances: [] };
  const timers = [];
  let nextId = 1;
  const FakeContext = fakeAudioContextClass(harness);
  const player = createMusicPlayer({
    audioContextClass: FakeContext,
    getVolume: () => 0.6,
    setTimeoutFn: (fn) => {
      const id = nextId;
      nextId += 1;
      timers.push({ id, fn });
      return id;
    },
    clearTimeoutFn: (id) => {
      const index = timers.findIndex((entry) => entry.id === id);
      if (index >= 0) timers.splice(index, 1);
    },
  });
  return {
    player,
    now: () => harness.nowMs,
    advance(ms) { harness.nowMs += ms; },
    ctx: () => harness.instances[0],
    pump(rounds = 60) {
      for (let round = 0; round < rounds; round += 1) {
        const due = timers.splice(0, timers.length);
        if (due.length === 0) return;
        for (const entry of due) entry.fn();
      }
    },
  };
}

test('the songbook has four distinct songs of 90 to 120 seconds', () => {
  assert.equal(SONGS.length, 4);
  assert.equal(new Set(SONGS.map((song) => song.bpm)).size, 4);
  const styles = new Set();
  for (const song of SONGS) {
    const timeline = expandSong(song);
    assert.ok(timeline.durationSec >= 90 && timeline.durationSec <= 120,
      `${song.id} lasts ${timeline.durationSec}s`);
    assert.ok(timeline.events.length > 400, `${song.id} is a full arrangement`);
    styles.add(song.style);
    const types = new Set(timeline.events.map((event) => event.type));
    for (const needed of ['kick', 'snare', 'hat', 'bass', 'chord', 'lead']) {
      assert.ok(types.has(needed), `${song.id} has ${needed}`);
    }
    // Events are sorted and every pitch is in a sane musical range.
    for (let i = 1; i < timeline.events.length; i++) {
      assert.ok(timeline.events[i].t >= timeline.events[i - 1].t, `${song.id} sorted`);
    }
    for (const event of timeline.events) {
      if (event.midi !== undefined) {
        assert.ok(event.midi >= 28 && event.midi <= 92, `${song.id} pitch ${event.midi}`);
      }
    }
    // Expansion is deterministic.
    assert.deepEqual(expandSong(song), timeline);
  }
  assert.equal(styles.size, 4);
  assert.equal(getSong('no-such-song'), null);
  assert.equal(noteNameToMidi('Bb3'), 58);
  assert.equal(noteNameToMidi('C#4'), 61);
  assert.equal(noteNameToMidi('H4'), null);
  assert.deepEqual(parseChord('Am').tones.length, 3);
  assert.deepEqual(parseChord('Dm9').tones.length, 5);
});

test('playback starts exactly at the given host-clock time', () => {
  const harness = musicHarness();
  const started = harness.player.playSong('chip-bounce', {
    startAtHostMs: 1000,
    hostNowMs: 0,
  });
  assert.equal(started, true);
  assert.equal(harness.player.playing, true);
  assert.equal(harness.player.songId, 'chip-bounce');

  // Nothing is due before the start moment.
  harness.pump(3);
  harness.advance(500);
  harness.pump(3);
  assert.equal(harness.ctx().oscillators.length, 0);

  // At the start moment the first voices land at audio time 1.0 exactly.
  harness.advance(500);
  harness.pump(3);
  const ctx = harness.ctx();
  assert.ok(ctx.oscillators.length > 0, 'voices scheduled at start');
  const firstStart = Math.min(...ctx.oscillators.map((osc) => osc.startedAt));
  assert.equal(firstStart, 1);

  // And the music keeps flowing as the clock advances.
  const before = ctx.oscillators.length + ctx.bufferSources.length;
  harness.advance(3000);
  harness.pump(6);
  assert.ok(ctx.oscillators.length + ctx.bufferSources.length > before);

  harness.player.stop();
  assert.equal(harness.player.playing, false);
  assert.equal(harness.player.songId, null);
});

test('the music player is silent without an audio context, and shares the volume', () => {
  const silent = createMusicPlayer({ audioContextClass: null, getVolume: () => 0.5 });
  assert.equal(silent.playSong('chip-bounce', { startAtHostMs: 0, hostNowMs: 0 }), false);
  assert.equal(silent.playing, false);
  assert.deepEqual(silent.playClicks({ startAtHostMs: 600, hostNowMs: 0 }), []);

  const harness = musicHarness();
  assert.equal(harness.player.playSong('sunday-rain', { startAtHostMs: 0, hostNowMs: 0 }), true);
  const [masterGain] = harness.ctx().gains;
  assert.equal(harness.ctx().compressors.length, 1);
  assert.equal(masterGain.connectedTo, harness.ctx().compressors[0]);
  assert.ok(Math.abs(masterGain.gain.value - 0.3) < 1e-9);
  harness.player.stop();
});

test('unlock resumes a suspended context, and blocked tracks the state', () => {
  const silent = createMusicPlayer({ audioContextClass: null, getVolume: () => 0.5 });
  assert.equal(silent.unlock(), false, 'no context to unlock in silence');
  assert.equal(silent.audioBlocked, false);

  const harness = musicHarness();
  assert.equal(harness.player.playSong('chip-bounce', { startAtHostMs: 0, hostNowMs: 0 }), true);
  const ctx = harness.ctx();
  assert.equal(harness.player.audioBlocked, false, 'running context is not blocked');
  ctx.state = 'suspended';
  assert.equal(harness.player.audioBlocked, true, 'suspended context with a song is blocked');
  assert.equal(harness.player.unlock(), true);
  assert.equal(ctx.state, 'running', 'unlock resumed the context');
  assert.equal(harness.player.audioBlocked, false);
  harness.player.stop();
});

test('the calibration click track schedules accents on the shared clock', () => {
  const harness = musicHarness();
  harness.advance(1000);
  const times = harness.player.playClicks({
    startAtHostMs: 1600,
    hostNowMs: 1000,
    intervalMs: 600,
    count: 14,
  });
  assert.equal(times.length, 14);
  assert.equal(times[0], 1600);
  assert.equal(times[13], 1600 + 13 * 600);
  harness.advance(600);
  harness.pump(2);
  harness.advance(600);
  harness.pump(2);
  const ctx = harness.ctx();
  assert.ok(ctx.oscillators.length >= 2, 'clicks scheduled');
  const freqs = ctx.oscillators.map((osc) => osc.frequency.value);
  assert.ok(freqs.includes(1560), 'accent click present');
  assert.ok(freqs.includes(1040), 'plain click present');
  const firstStart = Math.min(...ctx.oscillators.map((osc) => osc.startedAt));
  assert.equal(firstStart, 1.6);
  harness.player.stop();
});

test('a late playSong joins mid-song instead of bursting past events', () => {
  const harness = musicHarness();
  harness.advance(10000);
  assert.equal(harness.player.playSong('chip-bounce', {
    startAtHostMs: 0,
    hostNowMs: 10000,
  }), true);
  harness.pump(4);
  const ctx = harness.ctx();
  const total = ctx.oscillators.length + ctx.bufferSources.length;
  // Ten seconds in, only the lookahead window around now is scheduled:
  // dozens of voices, not the hundreds a from-the-top burst would add.
  assert.ok(total > 5 && total < 80, `scheduled ${total} voices`);
  harness.player.stop();
});
