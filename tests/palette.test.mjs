import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  palette,
  SLOT_SYMBOLS,
  shade,
  tint,
  mix,
  alpha,
  playerColor,
  teamColor,
  colorFor,
} from '../src/gfx/palette.js';

const expectedTokens = [
  'ink',
  'night',
  'surface',
  'surface2',
  'text',
  'textMuted',
  'accent',
  'danger',
  'success',
  'grass',
  'sand',
  'stone',
  'water',
  'wood',
  'lava',
  'ice',
  'void',
  'p0',
  'p1',
  'p2',
  'p3',
  'p4',
  'p5',
  'p6',
  'p7',
  'team0',
  'team1',
  'team2',
  'team3',
];

/**
 * Convert a palette token name to its CSS variable name.
 * @param {string} token - The palette token name.
 * @returns {string} The CSS variable name without the leading dashes.
 */
function tokenToCssName(token) {
  return token.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

test('every palette token exists as a lowercase hex color', () => {
  for (const token of expectedTokens) {
    assert.ok(Object.hasOwn(palette, token), `missing token ${token}`);
    assert.match(palette[token], /^#[0-9a-f]{6}$/, `${token} has the wrong format`);
  }
  assert.deepEqual(Object.keys(palette).sort(), [...expectedTokens, 'props'].sort());
});

test('the props group has one deep, distinct color per family', () => {
  const families = ['movement', 'travel', 'danger', 'control', 'bounce', 'reward'];
  const playerColors = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'accent', 'danger', 'success', 'lava'];
  const values = families.map((family) => palette.props[family]);
  for (const [index, family] of families.entries()) {
    assert.match(values[index], /^#[0-9a-f]{6}$/, `props.${family} has the wrong format`);
    assert.ok(!playerColors.map((token) => palette[token]).includes(values[index]), `props.${family} duplicates a player color`);
  }
  assert.equal(new Set(values).size, values.length, 'prop family colors differ from each other');
});

test('every palette token matches the CSS variable of the same name', () => {
  const css = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8');
  const variables = new Map();
  const pattern = /--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/gi;
  let match = pattern.exec(css);
  while (match !== null) {
    variables.set(match[1].toLowerCase(), match[2].toLowerCase());
    match = pattern.exec(css);
  }
  for (const token of expectedTokens) {
    const cssName = tokenToCssName(token);
    assert.ok(variables.has(cssName), `missing CSS variable --${cssName}`);
    assert.equal(palette[token], variables.get(cssName), `${token} differs from --${cssName}`);
  }
});

test('shade, tint and mix return the expected colors at 0 and 1', () => {
  assert.equal(shade('#808080', 0), '#808080');
  assert.equal(shade('#ffffff', 1), '#000000');
  assert.equal(shade('#ffffff', 0.5), '#808080');
  assert.equal(tint('#808080', 0), '#808080');
  assert.equal(tint('#000000', 1), '#ffffff');
  assert.equal(tint('#000000', 0.5), '#808080');
  assert.equal(mix('#000000', '#ffffff', 0), '#000000');
  assert.equal(mix('#000000', '#ffffff', 1), '#ffffff');
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
});

test('alpha formats an rgba string', () => {
  assert.equal(alpha('#ffc93c', 0.5), 'rgba(255, 201, 60, 0.5)');
  assert.equal(alpha('#000000', 0), 'rgba(0, 0, 0, 0)');
  assert.equal(alpha('#ffffff', 1), 'rgba(255, 255, 255, 1)');
});

test('slot symbols and slot and team colors are defined', () => {
  assert.deepEqual(SLOT_SYMBOLS, [
    'circle', 'triangle', 'square', 'diamond', 'star', 'cross', 'hexagon', 'ring',
  ]);
  assert.equal(playerColor(0), palette.p0);
  assert.equal(playerColor(7), palette.p7);
  assert.equal(teamColor(0), palette.team0);
  assert.equal(teamColor(3), palette.team3);
});

test('colorFor uses the team color in teams mode and the slot color otherwise', () => {
  const player = { slot: 2, team: 't1' };
  assert.equal(colorFor(player, 'ffa'), palette.p2);
  assert.equal(colorFor(player, 'teams'), palette.team1);
  assert.equal(colorFor({ slot: 5, team: 't3' }, 'teams'), palette.team3);
  assert.equal(colorFor({ slot: 5, team: null }, 'ffa'), palette.p5);
});
