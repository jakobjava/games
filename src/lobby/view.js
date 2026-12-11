import {
  DIFFICULTY_LABELS,
  MODE_LABELS,
  addLabel,
  button,
  element,
  segmented,
  setupRow,
} from './dom.js';
import { playersPanel } from './players.js';
import {
  effectiveFillTo, findGame, minimumPlayers, olympiadFilters, visibleGames,
} from './state.js';
import { VERSION_MISMATCH_MESSAGE } from './version-check.js';

/**
 * Format a players range for a game card.
 * @param {object} game - The registry entry.
 * @returns {string} The range text.
 */
function playersText(game) {
  const min = game.players ? game.players.min : 1;
  const max = game.players ? game.players.max : 8;
  if (min === max) return min === 1 ? '1 player' : `${min} players`;
  return `${min}-${max} players`;
}

/**
 * Format the expected round length for a game card.
 * @param {object} game - The registry entry.
 * @returns {string} The duration text.
 */
function minutesText(game) {
  const minutes = Math.max(1, Math.round((game.roundSeconds || 60) / 60));
  return `About ${minutes} min`;
}

/**
 * Append the dimension and kind badges for a game to a parent element.
 * @param {HTMLElement} parent - The element to extend.
 * @param {object} game - The registry entry.
 * @returns {void}
 */
function appendGameBadges(parent, game) {
  if (!game) return;
  if (game.hidden) {
    parent.appendChild(element('span', 'badge', 'dev'));
  }
  if (game.dimension === '2d' || game.dimension === '3d') {
    parent.appendChild(element('span', 'badge', game.dimension.toUpperCase()));
  }
  if (game.kind === 'simple' || game.kind === 'skill') {
    parent.appendChild(element(
      'span', 'badge', game.kind === 'skill' ? 'Skill' : 'Simple',
    ));
  }
}

/**
 * Build the quick play setup for the right column.
 * @param {HTMLElement} parent - The panel to extend.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {void}
 */
function quickSetup(parent, model, callbacks) {
  const { lobby, games, isHost } = model;
  const listedGames = visibleGames(games, { dev: model.dev });
  const editable = isHost;
  addLabel(parent, 'Game');
  const grid = element('div', 'game-grid');
  for (const game of listedGames) {
    const selected = game.id === lobby.quick.gameId;
    const card = button('', selected ? 'game-card game-card-selected' : 'game-card',
      () => callbacks.onSelectGame(game.id), !editable);
    card.setAttribute('aria-pressed', selected ? 'true' : 'false');
    card.appendChild(element('span', 'game-card-title', game.title));
    if (game.tagline) {
      card.appendChild(element('span', 'game-card-tagline', game.tagline));
    }
    const meta = element('span', 'game-card-meta');
    for (const mode of game.modes || []) {
      meta.appendChild(element('span', 'badge', MODE_LABELS[mode] || mode));
    }
    appendGameBadges(meta, game);
    meta.appendChild(element('span', '', playersText(game)));
    meta.appendChild(element('span', '', minutesText(game)));
    card.appendChild(meta);
    grid.appendChild(card);
  }
  parent.appendChild(grid);
  if (listedGames.length === 0) {
    parent.appendChild(element('p', 'setup-hint', 'No games are available yet.'));
  }

  const game = findGame(listedGames, lobby.quick.gameId);
  if (!game) return;
  const modeOptions = (game.modes || []).map((mode) => ({
    value: mode,
    label: MODE_LABELS[mode] || mode,
  }));
  if (modeOptions.length > 0) {
    setupRow(parent, 'Mode', segmented(
      modeOptions, lobby.quick.mode, (mode) => callbacks.onQuickMode(mode), !editable,
    ));
  }
  if (lobby.quick.mode === 'teams') {
    const min = game.teams ? game.teams.min : 2;
    const max = game.teams ? game.teams.max : 4;
    const options = [];
    for (let count = min; count <= max; count += 1) {
      options.push({ value: count, label: String(count) });
    }
    setupRow(parent, 'Teams', segmented(
      options,
      lobby.quick.teamCount,
      (count) => callbacks.onQuickTeamCount(count),
      !editable,
    ));
  }
  for (const setting of game.settings || []) {
    const options = (setting.options || []).map((option) => ({
      value: option.value,
      label: option.label,
    }));
    if (options.length === 0) continue;
    setupRow(parent, setting.label, segmented(
      options,
      lobby.quick.settings[setting.key],
      (value) => callbacks.onQuickSetting(setting.key, value),
      !editable,
    ));
  }
}

/**
 * Build the Olympiad setup for the right column.
 * @param {HTMLElement} parent - The panel to extend.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {void}
 */
function olympiadSetup(parent, model, callbacks) {
  const { lobby, games, isHost } = model;
  const editable = isHost;
  const olympiad = lobby.olympiad;
  setupRow(parent, 'Type', segmented(
    [
      { value: 'solo', label: 'Solo' },
      { value: 'teams', label: 'Teams' },
    ],
    olympiad.type,
    (type) => callbacks.onOlympiadChange({ type }),
    !editable,
  ));
  if (olympiad.type === 'teams') {
    setupRow(parent, 'Teams', segmented(
      [2, 3, 4].map((count) => ({ value: count, label: String(count) })),
      olympiad.teamCount,
      (count) => callbacks.onOlympiadChange({ teamCount: count }),
      !editable,
    ));
  }
  setupRow(parent, 'Game choice', segmented(
    [
      { value: 'pick', label: 'Pick' },
      { value: 'random', label: 'Random' },
      { value: 'vote', label: 'Vote' },
    ],
    olympiad.gameChoice,
    (gameChoice) => callbacks.onOlympiadChange({ gameChoice }),
    !editable,
  ));
  if (olympiad.gameChoice !== 'pick') {
    setupRow(parent, 'Length', segmented(
      [
        { value: 5, label: 'Short' },
        { value: 8, label: 'Standard' },
        { value: 12, label: 'Long' },
      ],
      olympiad.rounds,
      (rounds) => callbacks.onOlympiadChange({ rounds }),
      !editable,
    ));
    const filters = olympiadFilters(olympiad);
    setupRow(parent, 'Dimension', segmented(
      [
        { value: '2d', label: '2D' },
        { value: '3d', label: '3D' },
        { value: 'both', label: 'Both' },
      ],
      filters.dimension,
      (dimension) => callbacks.onOlympiadChange({
        filters: { dimension, kind: filters.kind },
      }),
      !editable,
    ));
    setupRow(parent, 'Kind', segmented(
      [
        { value: 'simple', label: 'Simple' },
        { value: 'skill', label: 'Skill' },
        { value: 'both', label: 'Both' },
      ],
      filters.kind,
      (kind) => callbacks.onOlympiadChange({
        filters: { dimension: filters.dimension, kind },
      }),
      !editable,
    ));
  }
  setupRow(parent, 'Final showdown', segmented(
    [
      { value: true, label: 'On' },
      { value: false, label: 'Off' },
    ],
    olympiad.showdown,
    (showdown) => callbacks.onOlympiadChange({ showdown }),
    !editable,
  ));

  if (olympiad.gameChoice !== 'pick') return;
  const neededMode = olympiad.type === 'teams' ? 'teams' : 'ffa';
  addLabel(parent, 'Games in order');
  const list = element('ol', 'picked-list');
  olympiad.pickedGames.forEach((gameId, index) => {
    const game = findGame(games, gameId);
    const item = element('li', 'picked-item');
    item.appendChild(element('span', '', `${index + 1}.`));
    item.appendChild(element('span', 'picked-name', game ? game.title : gameId));
    appendGameBadges(item, game);
    item.appendChild(button('Up', 'btn picked-btn',
      () => callbacks.onMovePicked(index, -1), !editable || index === 0));
    item.appendChild(button('Down', 'btn picked-btn',
      () => callbacks.onMovePicked(index, 1),
      !editable || index === olympiad.pickedGames.length - 1));
    item.appendChild(button('Remove', 'btn picked-btn',
      () => callbacks.onRemovePicked(index), !editable));
    list.appendChild(item);
  });
  parent.appendChild(list);
  if (olympiad.pickedGames.length === 0) {
    parent.appendChild(element('p', 'setup-hint', 'Pick at least one game.'));
  }
  const addRow = element('div', 'add-row');
  // Hidden games never enter an Olympiad, not even in dev mode.
  for (const game of visibleGames(games, { dev: model.dev })) {
    if (game.hidden) continue;
    const usable = Array.isArray(game.modes) && game.modes.includes(neededMode);
    const chip = button(game.title, 'btn segmented-btn',
      () => callbacks.onAddPicked(game.id), !editable || !usable);
    appendGameBadges(chip, game);
    if (!usable) chip.title = `Not for ${olympiad.type === 'teams' ? 'Teams' : 'Solo'} Olympiads`;
    addRow.appendChild(chip);
  }
  setupRow(parent, 'Add a game', addRow);
  parent.appendChild(button(
    'Shuffle order',
    'btn segmented-btn',
    () => callbacks.onShufflePicked(),
    !editable || olympiad.pickedGames.length < 2,
  ));
}

/**
 * Build the right-hand setup column.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {HTMLElement} The panel.
 */
function setupPanel(model, callbacks) {
  const { lobby, isHost } = model;
  const panel = element('section', 'panel lobby-panel');
  const tabs = segmented(
    [
      { value: 'quick', label: 'Quick play' },
      { value: 'olympiad', label: 'Olympiad' },
    ],
    lobby.view,
    (view) => callbacks.onViewChange(view),
    !isHost,
  );
  tabs.classList.add('setup-tabs');
  panel.appendChild(tabs);

  if (lobby.view === 'olympiad') {
    olympiadSetup(panel, model, callbacks);
  } else {
    quickSetup(panel, model, callbacks);
  }

  addLabel(panel, 'Bots');
  const fillOptions = [];
  for (let count = 0; count <= 8; count += 1) {
    fillOptions.push({ value: count, label: String(count) });
  }
  setupRow(panel, 'Fill with bots up to', segmented(
    fillOptions,
    lobby.bots.fillTo,
    (count) => callbacks.onBotFillTo(count),
    !isHost,
  ));
  setupRow(panel, 'Bot difficulty', segmented(
    ['easy', 'normal', 'hard'].map((level) => ({
      value: level,
      label: DIFFICULTY_LABELS[level],
    })),
    lobby.bots.difficulty,
    (difficulty) => callbacks.onBotDifficulty(difficulty),
    !isHost,
  ));
  const minimum = minimumPlayers(lobby, model.games);
  if (effectiveFillTo(lobby, model.games) > lobby.bots.fillTo && minimum > lobby.bots.fillTo) {
    panel.appendChild(element(
      'p',
      'setup-hint',
      `Bots fill to at least ${minimum} for this setup.`,
    ));
  }

  const startArea = element('div', 'start-area');
  if (isHost) {
    const startButton = button('Start', 'btn btn-primary start-btn',
      () => callbacks.onStart(), Boolean(model.startReason || model.versionMismatch));
    startArea.appendChild(startButton);
    if (model.startReason) {
      startArea.appendChild(element('p', 'start-reason', model.startReason));
    }
  } else {
    startArea.appendChild(element('p', 'waiting-host', 'Waiting for the host to start.'));
  }
  panel.appendChild(startArea);
  return panel;
}

/**
 * Render the whole lobby into a container.
 * @param {HTMLElement} container - The element to fill.
 * @param {object} model - Lobby state, participants, games and flags.
 * @param {object} callbacks - UI callbacks supplied by the lobby scene.
 * @returns {void}
 */
export function renderLobby(container, model, callbacks) {
  const wrap = element('div', 'lobby-wrap');

  const head = element('div', 'lobby-head');
  head.appendChild(element('h1', 'lobby-title', 'Lobby'));
  if (!model.solo && model.roomCode) {
    const roomBox = element('div', 'room-box');
    const label = element('span', 'room-code-label', 'Room code');
    roomBox.appendChild(label);
    roomBox.appendChild(element('span', 'room-code', model.roomCode));
    roomBox.appendChild(button('Copy invite link', 'btn',
      () => callbacks.onCopyInvite()));
    head.appendChild(roomBox);
  }
  wrap.appendChild(head);

  if (model.notice) {
    const notice = element('p', 'lobby-notice', model.notice);
    notice.setAttribute('role', 'status');
    wrap.appendChild(notice);
  }

  if (model.versionMismatch) {
    const banner = element('p', 'lobby-notice', VERSION_MISMATCH_MESSAGE);
    banner.setAttribute('role', 'status');
    wrap.appendChild(banner);
  }

  const columns = element('div', 'lobby-columns');
  columns.appendChild(playersPanel(model, callbacks));
  columns.appendChild(setupPanel(model, callbacks));
  wrap.appendChild(columns);

  container.replaceChildren(wrap);
}
