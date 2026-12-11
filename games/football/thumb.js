import { palette, shade, teamColor, tint } from '../../src/gfx/palette.js';

/**
 * Draw the placeholder Bean Football thumbnail: a striped mini pitch
 * with a bean striking a ball toward the far goal.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });
  const left = 36;
  const top = 38;
  const width = 408;
  const height = 196;
  for (let index = 0; index < 8; index += 1) {
    r.shape.rect(left + index * (width / 8), top, width / 8 + 1, height, {
      fill: index % 2 === 0 ? tint(palette.grass, 0.06) : shade(palette.grass, 0.06),
      outline: null,
      width: 0,
    });
  }
  const line = { fill: null, outline: palette.text, width: 3 };
  r.shape.line([
    { x: left + width / 2, y: top },
    { x: left + width / 2, y: top + height },
  ], line);
  r.shape.circle(left + width / 2, top + height / 2, 34, line);
  r.shape.rect(left, top + 52, 52, 92, line);
  r.shape.rect(left + width - 52, top + 52, 52, 92, line);
  r.shape.rect(left - 16, top + 66, 16, 64, {
    fill: palette.text, outline: teamColor(0), width: 3,
  });
  r.shape.rect(left + width, top + 66, 16, 64, {
    fill: palette.text, outline: teamColor(1), width: 3,
  });

  r.shadow(150, 190, 30);
  r.avatar(150, 186, {
    player: { slot: 2, team: 't0' },
    mode: 'teams',
    expression: 'determined',
    facing: 0.15,
    scale: 0.92,
    time: 0,
    blink: false,
  });
  r.shadow(240, 196, 28);
  r.avatar(240, 192, {
    player: { slot: 5, team: 't0' },
    mode: 'teams',
    expression: 'happy',
    facing: -0.3,
    scale: 0.9,
    time: 0,
    blink: false,
  });
  r.shadow(398, 150, 30);
  r.avatar(398, 146, {
    player: { slot: 3, team: 't1' },
    mode: 'teams',
    expression: 'hurt',
    facing: Math.PI + 0.3,
    scale: 0.92,
    time: 0,
    blink: false,
  });

  const ballX = 214;
  const ballY = 168;
  r.shadow(ballX, ballY + 12, 24);
  r.shape.circle(ballX, ballY, 19, {
    fill: palette.text, outline: palette.ink, width: 4,
  });
  r.shape.circle(ballX - 7, ballY - 4, 5, {
    fill: palette.ink, outline: null, width: 0,
  });
  r.shape.circle(ballX + 8, ballY + 5, 5, {
    fill: palette.ink, outline: null, width: 0,
  });
  r.shape.circle(ballX + 1, ballY + 1, 5, {
    fill: palette.ink, outline: null, width: 0,
  });
  for (const [x1, y1, x2, y2] of [[228, 158, 252, 146], [230, 172, 256, 168]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 3, alpha: 0.75,
    });
  }
  r.shape.polygon([
    { x: 404, y: 98 }, { x: 420, y: 121 }, { x: 396, y: 124 },
    { x: 392, y: 102 }, { x: 408, y: 94 }, { x: 410, y: 112 },
  ], { fill: palette.accent, outline: palette.ink, width: 2.5 });
}
