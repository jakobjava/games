import { createRenderer } from '../gfx/renderer.js';
import { loadFonts } from '../gfx/text.js';
import { palette } from '../gfx/palette.js';
import { createLoop } from '../engine/loop.js';
import { clamp } from '../engine/math.js';
import { sfx } from '../audio/sfx.js';
import { drawThumbCropped, getThumbCanvas } from '../lobby/thumbs.js';
import { VOTE_SECONDS, allHumansVoted } from '../match/transitions.js';
const CARD_WIDTH = 520;
const CARD_HEIGHT = 560;
const CARD_GAP = 40;
const CARD_Y = 292;

let activeSession = null;

/**
 * Word-wrap text to a pixel width using the renderer's measure helper.
 * @param {object} r - The renderer.
 * @param {string} text - The text to wrap.
 * @param {number} maxWidth - Maximum line width in logical pixels.
 * @param {number} size - Font size used for measuring.
 * @returns {Array<string>} Lines, at most three.
 */
function wrapLines(r, text, maxWidth, size) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && r.text.measure(candidate, { size }) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
    if (lines.length === 3) break;
  }
  if (lines.length < 3 && current) lines.push(current);
  return lines.slice(0, 3);
}

/**
 * Badge labels for a game-card entry.
 * @param {object} entry - Game metadata.
 * @returns {Array<string>} Badge texts.
 */
function badgeLabels(entry) {
  const labels = [];
  for (const mode of entry.modes || []) {
    labels.push(mode === 'teams' ? 'Teams' : 'Free for all');
  }
  if (entry.kind) labels.push(entry.kind === 'skill' ? 'Skill' : 'Simple');
  if (entry.dimension) labels.push(entry.dimension === '3d' ? '3D' : '2D');
  return labels;
}

/**
 * Card rectangles for the offered games, left to right.
 * @param {number} count - Number of cards.
 * @param {number} width - Logical canvas width.
 * @returns {Array<{x: number, y: number, width: number, height: number}>} Rects.
 */
function cardRects(count, width) {
  const total = count * CARD_WIDTH + Math.max(0, count - 1) * CARD_GAP;
  const startX = (width - total) / 2;
  return Array.from({ length: count }, (unused, index) => ({
    x: startX + index * (CARD_WIDTH + CARD_GAP), y: CARD_Y, width: CARD_WIDTH, height: CARD_HEIGHT,
  }));
}

/**
 * Index of the card under a logical point, or -1.
 * @param {number} x - Logical x.
 * @param {number} y - Logical y.
 * @param {Array<object>} rects - Card rectangles.
 * @returns {number} Card index, or -1.
 */
function cardAt(x, y, rects) {
  return rects.findIndex((rect) => x >= rect.x && x <= rect.x + rect.width
    && y >= rect.y && y <= rect.y + rect.height);
}

/**
 * Destroy a session's loop, renderer and listeners. Safe to repeat.
 * @param {object} session - The vote session.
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
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', session.onKey);
  }
  if (session.canvas) {
    if (typeof session.canvas.removeEventListener === 'function') {
      session.canvas.removeEventListener('mousedown', session.onClick);
      session.canvas.removeEventListener('mousemove', session.onMove);
    }
  }
  session.renderer.destroy();
}

/**
 * Finish voting once and report the ballots to the flow.
 * @param {object} session - The vote session.
 * @returns {void}
 */
function finishSession(session) {
  if (session.destroyed || session.done) return;
  session.done = true;
  const onDone = session.onDone;
  const votes = { ...session.votes };
  teardownSession(session);
  if (typeof onDone === 'function') onDone(votes);
}

/**
 * Record the local player's vote, then finish at once in solo play.
 * @param {object} session - The vote session.
 * @param {number} index - Card index.
 * @returns {void}
 */
function castVote(session, index) {
  if (session.destroyed || session.done) return;
  const entry = session.options[index];
  if (!entry) return;
  if (session.myId) session.votes[session.myId] = entry.id;
  session.myVote = entry.id;
  try { session.sfx.play('click'); } catch { /* sound is optional feedback */ }
  if (typeof session.onVote === 'function') {
    try { session.onVote(entry.id, { ...session.votes }); } catch { /* listener is optional */ }
  }
  // End early once every human has voted; well before the countdown.
  if (session.solo || allHumansVoted(session.participants, session.votes)) finishSession(session);
}

/**
 * Draw one game card: the game's thumbnail on top, then title, tagline,
 * badges and voter avatar chips.
 * @param {object} r - The renderer.
 * @param {object} session - The vote session.
 * @param {object} entry - Game metadata.
 * @param {object} rect - The card rectangle.
 * @param {number} index - Card index.
 * @returns {void}
 */
function drawCard(r, session, entry, rect, index) {
  const selected = session.myVote === entry.id;
  const hovered = session.hoverIndex === index;
  const lift = selected || hovered ? -6 : 0;
  const top = rect.y + lift;
  const centreX = rect.x + rect.width / 2;
  r.shape.roundRect(rect.x, top, rect.width, rect.height, 16, {
    fill: selected || hovered ? palette.surface2 : palette.surface,
    outline: null, width: 0,
  });
  if (selected) {
    r.shape.roundRect(rect.x, top, rect.width, rect.height, 16, {
      fill: null, outline: palette.accent, width: 6,
    });
  }
  const thumbX = rect.x + 24;
  const thumbY = top + 20;
  const thumbWidth = rect.width - 48;
  const thumbHeight = 200;
  const thumbCanvas = session.thumbCanvases ? session.thumbCanvases.get(entry.id) : null;
  if (thumbCanvas && session.thumbsReady && session.thumbsReady.has(entry.id)) {
    drawThumbCropped(r, thumbCanvas, thumbX, thumbY, thumbWidth, thumbHeight);
  } else {
    r.shape.roundRect(thumbX, thumbY, thumbWidth, thumbHeight, 12, {
      fill: palette.surface2, outline: palette.ink, width: 3,
    });
    const initial = String(entry.title || entry.id || '?').charAt(0).toUpperCase();
    r.text(initial, centreX, thumbY + thumbHeight / 2, {
      font: 'display', size: 84, weight: 700, align: 'center', baseline: 'middle',
      color: palette.textMuted,
    });
  }
  r.shape.circle(rect.x + 46, top + 46, 18, {
    fill: palette.ink, outline: palette.accent, width: 3,
  });
  r.text(`${index + 1}`, rect.x + 46, top + 47, {
    size: 22, weight: 800, align: 'center', baseline: 'middle', color: palette.accent,
  });
  r.text(entry.title || entry.id, centreX, top + 240, {
    font: 'display', size: 44, weight: 700, align: 'center', baseline: 'top',
    color: palette.text, maxWidth: rect.width - 64,
  });
  const lines = wrapLines(r, entry.tagline || '', rect.width - 80, 27);
  lines.forEach((line, lineIndex) => {
    r.text(line, centreX, top + 302 + lineIndex * 36, {
      size: 27, align: 'center', baseline: 'top', color: palette.textMuted,
      maxWidth: rect.width - 80,
    });
  });
  let badgeX = centreX;
  const badges = badgeLabels(entry);
  const badgeWidths = badges.map((label) => r.text.measure(label, { size: 22, weight: 800 }) + 36);
  const totalBadgeWidth = badgeWidths.reduce((sum, width) => sum + width, 0) + 12 * Math.max(0, badges.length - 1);
  badgeX -= totalBadgeWidth / 2;
  badges.forEach((label, badgeIndex) => {
    const width = badgeWidths[badgeIndex];
    r.shape.roundRect(badgeX, top + 392, width, 40, 20, {
      fill: palette.surface2, outline: null, width: 0,
    });
    r.text(label, badgeX + width / 2, top + 412, {
      size: 22, weight: 800, align: 'center', baseline: 'middle', color: palette.accent,
    });
    badgeX += width + 12;
  });
  const voters = session.participants.filter((p) => !p.isBot && session.votes[p.id] === entry.id);
  const chipsY = top + rect.height - 86;
  if (voters.length > 0) {
    const startX = centreX - ((voters.length - 1) * 62) / 2;
    voters.forEach((player, voterIndex) => {
      const x = startX + voterIndex * 62;
      r.shadow(x, chipsY + 42, 26);
      r.avatar(x, chipsY + 40, {
        player, mode: 'ffa', expression: 'normal', scale: 0.5, time: session.elapsed,
      });
    });
  } else {
    r.text('No votes yet', centreX, chipsY + 28, {
      size: 24, align: 'center', baseline: 'middle', color: palette.textMuted,
    });
  }
}

/**
 * Draw the whole vote screen.
 * @param {object} r - The renderer.
 * @param {object} session - The vote session.
 * @returns {void}
 */
function drawVote(r, session) {
  const centreX = r.width / 2;
  const title = session.round && session.rounds
    ? `Vote for round ${session.round} of ${session.rounds}`
    : 'Vote for the next game';
  r.text(title, centreX, 86, {
    font: 'display', size: 68, weight: 700, align: 'center', baseline: 'top', color: palette.text,
    maxWidth: 1500,
  });
  r.text('Pick the next game', centreX, 178, {
    size: 32, align: 'center', baseline: 'top', color: palette.textMuted,
  });
  if (session.multiplier > 1) {
    const label = `${session.multiplier}x points this round`;
    const pillWidth = r.text.measure(label, { size: 26, weight: 800 }) + 56;
    r.shape.roundRect(centreX - pillWidth / 2, 222, pillWidth, 42, 21, {
      fill: palette.accent, outline: null, width: 0,
    });
    r.text(label, centreX, 243, {
      size: 26, weight: 800, align: 'center', baseline: 'middle', color: palette.ink,
    });
  }
  const barWidth = 900;
  const remaining = clamp(1 - session.elapsed / session.duration, 0, 1);
  const barY = 236;
  r.shape.roundRect(centreX - barWidth / 2, barY, barWidth, 18, 9, {
    fill: palette.surface, outline: null, width: 0,
  });
  if (remaining > 0) {
    r.shape.roundRect(centreX - barWidth / 2, barY, Math.max(18, barWidth * remaining), 18, 9, {
      fill: remaining < 0.3 ? palette.danger : palette.accent, outline: null, width: 0,
    });
  }
  session.rects.forEach((rect, index) => drawCard(r, session, session.options[index], rect, index));
  const footer = session.myVote
    ? 'Vote counted. Waiting for everyone else.'
    : 'Click a card or press 1 to 3 to vote';
  r.text(footer, centreX, CARD_Y + CARD_HEIGHT + 28, {
    size: 27, align: 'center', baseline: 'top', color: palette.textMuted,
  });
}

export default {
  /**
   * Show the pre-round vote: three cards, a countdown, avatar chips.
   * @param {object} params - Options, participants, myId, round data, onDone.
   * @param {{canvas: HTMLElement, goto: Function}} app - The app context.
   * @returns {void}
   */
  enter(params = {}, app) {
    if (activeSession) teardownSession(activeSession);
    const participants = params.participants || params.players || [];
    const humans = participants.filter((player) => player && !player.isBot);
    const options = (params.options || params.games || [])
      .map((entry) => (typeof entry === 'string' ? { id: entry } : entry))
      .filter((entry) => entry && entry.id);
    const duration = params.durationSeconds !== undefined
      ? params.durationSeconds : VOTE_SECONDS;
    const renderer = createRenderer(app.canvas);
    const session = {
      options, participants, rects: cardRects(options.length, renderer.width),
      myId: params.myId || null,
      votes: { ...(params.votes || {}) },
      myVote: params.myId ? params.votes?.[params.myId] || null : null,
      solo: params.solo !== undefined ? Boolean(params.solo) : humans.length <= 1,
      round: params.round, rounds: params.rounds,
      multiplier: params.multiplier || 1,
      duration: Number.isFinite(duration) && duration > 0 ? duration : VOTE_SECONDS,
      elapsed: 0, hoverIndex: -1,
      thumbCanvases: new Map(), thumbsReady: new Set(),
      onDone: params.onDone, onVote: params.onVote, canvas: app.canvas,
      sharedOff: null, hostOff: null,
      renderer, loop: null, done: false, destroyed: false, started: false,
      sfx: params.sfx && typeof params.sfx.play === 'function' ? params.sfx : sfx,
      onKey: null, onClick: null, onMove: null,
    };
    // A dev hold (infinite duration) must not be clamped back to 8 s.
    if (duration === Infinity) session.duration = Infinity;
    activeSession = session;
    // Load each option's cached thumbnail in the background; cards show
    // a placeholder letter until the illustration is drawn.
    for (const entry of options) {
      try {
        const record = getThumbCanvas(entry);
        if (record) {
          session.thumbCanvases.set(entry.id, record.canvas);
          record.promise.then(() => {
            if (!session.destroyed) session.thumbsReady.add(entry.id);
          }).catch(() => { /* the fallback thumbnail is already drawn */ });
        }
      } catch { /* thumbnails are optional decoration */ }
    }

    session.onMove = (event) => {
      if (session.destroyed || !event) return;
      const point = renderer.toLogical(event.clientX, event.clientY);
      session.hoverIndex = cardAt(point.x, point.y, session.rects);
    };
    session.onClick = (event) => {
      if (session.destroyed || session.done || !event) return;
      const point = renderer.toLogical(event.clientX, event.clientY);
      const index = cardAt(point.x, point.y, session.rects);
      if (index >= 0) castVote(session, index);
    };
    session.onKey = (event) => {
      if (session.destroyed || session.done || !event || event.repeat) return;
      const match = /^Digit([1-9])$/.exec(event.code || '');
      if (match) castVote(session, Number(match[1]) - 1);
    };
    if (typeof window !== 'undefined') window.addEventListener('keydown', session.onKey);
    if (app.canvas && typeof app.canvas.addEventListener === 'function') {
      app.canvas.addEventListener('mousedown', session.onClick);
      app.canvas.addEventListener('mousemove', session.onMove);
    }
    // Online: the host ends the vote early once every ballot is in, so
    // finish as soon as the shared scene moves on from voting.
    if (params.sharedState && typeof params.sharedState.onChange === 'function') {
      const off = params.sharedState.onChange(() => {
        const state = typeof params.sharedState.get === 'function'
          ? params.sharedState.get() : null;
        if (state && state.scene !== 'vote') finishSession(session);
      });
      if (typeof off === 'function') session.sharedOff = off;
    }
    // Online: if the host goes away mid-vote, leave instead of waiting
    // forever for a shared scene that will never change again.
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
      const dt = frameSeconds || 0;
      session.elapsed += dt;
      renderer.update(dt);
      if (Number.isFinite(session.duration) && session.elapsed >= session.duration) {
        finishSession(session);
        return;
      }
      renderer.begin();
      drawVote(renderer, session);
      renderer.drawEffects();
      renderer.end();
    };
    session.loop = createLoop({ step() {}, render: renderFrame });

    const start = () => {
      if (session.destroyed || session.done || session.started) return;
      session.started = true;
      for (let frame = 0; frame < 15; frame += 1) renderFrame(0, 1 / 60);
      if (!session.destroyed && !session.done) session.loop.start();
    };
    loadFonts().then(start).catch(start);
  },

  /**
   * Tear down the active vote session, if any.
   * @returns {void}
   */
  exit() {
    if (activeSession) teardownSession(activeSession);
  },
};
