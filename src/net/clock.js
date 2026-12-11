// Host clock estimation.
//
// The host answers clock pings with its own `performance.now()` (on the
// host, `hostNow()` is simply the local clock). A client pings 5 times
// quickly (100 ms apart), then every 2 s, keeps the last 10 samples, and
// trusts the sample with the lowest round-trip time:
//
//   offset = hostTime + rtt / 2 - localTime
//
// where `hostTime` is the host time stamped on the reply, `rtt` is the
// round-trip time, and `localTime` is the local time at which the reply
// arrived. `hostNow()` is then `localNow + offset`. The estimation math
// is pure (see `estimateOffset`) so it can be tested with fake samples.

const INITIAL_PINGS = 5;
const QUICK_MS = 100;
const REFRESH_MS = 2000;
const MAX_SAMPLES = 10;

function defaultNow() {
  return performance.now();
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Compute the clock offset implied by one ping sample.
 * A sample is `{ hostTime, rtt, receivedAt }` (`localTime` is accepted as
 * an alias for `receivedAt`; when only `sentAt` and `rtt` are known the
 * reply time is taken as `sentAt + rtt`).
 * @param {object} sample - One ping sample.
 * @returns {number|null} The offset to add to local time, or null if invalid.
 */
export function offsetFromSample(sample) {
  if (!sample || typeof sample !== 'object') return null;
  const hostTime = sample.hostTime;
  const rtt = sample.rtt;
  let localTime = sample.receivedAt !== undefined ? sample.receivedAt : sample.localTime;
  if (!finiteNumber(localTime) && finiteNumber(sample.sentAt) && finiteNumber(rtt)) {
    localTime = sample.sentAt + rtt;
  }
  if (!finiteNumber(hostTime) || !finiteNumber(rtt) || rtt < 0 || !finiteNumber(localTime)) {
    return null;
  }
  return hostTime + rtt / 2 - localTime;
}

/**
 * Pick the best clock estimate from a list of ping samples: the sample
 * with the lowest round-trip time wins.
 * @param {Array<object>} samples - Ping samples (see `offsetFromSample`).
 * @returns {{offset: number, rtt: number, sample: object}|null} The best
 *   estimate, or null when no sample is usable.
 */
export function estimateOffset(samples) {
  if (!Array.isArray(samples)) return null;
  let best = null;
  for (const sample of samples) {
    const offset = offsetFromSample(sample);
    if (offset === null) continue;
    if (!best || sample.rtt < best.rtt) {
      best = { offset, rtt: sample.rtt, sample };
    }
  }
  return best;
}

/** Alias for {@link estimateOffset}. */
export const estimateClockOffset = estimateOffset;

function playerIdOf(from) {
  if (from && typeof from === 'object') return from.id;
  return from;
}

/**
 * Create the host side of the clock: answers `clock-ping` messages with
 * `{ sentAt, hostTime }` sent back to the pinger as `clock-pong`.
 * @param {object} options - Options.
 * @param {object} [options.room] - A `net.js` room (may be null offline).
 * @param {Function} [options.now] - Local clock in ms; defaults to performance.now.
 * @returns {{hostNow: Function, rtt: number, ready: Promise<void>, destroy: Function}}
 *   The host clock. `rtt` is 0 (the host is its own reference) and `ready`
 *   is already resolved.
 */
export function createHostClock({ room = null, now = defaultNow } = {}) {
  let unsubscribe = null;
  if (room && typeof room.on === 'function') {
    unsubscribe = room.on('clock-ping', (data, from) => {
      const sentAt = typeof data === 'number' ? data : data?.sentAt;
      const target = playerIdOf(from);
      if (!target || typeof room.send !== 'function') return;
      room.send('clock-pong', { sentAt, hostTime: now() }, target);
    });
  }
  return {
    hostNow: () => now(),
    rtt: 0,
    ready: Promise.resolve(),
    destroy() {
      if (typeof unsubscribe === 'function') unsubscribe();
      unsubscribe = null;
    },
  };
}

/**
 * Create a client clock that estimates the host's `performance.now()`.
 * Pings the host 5 times quickly (100 ms apart), then every 2 s, keeping
 * the last 10 samples and using the lowest-RTT one.
 * @param {object} options - Options.
 * @param {object} [options.room] - A `net.js` room (may be null offline).
 * @param {string|Function} [options.hostId] - Host player id, or a function
 *   returning the current host id (falls back to `room.hostId`).
 * @param {Function} [options.now] - Local clock in ms; defaults to performance.now.
 * @param {Function} [options.setTimeoutFn] - Timer scheduler (for tests).
 * @param {Function} [options.clearTimeoutFn] - Timer canceller (for tests).
 * @returns {{hostNow: Function, rtt: number|null, offset: number,
 *   samples: Array<object>, ready: Promise<void>, destroy: Function}} The
 *   client clock. `rtt` is null until the first sample arrives, `ready`
 *   resolves after that first sample.
 */
export function createClientClock({
  room = null,
  hostId = null,
  now = defaultNow,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  let samples = [];
  let best = null;
  let timer = null;
  let pingCount = 0;
  let destroyed = false;
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });
  let readyResolved = false;
  if (!room) readyResolved = true;

  function resolveHostId() {
    const value = typeof hostId === 'function' ? hostId() : hostId;
    return value ?? room?.hostId ?? null;
  }

  function addSample(sample) {
    const offset = offsetFromSample(sample);
    if (offset === null) return;
    const stored = { ...sample, rtt: sample.rtt, offset };
    samples.push(stored);
    if (samples.length > MAX_SAMPLES) {
      samples = samples.slice(samples.length - MAX_SAMPLES);
    }
    best = estimateOffset(samples);
    if (!readyResolved) {
      readyResolved = true;
      resolveReady();
    }
  }

  let unsubscribe = null;
  if (room && typeof room.on === 'function') {
    unsubscribe = room.on('clock-pong', (data) => {
      if (!data || typeof data !== 'object') return;
      const receivedAt = now();
      const sentAt = data.sentAt;
      const rtt = finiteNumber(sentAt) ? receivedAt - sentAt : data.rtt;
      addSample({ hostTime: data.hostTime, rtt, sentAt, receivedAt });
    });
  }

  function scheduleNext() {
    if (destroyed || !room) return;
    const delay = pingCount < INITIAL_PINGS ? QUICK_MS : REFRESH_MS;
    timer = setTimeoutFn(() => {
      timer = null;
      ping();
    }, delay);
  }

  function ping() {
    if (destroyed) return;
    pingCount += 1;
    const target = resolveHostId();
    if (target && typeof room.send === 'function') {
      room.send('clock-ping', { sentAt: now() }, target);
    }
    scheduleNext();
  }

  if (!room) {
    resolveReady();
  } else {
    ping();
  }

  return {
    hostNow: () => now() + (best ? best.offset : 0),
    get rtt() {
      return best ? best.rtt : null;
    },
    get offset() {
      return best ? best.offset : 0;
    },
    get samples() {
      return samples.slice();
    },
    ready,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (timer !== null) clearTimeoutFn(timer);
      timer = null;
      if (typeof unsubscribe === 'function') unsubscribe();
      unsubscribe = null;
    },
  };
}

/**
 * Create whichever clock this peer needs: a host clock when this player
 * is the host, a client clock otherwise. A plain `createClock({ room })`
 * picks from `room.isHost`; pass `isHost` to decide explicitly.
 * @param {object} options - Client clock options, plus optional `isHost`.
 * @returns {object} A host or client clock (see the two factories above).
 */
export function createClock(options = {}) {
  const { isHost, ...rest } = options || {};
  const host = isHost !== undefined ? isHost : Boolean(rest.room?.isHost);
  return host ? createHostClock(rest) : createClientClock(rest);
}
