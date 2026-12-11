// Peer-to-peer networking for all games.
//
// Built on Trystero (https://github.com/dmotz/trystero): browsers find each other
// through public Nostr relays, then talk directly over WebRTC. No server of our own.
//
// Most code should not import this file directly. It will use the app's
// lobby scene (added in a later task) instead.

import { joinRoom } from 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm';
import { VERSION } from '../version.js';

const APP_ID = 'jakobjava/games';

// How long a newcomer waits for the existing room state to sync before it is
// allowed to take over as host of a room that seems to have none.
const HOST_GRACE_MS = 3000;

/**
 * Join (or create) a room and resolve to a connected GameRoom.
 * @param {{game: string, code: string, name: string, create?: boolean}} opts
 */
export async function connect({ game, code, name, create = false }) {
  // identity 'none' = every tab is its own player (also handy for local testing).
  const raw = joinRoom({ appId: `${APP_ID}/${game}`, identity: 'none' }, code);
  const { userId } = await raw.getSelf();
  const room = new GameRoom(raw, { game, code, myId: userId });
  await room._init(name, create);
  return room;
}

export class GameRoom {
  constructor(raw, { game, code, myId }) {
    /** The underlying Trystero room, for advanced features (voice, files, ...). */
    this.raw = raw;
    this.game = game;
    this.code = code;
    this.myId = myId;

    this._actions = new Map(); // message type -> Trystero action
    this._handlers = new Map(); // message type -> Set of handlers
    this._playerListeners = new Set();
    this._ready = false;
    this._claimingHost = false;

    this._profiles = raw.makeUserState('player', null); // { name, joinedAt } per player
    this._host = raw.makeState('host', null); // id of the host player
  }

  async _init(name, create) {
    const changed = () => {
      this._checkHost();
      this._emitPlayers();
    };
    this._profiles.onChange(changed);
    this._host.onChange(changed);
    this.raw.onUserJoin(changed);
    this.raw.onUserLeave(changed);

    await this._profiles.set({ name, joinedAt: Date.now(), version: VERSION });
    if (create) await this._host.set(this.myId);

    setTimeout(() => {
      this._ready = true;
      changed();
    }, HOST_GRACE_MS);
    addEventListener('pagehide', () => this.leave());
  }

  // ---------------------------------------------------------------- players

  /** Everyone in the room (including you), oldest first. */
  get players() {
    const online = new Set([this.myId, ...Object.keys(this.raw.getUsers())]);
    const profiles = { ...this._profiles.getAll() };
    profiles[this.myId] ??= this._profiles.get();
    const hostId = this._host.get();
    return [...online]
      .map((id) => ({
        id,
        name: profiles[id]?.name ?? 'Joining…',
        version: typeof profiles[id]?.version === 'string' ? profiles[id].version : null,
        joinedAt: profiles[id]?.joinedAt ?? Infinity,
        isMe: id === this.myId,
        isHost: id === hostId,
      }))
      .sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  }

  /** You, as a player object. */
  get me() {
    return this.player(this.myId);
  }

  /** Look up one player by id (undefined if they are not in the room). */
  player(id) {
    return this.players.find((p) => p.id === id);
  }

  /** The host's player id, or null while the room is choosing a new host. */
  get hostId() {
    const id = this._host.get();
    return id && (id === this.myId || id in this.raw.getUsers()) ? id : null;
  }

  /** True if you are the host. The host runs the game; everyone else follows. */
  get isHost() {
    return this.hostId === this.myId;
  }

  /**
   * Call fn(players) now and whenever someone joins, leaves, renames or the
   * host changes. Returns a function that stops listening.
   */
  onPlayersChange(fn) {
    this._playerListeners.add(fn);
    fn(this.players);
    return () => this._playerListeners.delete(fn);
  }

  _emitPlayers() {
    const players = this.players;
    for (const fn of this._playerListeners) fn(players);
  }

  // If the host left (or never existed), the oldest player takes over.
  // Everyone runs the same rule, so they all agree on who that is.
  _checkHost() {
    if (!this._ready || this._claimingHost || this.hostId) return;
    const players = this.players;
    if (players.some((p) => p.joinedAt === Infinity)) return; // someone's info hasn't arrived yet
    if (players[0]?.id !== this.myId) return;
    this._claimingHost = true;
    this._host.set(this.myId).finally(() => (this._claimingHost = false));
  }

  // --------------------------------------------------------------- messages

  /**
   * Listen for messages of a type. handler(data, fromPlayer).
   * Register handlers early: messages that arrive before you listen are dropped.
   * Returns a function that stops listening.
   */
  on(type, handler) {
    this._action(type);
    if (!this._handlers.has(type)) this._handlers.set(type, new Set());
    this._handlers.get(type).add(handler);
    return () => this._handlers.get(type)?.delete(handler);
  }

  /**
   * Send a message to everyone else, or only to `to` (a player id or an array of ids).
   * You do not receive your own message; use broadcast() for that.
   * data can be anything JSON-compatible (or a Blob / ArrayBuffer).
   */
  send(type, data = null, to = null) {
    let options;
    if (to != null) {
      const users = this.raw.getUsers();
      const target = [to].flat().flatMap((id) => users[id]?.peerIds ?? []);
      if (!target.length) return Promise.resolve();
      options = { target };
    }
    return this._action(type)
      .send(data, options)
      .catch((err) => console.warn(`[net] sending "${type}" failed:`, err));
  }

  /** Send to everyone, yourself included. */
  broadcast(type, data = null) {
    this._deliverLocally(type, data);
    return this.send(type, data);
  }

  /** Send to the host. If you are the host, you receive it yourself. */
  sendToHost(type, data = null) {
    if (this.isHost) {
      this._deliverLocally(type, data);
      return Promise.resolve();
    }
    if (!this.hostId) {
      console.warn(`[net] no host right now, "${type}" not sent`);
      return Promise.resolve();
    }
    return this.send(type, data, this.hostId);
  }

  _action(type) {
    let action = this._actions.get(type);
    if (!action) {
      action = this.raw.makeAction(type);
      action.onMessage((data, ctx) => this._dispatch(type, data, ctx.userId));
      this._actions.set(type, action);
    }
    return action;
  }

  _deliverLocally(type, data) {
    queueMicrotask(() => this._dispatch(type, data, this.myId));
  }

  _dispatch(type, data, fromId) {
    const from = this.player(fromId) ?? { id: fromId, name: '?' };
    for (const handler of this._handlers.get(type) ?? []) {
      try {
        handler(data, from);
      } catch (err) {
        console.error(`[net] handler for "${type}" threw:`, err);
      }
    }
  }

  // ------------------------------------------------------------------ misc

  /**
   * State shared by the whole room, synced automatically to late joiners.
   * Returns { get(), set(value), onChange(fn) }. Usually only the host writes it.
   */
  sharedState(name, initialValue = null) {
    return this.raw.makeState(`s:${name}`, initialValue);
  }

  /** Round-trip time to another player in milliseconds. */
  async ping(playerId) {
    const peerId = this.raw.getUsers()[playerId]?.peerIds?.[0];
    return peerId ? this.raw.ping(peerId) : NaN;
  }

  /** fn(error) for connection problems. The lobby already shows these as toasts. */
  onError(fn) {
    return this.raw.onError(fn);
  }

  leave() {
    return this.raw.leave();
  }
}
