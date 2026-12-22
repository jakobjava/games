import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { updateGameListHint } from '../src/lobby/view.js';
import {
  filterGamesForList, gameMatchesFilter, normalizeGameFilter,
} from '../src/lobby/game-cards.js';
import { gameSectionColumns } from '../src/lobby/thumbs.js';

const css = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8');
const view = readFileSync(new URL('../src/lobby/view.js', import.meta.url), 'utf8');
const players = readFileSync(new URL('../src/lobby/players.js', import.meta.url), 'utf8');
const dom = readFileSync(new URL('../src/lobby/dom.js', import.meta.url), 'utf8');
const cards = readFileSync(new URL('../src/lobby/game-cards.js', import.meta.url), 'utf8');

/**
 * Extract the declaration block of the first rule with the given selector.
 * @param {string} selector - The CSS selector to find.
 * @returns {string} The text between its braces.
 */
function cssBlock(selector) {
  // A grouped selector list (such as the shared scrollbar rules) can
  // end in the same name, so take the longest matching block: the
  // standalone rule for the selector itself.
  let best = '';
  let start = css.indexOf(`${selector} {`);
  while (start !== -1) {
    const block = css.slice(start, css.indexOf('}', start));
    if (block.length > best.length) best = block;
    start = css.indexOf(`${selector} {`, start + 1);
  }
  assert.notEqual(best, '', `missing CSS rule for ${selector}`);
  return best;
}

test('the lobby never scrolls as a page and the setup panel does not scroll as a whole', () => {
  assert.match(cssBlock('.lobby-wrap'), /overflow:\s*hidden/);
  assert.match(cssBlock('.lobby-columns'), /flex:\s*1/);
  assert.match(cssBlock('.lobby-columns'), /min-height:\s*0/);
  assert.match(cssBlock('.setup-panel'), /overflow:\s*hidden/);
});

test('only the game list scrolls inside the setup panel, with a visible scrollbar', () => {
  assert.match(cssBlock('.game-list'), /overflow-y:\s*auto/);
  assert.ok(css.includes('.game-list::-webkit-scrollbar'));
  assert.match(cssBlock('.game-list-wrap.has-more-below::after'), /linear-gradient/);
  assert.match(view, /has-more-below/);
});

test('settings sit in their own block that can scroll instead of pushing the footer away', () => {
  const settings = cssBlock('.setup-settings');
  assert.match(settings, /overflow-y:\s*auto/);
  assert.match(settings, /max-height:/);
  assert.match(cssBlock('.setup-settings-scroll'), /flex:\s*1/);
  assert.match(cssBlock('.setup-settings-scroll'), /min-height:\s*0/);
  // Quick play puts the settings in a block below the game list.
  assert.match(view, /const settings = element\('div', 'setup-settings'\)/);
  assert.match(view, /setupRow\(settings, 'Players', botFillControls\)/);
  assert.match(view, /Fill with bots \(\$\{botsToAdd\}\)/);
});

test('the Start button and ready toggle live in the footer outside the scrolling panels', () => {
  assert.match(cssBlock('.lobby-footer'), /flex:\s*none/);
  const footerStart = view.indexOf('function lobbyFooter');
  const renderStart = view.indexOf('export function renderLobby');
  assert.notEqual(footerStart, -1);
  const footerSource = view.slice(footerStart, renderStart);
  assert.match(footerSource, /start-btn/);
  assert.match(footerSource, /onToggleReady/);
  assert.match(footerSource, /Not ready/);
  // The footer is appended after the columns in the lobby wrap.
  const columnsAt = view.indexOf("wrap.appendChild(columns);");
  const footerAt = view.indexOf('wrap.appendChild(lobbyFooter(model, callbacks));');
  assert.ok(columnsAt !== -1 && footerAt > columnsAt);
  // The ready toggle no longer lives in the (scrollable) players panel.
  assert.doesNotMatch(players, /Not ready/);
});

test('cards shrink in short windows before anything scrolls', () => {
  const shortStart = css.indexOf('@media (max-height: 840px)');
  const tinyStart = css.indexOf('@media (max-height: 700px)');
  assert.notEqual(shortStart, -1);
  assert.notEqual(tinyStart, -1);
  assert.ok(tinyStart > shortStart);
  const tiny = css.slice(tinyStart);
  assert.match(tiny, /minmax\(132px, 1fr\)/);
  // Thumbnail, title and chips keep explicit readable sizes when tiny.
  assert.match(tiny, /\.game-card-title\s*{\s*font-size:\s*15px/);
  assert.match(tiny, /\.badge\s*{\s*font-size:\s*10px/);
  // Settings segmented controls shrink too, so their rows stay on one
  // line instead of wrapping and eating the game list's height.
  assert.match(tiny, /\.setup-settings \.segmented-btn\s*{/);
  // The picked-count badge overlays the thumbnail, so picking a game
  // never makes its card (or its grid row) taller.
  assert.match(cssBlock('.game-card-picked-badge'), /position:\s*absolute/);
});

test('thumbnails keep their aspect ratio and are never cropped at any size', () => {
  assert.match(cssBlock('.game-thumb'), /aspect-ratio:\s*16 \/ 9/);
  assert.match(cssBlock('.game-thumb-canvas'), /object-fit:\s*contain/);
  assert.doesNotMatch(css, /\.game-thumb\s*{[^}]*height:/);
  assert.doesNotMatch(css, /object-fit:\s*cover/);
});

test('cards carry only a thumbnail, a title and one line of chips', () => {
  assert.doesNotMatch(cards, /game-card-tagline/);
  assert.doesNotMatch(css, /game-card-tagline/);
  assert.match(cards, /game-card-title/);
  assert.match(cssBlock('.game-card-meta'), /flex-wrap:\s*nowrap/);
  assert.match(cssBlock('.game-card-title'), /white-space:\s*nowrap/);
  // The selected card keeps its accent ring.
  assert.match(cssBlock('.game-card-selected'), /border-color:\s*var\(--accent\)/);
});

test('the tagline lives in a detail strip next to the settings', () => {
  assert.match(cards, /buildSelectedGameDetail/);
  assert.match(cards, /selected-game-detail-tagline/);
  assert.match(view, /buildSelectedGameDetail\(game\)/);
  assert.match(cssBlock('.selected-game-detail'), /grid-column:\s*1 \/ -1/);
});

test('the 2D and 3D sections sit side by side, sized by their counts', () => {
  assert.match(css, /\.game-sections\s*{[^}]*display:\s*grid/);
  assert.match(cards, /gameSectionColumns/);
  const sections = (two, three) => ([
    ...(two ? [{ id: '2d', games: Array.from({ length: two }) }] : []),
    ...(three ? [{ id: '3d', games: Array.from({ length: three }) }] : []),
  ]);
  assert.equal(gameSectionColumns(sections(10, 2)), '78fr minmax(0, 22fr)');
  assert.equal(gameSectionColumns(sections(14, 2)), '78fr minmax(0, 22fr)');
  assert.equal(gameSectionColumns(sections(10, 3)), '72fr minmax(0, 28fr)');
  assert.equal(gameSectionColumns(sections(2, 6)), '60fr minmax(0, 40fr)');
  assert.equal(gameSectionColumns(sections(10, 0)), 'minmax(0, 1fr)');
  assert.equal(gameSectionColumns([]), 'minmax(0, 1fr)');
  assert.equal(gameSectionColumns(null), 'minmax(0, 1fr)');
});

test('the filter row matches simple, skill and teams games', () => {
  const simpleTeams = { id: 'a', kind: 'simple', modes: ['ffa', 'teams'] };
  const skillSolo = { id: 'b', kind: 'skill', modes: ['ffa'] };
  const plain = { id: 'c', modes: ['teams'] };
  assert.equal(normalizeGameFilter('simple'), 'simple');
  assert.equal(normalizeGameFilter('SKILL'), 'skill');
  assert.equal(normalizeGameFilter('teams'), 'teams');
  assert.equal(normalizeGameFilter('bogus'), 'all');
  assert.equal(normalizeGameFilter(undefined), 'all');
  assert.equal(gameMatchesFilter(simpleTeams, 'simple'), true);
  assert.equal(gameMatchesFilter(skillSolo, 'simple'), false);
  assert.equal(gameMatchesFilter(skillSolo, 'skill'), true);
  assert.equal(gameMatchesFilter(skillSolo, 'teams'), false);
  assert.equal(gameMatchesFilter(plain, 'teams'), true);
  assert.equal(gameMatchesFilter(plain, 'all'), true);
  assert.equal(gameMatchesFilter(null, 'all'), false);
});

test('the filter never hides the selected or a picked game', () => {
  const games = [
    { id: 'a', kind: 'simple', modes: ['ffa'] },
    { id: 'b', kind: 'skill', modes: ['ffa', 'teams'] },
    { id: 'c', kind: 'simple', modes: ['teams'] },
    { id: 'd', kind: 'skill', modes: ['ffa'] },
  ];
  assert.deepEqual(
    filterGamesForList(games, 'simple').map((game) => game.id), ['a', 'c'],
  );
  assert.deepEqual(
    filterGamesForList(games, 'simple', ['b']).map((game) => game.id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    filterGamesForList(games, 'teams', ['d', 'a']).map((game) => game.id),
    ['a', 'b', 'c', 'd'],
  );
  assert.deepEqual(
    filterGamesForList(games, 'all', ['b', 'b']).map((game) => game.id),
    ['a', 'b', 'c', 'd'],
  );
  assert.deepEqual(filterGamesForList(null, 'simple'), []);
  // The quick play list wires the selection through as a kept game.
  assert.match(view, /keepIds: \[lobby\.quick\.gameId\]/);
  assert.match(view, /'Pick a game'/);
  assert.match(view, /GAME_FILTERS/);
});

test('setup rows put the label beside the control in one wrapped row', () => {
  assert.match(dom, /element\('div', 'setup-row'\)/);
  assert.match(cssBlock('.setup-row'), /display:\s*flex/);
});

test('the fade hint follows whether games remain below the fold', () => {
  const toggled = [];
  const wrap = {
    classList: {
      toggle(name, force) {
        toggled.push([name, force]);
      },
    },
  };
  assert.equal(updateGameListHint({ scrollHeight: 600, scrollTop: 0, clientHeight: 400 }, wrap), true);
  assert.equal(updateGameListHint({ scrollHeight: 600, scrollTop: 200, clientHeight: 400 }, wrap), false);
  assert.equal(updateGameListHint({ scrollHeight: 400, scrollTop: 0, clientHeight: 400 }, wrap), false);
  assert.deepEqual(toggled, [
    ['has-more-below', true],
    ['has-more-below', false],
    ['has-more-below', false],
  ]);
});
