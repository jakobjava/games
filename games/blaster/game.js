import { round1 } from '../../src/engine/math.js';
import { applyMovement } from './movement.js';
import {
  resetWeapons, updateProjectiles, updateWeapons,
} from './weapons.js';
import { resolveShot, snapshotPositions } from './combat.js';
import {
  isRoundOver, limitsFor, updateFalls,
  updateHealth, updateLoadout, updateRespawns, MAX_HP,
} from './rules.js';
import {
  applyPropsTick, createMapProps, propRowsForView,
} from './props-step.js';
import {
  platformsForTick, platformsFromView, predictMapProps,
} from './prop-platforms.js';
import {
  FINALE_TOTAL_SECONDS, startFinale, stepFinale,
} from './finale-sim.js';
import { buildResults } from './results.js';
import { getMapWorld, mapById, pickMap } from './maps/index.js';
import { botInput } from './bot.js';
import {
  renderBlaster, onBlasterEvent, setupBlaster3d, disposeBlaster3d,
} from './render/index.js';

const SETTINGS = [
  {
    key: 'map',
    label: 'Map',
    default: 'random',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'rooftops', label: 'Rooftops' },
      { value: 'toy-factory', label: 'Toy Factory' },
      { value: 'frost-yard', label: 'Frost Yard' },
      { value: 'pocket-yard', label: 'Pocket Yard (2-4 players)' },
    ],
  },
];

/**
 * Create a fresh player state at a spawn point.
 * @param {object} info - The participant info from the simulation context.
 * @param {object} spawn - The spawn point {x, y, z}.
 * @returns {object} The player state.
 */
function createPlayer(info, spawn) {
  const player = {
    id: info.id,
    team: info.team === undefined ? null : info.team,
    pos: { x: spawn.x, y: spawn.y, z: spawn.z },
    vel: { x: 0, y: 0, z: 0 },
    grounded: true,
    yaw: Math.atan2(spawn.x, spawn.z),
    pitch: 0,
    hp: MAX_HP,
    alive: true,
    respawnTimer: 0,
    protection: 1.5,
    lastDamageAt: -100,
    lastHitBy: null,
    kos: 0,
    deaths: 0,
    streak: 0,
    bestStreak: 0,
    longshotHeadshots: 0,
    loadout: 'zapper',
    lastMoveX: 0,
    weaponMain: 'zapper',
    currentWeapon: 'zapper',
    ammo: { zapper: 30, boomer: 2, longshot: 5, pop: 10 },
    fireTimer: 0,
    reloadTimer: 0,
    swapTimer: 0,
    readyTimer: 0,
    wasSprinting: false,
    sprinting: false,
    recoilIndex: 0,
    lastShotAt: -100,
    chargeTime: 0,
    charging: false,
    zooming: false,
    abilityCd: 0,
    crouch: false,
    radius: 0.4,
    overcharge: 0,
    sliding: false,
    slideTime: 0,
    slideCooldown: 0,
    slideDx: 0,
    slideDz: 0,
    slideJump: false,
    padCooldown: 0,
  };
  resetWeapons(player);
  return player;
}

/**
 * Round a number for the wire, keeping -0 out of snapshots.
 * @param {number} value - The value.
 * @param {string} [kind] - 'angle' for 3-decimal angles.
 * @returns {number} The rounded value.
 */
function wire(value, kind) {
  const scaled = value * (kind === 'angle' ? 1000 : 100);
  const rounded = Math.round(scaled) / (kind === 'angle' ? 1000 : 100);
  return rounded === 0 ? 0 : rounded;
}

export default {
  id: 'blaster',
  title: 'Blaster Arena',
  tagline: 'Pop your rivals in fast first-person blaster fights.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 2 },
  roundSeconds: 360,
  kind: 'skill',
  dimension: '3d',
  camera: 'follow',
  firstPerson: true,
  finale: true,
  netRate: 30,
  lagCompensation: true,
  ownTimer: true,
  controls: [
    { input: 'move', label: 'Move' },
    { input: 'look', label: 'Look' },
    { input: 'primary', label: 'Shoot' },
    { input: 'secondary', label: 'Zoom' },
    { input: 'jump', label: 'Jump' },
    { input: 'dash', label: 'Sprint' },
    { input: 'crouch', label: 'Crouch / slide' },
    { input: 'reload', label: 'Reload' },
    { input: 'ability', label: 'Bounce pad' },
    { input: 'alt', label: 'Swap blaster' },
  ],
  showdown: true,
  settings: SETTINGS,
  onLeave: 'bot',
  entities: ['players'],

  /**
   * Set up a map, health packs and players at their spawn points.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const map = pickMap(ctx.settings || {}, ctx.rng, (ctx.players || []).length);
    const limits = limitsFor(ctx);
    return {
      mapId: map.id,
      time: 0,
      scoreLimit: limits.scoreLimit,
      timeLimit: limits.timeLimit,
      players: ctx.players.map((info, index) => createPlayer(
        info, map.spawns[index % map.spawns.length],
      )),
      props: createMapProps(map),
      propAttackers: {},
      finale: null,
      lastKo: null,
      pads: [],
      projectiles: [],
      nextPadId: 1,
      nextProjectileId: 1,
    };
  },

  /**
   * Positions snapshot recorded by the framework for lag compensation.
   * @param {object} state - The game state.
   * @returns {object} Map of player id to {x, y, z, crouch, alive}.
   */
  history(state) {
    return snapshotPositions(state);
  },

  /**
   * Advance loadouts, respawns, movement, weapons, combat and health.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    state.time = ctx.time;
    const map = mapById(state.mapId);
    const world = getMapWorld(map);

    if (state.finale) {
      stepFinale(state, ctx, map, world);
      return;
    }

    for (const player of state.players) {
      if (!player.alive) {
        updateLoadout(player, inputs[player.id]);
      } else {
        const move = inputs[player.id] && inputs[player.id].move;
        player.lastMoveX = move && typeof move.x === 'number' ? move.x : 0;
      }
    }
    updateRespawns(state, ctx, map, resetWeapons);

    updateProjectiles(state, ctx, world);
    // Map jump pads are library props stepped after movement; only
    // thrown bounce pads launch inside applyMovement.
    const pads = state.pads.map((pad) => ({
      x: pad.x, y: pad.y, z: pad.z, yaw: pad.yaw, id: pad.id,
    }));
    const platforms = platformsForTick(state, ctx.time);

    for (const player of state.players) {
      if (!player.alive) continue;
      const outcome = applyMovement(player, inputs[player.id], world, ctx.dt, pads, platforms);
      if (outcome.launchedPad) {
        ctx.emit('padLaunch', {
          playerId: player.id,
          x: outcome.launchedPad.x,
          y: outcome.launchedPad.y,
          z: outcome.launchedPad.z,
          yaw: outcome.launchedPad.yaw || 0,
        });
      }
    }

    for (const player of state.players) {
      if (!player.alive) continue;
      const shots = updateWeapons(state, player, inputs[player.id], ctx);
      for (const shot of shots) {
        resolveShot(state, player, shot, inputs[player.id], ctx, world, state.props);
      }
    }

    updateHealth(state, ctx);
    applyPropsTick(state, ctx);
    updateFalls(state, ctx, map.killY);

    if (isRoundOver(state, ctx)) {
      startFinale(state, ctx);
    }
  },

  /**
   * Produce a bot input for this game.
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context, with per-bot memory and rng.
   * @returns {object} A partial input.
   */
  bot(state, playerId, ctx) {
    return botInput(state, playerId, ctx);
  },

  /**
   * The round ends at a score limit or the time limit, then plays its
   * own finale; over only when the finale is done.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    if (state.finale) {
      const now = ctx && typeof ctx.time === 'number' ? ctx.time : (state.time || 0);
      return now - state.finale.startTime >= FINALE_TOTAL_SECONDS;
    }
    return isRoundOver(state, ctx);
  },

  /**
   * Rank by knockouts, with team ranking, bonuses and highlights.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact snapshot: rounded positions, per-player blaster state,
   * prop rows and placed bounce pads, plus the finale phase while the
   * ending plays. Sparse fields appear only when set.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    const scores = {};
    for (const player of state.players) {
      scores[player.id] = player.kos || 0;
    }
    const players = state.players.map((player) => {
      const entry = {
        id: player.id,
        x: wire(player.pos.x),
        y: wire(player.pos.y),
        z: wire(player.pos.z),
        vx: wire(player.vel.x),
        vy: wire(player.vel.y),
        vz: wire(player.vel.z),
        yawAngle: wire(player.yaw || 0, 'angle'),
        pitch: wire(player.pitch || 0, 'angle'),
        hp: Math.round(player.hp),
        alive: Boolean(player.alive),
        weapon: player.currentWeapon,
        ammo: player.ammo[player.currentWeapon] || 0,
        grounded: Boolean(player.grounded),
      };
      if (!player.alive) {
        entry.respawn = round1(player.respawnTimer || 0);
        entry.loadout = player.loadout;
      }
      if (player.reloadTimer > 0) entry.reload = wire(player.reloadTimer);
      if (player.chargeTime > 0) entry.charge = wire(player.chargeTime);
      if ((player.recoilIndex || 0) > 0) entry.recoil = player.recoilIndex;
      if (player.zooming) entry.zoom = true;
      if (player.crouch) entry.crouch = true;
      if (player.sprinting) entry.sprint = true;
      if (player.sliding) entry.slide = true;
      if ((player.slideTime || 0) > 0) entry.slideT = wire(player.slideTime);
      if ((player.protection || 0) > 0) entry.prot = true;
      if ((player.overcharge || 0) > 0) entry.over = round1(player.overcharge);
      if ((player.abilityCd || 0) > 0) entry.ability = round1(player.abilityCd);
      return entry;
    });
    const snapshot = {
      map: state.mapId,
      timeLeft: round1(Math.max(0, (state.timeLimit || 0) - (state.time || 0))),
      target: state.scoreLimit || 0,
      scores,
      players,
      props: propRowsForView(state.props),
      pads: state.pads.map((pad) => [wire(pad.x), wire(pad.y), wire(pad.z), wire(pad.yaw || 0, 'angle')]),
    };
    if (state.finale) {
      const finale = state.finale;
      snapshot.finale = {
        phase: finale.phase,
        t: wire(Math.max(0, (state.time || 0) - finale.startTime)),
        start: finale.startTick,
        variant: finale.variant,
        ko: finale.ko ? {
          victim: finale.ko.victimId,
          attacker: finale.ko.attackerId,
          weapon: finale.ko.weapon,
          head: Boolean(finale.ko.headshot),
          x: wire(finale.ko.x),
          y: wire(finale.ko.y),
          z: wire(finale.ko.z),
        } : null,
        ranking: finale.ranking,
        teamRanking: finale.teamRanking,
      };
    }
    return snapshot;
  },

  /**
   * Draw the 3D arena, avatars and viewmodel, then the 2D HUD on top.
   * @param {object} r - The renderer drawing kit (with an optional r3d).
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderBlaster(r, view, ctx);
  },

  /**
   * React to shot, hit, knockout and pickup events with tracers, bursts,
   * sounds and HUD feedback.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onBlasterEvent(r, event, ctx);
  },

  /**
   * Build the 3D scene shell once per match.
   * @param {object} r3d - The 3D renderer kit.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  setup3d(r3d, ctx) {
    setupBlaster3d(r3d, ctx);
  },

  /**
   * Clean up the 3D scene when the framework tears it down.
   * @param {object} [r3d] - The 3D renderer kit.
   * @returns {void}
   */
  dispose3d(r3d) {
    disposeBlaster3d(r3d);
  },

  /**
   * Predict one tick of the local player's movement from its view entity,
   * using the same movement code as the host step (pads included).
   * @param {object} me - The local player's entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me || !me.alive) return;
    // The finale ignores inputs; the snapshot alone carries the settle.
    if (view && view.finale && view.finale.phase !== 'done') return;
    const map = mapById(view && view.map ? view.map : 'rooftops');
    const temp = {
      pos: { x: me.x || 0, y: me.y || 0, z: me.z || 0 },
      vel: { x: me.vx || 0, y: me.vy || 0, z: me.vz || 0 },
      grounded: Boolean(me.grounded),
      yaw: me.yawAngle || 0,
      pitch: me.pitch || 0,
      crouch: Boolean(me.crouch),
      slideTime: me.slideT || 0,
      slideCooldown: me.slideCd || 0,
      padCooldown: me.padT || 0,
      slideJump: Boolean(me.slideJump),
      slideDx: me.slideDx || 0,
      slideDz: me.slideDz || 0,
      currentWeapon: me.weapon || 'zapper',
      zooming: Boolean(me.zoom),
      overcharge: me.over || 0,
    };
    const pads = ((view && view.pads) || []).map((pad) => ({
      x: pad[0], y: pad[1], z: pad[2], yaw: pad[3] || 0,
    }));
    applyMovement(temp, input, getMapWorld(map), dt, pads, platformsFromView(view, map));
    predictMapProps(map.propDefs, temp);
    me.x = temp.pos.x;
    me.y = temp.pos.y;
    me.z = temp.pos.z;
    me.vx = temp.vel.x;
    me.vy = temp.vel.y;
    me.vz = temp.vel.z;
    me.yawAngle = temp.yaw;
    me.pitch = temp.pitch;
    me.grounded = temp.grounded;
    me.crouch = temp.crouch;
    me.sprint = Boolean(temp.sprinting);
    me.slide = Boolean(temp.sliding);
    me.slideT = temp.slideTime || 0;
    me.slideCd = temp.slideCooldown || 0;
    me.slideJump = Boolean(temp.slideJump);
    me.slideDx = temp.slideDx || 0;
    me.slideDz = temp.slideDz || 0;
    me.padT = temp.padCooldown || 0;
    me.zoom = Boolean(temp.zooming);
  },
};
