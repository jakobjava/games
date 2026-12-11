// Automated seam check for Drift Derby tracks (041b follow-up).
//
// Renders every track in headless Firefox (WebDriver BiDi) at several
// camera positions and window sizes, then scans the pixels for long
// straight one-pixel lines lying on flat background (the cached-tile
// border hairlines) by comparing neighbouring rows and columns.
// Exits non-zero when a run of 120+ seam pixels is found anywhere.
//
//   timeout 900 node tools/check-seams.mjs [trackId ...]
//
// It starts its own static server on port 8831 and its own Firefox
// (BiDi port 9321), and stops both (by pid) and deletes its temp
// profile and harness files when done.

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const HTTP_PORT = 8831;
const BIDI_PORT = 9321;
const RUN_LIMIT = 120;
const FRACS = [0.08, 0.37, 0.62, 0.88];
const SIZES = [[1600, 900], [1366, 768], [1920, 1080]];
const TRACKS = [
  'backyard-rally', 'construction-site', 'neon-city',
  'glacier-pass', 'lava-foundry', 'pinball-park',
];

const HARNESS_HTML = `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Seam check</title></head>
  <body>
    <script type="module" src="seam-harness.js"></script>
  </body>
</html>
`;

const HARNESS_JS = `
import { createSimulation } from './src/engine/sim.js';
import { createRenderer } from './src/gfx/renderer.js';
import { loadFonts } from './src/gfx/text.js';
import racing from './games/racing/game.js';
import { getTrack } from './games/racing/tracks/index.js';
import { sampleAtDistance } from './games/racing/track.js';
import { themeForTrack } from './games/racing/render/track.js';
import { botNames } from './src/bots/names.js';

loadFonts();
const sims = new Map();

function simFor(trackId) {
  let sim = sims.get(trackId);
  if (sim) return sim;
  const names = botNames(8);
  const players = names.map(function (name, index) {
    return {
      id: 'p' + (index + 1), name, slot: index, team: null, isBot: true,
      difficulty: ['easy', 'normal', 'hard'][index % 3],
    };
  });
  sim = createSimulation(racing, {
    players, teams: [], mode: 'ffa', seed: 7,
    settings: { track: trackId, laps: 3 },
  });
  for (let step = 0; step < 60 * 8 && !sim.isOver(); step += 1) sim.step({});
  sim.drainEvents();
  sims.set(trackId, sim);
  return sim;
}

function rgbOf(hex) {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function isFlat(data, idx, flats) {
  const r = data[idx]; const g = data[idx + 1]; const b = data[idx + 2];
  for (const f of flats) {
    if (Math.abs(r - f[0]) <= 16 && Math.abs(g - f[1]) <= 16 && Math.abs(b - f[2]) <= 16) return true;
  }
  return false;
}

const HUD_RECTS = [
  [0, 0, 0.22, 0.19], [0.42, 0, 0.58, 0.13],
  [0.79, 0.16, 1.0, 0.41], [0.38, 0.89, 0.62, 1.0],
];
function inHud(x, y, w, h) {
  for (const r of HUD_RECTS) {
    if (x >= r[0] * w && x <= r[2] * w && y >= r[1] * h && y <= r[3] * h) return true;
  }
  return false;
}
function analyze(canvas, flats, geom) {
  const w = canvas.width; const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, w, h).data;
  analyze.data = data;
  // Targeted scan along the known tile boundaries (world multiples
  // of 1024): a hairline shows as a long run of across-boundary
  // differences between two flat-background pixels.
  let tileWorstRun = 0;
  let tileWorstScore = 0;
  let tileAt = null;
  const pixDiff = (x1, y1, x2, y2) => {
    const a = (y1 * canvas.width + x1) * 4;
    const b = (y2 * canvas.width + x2) * 4;
    const data = analyze.data;
    return Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1])
      + Math.abs(data[a + 2] - data[b + 2]);
  };
  const scanBoundary = (vertical, worldAt) => {
    const screenAt = vertical
      ? Math.floor((worldAt - geom.camX) * geom.scale + canvas.width / 2)
      : Math.floor((worldAt - geom.camY) * geom.scale + canvas.height / 2);
    const limit = vertical ? canvas.height : canvas.width;
    if (screenAt < 2 || screenAt > limit - 3) return;
    let run = 0;
    let hits = 0;
    let samples = 0;
    for (let along = 4; along < limit - 4; along += 4) {
      const x1 = vertical ? screenAt - 1 : along;
      const y1 = vertical ? along : screenAt - 1;
      const x2 = vertical ? screenAt + 1 : along;
      const y2 = vertical ? along : screenAt + 1;
      if (inHud(x1, y1, canvas.width, canvas.height)) { run = 0; continue; }
      const i1 = (y1 * canvas.width + x1) * 4;
      const i2 = (y2 * canvas.width + x2) * 4;
      if (!isFlat(analyze.data, i1, flats) || !isFlat(analyze.data, i2, flats)) { run = 0; continue; }
      samples += 1;
      if (pixDiff(x1, y1, x2, y2) > 36) { hits += 1; run = Math.max(run, 4); run += 4; }
      else run = 0;
      if (run > tileWorstRun) { tileWorstRun = run; tileAt = { vertical, worldAt, screenAt, along }; }
    }
    const score = samples > 20 ? hits / samples : 0;
    if (score > tileWorstScore) tileWorstScore = score;
  };
  const x0 = Math.floor((geom.camX - canvas.width / 2 / geom.scale) / 1024) * 1024;
  const y0 = Math.floor((geom.camY - canvas.height / 2 / geom.scale) / 1024) * 1024;
  for (let wx = x0; wx < geom.camX + canvas.width / 2 / geom.scale + 1024; wx += 1024) scanBoundary(true, wx);
  for (let wy = y0; wy < geom.camY + canvas.height / 2 / geom.scale + 1024; wy += 1024) scanBoundary(false, wy);
  let maxH = 0; let atH = null;
  for (let y = 1; y < h; y += 1) {
    let run = 0;
    for (let x = 0; x < w; x += 1) {
      const a = (y * w + x) * 4;
      const b = ((y - 1) * w + x) * 4;
      const diff = Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1])
        + Math.abs(data[a + 2] - data[b + 2]);
      const flat = isFlat(data, a, flats) || isFlat(data, b, flats);
      run = diff > 36 && flat && !inHud(x, y, w, h) ? run + 1 : 0;
      if (run > maxH) { maxH = run; atH = { x: x - run + 1, y }; }
    }
  }
  let maxV = 0; let atV = null;
  for (let x = 1; x < w; x += 1) {
    let run = 0;
    for (let y = 0; y < h; y += 1) {
      const a = (y * w + x) * 4;
      const b = (y * w + x - 1) * 4;
      const diff = Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1])
        + Math.abs(data[a + 2] - data[b + 2]);
      const flat = isFlat(data, a, flats) || isFlat(data, b, flats);
      run = diff > 36 && flat && !inHud(x, y, w, h) ? run + 1 : 0;
      if (run > maxV) { maxV = run; atV = { x, y: y - run + 1 }; }
    }
  }
  let hash = 0;
  for (let i = 0; i < data.length; i += 4000) hash = (hash * 31 + data[i]) >>> 0;
  return { maxH, maxV, atH, atV, hash, tileWorstRun, tileWorstScore, tileAt };
}

window.__seamCheck = async function (cases) {
  const results = [];
  for (const c of cases) {
    const track = getTrack(c.track);
    const sim = simFor(c.track);
    const canvas = document.createElement('canvas');
    canvas.width = c.w; canvas.height = c.h;
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:' + c.w + 'px;height:' + c.h + 'px;';
    document.body.appendChild(canvas);
    const renderer = createRenderer(canvas);
    const at = sampleAtDistance(track, c.frac * track.length);
    renderer.camera.setMode('follow');
    renderer.camera.setBounds(track.bounds.width, track.bounds.height);
    renderer.camera.follow(at.x, at.y);
    renderer.update(10);
    renderer.begin();
    racing.render(renderer, sim.view(), {
      time: sim.time, dt: 1 / 60, myId: 'p1', mode: 'ffa',
      players: sim.state.karts.map(function (k) { return { id: k.id, slot: k.slot, team: k.team }; }),
      teams: [], input: null,
    });
    renderer.drawEffects();
    renderer.end();
    const theme = themeForTrack(track);
    const flats = [theme.outside, theme.ground, theme.groundLight, theme.groundDark].map(rgbOf);
    const geom = {
      camX: renderer.camera.x, camY: renderer.camera.y,
      scale: canvas.width / 1920,
    };
    const found = analyze(canvas, flats, geom);
    results.push({ track: c.track, frac: c.frac, w: canvas.width, h: canvas.height, ...found });
    canvas.remove();
    renderer.dispose ? renderer.dispose() : null;
  }
  return JSON.stringify(results);
};
window.__seamReady = true;
`;

/**
 * Sleep for the given milliseconds.
 * @param {number} ms - Milliseconds.
 * @returns {Promise<void>} Resolves later.
 */
function sleep(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/**
 * Connect a BiDi websocket with retries.
 * @param {string} url - The websocket url.
 * @returns {Promise<object>} The open socket.
 */
async function connectBidi(url) {
  const deadline = Date.now() + 45000;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const socket = new WebSocket(url);
      await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', reject, { once: true });
      });
      return socket;
    } catch (error) {
      lastError = error;
      await sleep(400);
    }
  }
  throw lastError || new Error('BiDi websocket never opened');
}

let messageId = 0;
const pending = new Map();

/**
 * Send one BiDi command and await its result.
 * @param {object} socket - The websocket.
 * @param {string} method - BiDi method name.
 * @param {object} params - Method parameters.
 * @returns {Promise<object>} The result object.
 */
function bidiCall(socket, method, params) {
  messageId += 1;
  const id = messageId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 240000);
    pending.set(id, { resolve, reject, timer, method });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

/**
 * Wait until the harness page reports ready.
 * @param {object} socket - The websocket.
 * @param {string} context - The browsing context id.
 * @returns {Promise<object>} The evaluate result.
 */
async function waitReady(socket, context) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const out = await bidiCall(socket, 'script.evaluate', {
        expression: 'window.__seamReady === true',
        target: { type: 'context', context },
        awaitPromise: false,
        returnByValue: true,
      });
      if (out.result && out.result.value === true) return out;
    } catch {
      // Page still loading; retry.
    }
    await sleep(500);
  }
  throw new Error('harness page never became ready');
}

/**
 * Main: start server + Firefox, run all cases, report, clean up.
 * @returns {Promise<number>} Exit code (0 clean, 1 seams found).
 */
async function main() {
  const wanted = process.argv.slice(2).filter((arg) => TRACKS.includes(arg));
  const tracks = wanted.length > 0 ? wanted : TRACKS;
  const cases = [];
  for (const track of tracks) {
    for (const frac of FRACS) {
      for (const [w, h] of SIZES) cases.push({ track, frac, w, h });
    }
  }

  const harnessHtml = join(ROOT, 'seam-harness.html');
  const harnessJs = join(ROOT, 'seam-harness.js');
  writeFileSync(harnessHtml, HARNESS_HTML);
  writeFileSync(harnessJs, HARNESS_JS);
  const profile = mkdtempSync(join(tmpdir(), 'seam-firefox-'));
  const server = spawn('python3', ['-m', 'http.server', String(HTTP_PORT)], {
    cwd: ROOT, stdio: 'ignore',
  });
  const firefox = spawn('firefox', [
    '--headless', '--no-remote', '--profile', profile,
    '--remote-debugging-port', String(BIDI_PORT), 'about:blank',
  ], { stdio: 'ignore' });
  let socket = null;
  try {
    // The static server can take a few seconds to bind (reverse DNS);
    // wait for the harness page before navigating anywhere.
    const deadline = Date.now() + 60000;
    let ready = false;
    while (Date.now() < deadline && !ready) {
      try {
        const response = await fetch(`http://127.0.0.1:${HTTP_PORT}/seam-harness.html`);
        ready = response.status === 200;
      } catch {
        await sleep(500);
      }
    }
    if (!ready) throw new Error(`static server on port ${HTTP_PORT} never came up`);
    socket = await connectBidi(`ws://127.0.0.1:${BIDI_PORT}/session`);
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !pending.has(message.id)) return;
      const entry = pending.get(message.id);
      pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) {
        entry.reject(new Error(`${entry.method}: ${message.message || JSON.stringify(message.error)}`));
      }
      else entry.resolve(message.result || {});
    });
    await bidiCall(socket, 'session.new', { capabilities: { alwaysMatch: {} } });
    const created = await bidiCall(socket, 'browsingContext.create', { type: 'window' });
    const context = created.context;
    await bidiCall(socket, 'browsingContext.navigate', {
      context, url: `http://127.0.0.1:${HTTP_PORT}/seam-harness.html`, wait: 'complete',
    });
    await waitReady(socket, context);

    let failures = 0;
    let worst = 0;
    const batchSize = 12;
    for (let start = 0; start < cases.length; start += batchSize) {
      const batch = cases.slice(start, start + batchSize);
      const out = await bidiCall(socket, 'script.evaluate', {
        expression: `window.__seamCheck(${JSON.stringify(batch)})`,
        target: { type: 'context', context },
        awaitPromise: true,
        returnByValue: true,
      });
      if (!out.result || out.result.type !== 'string') {
        throw new Error(`seam evaluation failed: ${JSON.stringify(out.result || out).slice(0, 600)}`);
      }
      const results = JSON.parse(out.result.value || '[]');
      for (const r of results) {
        const bad = r.tileWorstRun >= RUN_LIMIT || r.tileWorstScore >= 0.2;
        if (bad) failures += 1;
        worst = Math.max(worst, r.tileWorstRun);
        process.stdout.write(
          `${r.track} frac=${r.frac} ${r.w}x${r.h}: `
          + `tile-boundary run ${r.tileWorstRun}px score ${(r.tileWorstScore || 0).toFixed(2)} at ${JSON.stringify(r.tileAt)}; `
          + `generic straight runs H=${r.maxH} V=${r.maxV}${bad ? '  <-- SEAM' : ''}\n`,
        );
      }
    }
    process.stdout.write(`worst run ${worst}px, ${failures} seam case(s) over ${cases.length} renders\n`);
    return failures > 0 ? 1 : 0;
  } finally {
    if (socket) socket.close();
    firefox.kill('SIGTERM');
    server.kill('SIGTERM');
    rmSync(profile, { recursive: true, force: true });
    rmSync(harnessHtml, { force: true });
    rmSync(harnessJs, { force: true });
  }
}

main().then((code) => { process.exitCode = code; }).catch((error) => {
  process.stderr.write(`seam check failed to run: ${error.message}\n`);
  process.exitCode = 2;
});
