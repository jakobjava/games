import { games } from '../games/registry.js';
import {
  soloOlympiadShortcut, soloStartGameId, startSoloDevMatch, startSoloDevOlympiad,
} from './app/flow.js';
import homeScene from './scenes/home.js';
import lobbyScene from './scenes/lobby.js';
import matchScene from './scenes/match.js';
import standingsScene from './scenes/standings.js';
import voteScene from './scenes/vote.js';

const scenes = new Map();
let currentScene = null;

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const app = { canvas, ui, goto };

/**
 * Register a scene under a name so it can be shown with goto.
 * @param {string} name - The name other scenes use to refer to this scene.
 * @param {{enter: Function, exit?: Function}} scene - The scene to register.
 * @returns {void}
 */
export function registerScene(name, scene) {
  scenes.set(name, scene);
}

/**
 * Switch to a registered scene, exiting the current one first.
 * @param {string} name - The name of the scene to show.
 * @param {object} [params={}] - Passed on to the scene's enter function.
 * @returns {void}
 * @throws {Error} If no scene is registered under the given name.
 */
export function goto(name, params = {}) {
  const nextScene = scenes.get(name);
  if (!nextScene) {
    throw new Error(`Unknown scene: "${name}". Register it with registerScene() first.`);
  }
  if (currentScene && typeof currentScene.exit === 'function') {
    currentScene.exit();
  }
  ui.replaceChildren();
  currentScene = nextScene;
  currentScene.enter(params, app);
}

registerScene('home', homeScene);
registerScene('lobby', lobbyScene);
registerScene('match', matchScene);
registerScene('standings', standingsScene);
registerScene('vote', voteScene);

// Dev shortcut only (not part of the normal flow): `#solo-olympiad`
// starts a Short solo Olympiad with three bots and Random choices at
// once, so screenshots can show standings and the podium. Add
// `&autoplay=1` to resolve matches instantly with bots headless, and
// `&stage=standings|final|vote|showdown` to hold on that screen.
const soloStartHash = window.location.hash;
const soloStartId = soloStartGameId(soloStartHash);
if (soloOlympiadShortcut(soloStartHash)) {
  void startSoloDevOlympiad({ hash: soloStartHash, games, goto })
    .then((started) => {
      if (!started) {
        goto('home');
      }
    });
} else if (soloStartId && games.some((entry) => entry && entry.id === soloStartId)) {
  void startSoloDevMatch({ hash: soloStartHash, games, goto })
    .then((started) => {
      if (!started) {
        goto('home');
      }
    });
} else {
  goto('home');
}
