// Fixed-step game loop: the simulation advances in equal steps of
// 1 / stepRate seconds, however irregular the real frames are, and each
// frame renders once with an interpolation fraction (alpha).

/**
 * Create a fixed-step loop.
 * @param {object} options - Loop options.
 * @param {Function} options.step - Called as step(dt) for each fixed step.
 * @param {Function} options.render - Called once per frame as
 *   render(alpha, frameSeconds); alpha is the leftover fraction of a step
 *   in [0, 1) and frameSeconds is the real time since the last frame,
 *   clamped to at most 0.25.
 * @param {number} [options.stepRate=60] - Simulation steps per second.
 * @param {number} [options.maxStepsPerFrame=5] - Most steps run in one
 *   frame; any larger backlog is dropped instead of spiralling.
 * @param {Function} [options.now] - Clock in milliseconds; defaults to
 *   performance.now. Injectable for tests.
 * @param {Function} [options.requestFrame] - Frame scheduler; defaults to
 *   requestAnimationFrame. Injectable for tests.
 * @param {Function} [options.cancelFrame] - Frame canceller; defaults to
 *   cancelAnimationFrame. Injectable for tests.
 * @returns {{start: Function, stop: Function, running: boolean}} The loop.
 */
export function createLoop(options) {
  const {
    step,
    render,
    stepRate = 60,
    maxStepsPerFrame = 5,
    now = () => performance.now(),
    requestFrame = (callback) => requestAnimationFrame(callback),
    cancelFrame = (id) => cancelAnimationFrame(id),
  } = options;

  const dt = 1 / stepRate;
  let running = false;
  let frameId = null;
  let lastTime = 0;
  let accumulator = 0;

  function frame() {
    frameId = null;
    if (!running) {
      return;
    }
    const currentTime = now();
    const rawFrameSeconds = (currentTime - lastTime) / 1000;
    lastTime = currentTime;
    const frameSeconds = Math.min(Math.max(rawFrameSeconds, 0), 0.25);

    accumulator += Math.max(rawFrameSeconds, 0);
    let stepsRun = 0;
    while (accumulator >= dt && stepsRun < maxStepsPerFrame) {
      step(dt);
      stepsRun++;
      accumulator -= dt;
    }
    if (accumulator >= dt || accumulator < 0) {
      // More steps were due than allowed (for example after a background
      // tab): drop the backlog instead of bursting to catch up.
      accumulator = 0;
    }

    render(accumulator / dt, frameSeconds);

    if (running) {
      frameId = requestFrame(frame);
    }
  }

  function start() {
    if (running) {
      return;
    }
    running = true;
    accumulator = 0;
    lastTime = now();
    frameId = requestFrame(frame);
  }

  function stop() {
    if (!running) {
      return;
    }
    running = false;
    if (frameId !== null) {
      cancelFrame(frameId);
      frameId = null;
    }
  }

  return {
    start,
    stop,
    get running() {
      return running;
    },
  };
}
