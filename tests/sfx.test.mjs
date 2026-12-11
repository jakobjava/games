import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSfx, sfx } from '../src/audio/sfx.js';

// A fake AudioContext records everything sfx builds, so tests can check
// the master chain, the pan and the frequencies without making real sound.
function createFakeAudioContextClass(getNowMs, instances) {
  function fakeParam(initial) {
    return {
      value: initial,
      setValues: [],
      setValueAtTime(value) {
        this.value = value;
        this.setValues.push(value);
      },
      linearRampToValueAtTime(value) {
        this.value = value;
      },
      exponentialRampToValueAtTime(value) {
        this.value = value;
      },
      setTargetAtTime(value) {
        this.value = value;
      },
    };
  }

  function fakeNode(extra = {}) {
    return {
      ...extra,
      connectedTo: null,
      connect(target) {
        this.connectedTo = target;
      },
      disconnect() {},
    };
  }

  return class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.sampleRate = 44100;
      this.destination = { name: 'destination' };
      this.resumeCalls = 0;
      this.gains = [];
      this.oscillators = [];
      this.bufferSources = [];
      this.panners = [];
      this.compressors = [];
      instances.push(this);
    }

    get currentTime() {
      return getNowMs() / 1000;
    }

    resume() {
      this.resumeCalls++;
      this.state = 'running';
      return Promise.resolve();
    }

    createGain() {
      const node = fakeNode({ gain: fakeParam(1) });
      this.gains.push(node);
      return node;
    }

    createOscillator() {
      const node = fakeNode({
        type: '',
        frequency: fakeParam(440),
        detune: fakeParam(0),
        startedAt: null,
        start(at) {
          this.startedAt = at;
        },
        stop() {},
      });
      this.oscillators.push(node);
      return node;
    }

    createBufferSource() {
      const node = fakeNode({
        buffer: null,
        loop: false,
        playbackRate: fakeParam(1),
        startedAt: null,
        start(at) {
          this.startedAt = at;
        },
        stop() {},
      });
      this.bufferSources.push(node);
      return node;
    }

    createBiquadFilter() {
      return fakeNode({
        type: '',
        frequency: fakeParam(1000),
        Q: fakeParam(1),
        gain: fakeParam(0),
      });
    }

    createStereoPanner() {
      const node = fakeNode({ pan: fakeParam(0) });
      this.panners.push(node);
      return node;
    }

    createDynamicsCompressor() {
      const node = fakeNode({
        threshold: fakeParam(0),
        knee: fakeParam(0),
        ratio: fakeParam(0),
        attack: fakeParam(0),
        release: fakeParam(0),
      });
      this.compressors.push(node);
      return node;
    }

    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return {
        duration: length / sampleRate,
        getChannelData() {
          return data;
        },
      };
    }
  };
}

function createFakeTarget() {
  const handlers = new Map();
  return {
    addEventListener(type, handler, opts) {
      const list = handlers.get(type) || [];
      list.push({ handler, once: Boolean(opts && opts.once) });
      handlers.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = (handlers.get(type) || []).filter((entry) => entry.handler !== handler);
      handlers.set(type, list);
    },
    dispatch(type) {
      const list = [...(handlers.get(type) || [])];
      handlers.set(type, (handlers.get(type) || []).filter((entry) => !entry.once));
      for (const entry of list) {
        entry.handler();
      }
    },
  };
}

function createFakeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
  };
}

// A player wired to fakes. The fake clock only moves when a test advances
// it, and the fake context reads the same clock for its currentTime.
function createHarness({ storage = createFakeStorage(), audioContextClass } = {}) {
  let nowMs = 0;
  const instances = [];
  const target = createFakeTarget();
  const FakeAudioContext = audioContextClass === undefined
    ? createFakeAudioContextClass(() => nowMs, instances)
    : audioContextClass;
  const sound = createSfx({
    now: () => nowMs,
    audioContextClass: FakeAudioContext,
    storage,
    eventTarget: target,
  });
  return {
    sound,
    instances,
    storage,
    target,
    advance(ms) {
      nowMs += ms;
    },
    get ctx() {
      return instances[0];
    },
  };
}

test('in Node, play is a silent no-op', () => {
  assert.equal(sfx.play('click'), false);
  assert.doesNotThrow(() => sfx.play('win'));
  assert.equal(sfx.play('not-a-sound'), false);
  const silent = createHarness({ audioContextClass: null });
  assert.equal(silent.sound.play('click'), false);
  assert.equal(silent.instances.length, 0);
});

test('the shared player exposes the core sounds by name, each once', () => {
  // Games add their own sounds over time; this only guards the shared core set,
  // so parallel tasks adding sounds never conflict here.
  const core = [
    'bigHit', 'bounce', 'cheer', 'click', 'cup', 'go', 'hit', 'hover', 'knockout',
    'lose', 'pickup', 'putt', 'splash', 'tick', 'whoosh', 'win',
  ];
  for (const name of core) {
    assert.ok(sfx.names.includes(name), `missing sound ${name}`);
  }
  assert.equal(new Set(sfx.names).size, sfx.names.length);
});

test('every sound starts on a fresh player', () => {
  for (const name of sfx.names) {
    const harness = createHarness();
    assert.equal(harness.sound.play(name), true, `${name} did not play`);
    const ctx = harness.ctx;
    assert.ok(
      ctx.oscillators.length > 0 || ctx.bufferSources.length > 0,
      `${name} started no nodes`,
    );
  }
});

test('an unknown sound does not create a context', () => {
  const harness = createHarness();
  assert.equal(harness.sound.play('bogus'), false);
  assert.equal(harness.instances.length, 0);
});

test('the context is created lazily on the first play and reused', () => {
  const harness = createHarness();
  assert.equal(harness.instances.length, 0);
  assert.equal(harness.sound.play('click'), true);
  assert.equal(harness.instances.length, 1);
  harness.advance(100);
  assert.equal(harness.sound.play('hover'), true);
  assert.equal(harness.instances.length, 1);
});

test('everything runs through one master gain into a compressor', () => {
  const harness = createHarness();
  assert.equal(harness.sound.volume, 0.6);
  harness.sound.play('click');
  const ctx = harness.ctx;
  assert.equal(ctx.compressors.length, 1);
  const [masterGain] = ctx.gains;
  assert.equal(masterGain.connectedTo, ctx.compressors[0]);
  assert.equal(ctx.compressors[0].connectedTo, ctx.destination);
  assert.equal(masterGain.gain.value, 0.6);
});

test('the first user gesture resumes a suspended context, once', () => {
  const harness = createHarness();
  harness.sound.play('click');
  const ctx = harness.ctx;
  assert.equal(ctx.resumeCalls, 1);

  ctx.state = 'suspended';
  harness.target.dispatch('pointerdown');
  assert.equal(ctx.resumeCalls, 2);
  assert.equal(ctx.state, 'running');

  ctx.state = 'suspended';
  harness.target.dispatch('keydown');
  harness.target.dispatch('pointerdown');
  assert.equal(ctx.resumeCalls, 2);
});

test('the same sound plays at most 4 times in 50 ms', () => {
  const harness = createHarness();
  for (let i = 0; i < 4; i++) {
    assert.equal(harness.sound.play('click'), true, `click ${i} was dropped`);
  }
  assert.equal(harness.sound.play('click'), false);
  // A different sound has its own budget.
  assert.equal(harness.sound.play('hover'), true);

  harness.advance(49);
  assert.equal(harness.sound.play('click'), false);
  harness.advance(2);
  assert.equal(harness.sound.play('click'), true);
});

test('at most 24 sounds play at once', () => {
  const harness = createHarness();
  const names = ['click', 'tick', 'hit', 'bounce', 'pickup', 'putt'];
  for (let round = 0; round < 4; round++) {
    for (const name of names) {
      assert.equal(harness.sound.play(name), true, `${name} was dropped`);
    }
  }
  assert.equal(harness.sound.play('go'), false);

  // Once the running sounds have ended there is room again.
  harness.advance(1000);
  assert.equal(harness.sound.play('go'), true);
});

test('volume defaults to 0.6, is stored and is clamped', () => {
  const harness = createHarness();
  assert.equal(harness.sound.volume, 0.6);
  assert.equal(harness.sound.setVolume(0.3), 0.3);
  assert.equal(harness.storage.values.get('games.volume'), '0.3');
  assert.equal(harness.sound.setVolume(2), 1);
  assert.equal(harness.storage.values.get('games.volume'), '1');
  assert.equal(harness.sound.setVolume(-1), 0);
  assert.equal(harness.sound.setVolume(Number.NaN), 0);

  const stored = createHarness({ storage: createFakeStorage({ 'games.volume': '0.25' }) });
  assert.equal(stored.sound.volume, 0.25);
  const broken = createHarness({ storage: createFakeStorage({ 'games.volume': 'loud' }) });
  assert.equal(broken.sound.volume, 0.6);
});

test('setVolume reaches the master gain', () => {
  const harness = createHarness();
  harness.sound.play('click');
  harness.sound.setVolume(0.5);
  assert.equal(harness.ctx.gains[0].gain.value, 0.5);
});

test('mute silences playback until unmuted', () => {
  const harness = createHarness();
  harness.sound.play('click');
  const masterGain = harness.ctx.gains[0];

  assert.equal(harness.sound.mute(true), true);
  assert.equal(masterGain.gain.value, 0);
  harness.advance(100);
  assert.equal(harness.sound.play('hit'), false);

  assert.equal(harness.sound.mute(false), false);
  assert.equal(masterGain.gain.value, harness.sound.volume);
  assert.equal(harness.sound.play('hit'), true);
});

test('pitch scales frequencies and pan reaches the stereo panner', () => {
  const harness = createHarness();
  assert.equal(harness.sound.play('click', { pitch: 2, pan: -0.5 }), true);
  const [osc] = harness.ctx.oscillators;
  // click starts at 880 Hz; with pitch 2 and detune within 3% it lands here.
  const startFreq = osc.frequency.setValues[0];
  assert.ok(startFreq >= 880 * 2 * 0.97, `freq ${startFreq}`);
  assert.ok(startFreq <= 880 * 2 * 1.03, `freq ${startFreq}`);
  assert.equal(harness.ctx.panners[0].pan.value, -0.5);
});

test('out of range pan is clamped', () => {
  const harness = createHarness();
  harness.sound.play('tick', { pan: 5 });
  assert.equal(harness.ctx.panners[0].pan.value, 1);
});
