import { MODE_LABELS, button, element } from './dom.js';
import { attachThumb, gameSectionColumns, gameSections } from './thumbs.js';

const MODE_CHIP_LABELS = { ffa: 'FFA', teams: 'Teams' };
const GAME_FILTER_VALUES = ['all', 'simple', 'skill', 'teams'];

export const GAME_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'simple', label: 'Simple' },
  { value: 'skill', label: 'Skill' },
  { value: 'teams', label: 'Teams' },
];

/**
 * Format a players range for a game card or detail strip.
 * @param {object} game - The registry entry.
 * @returns {string} The range text.
 */
export function playersText(game) {
  const min = game && game.players ? game.players.min : 1;
  const max = game && game.players ? game.players.max : 8;
  if (min === max) return min === 1 ? '1 player' : `${min} players`;
  return `${min}-${max} players`;
}

/**
 * Normalize a game list filter value, keeping unknown values at 'all'.
 * @param {*} filter - The requested filter value.
 * @returns {string} One of 'all', 'simple', 'skill' or 'teams'.
 */
export function normalizeGameFilter(filter) {
  const value = String(filter || '').toLowerCase();
  return GAME_FILTER_VALUES.includes(value) ? value : 'all';
}

/**
 * Check whether a game belongs to a filter. The teams filter keeps
 * every game that offers team mode; simple and skill match the kind.
 * @param {object} game - The registry entry.
 * @param {string} filter - The normalized filter value.
 * @returns {boolean} True when the game matches the filter.
 */
export function gameMatchesFilter(game, filter) {
  if (!game) return false;
  const active = normalizeGameFilter(filter);
  if (active === 'all') return true;
  if (active === 'teams') {
    return Array.isArray(game.modes) && game.modes.includes('teams');
  }
  return game.kind === active;
}

/**
 * Filter a game list without ever hiding a kept game. Kept games (the
 * selected quick play game, or games already picked for an Olympiad)
 * stay listed even when they do not match the active filter, in their
 * original registry order and without duplicates.
 * @param {Array<object>} games - The games to filter.
 * @param {string} filter - The requested filter value.
 * @param {Array<string>} [keepIds=[]] - Game ids that must stay visible.
 * @returns {Array<object>} The visible games, in registry order.
 */
export function filterGamesForList(games, filter, keepIds = []) {
  const list = Array.isArray(games) ? games : [];
  const keep = new Set((keepIds || []).filter((id) => typeof id === 'string'));
  return list.filter((game) => game && (
    gameMatchesFilter(game, filter) || keep.has(game.id)
  ));
}

/**
 * Build one game picker card: a small thumbnail, then the title and one
 * line of chips for kind and modes. The tagline lives in the detail
 * strip for the selected game, so every card stays the same small
 * height. Used for quick play, for adding games to an Olympiad and
 * anywhere else games are listed.
 * @param {object} game - The registry entry.
 * @param {object} [options] - Selected, disabled, picked count and onSelect.
 * @returns {HTMLButtonElement} The card button.
 */
export function buildGameCard(game, options = {}) {
  const card = button(
    '',
    options.selected ? 'game-card game-card-selected' : 'game-card',
    () => { if (options.onSelect) options.onSelect(game.id); },
    Boolean(options.disabled),
  );
  card.setAttribute('aria-pressed', options.selected ? 'true' : 'false');
  if (game.title && game.tagline) {
    card.title = `${game.title}: ${game.tagline}`;
  }
  const thumbSlot = element('span', 'game-thumb');
  thumbSlot.setAttribute('aria-hidden', 'true');
  attachThumb(thumbSlot, game);
  card.appendChild(thumbSlot);
  card.appendChild(element('span', 'game-card-title', game.title));
  const meta = element('span', 'game-card-meta');
  if (game.kind === 'simple' || game.kind === 'skill') {
    meta.appendChild(element(
      'span', 'badge', game.kind === 'skill' ? 'Skill' : 'Simple',
    ));
  }
  for (const mode of game.modes || []) {
    meta.appendChild(element(
      'span', 'badge', MODE_CHIP_LABELS[mode] || MODE_LABELS[mode] || mode,
    ));
  }
  if (game.hidden) {
    meta.appendChild(element('span', 'badge badge-dev', 'Dev'));
  }
  if (options.pickedCount > 0) {
    // Overlaid on the thumbnail corner, so picked cards keep the same
    // height as unpicked ones and the grid never grows when picking.
    card.appendChild(element(
      'span', 'badge badge-accent game-card-picked-badge', `Picked ${options.pickedCount}`,
    ));
  }
  card.appendChild(meta);
  return card;
}

/**
 * Format a game's expected round length for the detail strip.
 * @param {object} game - The registry entry.
 * @returns {string} The length text, or an empty string.
 */
function roundLengthText(game) {
  const seconds = game ? game.roundSeconds : null;
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 60) return `About ${seconds} seconds`;
  const minutes = Math.round((seconds / 60) * 10) / 10;
  return `About ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/**
 * Build the detail strip for the selected game: its title and tagline
 * (kept off the compact cards) plus the player range and round length.
 * It sits at the top of the settings block, next to the settings.
 * @param {object} game - The selected registry entry.
 * @returns {HTMLElement|null} The strip, or null without a tagline.
 */
export function buildSelectedGameDetail(game) {
  if (!game || !game.tagline) return null;
  const strip = element('div', 'selected-game-detail');
  strip.appendChild(element('span', 'selected-game-detail-title', game.title));
  strip.appendChild(element('span', 'selected-game-detail-tagline', game.tagline));
  const meta = [playersText(game), roundLengthText(game)]
    .filter(Boolean).join(' · ');
  if (meta) {
    strip.appendChild(element('span', 'selected-game-detail-meta', meta));
  }
  return strip;
}

/**
 * Append the 2D and 3D game sections side by side to a parent element,
 * each with its own heading and a wrapping grid of compact cards. The
 * column shares follow the section sizes, so both sections end at a
 * similar height and no row is wasted under the shorter one.
 * @param {HTMLElement} parent - The element to extend.
 * @param {Array<object>} listedGames - The games to list.
 * @param {Function} makeCard - Maps a game to its card element.
 * @returns {void}
 */
export function appendGameSections(parent, listedGames, makeCard) {
  const sections = gameSections(listedGames);
  if (sections.length === 0) return;
  const wrap = element('div', 'game-sections');
  wrap.style.gridTemplateColumns = gameSectionColumns(sections);
  for (const section of sections) {
    const sectionEl = element('div', 'game-section');
    sectionEl.appendChild(element('h2', 'game-section-title', section.label));
    const grid = element('div', 'game-grid');
    for (const game of section.games) {
      grid.appendChild(makeCard(game));
    }
    sectionEl.appendChild(grid);
    wrap.appendChild(sectionEl);
  }
  parent.appendChild(wrap);
}
