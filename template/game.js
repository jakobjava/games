// Starting point for a new game, and a connection test.
// Open it in two windows (or send the invite link to a friend), then try the buttons.

import { joinGame, el, toast } from '../shared/lobby.js';

const app = document.getElementById('app');
const log = el('div', '', []);
log.id = 'log';
let stopListening = null;

// 1. Show the join screen and connect.
const room = await joinGame();

// 2. Register message handlers right away, so no message is missed.
room.on('wave', (_data, from) => addLog(`${from.name} waves at you 👋`));
room.on('start', () => showGameScreen());
room.on('back', () => showWaitingRoom());

// 3. The waiting room: everyone gathers here until the host presses Start.
function showWaitingRoom() {
  const players = el('ul');
  const startBtn = el('button', 'btn btn-primary', ['Start']);
  const waveBtn = el('button', 'btn', ['Wave 👋']);
  const pingBtn = el('button', 'btn', ['Ping everyone']);
  const hint = el('p');

  startBtn.onclick = () => room.broadcast('start'); // everyone, including me
  waveBtn.onclick = () => {
    room.send('wave'); // everyone else
    addLog('You waved 👋');
  };
  pingBtn.onclick = async () => {
    const others = room.players.filter((p) => !p.isMe);
    if (!others.length) return toast('Nobody else is here yet');
    for (const p of others) addLog(`Ping to ${p.name}: ${Math.round(await room.ping(p.id))} ms`);
  };

  app.replaceChildren(
    el('div', 'panel', [
      el('h1', '', ['Waiting room']),
      players,
      hint,
      el('div', 'actions', [startBtn, waveBtn, pingBtn]),
      log,
    ]),
  );

  // Re-render the player list and host-only controls whenever players change.
  stopListening?.();
  stopListening = room.onPlayersChange((list) => {
    players.replaceChildren(...list.map((p) => el('li', '', [`${p.isHost ? '👑 ' : ''}${p.name}${p.isMe ? ' (you)' : ''}`])));
    startBtn.hidden = !room.isHost;
    hint.textContent = room.isHost
      ? 'You are the host. Press Start when everyone is here.'
      : 'Waiting for the host to start…';
  });
}

// 4. Your game goes here.
function showGameScreen() {
  stopListening?.();
  const backBtn = el('button', 'btn', ['Back to waiting room']);
  backBtn.onclick = () => room.broadcast('back');
  backBtn.hidden = !room.isHost;
  app.replaceChildren(el('div', 'panel', [el('h1', '', ['The game goes here']), backBtn]));
}

function addLog(text) {
  log.prepend(el('div', '', [text]));
}

showWaitingRoom();
