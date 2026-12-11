import { palette, shade, teamColor, tint } from '../../src/gfx/palette.js';

/**
 * Draw the Bean Football thumbnail: a red striker has just struck
 * the ball past a diving blue keeper toward the far goal, with
 * confetti in the air and the score bug on top.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });

  const left = 30;
  const top = 46;
  const width = 420;
  const height = 192;
  for (let index = 0; index < 8; index += 1) {
    r.shape.rect(left + index * (width / 8), top, width / 8 + 1, height, {
      fill: index % 2 === 0 ? tint(palette.grass, 0.08) : shade(palette.grass, 0.02),
      outline: null,
      width: 0,
    });
  }
  const line = { fill: null, outline: palette.text, width: 3 };
  r.shape.roundRect(left, top, width, height, 18, line);
  r.shape.line([
    { x: left + width / 2, y: top },
    { x: left + width / 2, y: top + height },
  ], line);
  r.shape.circle(left + width / 2, top + height / 2, 32, line);
  r.shape.rect(left, top + 52, 54, 88, line);
  r.shape.rect(left + width - 54, top + 52, 54, 88, line);

  // Far goal with a hatched net.
  r.shape.rect(left + width, top + 62, 20, 68, {
    fill: palette.text, outline: teamColor(1), width: 3,
  });
  for (const offset of [10, 22, 34]) {
    r.shape.line([
      { x: left + width, y: top + 62 + offset },
      { x: left + width + 20, y: top + 62 + offset },
    ], { outline: palette.textMuted, width: 1.5 });
  }
  r.shape.circle(left + width, top + 62, 5, {
    fill: palette.text, outline: palette.ink, width: 2,
  });
  r.shape.circle(left + width, top + 130, 5, {
    fill: palette.text, outline: palette.ink, width: 2,
  });

  // The striker, just after the kick.
  r.shadow(150, 206, 32);
  r.avatar(150, 202, {
    player: { slot: 2, team: 't0' },
    mode: 'teams',
    expression: 'determined',
    facing: 0.35,
    scale: 0.98,
    squash: -0.15,
    time: 0,
    blink: false,
  });
  r.shape.line([{ x: 170, y: 184 }, { x: 196, y: 176 }], {
    outline: palette.ink, width: 8,
  });
  r.shape.circle(202, 174, 10, {
    fill: palette.accent, outline: palette.ink, width: 3,
  });

  // A teammate cheering the shot on behind him.
  r.shadow(104, 196, 26);
  r.avatar(104, 192, {
    player: { slot: 5, team: 't0' },
    mode: 'teams',
    expression: 'happy',
    facing: 0.2,
    scale: 0.88,
    time: 0,
    blink: false,
  });

  // The diving keeper, beaten at the near post.
  r.shadow(402, 196, 30);
  r.avatar(402, 192, {
    player: { slot: 3, team: 't1' },
    mode: 'teams',
    expression: 'hurt',
    facing: Math.PI - 0.4,
    tilt: -0.5,
    scale: 0.98,
    time: 0,
    blink: false,
  });

  // The ball, with its speed lines toward the goal.
  const ballX = 268;
  const ballY = 150;
  for (const [x1, y1, x2, y2] of [
    [232, 136, 262, 140],
    [228, 154, 260, 154],
    [236, 170, 264, 164],
  ]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 3.5, alpha: 0.8,
    });
  }
  r.shadow(ballX, ballY + 14, 24);
  r.shape.circle(ballX, ballY, 20, {
    fill: palette.text, outline: palette.ink, width: 4,
  });
  r.shape.polygon([
    { x: ballX, y: ballY - 8 },
    { x: ballX + 8, y: ballY - 2 },
    { x: ballX + 5, y: ballY + 7 },
    { x: ballX - 5, y: ballY + 7 },
    { x: ballX - 8, y: ballY - 2 },
  ], { fill: palette.ink, outline: null, width: 0 });
  r.shape.circle(ballX - 13, ballY + 8, 4, {
    fill: palette.ink, outline: null, width: 0,
  });
  r.shape.circle(ballX + 13, ballY + 9, 4, {
    fill: palette.ink, outline: null, width: 0,
  });

  // Confetti in the scoring team's colours over the goal mouth.
  const confetti = [
    [356, 78, teamColor(0)], [386, 64, palette.accent], [414, 84, teamColor(0)],
    [368, 104, palette.text], [400, 110, teamColor(0)], [432, 70, palette.accent],
    [344, 92, palette.text], [424, 118, teamColor(0)],
  ];
  for (const [x, y, color] of confetti) {
    r.shape.rect(x - 4, y - 3, 8, 6, {
      fill: color, outline: null, width: 0,
    });
    r.shape.circle(x + 9, y + 7, 3, {
      fill: color, outline: null, width: 0,
    });
  }

  // Score bug.
  r.shape.roundRect(176, 8, 128, 34, 12, {
    fill: palette.surface2, outline: null, width: 0,
  });
  r.text('2 - 1', 240, 26, {
    font: 'display',
    size: 24,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: palette.text,
  });
  r.shape.circle(196, 25, 6, {
    fill: teamColor(0), outline: palette.ink, width: 2,
  });
  r.shape.circle(284, 25, 6, {
    fill: teamColor(1), outline: palette.ink, width: 2,
  });
}
