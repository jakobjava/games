// Bean Football: top-down team football with beans. Dribble, pass,
// charge a shot, curve it, and tackle with the dash. The ball never
// leaves play (walls bounce), goals reset to kickoff, a ball in
// flight at the whistle still counts, and a draw goes to golden goal.

import { round1, round2 } from '../../src/engine/math.js';
import { createProps, propsView } from '../../src/props/index.js';
import {
  buildPitch, formationFor, pickPitch, pitchGeomOf, pitchGeometryForTeamSize,
} from './pitch.js';
import { PLAYER_R, applyMovement } from './movement.js';
import {
  ballSpeed, createBallState, stepBallPhysics,
} from './ball.js';
import { gripFactorFor, predictPropsFor, stepPlay, stepSettle } from './match.js';
import {
  FINALE_SECONDS, GOAL_CELEBRATION_SECONDS, KICKOFF_SECONDS,
  OVERTIME_SECONDS, ROUND_SECONDS, dampPlayers, handleGoldenExpiry,
  handleWhistle, resetKickoff,
} from './phases.js';
import { botInput } from './bot.js';
import { buildResults } from './results.js';
import { renderFootball } from './render.js';
import { onFootballEvent } from './effects.js';

/**
 * The two team ids for this match, from the lobby teams when given.
 * @param {object} ctx - The simulation context.
 * @returns {Array<string>} Exactly two team ids.
 */
function teamIdsFor(ctx) {
  const fromTeams = ((ctx && ctx.teams) || [])
    .map((team) => team.id)
    .filter((id) => typeof id === 'string' && id !== '');
  if (fromTeams.length >= 2) {
    return fromTeams.slice(0, 2);
  }
  const seen = [];
  for (const player of (ctx && ctx.players) || []) {
    if (typeof player.team === 'string' && player.team && !seen.includes(player.team)) {
      seen.push(player.team);
    }
  }
  while (seen.length < 2) {
    seen.push(`t${seen.length}`);
  }
  return seen.slice(0, 2);
}

/**
 * Create one player state at its kickoff formation spot.
 * @param {object} info - The participant info.
 * @param {string} teamId - The normalised team id.
 * @param {number} attackDir - +1 attacking east, -1 attacking west.
 * @param {object} spot - The formation spot {x, y, role}.
 * @returns {object} The player state.
 */
function createPlayerState(info, teamId, attackDir, spot) {
  const facing = attackDir > 0 ? 0 : Math.PI;
  return {
    id: info.id,
    name: info.name || info.id,
    team: teamId,
    role: spot.role,
    homeX: spot.x,
    homeY: spot.y,
    attackDir,
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    r: PLAYER_R,
    facing,
    chargeTime: 0,
    charging: false,
    pendingShotCharge: null,
    stunTime: 0,
    dashTime: 0,
    dashCooldown: 0,
    dashDx: Math.cos(facing),
    dashDy: Math.sin(facing),
    dashHitDone: false,
    dashActive: false,
    dashEnded: false,
    kickCd: 0,
    touchCd: 0,
    goals: 0,
    assists: 0,
    tackles: 0,
  };
}

export default {
  id: 'football',
  title: 'Bean Football',
  tagline: 'Dribble, pass and bend shots into the corner.',
  modes: ['teams'],
  players: { min: 4, max: 8 },
  teams: { min: 2, max: 2 },
  roundSeconds: ROUND_SECONDS,
  kind: 'skill',
  dimension: '2d',
  // Compact and medium pitches are fitted whole; the large 4v4 pitch
  // uses the follow camera in render.js (see the README).
  camera: 'follow',
  controls: [
    { input: 'move', label: 'Move' },
    { input: 'aim', label: 'Aim' },
    { input: 'primary', label: 'Shoot (hold)' },
    { input: 'secondary', label: 'Pass' },
    { input: 'dash', label: 'Dash / tackle' },
  ],
  showdown: true,
  ownTimer: true,
  finale: true,
  netRate: 30,
  settings: [
    {
      key: 'pitch',
      label: 'Pitch',
      default: 'random',
      options: [
        { value: 'random', label: 'Random' },
        { value: 'classic', label: 'Classic' },
        { value: 'bumper', label: 'Bumper Park' },
        { value: 'ice', label: 'Ice Rink' },
      ],
    },
  ],
  onLeave: 'bot',
  entities: ['players', 'ball'],

  /**
   * Set up the pitch, teams and kickoff formation.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const pitchId = pickPitch(ctx.settings && ctx.settings.pitch, ctx.rng);
    const teamIds = teamIdsFor(ctx);
    const teamNames = {};
    for (const team of (ctx.teams || []).slice(0, 2)) {
      if (team && team.id) {
        teamNames[team.id] = team.name || team.id;
      }
    }

    const roster = (ctx.players || []).map((info, index) => {
      const teamId = teamIds.includes(info.team)
        ? info.team
        : teamIds[index % teamIds.length];
      return { info, teamId };
    });
    const counts = {};
    for (const entry of roster) {
      counts[entry.teamId] = (counts[entry.teamId] || 0) + 1;
    }
    const teamSize = Math.max(1, ...Object.values(counts));
    const pitchGeom = pitchGeometryForTeamSize(teamSize);
    const pitch = buildPitch(pitchId, pitchGeom);
    const memberIndex = {};
    const players = roster.map((entry) => {
      const index = memberIndex[entry.teamId] || 0;
      memberIndex[entry.teamId] = index + 1;
      const teamIndex = teamIds.indexOf(entry.teamId);
      const attackDir = teamIndex === 1 ? -1 : 1;
      const spot = formationFor(counts[entry.teamId], index, attackDir, pitchGeom);
      return createPlayerState(entry.info, entry.teamId, attackDir, spot);
    });

    const score = {};
    for (const teamId of teamIds) {
      score[teamId] = 0;
    }
    return {
      phase: 'play',
      phaseTime: 0,
      matchTime: 0,
      golden: false,
      overtimeUsed: false,
      overtimeTime: 0,
      pitchId,
      pitchGeom,
      props: createProps(pitch.propDefs, { dimension: '2d' }),
      players,
      ball: createBallState(),
      teamIds,
      teamNames,
      score,
      lastGoal: null,
      goalTeam: null,
      winnerTeam: null,
      finaleReason: null,
    };
  },

  /**
   * Advance the match by one tick, dispatching on the phase.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    if (state.phase === 'over') {
      return;
    }
    const phaseAtStart = state.phase;
    if (phaseAtStart !== 'play') {
      state.phaseTime += ctx.dt;
    }

    if (phaseAtStart === 'play') {
      stepPlay(state, inputs, ctx);
    } else if (phaseAtStart === 'goal') {
      dampPlayers(state, ctx.dt);
      stepBallPhysics(state, {}, ctx.dt, ctx);
      if (state.phaseTime >= GOAL_CELEBRATION_SECONDS) {
        resetKickoff(state);
      }
    } else if (phaseAtStart === 'kickoff') {
      dampPlayers(state, ctx.dt);
      if (state.phaseTime >= KICKOFF_SECONDS) {
        state.phase = 'play';
        state.phaseTime = 0;
        ctx.emit('kickoff', { x: 960, y: 540 });
      }
    } else if (phaseAtStart === 'settle') {
      stepSettle(state, inputs, ctx);
    } else if (phaseAtStart === 'finale') {
      dampPlayers(state, ctx.dt);
      const speed = ballSpeed(state.ball);
      if (speed > 0) {
        stepBallPhysics(state, {}, ctx.dt, ctx);
      }
      if (state.phaseTime >= FINALE_SECONDS) {
        state.phase = 'over';
      }
    }

    if (phaseAtStart === 'play' || phaseAtStart === 'goal' || phaseAtStart === 'kickoff') {
      if (state.golden) {
        state.overtimeTime += ctx.dt;
      } else {
        state.matchTime += ctx.dt;
      }
    }

    if (state.phase === 'play' || state.phase === 'goal' || state.phase === 'kickoff') {
      if (!state.golden && state.matchTime >= ROUND_SECONDS) {
        handleWhistle(state, ctx);
      } else if (state.golden && state.overtimeTime >= OVERTIME_SECONDS) {
        handleGoldenExpiry(state, ctx);
      }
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
   * The match is over when the finale reveal has finished.
   * @param {object} state - The game state.
   * @returns {boolean} True when the match is over.
   */
  isOver(state) {
    return state.phase === 'over';
  },

  /**
   * Rank teams by goals and players by team result, then goals,
   * assists and tackles.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact snapshot: phase, score, pitch, prop rows, players
   * and the ball. Clients rebuild the static pitch from the pitch id.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    let timeLeft;
    if (state.phase === 'settle' || state.phase === 'finale' || state.phase === 'over') {
      timeLeft = 0;
    } else if (state.golden) {
      timeLeft = round1(Math.max(0, OVERTIME_SECONDS - state.overtimeTime));
    } else {
      timeLeft = round1(Math.max(0, ROUND_SECONDS - state.matchTime));
    }
    const view = {
      phase: state.phase,
      phaseTime: round2(state.phaseTime || 0),
      timeLeft,
      golden: Boolean(state.golden),
      pitch: state.pitchId,
      // Posts are omitted here and rebuilt by pitchGeomOf on clients.
      pitchGeom: { ...pitchGeomOf(state.pitchGeom), posts: undefined },
      props: propsView(state.props),
      score: { ...(state.score || {}) },
      scores: {},
      scorerId: state.lastGoal ? state.lastGoal.scorerId : null,
      assistId: state.lastGoal ? state.lastGoal.assistId : null,
      goalTeam: state.goalTeam || null,
      players: state.players.map((player) => {
        const entry = {
          id: player.id,
          x: round1(player.x),
          y: round1(player.y),
          vx: round1(player.vx),
          vy: round1(player.vy),
          facing: round2(player.facing),
          charge: round2(player.chargeTime || 0),
          charging: Boolean(player.charging),
          stun: round2(player.stunTime || 0),
          dash: round2(player.dashTime || 0),
          dashCd: round2(player.dashCooldown || 0),
        };
        if (player.goals) entry.goals = player.goals;
        if (player.assists) entry.assists = player.assists;
        if (player.tackles) entry.tackles = player.tackles;
        return entry;
      }),
      ball: [{
        id: 'ball',
        x: round1(state.ball.x),
        y: round1(state.ball.y),
        vx: round1(state.ball.vx),
        vy: round1(state.ball.vy),
        angle: round2(state.ball.angle || 0),
      }],
    };
    for (const player of state.players) {
      view.scores[player.id] = state.score[player.team] || 0;
    }
    if (state.phase === 'finale' || state.phase === 'over') {
      view.winnerTeam = state.winnerTeam || null;
    }
    return view;
  },

  /**
   * Draw the pitch, players, ball and HUD.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderFootball(r, view, ctx);
  },

  /**
   * React to kick, touch, tackle, bounce, post and goal events.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onFootballEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local player's movement from its view
   * entity, mirroring the host movement including the dash-whiff stun.
   * @param {object} me - The local player's entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me) {
      return;
    }
    if (typeof me.stunTime !== 'number') {
      me.stunTime = typeof me.stun === 'number' ? me.stun : 0;
    }
    if (typeof me.dashTime !== 'number') {
      me.dashTime = typeof me.dash === 'number' ? me.dash : 0;
    }
    if (typeof me.dashCooldown !== 'number') {
      me.dashCooldown = typeof me.dashCd === 'number' ? me.dashCd : 0;
    }
    if (typeof me.kickCd !== 'number') me.kickCd = 0;
    if (typeof me.touchCd !== 'number') me.touchCd = 0;
    const down = input && input.down ? input.down : {};
    me.charging = down.primary === true && !(me.stunTime > 0);
    const props = predictPropsFor(view && view.pitch, view && view.pitchGeom);
    const grip = gripFactorFor(props, me.x, me.y);
    applyMovement(me, input, dt, { gripFactor: grip, geom: view && view.pitchGeom });
    if (me.dashEnded) {
      me.stunTime = Math.max(me.stunTime || 0, 0.6);
      me.dashEnded = false;
    }
    if ('stun' in me) me.stun = me.stunTime;
    if ('dash' in me) me.dash = me.dashTime;
    if ('dashCd' in me) me.dashCd = me.dashCooldown;
  },
};
