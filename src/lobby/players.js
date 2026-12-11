import { avatar } from '../gfx/avatar.js';
import { DIFFICULTY_LABELS, button, element } from './dom.js';
import { getActiveMode, getActiveTeamCount, teamIndex } from './state.js';

/**
 * Draw a small lobby avatar for a participant.
 * @param {object} participant - The participant to draw.
 * @param {boolean} ready - Whether the participant is ready.
 * @returns {HTMLCanvasElement} The canvas.
 */
function avatarCanvas(participant, ready) {
  const canvas = document.createElement('canvas');
  canvas.className = 'player-avatar';
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    avatar(ctx, 64, 112, {
      player: { slot: participant.slot },
      expression: ready ? 'happy' : 'normal',
      scale: 1.15,
      blink: false,
    });
  }
  return canvas;
}

/**
 * Build the players column.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {HTMLElement} The panel.
 */
export function playersPanel(model, callbacks) {
  const { lobby, participants, myId, isHost } = model;
  const panel = element('section', 'panel lobby-panel');
  panel.appendChild(element('h2', 'panel-title', 'Players'));
  const mode = getActiveMode(lobby);
  const teamCount = getActiveTeamCount(lobby);
  for (const participant of participants) {
    const isMe = participant.id === myId && !participant.isBot;
    const ready = Boolean(lobby.ready[participant.id]);
    const row = element('div', isMe ? 'player-row player-row-me' : 'player-row');
    row.appendChild(avatarCanvas(participant, ready));

    const main = element('div', 'player-main');
    main.appendChild(element('div', 'player-name', participant.name));
    const tags = element('div', 'player-tags');
    if (mode === 'teams' && teamCount && participant.team) {
      const label = `Team ${teamIndex(participant.team) + 1}`;
      let badge;
      if (!participant.isBot && (isHost || isMe)) {
        badge = button(label, 'team-badge', () => callbacks.onTeamBadge(participant.id));
        badge.title = 'Move to the next team';
      } else {
        badge = element('span', 'team-badge', label);
      }
      badge.style.setProperty('--team-color', `var(--team${teamIndex(participant.team)})`);
      tags.appendChild(badge);
    }
    if (participant.isBot) {
      tags.appendChild(element('span', 'tag tag-bot', 'Bot'));
      tags.appendChild(element(
        'span',
        'tag',
        DIFFICULTY_LABELS[participant.difficulty] || participant.difficulty || '',
      ));
    }
    if (model.hostId && participant.id === model.hostId) {
      tags.appendChild(element('span', 'tag tag-host', 'Host'));
    }
    main.appendChild(tags);
    row.appendChild(main);

    if (isMe) {
      const controls = element('div', 'player-controls');
      const swatches = element('div', 'swatches');
      const takenSlots = new Set(
        participants
          .filter((entry) => entry.id !== participant.id)
          .map((entry) => entry.slot),
      );
      for (let slot = 0; slot < 8; slot += 1) {
        const swatch = button('', slot === participant.slot ? 'swatch swatch-selected' : 'swatch',
          () => callbacks.onPickSlot(slot), takenSlots.has(slot));
        swatch.style.background = `var(--p${slot})`;
        swatch.setAttribute('aria-label', `Pick color ${slot + 1}`);
        swatch.setAttribute('aria-pressed', slot === participant.slot ? 'true' : 'false');
        swatch.title = `Color ${slot + 1}`;
        swatches.appendChild(swatch);
      }
      controls.appendChild(swatches);
      const readyButton = button(
        ready ? 'Ready' : 'Not ready',
        ready ? 'btn ready-btn ready-on' : 'btn ready-btn',
        () => callbacks.onToggleReady(),
      );
      readyButton.setAttribute('aria-pressed', ready ? 'true' : 'false');
      controls.appendChild(readyButton);
      row.appendChild(controls);
    }
    panel.appendChild(row);
  }
  if (participants.length === 0) {
    panel.appendChild(element('p', 'setup-hint', 'Waiting for players to join.'));
  }
  return panel;
}
