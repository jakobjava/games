import { createRenderer } from '../gfx/renderer.js';
import { loadFonts } from '../gfx/text.js';
import { palette } from '../gfx/palette.js';
import { createLoop } from '../engine/loop.js';
import { createRng } from '../engine/rng.js';
import { sfx } from '../audio/sfx.js';
import { buildStandings } from '../olympiad/run.js';
import { finalStandings } from '../olympiad/olympiad.js';
import { drawFinal, drawShowdown, drawStandings } from './standings-draw.js';
import {
  SHOWDOWN_SECONDS, STANDINGS_SECONDS, scoreScreenCanSkip,
} from '../match/transitions.js';
const CONFETTI_COLORS = [
  palette.accent, palette.p0, palette.p1, palette.p2, palette.p3,
  palette.p4, palette.p5, palette.p6, palette.p7, palette.success, palette.water,
];

let activeSession = null;

/**
 * Destroy a session's loop, renderer and listeners. Safe to repeat.
 * @param {object} session - The scene session.
 * @returns {void}
 */
function teardownSession(session) {
  if (!session || session.destroyed) return;
  session.destroyed = true;
  if (activeSession === session) activeSession = null;
  if (session.loop) session.loop.stop();
  if (session.sharedOff) {
    session.sharedOff();
    session.sharedOff = null;
  }
  if (session.hostOff) {
    session.hostOff();
    session.hostOff = null;
  }
  if (session.continueOff) {
    session.continueOff();
    session.continueOff = null;
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', session.onKey);
  }
  if (session.canvas && typeof session.canvas.removeEventListener === 'function') {
    session.canvas.removeEventListener('mousedown', session.onClick);
  }
  session.renderer.destroy();
}

/**
 * Finish the scene once and hand control back to the flow.
 * @param {object} session - The scene session.
 * @returns {void}
 */
function finishSession(session) {
  if (session.destroyed || session.done) return;
  session.done = true;
  const onDone = session.onDone;
  teardownSession(session);
  if (typeof onDone === 'function') onDone();
}

/**
 * Space or click pressed to continue. Offline and on the host it ends
 * the card at once; an online client only tells the host it is ready
 * and keeps showing the card until the host moves everyone on.
 * @param {object} session - The scene session.
 * @returns {void}
 */
function handleContinue(session) {
  if (session.destroyed || session.done) return;
  if (!session.onlineClient || session.isHost) {
    // Score screens (standings and podium) stay readable for a minimum
    // viewing time before the host/local skip works; the short
    // showdown card is exempt.
    if (session.kind !== 'showdown' && !scoreScreenCanSkip(session.elapsed)) return;
    finishSession(session);
    return;
  }
  if (session.continueReady) return;
  session.continueReady = true;
  const room = session.room;
  const message = { stepId: session.stepId, playerId: session.myId };
  if (room && typeof room.sendToHost === 'function') {
    room.sendToHost('standingsContinue', message);
  } else if (room && typeof room.send === 'function' && room.hostId) {
    room.send('standingsContinue', message, room.hostId);
  }
}

/**
 * Advance scene timers, burst confetti on the podium, and time out.
 * @param {object} session - The scene session.
 * @param {number} dt - Frame time in seconds.
 * @returns {void}
 */
function advanceSession(session, dt) {
  if (session.destroyed || session.done) return;
  session.elapsed += dt;
  if (session.kind === 'final' && session.elapsed - session.lastConfetti >= 0.55) {
    session.lastConfetti = session.elapsed;
    const burst = session.renderer.particles;
    burst.burst(session.rng.range(220, 1700), 150, {
      count: 26, colors: CONFETTI_COLORS, shape: session.rng.pick(['square', 'star', 'circle']),
      speed: [70, 230], direction: Math.PI / 2, spread: 1.5, size: [5, 11],
      life: [1.1, 2.1], gravity: 260, drag: 0.6, spin: 6,
    });
  }
  // Host: end the merged score screen early once every human pressed
  // continue and the minimum viewing time has passed.
  if (session.isHost && session.kind !== 'showdown' && session.continueIds
    && session.continueIds.size > 0 && scoreScreenCanSkip(session.elapsed)) {
    const humans = session.participants
      .filter((player) => player && !player.isBot && player.id)
      .map((player) => String(player.id));
    if (humans.length > 0 && humans.every((id) => session.continueIds.has(id))) {
      finishSession(session);
      return;
    }
  }
  // An online client's own timer must not end the card locally: the
  // host moves everyone on together (the shared-state listener above
  // finishes this scene then), so the client just keeps showing it.
  if (!session.onlineClient
    && Number.isFinite(session.duration) && session.elapsed >= session.duration) {
    finishSession(session);
  }
}

/**
 * Resolve the showdown names and avatars from plain params.
 * @param {object} session - The scene session.
 * @returns {void}
 */
function resolveShowdown(session) {
  const byId = (id) => session.participants.find((p) => String(p.id) === String(id)) || null;
  const teamById = (id) => session.teams.find((t) => String(t.id) === String(id)) || null;
  const firstMember = (id) => {
    const team = teamById(id);
    const member = team?.members?.[0];
    return member ? byId(member) : null;
  };
  const showdown = session.state?.showdown || {};
  session.aName = session.aName || showdown.a || '';
  session.bName = session.bName || showdown.b || '';
  if (session.mode === 'teams') {
    session.aName = session.aName === showdown.a
      ? teamById(showdown.a)?.name || session.aName : session.aName;
    session.bName = session.bName === showdown.b
      ? teamById(showdown.b)?.name || session.bName : session.bName;
    session.aPlayer = byId(showdown.a) || firstMember(showdown.a);
    session.bPlayer = byId(showdown.b) || firstMember(showdown.b);
  } else {
    session.aPlayer = byId(showdown.a);
    session.bPlayer = byId(showdown.b);
    session.aName = session.aPlayer?.name || session.aName;
    session.bName = session.bPlayer?.name || session.bName;
  }
  const wins = showdown.wins || {};
  session.winsA = Number(session.winsA ?? wins[showdown.a]) || 0;
  session.winsB = Number(session.winsB ?? wins[showdown.b]) || 0;
}

export default {
  /**
   * Show standings, the showdown card, or the final podium.
   * @param {object} params - Plain step data plus onDone and timings.
   * @param {{canvas: HTMLElement, goto: Function}} app - The app context.
   * @returns {void}
   */
  enter(params = {}, app) {
    if (activeSession) teardownSession(activeSession);
    const kindValue = params.kind || params.phase || 'standings';
    const kind = kindValue === 'podium' ? 'final' : kindValue;
    const state = params.state || {};
    const participants = params.participants || params.players || [];
    const teams = params.teams || [];
    const suppliedRows = Array.isArray(params.rows) && params.rows.length > 0 ? params.rows : null;
    const rows = suppliedRows || buildStandings(state, participants, teams);
    const order = params.finalOrder || params.standings
      || (kind === 'final' && state && Object.keys(state).length > 0 ? finalStandings(state) : null);
    const byId = new Map(rows.map((row) => [String(row.id), row]));
    const orderedRows = order
      ? [...order.map((id) => byId.get(String(id))).filter(Boolean),
        ...rows.filter((row) => !order.map(String).includes(String(row.id)))]
      : rows;
    const duration = params.durationSeconds !== undefined
      ? params.durationSeconds
      : kind === 'standings' ? STANDINGS_SECONDS
        : kind === 'showdown' ? SHOWDOWN_SECONDS : Infinity;
    const session = {
      kind, state, participants, teams, rows, orderedRows,
      mode: params.mode || (state.type === 'teams' ? 'teams' : 'ffa'),
      round: params.round, rounds: params.rounds, title: params.title,
      nextMultiplier: params.nextMultiplier ?? params.multiplierNext ?? 1,
      nextLabel: params.nextLabel || '',
      highlights: params.highlights
        || (Array.isArray(state.history) ? state.history[state.history.length - 1]?.highlights || [] : []),
      aName: params.aName, bName: params.bName,
      aPlayer: params.aPlayer || null, bPlayer: params.bPlayer || null,
      winsA: params.winsA, winsB: params.winsB,
      gameTitle: params.gameTitle || params.game?.title || '',
      duration, elapsed: 0, lastConfetti: -1,
      onDone: params.onDone, canvas: app.canvas, sharedOff: null, hostOff: null,
      continueOff: null, continueReady: false, continueIds: new Set(),
      stepId: params.stepId, myId: params.myId || null,
      room: params.room || null,
      isHost: params.isHost !== undefined ? Boolean(params.isHost) : !params.sharedState,
      onlineClient: Boolean(params.sharedState),
      renderer: createRenderer(app.canvas),
      loop: null, done: false, destroyed: false,
      rng: createRng(params.seed ?? 99),
      onKey: null, onClick: null, started: false,
    };
    if (kind === 'showdown') resolveShowdown(session);
    activeSession = session;

    // Space or click continues on every standings screen, once the
    // entry animation has had a beat so a held key cannot skip it.
    // Held-key repeats are ignored, so holding Space down through the
    // previous screen (a jump, say) can never skip this one either.
    const canContinue = () => session.elapsed >= 0.7;
    session.onKey = (event) => {
      if (!event || event.code !== 'Space' || event.repeat || !canContinue()) return;
      handleContinue(session);
    };
    if (typeof window !== 'undefined') window.addEventListener('keydown', session.onKey);
    session.onClick = () => {
      if (canContinue()) handleContinue(session);
    };
    if (app.canvas && typeof app.canvas.addEventListener === 'function') {
      app.canvas.addEventListener('mousedown', session.onClick);
    }
    // Online: finish as soon as the host moves the shared scene on, so
    // clients stay in step even when their own timer runs longer.
    if (params.sharedState && typeof params.sharedState.onChange === 'function') {
      const off = params.sharedState.onChange(() => {
        const state = typeof params.sharedState.get === 'function'
          ? params.sharedState.get() : null;
        if (state && state.scene !== 'standings') finishSession(session);
      });
      if (typeof off === 'function') session.sharedOff = off;
    }
    // Online host: end the card early once every human has pressed
    // continue (the host pressing alone always ends it, above).
    if (session.isHost && session.room && typeof session.room.on === 'function') {
      const off = session.room.on('standingsContinue', (data, from) => {
        if (session.destroyed || session.done) return;
        if (data && data.stepId !== undefined && session.stepId !== undefined
          && data.stepId !== session.stepId) return;
        const id = String((data && data.playerId) || (from && from.id) || '');
        if (!id) return;
        const humans = session.participants
          .filter((player) => player && !player.isBot && player.id)
          .map((player) => String(player.id));
        if (!humans.includes(id)) return;
        session.continueIds.add(id);
        if (humans.length > 0 && humans.every((human) => session.continueIds.has(human))
          && (session.kind === 'showdown' || scoreScreenCanSkip(session.elapsed))) {
          finishSession(session);
        }
      });
      if (typeof off === 'function') session.continueOff = off;
    }
    // Online: if the host goes away here (the podium timer never ends
    // on its own), leave instead of waiting for a scene change.
    if (typeof params.onHostLeft === 'function' && params.room
      && typeof params.room.onPlayersChange === 'function') {
      const hostAtEnter = params.room.hostId || null;
      const off = params.room.onPlayersChange(() => {
        const current = params.room.hostId || null;
        if (hostAtEnter && current && current !== hostAtEnter) params.onHostLeft();
      });
      if (typeof off === 'function') session.hostOff = off;
    }

    const renderFrame = (alpha, frameSeconds) => {
      if (session.destroyed || session.done) return;
      session.renderer.update(frameSeconds || 0);
      advanceSession(session, frameSeconds || 0);
      if (session.destroyed || session.done) return;
      const renderer = session.renderer;
      renderer.begin();
      if (kind === 'final') drawFinal(renderer, session);
      else if (kind === 'showdown') drawShowdown(renderer, session);
      else drawStandings(renderer, session);
      renderer.drawEffects();
      renderer.end();
    };
    session.loop = createLoop({ step() {}, render: renderFrame });

    const start = () => {
      if (session.destroyed || session.done || session.started) return;
      session.started = true;
      if (kind === 'final') {
        const sounds = params.sfx && typeof params.sfx.play === 'function' ? params.sfx : sfx;
        try { sounds.play('win'); } catch { /* sound is optional feedback */ }
      }
      for (let frame = 0; frame < 15; frame += 1) renderFrame(0, 1 / 60);
      if (!session.destroyed && !session.done) session.loop.start();
    };
    loadFonts().then(start).catch(start);
  },

  /**
   * Tear down the active standings session, if any.
   * @returns {void}
   */
  exit() {
    if (activeSession) teardownSession(activeSession);
  },
};
