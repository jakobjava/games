import { round1, round2 } from '../../src/engine/math.js';
import { botInput } from './bot.js';
import {
  eatItems, growRadius, moveHole, returnSpot, swallowHoles,
} from './holes.js';
import { buildResults, rankByPoints, weighIn } from './results.js';
import * as R from './rules.js';
import { buildTown } from './town.js';
import { packBits } from './bits.js';
import {
  disposeBottomless, onBottomlessEvent, overviewBottomless, renderBottomless, setupBottomless,
} from './render/index.js';

/**
 * The town of a match, rebuilt from the state's seed.
 * @param {object} state - Game state.
 * @returns {object} The town.
 */
function townOf(state) {
  return buildTown(state.seed, state.size);
}

/**
 * Spawn spots: road crossings spread evenly around the town.
 * @param {object} town - The town.
 * @param {number} count - How many.
 * @returns {Array<{x: number, y: number}>} The spots.
 */
function spawnSpots(town, count) {
  const ring = Math.max(town.half - 20, town.half * 0.62);
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + Math.PI / 4;
    const snap = (value) => town.roads.reduce((a, b) => (
      Math.abs(b - value) < Math.abs(a - value) ? b : a));
    return { x: snap(Math.cos(angle) * ring), y: snap(Math.sin(angle) * ring) };
  });
}

/**
 * Run the golden duck: announce, place and hand it over.
 * @param {object} state - Game state.
 * @param {object} town - The town.
 * @param {object} ctx - Simulation context.
 * @returns {void}
 */
function stepDuck(state, town, ctx) {
  if (state.duckNext < R.DUCK_TIMES.length && ctx.time >= R.DUCK_TIMES[state.duckNext]) {
    state.duckNext += 1;
    if (!state.duck) {
      // It lands far from the leader, so everyone else gets a real chance.
      const leader = state.holes.reduce((a, b) => (b.points > a.points ? b : a));
      const spot = returnSpot({ holes: [leader] }, town, null, ctx.rng);
      state.duck = { x: spot.x, y: spot.y };
      ctx.emit('duck', spot);
      ctx.emit('feed', { text: 'A golden duck has landed. Any size can eat it.' });
    }
  }
  if (!state.duck) return;
  for (const hole of state.holes) {
    if (hole.out > 0) continue;
    if (Math.hypot(hole.x - state.duck.x, hole.y - state.duck.y) > Math.max(0.75, hole.r - 0.3)) continue;
    const lead = Math.max(...state.holes.map((entry) => entry.points));
    const points = Math.max(R.DUCK_MIN, Math.round(lead * R.DUCK_SHARE));
    hole.points += points;
    hole.z = R.sizeFor(hole.points);
    hole.best = Math.max(hole.best, hole.z);
    hole.ducks += 1;
    ctx.emit('duckEaten', { id: hole.id, x: state.duck.x, y: state.duck.y, points });
    ctx.emit('feed', { text: `${hole.name} ate the golden duck: +${points}` });
    state.duck = null;
    return;
  }
}

/**
 * Bring items back that grow again, unless a hole is right there.
 * @param {object} state - Game state.
 * @param {object} town - The town.
 * @param {object} ctx - Simulation context.
 * @returns {void}
 */
function regrow(state, town, ctx) {
  // One slice of the town per tick keeps this cheap.
  const slices = 30;
  for (let index = ctx.tick % slices; index < state.eaten.length; index += slices) {
    const until = state.eaten[index];
    if (until <= 0 || ctx.time < until) continue;
    const item = town.items[index];
    const blocked = !item.path && state.holes.some((hole) => hole.out <= 0
      && Math.hypot(hole.x - item.x, hole.y - item.y) < hole.r + 7);
    if (!blocked) state.eaten[index] = 0;
  }
}

export default {
  id: 'bottomless',
  title: 'Bottomless',
  tagline: 'You are a hole. Eat the town, grow, then eat your friends.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 130,
  kind: 'simple',
  dimension: '3d',
  camera: 'follow',
  controls: [
    { input: 'move', label: 'Move' },
    { input: 'primary', label: 'Hold to steer' },
    { input: 'dash', label: 'Lunge' },
  ],
  showdown: true,
  finale: true,
  settings: [],
  onLeave: 'bot',
  entities: ['holes'],

  setup(ctx) {
    const seed = ctx.rng.int(1, 999999);
    const size = R.townSize(ctx.players.length);
    const town = buildTown(seed, size);
    const spots = spawnSpots(town, ctx.players.length);
    return {
      seed,
      size,
      time: 0,
      rush: false,
      topReached: false,
      finaleAt: 0,
      jars: null,
      duck: null,
      duckNext: 0,
      eaten: town.items.map(() => 0),
      holes: ctx.players.map((player, index) => ({
        id: player.id,
        name: player.name,
        team: player.team ?? null,
        ...spots[index],
        vx: 0,
        vy: 0,
        z: 1,
        r: R.radiusFor(1),
        points: 0,
        best: 1,
        lunge: 0,
        cool: 0,
        sick: 0,
        shield: R.SHIELD_SECONDS,
        out: 0,
        by: null,
        combo: 0,
        comboUntil: 0,
        bestCombo: 0,
        items: 0,
        menu: {},
        meals: 0,
        swallowed: 0,
        barrels: 0,
        ducks: 0,
        tower: false,
      })),
    };
  },

  step(state, inputs, ctx) {
    const town = townOf(state);
    state.time = ctx.time;
    if (state.finaleAt > 0) {
      for (const hole of state.holes) {
        moveHole(hole, null, ctx.dt, town.edge);
        growRadius(hole, ctx.dt);
      }
      return;
    }
    if (!state.rush && ctx.time >= R.PLAY_SECONDS - R.RUSH_SECONDS) {
      state.rush = true;
      ctx.emit('rush', {});
    }
    for (const hole of state.holes) {
      if (hole.out > 0) {
        hole.out = Math.max(0, hole.out - ctx.dt);
        hole.r = R.radiusFor(hole.z);
        if (hole.out === 0) {
          Object.assign(hole, returnSpot(state, town, hole, ctx.rng));
          hole.shield = R.SHIELD_SECONDS;
          hole.by = null;
          ctx.emit('back', { id: hole.id });
        }
        continue;
      }
      hole.shield = Math.max(0, hole.shield - ctx.dt);
      if (ctx.time > hole.comboUntil) hole.combo = 0;
      if (moveHole(hole, inputs[hole.id], ctx.dt, town.edge)) ctx.emit('lunge', { id: hole.id });
      eatItems(state, town, hole, ctx);
      growRadius(hole, ctx.dt);
    }
    swallowHoles(state, ctx);
    stepDuck(state, town, ctx);
    regrow(state, town, ctx);
    if (ctx.time >= R.PLAY_SECONDS) {
      state.finaleAt = ctx.time;
      state.jars = weighIn(state);
      ctx.emit('finaleStart', {});
    }
  },

  bot(state, playerId, ctx) {
    return botInput(state, playerId, townOf(state), ctx);
  },

  isOver(state, ctx) {
    return state.finaleAt > 0 && ctx.time >= state.finaleAt + R.FINALE_SECONDS;
  },

  results(state, ctx) {
    return buildResults(state, ctx);
  },

  view(state) {
    const out = {
      town: [state.seed, state.size],
      time: round2(state.time),
      timeLeft: Math.max(0, Math.ceil(R.PLAY_SECONDS - state.time)),
      eaten: packBits(state.eaten),
      scores: {},
      holes: state.holes.map((hole) => {
        const entry = {
          id: hole.id,
          x: round2(hole.x),
          y: round2(hole.y),
          vx: round2(hole.vx),
          vy: round2(hole.vy),
          r: round2(hole.r),
          z: hole.z,
          p: hole.points,
          cool: round2(hole.cool),
        };
        // Rare fields travel only while they matter.
        if (hole.lunge > 0) entry.lunge = round2(hole.lunge);
        if (hole.sick > 0) entry.sick = round2(hole.sick);
        if (hole.shield > 0) entry.shield = round1(hole.shield);
        if (hole.combo > 2) entry.combo = hole.combo;
        if (hole.out > 0) {
          entry.out = round1(hole.out);
          entry.by = hole.by;
        }
        return entry;
      }),
    };
    for (const hole of state.holes) out.scores[hole.id] = hole.points;
    if (state.rush) out.rush = true;
    if (state.duck) out.duck = [round1(state.duck.x), round1(state.duck.y)];
    if (state.finaleAt > 0) {
      delete out.timeLeft;
      out.finaleT = round2(state.time - state.finaleAt);
      out.jars = state.jars;
      out.ranking = rankByPoints(state.holes);
    }
    return out;
  },

  /**
   * Predict the local hole's movement with the simulation's own rules.
   * @param {object} me - Copy of the local hole from the snapshot.
   * @param {object} input - Tick input.
   * @param {number} dt - Seconds.
   * @param {object} view - The snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!view || !view.town || me.out > 0 || view.finaleT !== undefined) return;
    moveHole(me, input, dt, buildTown(view.town[0], view.town[1]).edge);
  },

  render(r, view, ctx) {
    renderBottomless(r, view, ctx);
  },

  onEvent(r, event, ctx) {
    onBottomlessEvent(r, event, ctx);
  },

  setup3d(r3d, ctx) {
    setupBottomless(r3d, ctx);
  },

  dispose3d() {
    disposeBottomless();
  },

  overviewCamera(r3d, view) {
    overviewBottomless(r3d, view);
  },
};
