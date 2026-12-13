import {
  DIFFICULTY_LABELS,
  MODE_LABELS,
  button,
  element,
  segmented,
  setupRow,
} from './dom.js';
import { playersPanel } from './players.js';
import {
  GAME_FILTERS,
  appendGameSections,
  buildGameCard,
  buildSelectedGameDetail,
  filterGamesForList,
  normalizeGameFilter,
} from './game-cards.js';
import {
  buildParticipants, effectiveFillTo, findGame, minimumPlayers, olympiadFilters, visibleGames,
} from './state.js';
import { VERSION_MISMATCH_MESSAGE } from './version-check.js';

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
 * Mark a game list wrapper when more games sit below its fold, so the
 * CSS fade hint at the bottom edge shows only while scrolling helps.
 * @param {object} list - The scrollable element (scroll metrics).
 * @param {HTMLElement} wrap - The wrapper to toggle the hint class on.
 * @returns {boolean} True when content remains below the fold.
 */
export function updateGameListHint(list, wrap) {
  const moreBelow = list.scrollHeight - list.scrollTop - list.clientHeight > 4;
  wrap.classList.toggle('has-more-below', moreBelow);
  return moreBelow;
}

/**
 * Watch a game list for scrolling and keep its fade hint in sync. The
 * first check runs on the next frame, when the list is in the document
 * and has real dimensions; later checks ride on scroll events only.
 * @param {HTMLElement} wrap - The game list wrapper.
 * @param {HTMLElement} list - The scrollable game list.
 * @returns {void}
 */
function attachGameListHint(wrap, list) {
  const update = () => updateGameListHint(list, wrap);
  list.addEventListener('scroll', update, { passive: true });
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(update);
  } else {
    update();
  }
}

/**
 * Build the scrollable game list for a setup panel: a label and the
 * filter row on one header line, then section headings and compact
 * cards inside a region that scrolls on its own, so the settings and
 * the footer never move when the list is taller than its panel. The
 * filter is a personal view choice; kept games (the selected game, or
 * games already picked) stay visible whatever the filter says.
 * @param {Array<object>} listedGames - The games to list.
 * @param {Function} makeCard - Maps a game to its card element.
 * @param {string} [label] - An optional fixed label above the list.
 * @param {object} [options] - Filter value, ids that must stay visible
 *   and the filter change callback.
 * @returns {HTMLElement} The game list wrapper.
 */
function buildGameList(listedGames, makeCard, label, options = {}) {
  const wrap = element('div', 'game-list-wrap');
  const header = element('div', 'game-list-header');
  if (label) {
    header.appendChild(element('span', 'setup-label game-list-label', label));
  }
  const filter = normalizeGameFilter(options.filter);
  const filterControl = segmented(
    GAME_FILTERS, filter,
    (value) => { if (options.onFilterChange) options.onFilterChange(value); },
    false,
  );
  filterControl.classList.add('game-filter');
  filterControl.setAttribute('aria-label', 'Filter games');
  header.appendChild(filterControl);
  wrap.appendChild(header);
  const list = element('div', 'game-list');
  list.setAttribute('aria-label', label || 'Games');
  list.tabIndex = 0;
  const visible = filterGamesForList(listedGames, filter, options.keepIds);
  if (listedGames.length === 0) {
    list.appendChild(element('p', 'setup-hint', 'No games are available yet.'));
  } else if (visible.length === 0) {
    list.appendChild(element('p', 'setup-hint', 'No games match this filter.'));
  } else {
    appendGameSections(list, visible, makeCard);
  }
  wrap.appendChild(list);
  attachGameListHint(wrap, list);
  return wrap;
}

/**
 * Build the quick play setup for the right column.
 * @param {HTMLElement} parent - The panel to extend.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {HTMLElement} The settings container (for the bot rows).
 */
function quickSetup(parent, model, callbacks) {
  const { lobby, games, isHost } = model;
  const listedGames = visibleGames(games, { dev: model.dev });
  const editable = isHost;
  parent.appendChild(buildGameList(listedGames, (game) => buildGameCard(game, {
    selected: game.id === lobby.quick.gameId,
    disabled: !editable,
    onSelect: (gameId) => callbacks.onSelectGame(gameId),
  }), 'Pick a game', {
    filter: model.gameFilter,
    keepIds: [lobby.quick.gameId],
    onFilterChange: (filter) => {
      if (callbacks.onGameFilter) callbacks.onGameFilter(filter);
    },
  }));

  const settings = element('div', 'setup-settings');
  parent.appendChild(settings);
  const game = findGame(listedGames, lobby.quick.gameId);
  if (!game) return settings;
  const detail = buildSelectedGameDetail(game);
  if (detail) settings.appendChild(detail);
  const modeOptions = (game.modes || []).map((mode) => ({
    value: mode,
    label: MODE_LABELS[mode] || mode,
  }));
  if (modeOptions.length > 0) {
    setupRow(settings, 'Mode', segmented(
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
    setupRow(settings, 'Teams', segmented(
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
    setupRow(settings, setting.label, segmented(
      options,
      lobby.quick.settings[setting.key],
      (value) => callbacks.onQuickSetting(setting.key, value),
      !editable,
    ));
  }
  return settings;
}

/**
 * Build the Olympiad setup for the right column.
 * @param {HTMLElement} parent - The panel to extend.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {HTMLElement} The settings container (for the bot rows).
 */
function olympiadSetup(parent, model, callbacks) {
  const { lobby, games, isHost } = model;
  const editable = isHost;
  const olympiad = lobby.olympiad;
  const settings = element('div', 'setup-settings');
  setupRow(settings, 'Type', segmented(
    [
      { value: 'solo', label: 'Solo' },
      { value: 'teams', label: 'Teams' },
    ],
    olympiad.type,
    (type) => callbacks.onOlympiadChange({ type }),
    !editable,
  ));
  if (olympiad.type === 'teams') {
    setupRow(settings, 'Teams', segmented(
      [2, 3, 4].map((count) => ({ value: count, label: String(count) })),
      olympiad.teamCount,
      (count) => callbacks.onOlympiadChange({ teamCount: count }),
      !editable,
    ));
  }
  setupRow(settings, 'Game choice', segmented(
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
    // With no game list to show, the settings themselves take the
    // panel's flexible space and scroll inside it when they are long.
    settings.classList.add('setup-settings-scroll');
    setupRow(settings, 'Length', segmented(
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
    setupRow(settings, 'Dimension', segmented(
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
    setupRow(settings, 'Kind', segmented(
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
  setupRow(settings, 'Final showdown', segmented(
    [
      { value: true, label: 'On' },
      { value: false, label: 'Off' },
    ],
    olympiad.showdown,
    (showdown) => callbacks.onOlympiadChange({ showdown }),
    !editable,
  ));

  if (olympiad.gameChoice !== 'pick') {
    parent.appendChild(settings);
    return settings;
  }
  // Pick mode: settings and pick list share a top strip (side by side
  // on taller windows, stacked on short ones) above the add list.
  const top = element('div', 'olympiad-top');
  top.appendChild(settings);
  parent.appendChild(top);
  const neededMode = olympiad.type === 'teams' ? 'teams' : 'ffa';
  const pickedWrap = element('div', 'picked-wrap');
  const pickedHead = element('div', 'picked-head');
  pickedHead.appendChild(element('span', 'setup-label', 'Games in order'));
  pickedHead.appendChild(button(
    'Shuffle order',
    'btn segmented-btn',
    () => callbacks.onShufflePicked(),
    !editable || olympiad.pickedGames.length < 2,
  ));
  pickedWrap.appendChild(pickedHead);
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
  pickedWrap.appendChild(list);
  if (olympiad.pickedGames.length === 0) {
    pickedWrap.appendChild(element('p', 'setup-hint', 'Pick at least one game.'));
  }
  top.appendChild(pickedWrap);
  // Hidden games never enter an Olympiad, not even in dev mode. The
  // add list uses the same sectioned thumbnail cards as quick play and
  // scrolls inside its own region, below the settings and pick list.
  const addable = visibleGames(games, { dev: model.dev }).filter((game) => !game.hidden);
  parent.appendChild(buildGameList(addable, (game) => {
    const usable = Array.isArray(game.modes) && game.modes.includes(neededMode);
    const card = buildGameCard(game, {
      disabled: !editable || !usable,
      pickedCount: olympiad.pickedGames.filter((gameId) => gameId === game.id).length,
      onSelect: (gameId) => callbacks.onAddPicked(gameId),
    });
    card.classList.add('game-card-add');
    if (!usable) card.title = `Not for ${olympiad.type === 'teams' ? 'Teams' : 'Solo'} Olympiads`;
    return card;
  }, 'Add a game', {
    filter: model.gameFilter,
    keepIds: [...new Set(olympiad.pickedGames)],
    onFilterChange: (filter) => {
      if (callbacks.onGameFilter) callbacks.onGameFilter(filter);
    },
  }));
  return settings;
}

/**
 * Build the right-hand setup column.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {HTMLElement} The panel.
 */
function setupPanel(model, callbacks) {
  const { lobby, isHost } = model;
  const panel = element('section', 'panel lobby-panel setup-panel');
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

  const settings = lobby.view === 'olympiad'
    ? olympiadSetup(panel, model, callbacks)
    : quickSetup(panel, model, callbacks);

  // Player count and the fill button sit side by side: the count picks
  // how many participants the game should have, and the button says how
  // many bots that adds right now (its click applies the count). The
  // count is a personal choice until the button applies it, so changing
  // it never surprises anyone with a sudden roomful of bots.
  const fillTo = Number.isInteger(lobby.bots.fillTo) ? lobby.bots.fillTo : 4;
  const botTarget = Number.isInteger(model.botTarget) ? model.botTarget : fillTo;
  const targetOptions = [];
  for (let count = 1; count <= 8; count += 1) {
    targetOptions.push({ value: count, label: String(count) });
  }
  const prospective = { ...lobby, bots: { ...lobby.bots, fillTo: botTarget, removed: [] } };
  const botsToAdd = buildParticipants(prospective, model.humans || [], model.games)
    .filter((participant) => participant.isBot).length;
  const botFillControls = element('div', 'bot-fill-controls');
  botFillControls.appendChild(segmented(
    targetOptions,
    botTarget,
    (count) => {
      if (callbacks.onBotTarget) callbacks.onBotTarget(count);
      else callbacks.onBotFillTo(count);
    },
    !isHost,
  ));
  const fillButton = button(
    `Fill with bots (${botsToAdd})`,
    'btn bot-fill-btn',
    () => callbacks.onBotFillTo(botTarget),
    !isHost || botsToAdd === 0,
  );
  fillButton.title = botsToAdd === 0
    ? 'No bots to add for this player count'
    : `Add ${botsToAdd} bot${botsToAdd === 1 ? '' : 's'}`;
  botFillControls.appendChild(fillButton);
  setupRow(settings, 'Players', botFillControls);
  setupRow(settings, 'Bot difficulty', segmented(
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
    settings.appendChild(element(
      'p',
      'setup-hint',
      `Bots fill to at least ${minimum} for this setup.`,
    ));
  }

  return panel;
}

/**
 * Build the always-visible footer bar: the local ready toggle and any
 * reason starting is blocked on the left, the Start button (or the
 * waiting note for guests) at the bottom right. It sits outside both
 * scrolling panels, so nothing in the lobby can push it off screen.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks supplied by the lobby scene.
 * @returns {HTMLElement} The footer bar.
 */
function lobbyFooter(model, callbacks) {
  const footer = element('div', 'lobby-footer');
  const left = element('div', 'lobby-footer-left');
  const ready = Boolean(model.lobby && model.lobby.ready && model.lobby.ready[model.myId]);
  const readyButton = button(
    ready ? 'Ready' : 'Not ready',
    ready ? 'btn ready-btn ready-on' : 'btn ready-btn',
    () => { if (callbacks.onToggleReady) callbacks.onToggleReady(); },
  );
  readyButton.setAttribute('aria-pressed', ready ? 'true' : 'false');
  left.appendChild(readyButton);
  if (model.versionMismatch) {
    left.appendChild(element('p', 'start-reason', 'Versions do not match.'));
  } else if (model.isHost && model.startReason) {
    left.appendChild(element('p', 'start-reason', model.startReason));
  } else if (!model.isHost) {
    left.appendChild(element('p', 'waiting-host', 'Waiting for the host to start.'));
  }
  footer.appendChild(left);

  const right = element('div', 'start-area');
  if (model.isHost) {
    right.appendChild(button('Start', 'btn btn-primary start-btn',
      () => callbacks.onStart(), Boolean(model.startReason || model.versionMismatch)));
  }
  footer.appendChild(right);
  return footer;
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
  wrap.appendChild(lobbyFooter(model, callbacks));

  container.replaceChildren(wrap);
}
