import { avatar } from '../gfx/avatar.js';
import {
  ACCESSORIES, FACES, HATS, normalizeLook,
} from '../gfx/avatar-look.js';
import { DIFFICULTY_LABELS, button, element } from './dom.js';
import { getActiveMode, getActiveTeamCount, teamIndex } from './state.js';

/**
 * Draw a small lobby avatar for a participant, outfit included.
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
    avatar(ctx, 64, 118, {
      player: { slot: participant.slot, team: participant.team, look: participant.look },
      expression: ready ? 'happy' : 'normal',
      scale: 1.05,
      blink: false,
    });
  }
  return canvas;
}

/**
 * Draw the larger live preview of the local player's outfit. It sits
 * beside the choices and repaints with the lobby on every change.
 * @param {object} participant - The local participant.
 * @param {boolean} ready - Whether the participant is ready.
 * @returns {HTMLCanvasElement} The canvas.
 */
function lookPreviewCanvas(participant, ready) {
  const canvas = document.createElement('canvas');
  canvas.className = 'look-preview';
  canvas.width = 192;
  canvas.height = 192;
  canvas.setAttribute('aria-label', 'Your avatar preview');
  const ctx = canvas.getContext('2d');
  if (ctx) {
    avatar(ctx, 96, 176, {
      player: { slot: participant.slot, team: participant.team, look: participant.look },
      expression: ready ? 'happy' : 'normal',
      scale: 1.35,
      blink: false,
    });
  }
  return canvas;
}

/**
 * Build one row of outfit choices (hat, face or accessory).
 * @param {string} label - The row label.
 * @param {Array<object>} options - The choices ({id, label}).
 * @param {string} field - The look field the row changes.
 * @param {object} look - The current look.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {HTMLElement} The row.
 */
function lookRow(label, options, field, look, callbacks) {
  const row = element('div', 'look-row');
  row.appendChild(element('span', 'look-row-label', label));
  const chips = element('div', 'look-chips');
  for (const option of options) {
    const selected = look[field] === option.id;
    const chip = button(
      option.label,
      selected ? 'look-chip look-chip-selected' : 'look-chip',
      () => { if (callbacks.onPickLook) callbacks.onPickLook({ [field]: option.id }); },
    );
    chip.setAttribute('aria-pressed', selected ? 'true' : 'false');
    chips.appendChild(chip);
  }
  row.appendChild(chips);
  return row;
}

/**
 * Build the players column.
 * @param {object} model - The lobby view model.
 * @param {object} callbacks - The lobby callbacks.
 * @returns {HTMLElement} The panel.
 */
export function playersPanel(model, callbacks) {
  const { lobby, participants, myId, isHost } = model;
  const panel = element('section', 'panel lobby-panel players-panel');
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
      if (isHost && callbacks.onRemoveBot) {
        const remove = button(
          'Remove',
          'btn bot-remove-btn',
          () => callbacks.onRemoveBot(participant.slot),
        );
        remove.title = 'Remove this bot';
        tags.appendChild(remove);
      }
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
      row.appendChild(controls);

      // Full outfit picker with a live preview: hat, face and one
      // accessory. Every change repaints the preview above and travels
      // to the other players through the shared lobby state.
      const look = normalizeLook(participant.look);
      const lookPanel = element('div', 'look-panel');
      const lookHead = element('div', 'look-head');
      lookHead.appendChild(element('span', 'setup-label', 'Your look'));
      lookHead.appendChild(lookPreviewCanvas(participant, ready));
      lookPanel.appendChild(lookHead);
      lookPanel.appendChild(lookRow('Hat', HATS, 'hat', look, callbacks));
      lookPanel.appendChild(lookRow('Face', FACES, 'face', look, callbacks));
      lookPanel.appendChild(lookRow('Extra', ACCESSORIES, 'accessory', look, callbacks));
      row.appendChild(lookPanel);
      // The Ready toggle itself lives in the always-visible lobby footer
      // (see renderLobby), so it never scrolls away with this panel.
    }
    panel.appendChild(row);
  }
  if (participants.length === 0) {
    panel.appendChild(element('p', 'setup-hint', 'Waiting for players to join.'));
  }
  return panel;
}
