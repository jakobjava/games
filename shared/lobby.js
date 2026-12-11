// Ready-made multiplayer UI that every game can reuse:
//   - joinGame(): join screen (name + create/join room), then a connected room
//   - a small room badge in the top-right corner (code, players, invite link)
//   - toast(): small notification messages
//
// Usage in a game:
//   import { joinGame } from '../shared/lobby.js';
//   const room = await joinGame({ title: 'My Game' });

import { connect } from './net.js';

const css = document.createElement('link');
css.rel = 'stylesheet';
css.href = new URL('./style.css', import.meta.url);
document.head.append(css);

const NAME_KEY = 'games.playerName';
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O (they look like 1 and 0)

/**
 * Show the join screen, connect, and resolve to a GameRoom (see net.js).
 * @param {{title?: string, game?: string}} [opts]
 *   title: shown on the join screen (default: the page title)
 *   game:  keeps rooms of different games apart (default: the game's folder name)
 */
export async function joinGame({ title = document.title, game = gameFromUrl() } = {}) {
  const { code, name, create } = await showJoinScreen(title);
  const connecting = el('div', 'kit-overlay', [el('div', 'kit-card kit-center', ['Connecting…'])]);
  document.body.append(connecting);

  const room = await connect({ game, code, name, create });
  history.replaceState(null, '', `#${code}`);
  connecting.remove();

  mountHud(room);
  room.onError((err) => {
    console.warn('[net]', err);
    if (err.code === 'peer-connect-failed') {
      toast("Couldn't connect to a player. A strict network (e.g. mobile or work Wi-Fi) can block direct connections.");
    } else if (err.code === 'relay-failed') {
      toast('Trouble reaching the matchmaking relays. Check your internet connection.');
    }
  });
  return room;
}

/** Show a short message at the bottom of the screen. */
export function toast(text, ms = 4000) {
  let box = document.querySelector('.kit-toasts');
  if (!box) document.body.append((box = el('div', 'kit-toasts')));
  const t = el('div', 'kit-toast', [text]);
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

/** Small DOM helper: el('div', 'class', [children...]). Strings become text (safe). */
export function el(tag, className = '', children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

// ------------------------------------------------------------- join screen

function showJoinScreen(title) {
  return new Promise((resolve) => {
    const codeFromLink = location.hash.slice(1).toUpperCase();

    const nameInput = el('input');
    nameInput.maxLength = 16;
    nameInput.placeholder = randomName();
    nameInput.value = localStorage.getItem(NAME_KEY) ?? '';

    const codeInput = el('input', 'kit-code');
    codeInput.maxLength = 4;
    codeInput.placeholder = 'CODE';
    codeInput.value = codeFromLink;
    codeInput.addEventListener('input', () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '');
    });

    const createBtn = el('button', codeFromLink ? 'btn' : 'btn btn-primary', ['Create new room']);
    const joinBtn = el('button', codeFromLink ? 'btn btn-primary' : 'btn', ['Join']);

    const overlay = el('div', 'kit-overlay', [
      el('div', 'kit-card', [
        el('h1', '', [title]),
        el('label', '', ['Your name', nameInput]),
        createBtn,
        el('div', 'kit-or', ['or join a friend']),
        el('div', 'kit-row', [codeInput, joinBtn]),
      ]),
    ]);
    document.body.append(overlay);
    (codeFromLink ? joinBtn : nameInput).focus();

    const finish = (code, create) => {
      const name = nameInput.value.trim() || nameInput.placeholder;
      localStorage.setItem(NAME_KEY, nameInput.value.trim());
      overlay.remove();
      resolve({ code, name, create });
    };

    createBtn.onclick = () => finish(randomCode(), true);
    joinBtn.onclick = () => {
      if (codeInput.value.length !== 4) {
        codeInput.focus();
        toast('Room codes have 4 letters');
        return;
      }
      finish(codeInput.value, false);
    };
    codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && joinBtn.click());
    nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && (codeFromLink ? joinBtn : createBtn).click());
  });
}

// --------------------------------------------------------------- room badge

function mountHud(room) {
  const toggle = el('button', 'kit-hud-toggle');
  const list = el('ul');
  const copyBtn = el('button', 'btn btn-small', ['Copy invite link']);
  const panel = el('div', 'kit-hud-panel', [list, copyBtn]);
  panel.hidden = true;
  document.body.append(el('div', 'kit-hud', [toggle, panel]));

  toggle.onclick = () => (panel.hidden = !panel.hidden);
  copyBtn.onclick = async () => {
    const link = `${location.origin}${location.pathname}#${room.code}`;
    try {
      await navigator.clipboard.writeText(link);
      toast('Invite link copied. Send it to your friends!');
    } catch {
      prompt('Copy this link:', link);
    }
  };

  let known = null;
  room.onPlayersChange((players) => {
    toggle.textContent = `Room ${room.code} · ${players.length} 👥`;
    list.replaceChildren(
      ...players.map((p) => el('li', '', [`${p.isHost ? '👑 ' : ''}${p.name}${p.isMe ? ' (you)' : ''}`])),
    );
    // Announce joins/leaves (skip the very first render).
    const ids = new Set(players.map((p) => p.id));
    if (known) {
      for (const p of players) if (!known.has(p.id) && p.joinedAt !== Infinity) toast(`${p.name} joined`);
      for (const [id, name] of known) if (!ids.has(id)) toast(`${name} left`);
    }
    known = new Map(players.filter((p) => p.joinedAt !== Infinity).map((p) => [p.id, p.name]));
  });
}

// ------------------------------------------------------------------ helpers

function gameFromUrl() {
  const parts = location.pathname.split('/').filter((s) => s && !s.endsWith('.html'));
  return parts.at(-1) ?? 'game';
}

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
}

function randomName() {
  const a = ['Wobbly', 'Sneaky', 'Fluffy', 'Grumpy', 'Sparkly', 'Soggy', 'Turbo', 'Sleepy', 'Spicy', 'Funky'];
  const b = ['Penguin', 'Potato', 'Llama', 'Noodle', 'Goose', 'Waffle', 'Badger', 'Pickle', 'Otter', 'Toaster'];
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  return `${pick(a)} ${pick(b)}`;
}
