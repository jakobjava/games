import matchScene from '../src/scenes/match.js';

const BOT_NAMES = [
  'Pepper', 'Noodle', 'Biscuit', 'Pickles', 'Socks', 'Waffles', 'Miso', 'Buttons',
];

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const app = { canvas, ui, goto: () => {} };

const params = new URLSearchParams(window.location.search);
const gameIdRaw = params.get('game') || 'dummy';
const gameId = /^[a-z0-9][a-z0-9-]*$/.test(gameIdRaw) ? gameIdRaw : 'dummy';
const requestedMode = params.get('mode') === 'teams' ? 'teams' : 'ffa';
const requestedBotsRaw = Number.parseInt(params.get('bots') ?? '7', 10);
const requestedBots = Number.isFinite(requestedBotsRaw) ? requestedBotsRaw : 7;
const seedRaw = Number.parseInt(params.get('seed') ?? '1', 10);
const seed = Number.isFinite(seedRaw) ? seedRaw : 1;
const skipIntro = params.get('skipIntro') === '1';

let game = null;
let matchParams = null;

/**
 * Clamp a number into a range.
 * @param {number} value - The value.
 * @param {number} lowest - The lowest allowed value.
 * @param {number} highest - The highest allowed value.
 * @returns {number} The clamped value.
 */
function clampTo(value, lowest, highest) {
  return Math.min(highest, Math.max(lowest, value));
}

/**
 * Pick the lobby settings a game would default to.
 * @param {object} loadedGame - The loaded game module.
 * @returns {object} Settings by key.
 */
function defaultSettings(loadedGame) {
  const settings = {};
  for (const setting of loadedGame.settings || []) {
    if (setting && typeof setting.key === 'string') {
      settings[setting.key] = setting.default;
    }
  }
  return settings;
}

/**
 * Build the dev match participants: the local human in slot 0 plus bots,
 * alternating teams in teams mode.
 * @param {object} loadedGame - The loaded game module.
 * @returns {{participants: Array<object>, teams: Array<object>, mode: string}} The match setup.
 */
function buildParticipants(loadedGame) {
  const mode = Array.isArray(loadedGame.modes) && loadedGame.modes.includes(requestedMode)
    ? requestedMode
    : (loadedGame.modes || ['ffa'])[0];
  const maxPlayers = Math.min(8, loadedGame.players ? loadedGame.players.max : 8);
  const minPlayers = loadedGame.players ? loadedGame.players.min : 1;
  const count = clampTo(1 + clampTo(requestedBots, 0, 7), minPlayers, maxPlayers);
  const teamCount = mode === 'teams'
    ? clampTo(loadedGame.teams ? loadedGame.teams.min : 2, 2, 4)
    : 0;

  const participants = [];
  for (let index = 0; index < count; index += 1) {
    const isBot = index > 0;
    participants.push({
      id: `p${index + 1}`,
      name: isBot ? (BOT_NAMES[index - 1] || `Bot ${index}`) : 'You',
      slot: index,
      team: mode === 'teams' ? `t${index % teamCount}` : null,
      isBot,
      difficulty: isBot ? 'normal' : null,
    });
  }

  const teams = [];
  for (let index = 0; index < teamCount; index += 1) {
    teams.push({
      id: `t${index}`,
      name: `Team ${index + 1}`,
      colorIndex: index,
      members: participants
        .filter((player) => player.team === `t${index}`)
        .map((player) => player.id),
    });
  }

  return { participants, teams, mode };
}

/**
 * Show a message panel in the UI layer.
 * @param {string} title - The panel heading.
 * @param {string} [body] - Optional body text.
 * @returns {HTMLElement} The panel element.
 */
function showPanel(title, body) {
  ui.replaceChildren();
  const wrap = document.createElement('div');
  wrap.className = 'match-check-wrap';

  const panel = document.createElement('div');
  panel.className = 'panel match-check-panel';

  const heading = document.createElement('h1');
  heading.className = 'match-check-title';
  heading.textContent = title;
  panel.appendChild(heading);

  if (body !== undefined) {
    const pre = document.createElement('pre');
    pre.className = 'match-check-result';
    pre.textContent = body;
    panel.appendChild(pre);
  }

  wrap.appendChild(panel);
  ui.appendChild(wrap);
  return panel;
}

/**
 * Start (or restart) the match scene with the loaded game.
 * @returns {void}
 */
function startMatch() {
  ui.replaceChildren();
  matchScene.enter(matchParams, app);
}

/**
 * Load the requested game module and start its match.
 * @returns {Promise<void>} Resolves when the match has started or failed.
 */
async function boot() {
  showPanel('Loading match…');
  try {
    const loaded = (await import(`../games/${gameId}/game.js`)).default;
    game = loaded;
    const setup = buildParticipants(loaded);
    matchParams = {
      game: loaded,
      mode: setup.mode,
      participants: setup.participants,
      teams: setup.teams,
      seed,
      settings: defaultSettings(loaded),
      myId: setup.participants[0].id,
      skipIntro,
      onDone(results) {
        const panel = showPanel(
          results ? 'Match done' : 'Match left',
          JSON.stringify(results, null, 2),
        );
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-primary';
        button.textContent = 'Play again';
        button.addEventListener('click', startMatch);
        panel.appendChild(button);
      },
    };
    startMatch();
  } catch (error) {
    console.error(error);
    showPanel('Could not load the game', String(error && error.message ? error.message : error));
  }
}

boot();
