import homeScene from './scenes/home.js';
<<<<<<< HEAD
import lobbyScene from './scenes/lobby.js';
=======
import matchScene from './scenes/match.js';
>>>>>>> task-008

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
<<<<<<< HEAD
registerScene('lobby', lobbyScene);
=======
registerScene('match', matchScene);
>>>>>>> task-008
goto('home');
