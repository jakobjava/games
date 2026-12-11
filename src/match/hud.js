import { palette, colorFor, SLOT_SYMBOLS } from '../gfx/palette.js';
import { drawSymbol } from '../gfx/avatar.js';
import { clamp } from '../engine/math.js';

const FEED_MAX_LINES = 4;
const FEED_LIFE_SECONDS = 4;
const FEED_FADE_START_SECONDS = 3;

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: (r && r.width) || 1920, h: (r && r.height) || 1080 };
}

/**
 * Format a time-left value for the HUD timer: m:ss at a minute or more,
 * plain seconds below that.
 * @param {number} seconds - Seconds left.
 * @returns {string} The timer text.
 */
export function formatTimeLeft(seconds) {
  const total = Number.isFinite(seconds) ? Math.ceil(Math.max(0, seconds)) : 0;
  if (total >= 60) {
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${minutes}:${String(rest).padStart(2, '0')}`;
  }
  return `${total}`;
}

/**
 * Format a score value without trailing zeros.
 * @param {*} value - The raw score value.
 * @returns {string} The score text.
 */
function formatScore(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '0';
  }
  return `${Math.round(value * 10) / 10}`;
}

/**
 * Read one player's score from a view: view.scores first, then a score
 * field on the player's view entity.
 * @param {object} view - The snapshot.
 * @param {string} playerId - The player id.
 * @returns {number} The score, or 0 when unknown.
 */
function scoreFor(view, playerId) {
  if (view && view.scores && typeof view.scores === 'object'
    && typeof view.scores[playerId] === 'number' && Number.isFinite(view.scores[playerId])) {
    return view.scores[playerId];
  }
  const entities = view && Array.isArray(view.players) ? view.players : [];
  const entity = entities.find((entry) => entry && entry.id === playerId);
  if (entity && typeof entity.score === 'number' && Number.isFinite(entity.score)) {
    return entity.score;
  }
  return 0;
}

/**
 * Draw the centered Tab scoreboard panel.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @param {Array<object>} players - The participants.
 * @param {string} mode - 'ffa' or 'teams'.
 * @param {string} myId - The local player id.
 * @returns {void}
 */
function drawScoreboard(r, view, players, mode, myId) {
  if (!Array.isArray(players) || players.length === 0) {
    return;
  }
  const entries = players.map((player, index) => ({
    player,
    index,
    score: scoreFor(view, player.id),
  }));
  entries.sort((a, b) => (b.score - a.score) || (a.index - b.index));

  const rect = visibleRect(r);
  const panelWidth = 740;
  const panelX = rect.x + rect.w / 2 - panelWidth / 2;
  const headerHeight = 58;
  const rowHeight = 54;
  const paddingY = 28;
  const panelHeight = paddingY * 2 + headerHeight + entries.length * rowHeight;
  const panelY = Math.max(rect.y + 24, rect.y + rect.h / 2 - panelHeight / 2);
  const padX = 32;

  r.shape.roundRect(panelX, panelY, panelWidth, panelHeight, 16, {
    fill: palette.surface2,
    outline: null,
    width: 0,
  });
  r.text('Scoreboard', panelX + padX, panelY + paddingY, {
    font: 'display',
    size: 40,
    weight: 700,
    baseline: 'top',
    color: palette.text,
  });

  entries.forEach((entry, rowIndex) => {
    const rowY = panelY + paddingY + headerHeight + rowIndex * rowHeight;
    const centreY = rowY + rowHeight / 2;
    const player = entry.player;
    const isMe = player.id === myId;

    r.text(`${rowIndex + 1}`, panelX + padX, centreY, {
      size: 28,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: palette.textMuted,
    });

    const slot = typeof player.slot === 'number' ? player.slot : 0;
    const symbol = SLOT_SYMBOLS[slot] ?? 'circle';
    drawSymbol(r.ctx, symbol, panelX + padX + 64, centreY, 26, colorFor(player, mode));

    r.text(player.name ?? player.id, panelX + padX + 96, centreY, {
      size: 28,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: isMe ? palette.accent : palette.text,
      maxWidth: panelWidth - padX * 2 - 96 - 120,
    });
    r.text(formatScore(entry.score), panelX + panelWidth - padX, centreY, {
      size: 28,
      weight: 800,
      align: 'right',
      baseline: 'middle',
      color: palette.text,
    });
  });
}

/**
 * Create the in-match HUD state: the event feed lines plus drawing of the
 * timer, feed and Tab scoreboard. Feed lines age with update(dt) and fade
 * out over their last second.
 * @param {object} [options={}] - Optional ownTimer flag or game metadata
 *   with ownTimer set (games that draw their own timer).
 * @returns {{push: Function, addFeed: Function, update: Function, draw: Function, clear: Function}} The HUD.
 */
export function createHud(options = {}) {
  const hudOptions = options && typeof options === 'object' ? options : {};
  const defaultOwnTimer = hudOptions.ownTimer === true
    || Boolean(hudOptions.game && hudOptions.game.ownTimer === true);
  const lines = [];

  /**
   * Add a line to the event feed, dropping the oldest past four lines.
   * @param {string} text - The feed text.
   * @returns {void}
   */
  function addFeed(text) {
    if (typeof text !== 'string' || text === '') {
      return;
    }
    lines.push({ text, age: 0 });
    while (lines.length > FEED_MAX_LINES) {
      lines.shift();
    }
  }

  /**
   * Age every feed line by dt seconds and drop expired ones.
   * @param {number} dt - Elapsed seconds since the last frame.
   * @returns {void}
   */
  function update(dt) {
    if (typeof dt !== 'number' || !(dt > 0)) {
      return;
    }
    for (const line of lines) {
      line.age += dt;
    }
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      if (lines[index].age >= FEED_LIFE_SECONDS) {
        lines.splice(index, 1);
      }
    }
  }

  /**
   * Draw the timer (top center), the event feed (top right) and, when
   * opts.showScoreboard is set, the Tab scoreboard.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The snapshot with timeLeft and scores.
   * @param {object} [opts] - Players or participants, mode, myId,
   *   showScoreboard and ownTimer (or game metadata with ownTimer set).
   * @returns {void}
   */
  function draw(r, view, opts = {}) {
    if (!r) {
      return;
    }
    const players = opts.players || opts.participants || (opts.ctx && opts.ctx.players) || [];
    const mode = opts.mode || 'ffa';
    const myId = opts.myId ?? (opts.ctx && opts.ctx.myId) ?? null;
    const ownTimer = defaultOwnTimer || opts.ownTimer === true
      || Boolean(opts.game && opts.game.ownTimer === true)
      || Boolean(opts.ctx && opts.ctx.ownTimer === true);

    const rect = visibleRect(r);

    if (!ownTimer && view && typeof view.timeLeft === 'number' && Number.isFinite(view.timeLeft)) {
      r.text(formatTimeLeft(view.timeLeft), rect.x + rect.w / 2, rect.y + 26, {
        font: 'display',
        size: 56,
        weight: 700,
        align: 'center',
        baseline: 'top',
        color: palette.text,
        outline: { color: palette.ink },
      });
    }

    lines.forEach((line, index) => {
      const fade = clamp(
        1 - Math.max(0, line.age - FEED_FADE_START_SECONDS),
        0,
        1,
      );
      if (fade <= 0) {
        return;
      }
      r.text(line.text, rect.x + rect.w - 28, rect.y + 34 + index * 38, {
        size: 24,
        weight: 700,
        align: 'right',
        baseline: 'top',
        color: palette.text,
        alpha: fade,
        outline: { color: palette.ink },
        maxWidth: 640,
      });
    });

    if (opts.showScoreboard || opts.scoreboard) {
      drawScoreboard(r, view, players, mode, myId);
    }
  }

  /**
   * Remove every feed line.
   * @returns {void}
   */
  function clear() {
    lines.length = 0;
  }

  return {
    push: addFeed,
    addFeed,
    update,
    draw,
    clear,
    get lines() {
      return lines.slice();
    },
    get count() {
      return lines.length;
    },
  };
}
