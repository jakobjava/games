// Beat Battle's own finale, inside the simulation's finale phase
// (see rules.js): the final chord rings through the settle, the
// "Time!" banner pops, then places are revealed last-to-first with
// scores counting up, finishing with a spotlight, confetti and the
// winner's solo dance. Built from the shared finale kit so it feels
// like one family with every other game's ending. All timing is a
// pure function of the shared finale clock, so every machine shows
// the same reveal at the same moment.

import {
  drawConfetti, drawCountUp, drawFinaleAvatar, drawFinaleBanner,
  drawRankBadge, drawSpotlight, drawWinnerBanner,
} from '../../src/gfx/finale.js';
import { palette, teamColor } from '../../src/gfx/palette.js';
import { sfx } from '../../src/audio/sfx.js';
import { getChart } from './chart.js';
import { getSong } from '../../src/audio/songs.js';
import { FINALE_REVEAL_SEC, FINALE_WINNER_SEC } from './rules.js';
import { drawBackdrop, drawDancer, stageSpot } from './stage.js';
import { beatClient } from './client.js';

/**
 * Build the finale reveal entries (one per ranking group, best
 * first) from the snapshot and frame players. In teams mode entries
 * are teams ranked by average accuracy, valued in percent.
 * @param {object} view - The finale snapshot.
 * @param {object} ctx - The render context.
 * @returns {Array<object>} Entries with ids, place, name, value, suffix, players and player.
 */
export function finaleEntries(view, ctx) {
  const playersById = new Map((ctx.players || []).map((player) => [player.id, player]));
  const entriesById = new Map((view.players || []).map((entry) => [entry.id, entry]));
  const entries = [];
  let place = 1;
  const pushGroup = (ids, entry) => {
    entries.push({ ...entry, ids, place, groupIndex: entries.length });
    place += ids.length;
  };

  if (ctx.mode === 'teams' && Array.isArray(ctx.teams) && ctx.teams.length > 0) {
    let noteCount = 1;
    try {
      noteCount = getChart(view.songId, view.difficulty, view.chartSeed).notes.length || 1;
    } catch {
      noteCount = 1;
    }
    const rows = ctx.teams.map((team) => {
      const members = team.members.filter((id) => entriesById.has(id));
      const accuracy = members.length
        ? members.reduce((sum, id) => {
          const record = entriesById.get(id);
          return sum + (record.perfect + record.great * 0.7 + record.good * 0.4) / noteCount;
        }, 0) / members.length
        : 0;
      const perfects = members.reduce((sum, id) => sum + entriesById.get(id).perfect, 0);
      return { team, members, accuracy, perfects };
    });
    rows.sort((a, b) => (b.accuracy - a.accuracy) || (b.perfects - a.perfects));
    for (const row of rows) {
      const last = entries[entries.length - 1];
      if (last && Math.abs(last.accuracy - row.accuracy) < 1e-9
        && last.perfects === row.perfects) {
        last.ids.push(...row.members);
        continue;
      }
      const memberPlayers = row.members
        .map((id) => playersById.get(id))
        .filter(Boolean);
      // Team places count groups (1st team, 2nd team), not members.
      entries.push({
        ids: row.members.slice(),
        place: entries.length + 1,
        groupIndex: entries.length,
        name: row.team.name || row.team.id,
        value: Math.round(row.accuracy * 100),
        suffix: '%',
        accuracy: row.accuracy,
        perfects: row.perfects,
        player: memberPlayers[0] || null,
        players: memberPlayers,
        color: teamColor(row.team.colorIndex) || palette.stone,
      });
    }
    return entries;
  }

  // Free-for-all: the host's frozen order, grouped by tied records.
  const order = Array.isArray(view.finalOrder) && view.finalOrder.length > 0
    ? view.finalOrder.filter((id) => entriesById.has(id))
    : [...entriesById.keys()].sort((a, b) => {
      const ra = entriesById.get(a);
      const rb = entriesById.get(b);
      return (rb.score - ra.score) || (rb.perfect - ra.perfect) || (rb.great - ra.great);
    });
  for (const id of order) {
    const entry = entriesById.get(id);
    const last = entries[entries.length - 1];
    if (last && last.score === entry.score && last.perfect === entry.perfect
      && last.great === entry.great) {
      last.ids.push(id);
      place += 1;
      continue;
    }
    const members = [playersById.get(id)].filter(Boolean);
    pushGroup([id], {
      name: members.length ? (members[0].name ?? id) : id,
      value: entry.score,
      suffix: '',
      score: entry.score,
      perfect: entry.perfect,
      great: entry.great,
      player: members[0] || null,
      players: members,
      color: palette.accent,
    });
  }
  // Group names join tied players; places already cumulated above.
  for (const entry of entries) {
    if (entry.ids.length > 1) {
      entry.name = entry.ids
        .map((id) => (playersById.get(id) || {}).name || id)
        .join(' · ');
    }
  }
  return entries;
}

/**
 * When one finale group is revealed: last place first, from the
 * reveal start until just before the winner moment.
 * @param {number} groupIndex - 0 for the winning group.
 * @param {number} groupCount - Number of groups.
 * @returns {number} Seconds since the finale started.
 */
export function finaleRevealTime(groupIndex, groupCount) {
  const groups = Math.max(1, groupCount || 1);
  if (groups === 1) return FINALE_REVEAL_SEC;
  const step = (FINALE_WINNER_SEC - 0.7 - FINALE_REVEAL_SEC) / (groups - 1);
  return FINALE_REVEAL_SEC + (groups - 1 - groupIndex) * step;
}

/**
 * Play the reveal tick sounds as reveal moments cross, and the
 * reveal hit at the winner moment. Local cosmetic sounds only.
 * @param {number} finaleTime - Seconds since the finale started.
 * @param {Array<number>} cueTimes - Reveal moments in order.
 * @param {string} cueKey - Match key the cue tracker belongs to.
 * @returns {void}
 */
function playFinaleCues(finaleTime, cueTimes, cueKey) {
  if (beatClient.finaleCueKey !== cueKey) {
    beatClient.finaleCueKey = cueKey;
    beatClient.finaleCueIndex = -1;
  }
  while (beatClient.finaleCueIndex + 1 < cueTimes.length
    && finaleTime >= cueTimes[beatClient.finaleCueIndex + 1]) {
    beatClient.finaleCueIndex += 1;
    const isWinner = beatClient.finaleCueIndex === cueTimes.length - 1;
    sfx.play(isWinner ? 'revealHit' : 'tick');
  }
}

/**
 * Draw the whole finale scene for one frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The finale snapshot.
 * @param {object} ctx - The render context.
 * @param {number} elapsed - Song-clock seconds (shared clock based).
 * @returns {void}
 */
export function drawBeatFinale(r, view, ctx, elapsed) {
  if (!r || !r.shape || !r.text) return;
  const song = getSong(view.songId);
  const bpm = song ? song.bpm : 120;
  const finaleTime = Math.max(0, (typeof view.finaleStart === 'number'
    ? elapsed - view.finaleStart
    : view.finaleTime || 0));
  const rect = r.view && Number.isFinite(r.view.x) ? r.view : { x: 0, y: 0, w: 1920, h: 1080 };
  const settle = Math.min(1, finaleTime / FINALE_REVEAL_SEC);
  drawBackdrop(r, rect, elapsed, bpm, { dim: 0.35 * settle });

  // Dancers keep their spots through the settle, slowing to a calm
  // sway as the reveal takes over the centre of the stage.
  const entriesById = new Map((view.players || []).map((entry) => [entry.id, entry]));
  let otherIndex = 0;
  for (const player of ctx.players || []) {
    if (player.id === ctx.myId) continue;
    if (finaleTime > 2.2) break;
    const spot = stageSpot(otherIndex);
    otherIndex += 1;
    drawDancer(r, player, entriesById.get(player.id), {
      x: spot.x, y: spot.y, elapsed, bpm, mode: ctx.mode || 'ffa',
      facing: spot.side > 0 ? 0 : Math.PI,
      energy: 0.25 * (1 - settle * 0.5),
      scale: 1.32,
    });
  }

  drawFinaleBanner(r, {
    variant: 'time', x: rect.x + rect.w / 2, y: rect.y + 210,
    elapsed: finaleTime, duration: 1.5, size: 130,
  });

  const groups = finaleEntries(view, ctx);
  const cueTimes = groups.map((entry) => finaleRevealTime(entry.groupIndex, groups.length));
  cueTimes.push(FINALE_WINNER_SEC);
  playFinaleCues(finaleTime, cueTimes, `${view.songStart || 0}|${view.songId}`);

  // The winner's spotlight and solo dance go down first, low on the
  // stage, so the reveal rows drawn afterwards stay readable on top.
  const winner = groups[0] || null;
  if (finaleTime >= FINALE_WINNER_SEC && winner) {
    const soloX = rect.x + rect.w / 2;
    const soloY = rect.y + 986;
    drawSpotlight(r, {
      x: soloX, y: soloY - 96, radius: 252,
      elapsed: finaleTime - FINALE_WINNER_SEC,
    });
    if (winner.player) {
      drawFinaleAvatar(r, {
        player: winner.player, mode: ctx.mode || 'ffa', place: 1,
        x: soloX, y: soloY, scale: 1.45,
        elapsed: finaleTime - FINALE_WINNER_SEC,
      });
      if (winner.ids.includes(ctx.myId) && r.youMarker
        && typeof r.youMarker.top === 'function') {
        r.youMarker.top(soloX, soloY + 14, { scale: 1.45 });
      }
    }
  }

  // Reveal panel: rows sit by rank, revealed last place first.
  const panelWidth = 1040;
  const panelX = rect.x + rect.w / 2 - panelWidth / 2;
  const rowHeight = groups.length <= 3 ? 92 : groups.length <= 5 ? 78 : 64;
  const panelTop = rect.y + 330;
  groups.forEach((entry) => {
    const revealAt = finaleRevealTime(entry.groupIndex, Math.max(1, groups.length));
    const local = finaleTime - revealAt;
    if (local < 0) return;
    const winnerPhase = finaleTime >= FINALE_WINNER_SEC;
    const alpha = Math.min(1, local / 0.18) * (winnerPhase && entry.groupIndex > 0 ? 0.75 : 1);
    const rowY = panelTop + entry.groupIndex * rowHeight;
    const centreY = rowY + rowHeight / 2;
    r.shape.roundRect(panelX, rowY + 4, panelWidth, rowHeight - 8, 16, {
      fill: entry.groupIndex === 0 ? palette.surface2 : palette.surface,
      outline: null, width: 0, alpha: alpha * 0.96,
    });
    drawRankBadge(r, {
      place: entry.place, x: panelX + 58, y: centreY,
      elapsed: 10, radius: Math.min(32, rowHeight * 0.38), alpha,
    });
    let nameX = panelX + 112;
    const shown = entry.players.slice(0, 3);
    shown.forEach((player, avatarIndex) => {
      drawFinaleAvatar(r, {
        player, mode: ctx.mode || 'ffa', place: entry.place,
        x: nameX + avatarIndex * 56, y: rowY + rowHeight - 12,
        scale: 0.58, elapsed: local, alpha,
      });
    });
    if (shown.length > 0) nameX += shown.length * 56 + 12;
    if (entry.players.length > shown.length) {
      r.text(`+${entry.players.length - shown.length}`, nameX, centreY, {
        size: 24, weight: 800, align: 'left', baseline: 'middle',
        color: palette.textMuted, alpha,
      });
      nameX += 54;
    }
    r.text(entry.name, nameX, centreY, {
      size: 30, weight: 800, align: 'left', baseline: 'middle',
      color: entry.groupIndex === 0 ? palette.accent : palette.text,
      alpha, maxWidth: panelX + panelWidth - nameX - 230,
    });
    drawCountUp(r, {
      from: 0, to: entry.value, x: panelX + panelWidth - 128, y: centreY,
      elapsed: local, duration: 0.9, size: 42,
      color: entry.groupIndex === 0 ? palette.accent : palette.text,
      suffix: entry.suffix, alpha,
    });
  });

  // The winner moment: confetti over everything and the winner banner.
  if (finaleTime >= FINALE_WINNER_SEC && winner) {
    const winnerElapsed = finaleTime - FINALE_WINNER_SEC;
    drawConfetti(r, { elapsed: winnerElapsed, seed: 29, area: rect });
    drawWinnerBanner(r, {
      player: winner.player, name: winner.name, color: winner.color,
      mode: ctx.mode || 'ffa', x: rect.x + rect.w / 2, y: rect.y + 196,
      elapsed: winnerElapsed,
    });
  }
}
