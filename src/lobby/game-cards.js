import { MODE_LABELS, button, element } from './dom.js';
import { attachThumb, gameSections } from './thumbs.js';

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
 * Build one game picker card: thumbnail on top, then title, tagline and
 * chips for kind, modes and player count. Used for quick play, for
 * adding games to an Olympiad and anywhere else games are listed.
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
  const thumbSlot = element('span', 'game-thumb');
  thumbSlot.setAttribute('aria-hidden', 'true');
  attachThumb(thumbSlot, game);
  card.appendChild(thumbSlot);
  card.appendChild(element('span', 'game-card-title', game.title));
  if (game.tagline) {
    card.appendChild(element('span', 'game-card-tagline', game.tagline));
  }
  const meta = element('span', 'game-card-meta');
  if (game.kind === 'simple' || game.kind === 'skill') {
    meta.appendChild(element(
      'span', 'badge', game.kind === 'skill' ? 'Skill' : 'Simple',
    ));
  }
  for (const mode of game.modes || []) {
    meta.appendChild(element('span', 'badge', MODE_LABELS[mode] || mode));
  }
  meta.appendChild(element('span', 'badge', playersText(game)));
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
 * Append the 2D and 3D game sections, each with its own heading and a
 * wrapping grid, to a parent element.
 * @param {HTMLElement} parent - The element to extend.
 * @param {Array<object>} listedGames - The games to list.
 * @param {Function} makeCard - Maps a game to its card element.
 * @returns {void}
 */
export function appendGameSections(parent, listedGames, makeCard) {
  for (const section of gameSections(listedGames)) {
    const wrap = element('div', 'game-section');
    wrap.appendChild(element('h2', 'game-section-title', section.label));
    const grid = element('div', 'game-grid');
    for (const game of section.games) {
      grid.appendChild(makeCard(game));
    }
    wrap.appendChild(grid);
    parent.appendChild(wrap);
  }
}

