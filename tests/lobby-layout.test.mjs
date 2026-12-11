import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { updateGameListHint } from '../src/lobby/view.js';

const css = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8');
const view = readFileSync(new URL('../src/lobby/view.js', import.meta.url), 'utf8');
const players = readFileSync(new URL('../src/lobby/players.js', import.meta.url), 'utf8');
const dom = readFileSync(new URL('../src/lobby/dom.js', import.meta.url), 'utf8');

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
  assert.match(view, /setupRow\(settings, 'Fill with bots up to'/);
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
  assert.match(tiny, /minmax\(150px, 1fr\)/);
  assert.match(tiny, /\.game-card-tagline\s*{\s*display:\s*none/);
  // Thumbnail, title and chips keep explicit readable sizes when tiny.
  assert.match(tiny, /\.game-thumb\s*{\s*height:\s*40px/);
  assert.match(tiny, /\.game-card-title\s*{\s*font-size:\s*15px/);
  assert.match(tiny, /\.badge\s*{\s*font-size:\s*9px/);
  // The picked-count badge overlays the thumbnail, so picking a game
  // never makes its card (or its grid row) taller.
  assert.match(cssBlock('.game-card-picked-badge'), /position:\s*absolute/);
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
