import { clamp, ease } from '../../../src/engine/math.js';
import { colorFor, palette, teamColor } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import {
  drawConfetti, drawCountUp, drawFinaleAvatar, drawFinaleBanner,
  drawRankBadge, drawSpotlight, drawWinnerBanner,
} from '../../../src/gfx/finale.js';

// Blaster's own ending (the simulation owns the timing, see game.js):
// a "Knockout!"/"Time!" banner over the slowed kill cam, then the
// scoreboard revealed from last place to first with knockout
// count-ups, finishing on the winner in the spotlight with confetti.
// Everything is a pure function of view.finale.t plus the sound
// transition state carried in the HUD state between frames.

const KILLCAM_SECONDS = 2.2;
const REVEAL_STEP_SECONDS = 0.55;
const WEAPON_LABELS = {
  zapper: 'Zapper',
  boomer: 'Boomer',
  longshot: 'Longshot',
  pop: 'Pop pistol',
  barrel: 'explosive barrel',
};

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: (r && r.width) || 1920, h: (r && r.height) || 1080 };
}

/**
 * Participant info by id.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @returns {?object} The info, or null.
 */
function infoFor(ctx, id) {
  return (ctx.players || []).find((info) => info.id === id) || null;
}

/**
 * Score shown on a reveal row: the group's knockouts (a team's total
 * in teams mode).
 * @param {object} view - The snapshot (scores by player id).
 * @param {object} ctx - The render context.
 * @param {Array<string>} ids - The group's player ids.
 * @returns {number} The score to count up to.
 */
function scoreFor(view, ctx, ids) {
  const scores = view.scores || {};
  if (ctx.mode === 'teams') {
    return ids.reduce((total, id) => total + (scores[id] || 0), 0);
  }
  return ids.length > 0 ? (scores[ids[0]] || 0) : 0;
}

/**
 * Draw the kill-cam caption naming the final knockout.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @param {object} rect - The visible rectangle.
 * @returns {void}
 */
function drawKillCaption(r, view, ctx, rect) {
  const ko = view.finale && view.finale.ko;
  if (!ko || !ko.victim) return;
  const victim = infoFor(ctx, ko.victim);
  const attacker = ko.attacker ? infoFor(ctx, ko.attacker) : null;
  const victimName = victim ? (victim.name || victim.id) : ko.victim;
  let text;
  if (attacker) {
    const label = WEAPON_LABELS[ko.weapon] || 'a blaster';
    const article = ko.weapon === 'barrel' ? 'an' : 'a';
    text = ko.headshot && ko.weapon === 'longshot'
      ? `${attacker.name || attacker.id} popped ${victimName} with a Longshot headshot.`
      : `${attacker.name || attacker.id} popped ${victimName} with ${article} ${label}.`;
  } else if (ko.weapon === 'fall') {
    text = `${victimName} fell out of the arena.`;
  } else {
    text = `${victimName} got popped.`;
  }
  r.text(text, rect.x + rect.w / 2, rect.y + 330, {
    font: 'display',
    size: 36,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: palette.text,
    outline: { color: palette.ink, width: 7 },
  });
}

/**
 * Draw the reveal phase: ranking rows from last place to first, each
 * popping in with a count-up, then the winner banner, spotlight lane
 * and confetti.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @param {object} state - The HUD state (sound transition tracking).
 * @param {number} tRev - Seconds since the reveal started.
 * @returns {void}
 */
function drawReveal(r, view, ctx, state, tRev) {
  const finale = view.finale;
  const teamsMode = ctx.mode === 'teams';
  const groups = (teamsMode && finale.teamRanking && finale.teamRanking.length > 0
    ? finale.teamRanking
    : (finale.ranking || []));
  if (groups.length === 0) return;
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const winnerAt = (groups.length - 1) * REVEAL_STEP_SECONDS;
  const winnerVisible = tRev >= winnerAt;
  let revealed = 0;
  groups.forEach((group, groupIndex) => {
    if (tRev >= (groups.length - 1 - groupIndex) * REVEAL_STEP_SECONDS) {
      revealed += 1;
    }
  });

  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.42 * clamp(tRev / 0.3, 0, 1),
  });

  const panelWidth = 1040;
  const panelX = centreX - panelWidth / 2;
  if (winnerVisible) {
    drawSpotlight(r, {
      laneX: centreX, laneWidth: panelWidth + 110,
      elapsed: tRev - winnerAt,
    });
  } else {
    r.text('Final results', centreX, rect.y + 196, {
      font: 'display', size: 56, weight: 700, align: 'center', baseline: 'middle',
      color: palette.accent, outline: { color: palette.ink, width: 8 },
    });
  }

  const rowHeight = groups.length <= 4 ? 88 : groups.length <= 6 ? 74 : 64;
  const panelTop = rect.y + 330;
  if (revealed > 0) {
    r.text('KOs', panelX + panelWidth - 100, panelTop - 26, {
      size: 24, weight: 800, align: 'center', baseline: 'middle',
      color: palette.textMuted,
    });
  }

  let place = 1;
  groups.forEach((group, groupIndex) => {
    const ids = (Array.isArray(group) ? group : [group]).map(String);
    const groupPlace = place;
    place += ids.length;
    const local = tRev - (groups.length - 1 - groupIndex) * REVEAL_STEP_SECONDS;
    if (local < 0 || ids.length === 0) return;
    const pop = ease.outBack(clamp(local / 0.3, 0, 1));
    const alpha = clamp(local / 0.15, 0, 1) * (winnerVisible && groupIndex > 0 ? 0.82 : 1);
    const rowY = panelTop + groupIndex * rowHeight;
    const rowCentreY = rowY + rowHeight / 2;
    const scaleValue = 0.94 + 0.06 * pop;
    r.shape.roundRect(panelX, rowY + 4, panelWidth, rowHeight - 8, 16, {
      fill: groupIndex === 0 ? palette.surface2 : palette.surface,
      outline: null, width: 0, alpha: alpha * 0.96,
    });
    drawRankBadge(r, {
      place: groupPlace, x: panelX + 54, y: rowCentreY,
      elapsed: 10, radius: Math.min(32, rowHeight * 0.38), alpha,
    });

    let players = ids.map((id) => infoFor(ctx, id)).filter(Boolean);
    let name = players.map((player) => player.name || player.id).join(', ');
    if (teamsMode) {
      const team = (ctx.teams || []).find((entry) => String(entry.id) === ids[0]) || null;
      if (team) {
        name = team.name || team.id;
        players = (team.members || []).map((id) => infoFor(ctx, id)).filter(Boolean);
      }
    }
    const shown = players.slice(0, 3);
    shown.forEach((player, index) => {
      drawFinaleAvatar(r, {
        player, mode: ctx.mode || 'ffa', place: groupPlace,
        x: panelX + 126 + index * 58, y: rowY + rowHeight - 14,
        scale: 0.58 * scaleValue, elapsed: view.finale.t || 0, alpha,
      });
    });
    let nameX = panelX + 126 + shown.length * 58 + 8;
    if (players.length > shown.length) {
      r.text(`+${players.length - shown.length}`, nameX, rowCentreY, {
        size: 24, weight: 800, align: 'left', baseline: 'middle',
        color: palette.textMuted, alpha,
      });
      nameX += 54;
    }
    if (name) {
      r.text(name, nameX, rowCentreY, {
        size: 32, weight: 700, align: 'left', baseline: 'middle',
        color: groupIndex === 0 ? palette.accent : palette.text, alpha,
        maxWidth: panelX + panelWidth - nameX - 210,
      });
    }
    drawCountUp(r, {
      from: 0, to: scoreFor(view, ctx, ids),
      x: panelX + panelWidth - 100, y: rowCentreY,
      elapsed: local, duration: 0.7, size: 42, alpha,
    });
  });

  // Reveal sounds: one tick per newly landed place.
  if (revealed > (state.finaleRevealed || 0)) {
    sfx.play('tick', { volume: 0.75 });
    state.finaleRevealed = revealed;
  }

  if (winnerVisible && groups.length > 0) {
    const winnerIds = (Array.isArray(groups[0]) ? groups[0] : [groups[0]]).map(String);
    let winnerPlayer = infoFor(ctx, winnerIds[0]);
    let winnerName = winnerPlayer ? (winnerPlayer.name || winnerPlayer.id) : winnerIds[0];
    let winnerColor;
    if (teamsMode) {
      const team = (ctx.teams || []).find((entry) => String(entry.id) === winnerIds[0]) || null;
      if (team) {
        winnerName = team.name || team.id;
        winnerColor = teamColor(team.colorIndex) || palette.stone;
        const member = infoFor(ctx, (team.members || [])[0]);
        if (member) winnerPlayer = member;
      }
    }
    if (!state.finaleWinnerPlayed) {
      state.finaleWinnerPlayed = true;
      sfx.play('revealHit', { volume: 0.85 });
      const mine = winnerIds.includes(ctx.myId)
        || (teamsMode && winnerPlayer && winnerPlayer.team !== null
          && winnerPlayer.team !== undefined
          && infoFor(ctx, ctx.myId) && infoFor(ctx, ctx.myId).team === winnerPlayer.team);
      if (mine && ctx.myId) {
        sfx.play('win', { volume: 0.7 });
      }
    }
    const winnerElapsed = tRev - winnerAt;
    drawConfetti(r, { elapsed: winnerElapsed % 3.2, seed: 11, area: rect });
    drawWinnerBanner(r, {
      player: winnerPlayer, name: winnerName, color: winnerColor,
      mode: ctx.mode || 'ffa', x: centreX, y: rect.y + 196,
      elapsed: winnerElapsed,
    });
  }
}

/**
 * Draw Blaster's finale overlay for the current snapshot: the banner
 * over the kill cam, then the reveal. Sound cues fire on transitions
 * tracked in the HUD state.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot (with view.finale).
 * @param {object} ctx - The render context.
 * @param {object} state - The HUD state from createHudState.
 * @returns {void}
 */
export function drawBlasterFinale(r, view, ctx, state) {
  const finale = view && view.finale;
  if (!finale) {
    state.finalePhase = null;
    return;
  }
  if (typeof state.finaleRevealed !== 'number') state.finaleRevealed = 0;
  if (!state.finaleWinnerPlayed) state.finaleWinnerPlayed = false;
  const rect = visibleRect(r);
  const t = finale.t || 0;

  if (finale.phase === 'killcam') {
    if (state.finalePhase !== 'killcam') {
      sfx.play('drumroll', { volume: 0.8 });
    }
    drawFinaleBanner(r, {
      variant: finale.variant || 'knockout',
      x: rect.x + rect.w / 2, y: rect.y + 200,
      elapsed: t, duration: KILLCAM_SECONDS, size: 140,
    });
    drawKillCaption(r, view, ctx, rect);
  } else if (finale.phase === 'reveal') {
    if (state.finalePhase !== 'reveal') {
      state.finaleRevealed = 0;
      state.finaleWinnerPlayed = false;
    }
    drawReveal(r, view, ctx, state, Math.max(0, t - KILLCAM_SECONDS));
  }
  state.finalePhase = finale.phase;
}

/**
 * Display color of a player for kill-cam effects.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @param {object} r - The renderer drawing kit.
 * @returns {string} The hex color.
 */
function finaleColor(ctx, id, r) {
  const info = (ctx.players || []).find((entry) => entry.id === id) || null;
  return info ? colorFor(info, ctx.mode || 'ffa') : r.palette.p0;
}

/**
 * Place the camera for the finale kill cam or reveal orbit.
 * @param {object} rig - The render rig.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @param {Array<object>} players - View player entries.
 * @param {object} r - The renderer drawing kit.
 * @returns {?number} The wanted field of view, or null for normal play.
 */
export function placeFinaleCamera(rig, view, ctx, players, r) {
  const fin = view.finale || null;
  const camera = rig.camera;
  // Finale cameras: a slowed replay of the last knockout (the
  // shooter's own view when that is you, otherwise from behind the
  // shooter), then a slow orbit around the winner for the reveal.
  if (fin && fin.phase === 'killcam' && fin.ko) {
    const ko = fin.ko;
    const attacker = ko.attacker
      ? players.find((entry) => entry.id === ko.attacker) || null
      : null;
    const key = `${fin.start}:${ko.victim}:${ko.attacker}`;
    if (rig.killcamKey !== key) {
      rig.killcamKey = key;
      const from = attacker
        ? { x: attacker.x || 0, y: (attacker.y || 0) + 1.5, z: attacker.z || 0 }
        : { x: (ko.x || 0) - 4, y: (ko.y || 0) + 2, z: ko.z || 0 };
      rig.effects.spawnTracer(from, { x: ko.x || 0, y: (ko.y || 0) + 1, z: ko.z || 0 },
        finaleColor(ctx, ko.attacker, r));
      rig.effects.spawnBurst(ko.x || 0, (ko.y || 0) + 1, ko.z || 0, {
        color: finaleColor(ctx, ko.attacker, r),
        count: 10,
        shape: 'star',
        speed: [1, 3],
        life: [0.4, 0.7],
        size: [0.06, 0.12],
        gravity: 2,
        up: 1,
      });
    }
    if (ko.attacker !== ctx.myId) {
      if (attacker && attacker.alive) {
        const dx = (ko.x || 0) - (attacker.x || 0);
        const dz = (ko.z || 0) - (attacker.z || 0);
        const len = Math.hypot(dx, dz) || 1;
        const back = clamp(len * 0.35, 3.5, 6);
        camera.position.set(
          (attacker.x || 0) - (dx / len) * back,
          (attacker.y || 0) + 2.8,
          (attacker.z || 0) - (dz / len) * back,
        );
      } else {
        const angle = rig.time * 0.18 + (fin.start || 0);
        camera.position.set(
          (ko.x || 0) + Math.sin(angle) * 9,
          (ko.y || 0) + 4.5,
          (ko.z || 0) + Math.cos(angle) * 9,
        );
      }
      camera.lookAt(ko.x || 0, (ko.y || 0) + 1, ko.z || 0);
      return 55;
    }
  } else if (fin && fin.phase === 'reveal') {
    const groups = (ctx.mode === 'teams' && fin.teamRanking && fin.teamRanking.length > 0
      ? fin.teamRanking
      : (fin.ranking || []));
    let winnerId = groups.length > 0 && groups[0] ? String(groups[0][0] || '') : '';
    if (ctx.mode === 'teams' && winnerId) {
      const team = (ctx.teams || []).find((entry) => String(entry.id) === winnerId);
      if (team && team.members && team.members.length > 0) winnerId = String(team.members[0]);
    }
    const winner = players.find((entry) => String(entry.id) === winnerId) || null;
    const wx = winner ? (winner.x || 0) : 0;
    const wy = winner ? (winner.y || 0) : 1;
    const wz = winner ? (winner.z || 0) : 0;
    // Behind the winner (opposite their facing) with a gentle drift:
    // a full orbit would swing through decks and walls.
    const behind = (winner ? (winner.yawAngle || 0) : 0) + Math.sin(rig.time * 0.15) * 0.25;
    camera.position.set(wx + Math.sin(behind) * 5.5, wy + 2.6, wz + Math.cos(behind) * 5.5);
    camera.lookAt(wx, wy + 1.1, wz);
    return 55;
  }
  return null;
}
